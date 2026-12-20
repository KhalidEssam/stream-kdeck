import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { Client } from 'pg';
import { migrate } from './migrate.mjs';
import { compareSnapshot, identitySnapshotQuery, rehearse, snapshotQuery } from './rehearse.mjs';

async function fixture(source) {
  await source.query(`
    CREATE SCHEMA auth;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, encrypted_password text);
    CREATE FUNCTION auth.uid() RETURNS uuid AS 'SELECT NULL::uuid' LANGUAGE sql;
  `);
  const directory = new URL('../supabase/migrations/', import.meta.url);
  for (const file of (await readdir(directory)).sort()) {
    // Omit hosted cron jobs and use the local role for Supabase policy targets.
    if (!file.endsWith('.sql') || file.includes('credit_reset')) continue;
    const contents = await readFile(new URL(file, directory), 'utf8');
    await source.query(contents.replace(/\b(TO|FROM) (authenticated|anon|supabase_auth_admin|service_role)\b/g, '$1 CURRENT_USER'));
  }
  await source.query(`
    INSERT INTO auth.users VALUES (gen_random_uuid(), 'test@example.invalid', 'never-copy');
    INSERT INTO public.licenses(user_id, key_hash, status, credits_used, paymob_order_id)
      SELECT id, 'test', 'active', 7, 'test-order' FROM auth.users;
    INSERT INTO public.subscriptions(user_id, credits_remaining) SELECT id, 10 FROM auth.users;
    INSERT INTO public.ai_usage_log(user_id) SELECT id FROM auth.users, generate_series(1, 501);
    INSERT INTO public.user_device_connections(user_id,device_id,plugin_id,status,metadata)
      SELECT u.id,'test-device',p.id,'connected','{"nested":[{"passWord":"synthetic-obs-only"}]}'
      FROM auth.users u, public.integration_plugins p LIMIT 1;
    INSERT INTO public.user_cloud_connection_tokens(user_id, plugin_id, provider, scopes, access_token_ciphertext)
      SELECT u.id, p.id, p.slug, ARRAY['read', 'write'], 'opaque' FROM auth.users u, public.integration_plugins p;
    INSERT INTO public.integration_oauth_states(user_id, plugin_id, provider, state_hash, redirect_uri, expires_at)
      SELECT u.id, p.id, p.slug, 'example', 'https://example.invalid', now() + interval '1 hour'
      FROM auth.users u, public.integration_plugins p LIMIT 1;
  `);
}

test('Postgres migration', async t => {
  const url = new URL(process.env.KDECK_TEST_URL);
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname), 'Use a local test cluster');
  url.search = '';
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  const databases = [];
  t.after(async () => {
    try {
      await Promise.all(databases.map(({ client }) => client.end()));
      for (const { name } of databases) await admin.query('DROP DATABASE ' + name);
    } finally {
      await admin.end();
    }
  });

  async function database() {
    const name = 'kdeck_test_' + randomUUID().replaceAll('-', '');
    await admin.query('CREATE DATABASE ' + name);
    const client = new Client({ connectionString: new URL('/' + name, url).href });
    databases.push({ name, client });
    await client.connect();
    return client;
  }

  const source = await database();
  const target = await database();
  await fixture(source);
  const noSchema = async () => {
    const { rows } = await target.query("SELECT to_regnamespace('kdeck') AS name");
    assert.equal(rows[0].name, null);
  };

  await t.test('legacy inventory outputs counts only and a cleanup rehearsal rolls back', async () => {
    const inventory = await readFile(new URL('./phase-1a-inventory.sql', import.meta.url), 'utf8');
    const before = [{ connections: 1, with_settings: 1, flagged_rows: 1, flagged_accounts: 1 }];
    assert.deepEqual((await source.query(inventory)).rows, before);
    await source.query('BEGIN');
    try {
      await source.query("UPDATE public.user_device_connections SET metadata='{}',display_name=NULL,status='not_configured'");
      assert.equal((await source.query(inventory)).rows[0].with_settings, 0);
    } finally {
      await source.query('ROLLBACK');
    }
    assert.deepEqual((await source.query(inventory)).rows, before);
  });

  await t.test('catalog rehearsal rolls back', async () => {
    const counts = await migrate({ target, mode: 'seed' });
    assert.equal(counts.packs, 8);
    assert.equal(counts.pack_tools, 67);
    assert.equal(counts.integration_plugins, 4);
    assert.equal(counts.integration_tools, 34);
    await noSchema();
  });

  await t.test('linked CLI snapshot checks every row and never commits', async () => {
    await source.query("SET TIME ZONE 'UTC'");
    const { rows: [snapshot] } = await source.query(snapshotQuery);
    assert.ok(!JSON.stringify(snapshot).includes('synthetic-obs-only'));
    assert.deepEqual(Object.keys(JSON.parse(snapshot.batches.accounts)[0]), ['id']);
    const counts = await rehearse(target, snapshot);
    assert.equal(counts.accounts, 1);
    assert.equal(counts.ai_usage_log, 501);
    await noSchema();
    snapshot.batches.user_cloud_connection_tokens = null;
    await assert.rejects(rehearse(target, snapshot), /filtered source batch/);
    await noSchema();
  });

  await t.test('verified identity import preserves trusted roles, rejects MFA, and detects drift', async () => {
    const dest = await database();
    await source.query(`
      ALTER TABLE auth.users ADD COLUMN created_at timestamptz DEFAULT now(),
        ADD COLUMN last_sign_in_at timestamptz, ADD COLUMN email_confirmed_at timestamptz DEFAULT now(),
        ADD COLUMN is_anonymous boolean DEFAULT false, ADD COLUMN deleted_at timestamptz,
        ADD COLUMN banned_until timestamptz, ADD COLUMN raw_user_meta_data jsonb DEFAULT '{"role":"owner"}',
        ADD COLUMN raw_app_meta_data jsonb DEFAULT '{"role":"admin"}';
      CREATE TABLE auth.identities(provider text);
      CREATE TABLE auth.mfa_factors(status text);
      INSERT INTO auth.mfa_factors VALUES ('verified');
    `);
    const read = async () => (await source.query(identitySnapshotQuery)).rows[0];
    await assert.rejects(rehearse(dest, await read(), true), /Unsupported account state/);
    await source.query('DELETE FROM auth.mfa_factors');
    const snapshot = await read();
    assert.ok(!JSON.stringify(snapshot).includes('never-copy'));
    const result = await rehearse(dest, snapshot, true);
    assert.equal(result.identities, 1);
    assert.deepEqual((await dest.query('SELECT role,password_hash FROM kdeck.identities')).rows,
      [{ role: 'admin', password_hash: null }]);
    assert.deepEqual(await compareSnapshot(dest, snapshot), []);
    await dest.query('UPDATE kdeck.identities SET last_sign_in_at=now()');
    assert.deepEqual(await compareSnapshot(dest, snapshot), ['last_sign_in_at (1)']);
    await dest.query('UPDATE kdeck.identities SET last_sign_in_at=NULL, deleted_at=now()');
    await dest.query('UPDATE kdeck.licenses SET credits_used=9');
    assert.deepEqual(await compareSnapshot(dest, snapshot), ['licenses', 'identities']);
  });

  await t.test('schema drift aborts the entire copy', async () => {
    await source.query('ALTER TABLE public.integration_action_runs ADD COLUMN future_field text');
    await assert.rejects(migrate({ source, target, mode: 'copy', commit: true }), /Schema mismatch/);
    await noSchema();
    await source.query('ALTER TABLE public.integration_action_runs DROP COLUMN future_field');
  });

  await t.test('copy preserves IDs, credits, arrays, and multiple batches', async () => {
    const counts = await migrate({ source, target, mode: 'copy', commit: true });
    assert.equal(counts.ai_usage_log, 501);
    const { rows: [user] } = await source.query('SELECT id FROM auth.users');
    const { rows } = await target.query(`
      SELECT a.*, l.credits_used, tok.scopes FROM kdeck.accounts a
      JOIN kdeck.licenses l ON l.user_id = a.id
      JOIN kdeck.user_cloud_connection_tokens tok ON tok.user_id = a.id
      WHERE l.paymob_order_id = 'test-order' LIMIT 1`);
    assert.deepEqual(rows[0], { id: user.id, auth_subject: null, credits_used: 7, scopes: ['read', 'write'] });
    assert.deepEqual((await target.query('SELECT metadata,status FROM kdeck.user_device_connections')).rows,
      [{ metadata: {}, status: 'not_configured' }]);
    const consume = "SELECT * FROM kdeck.consume_integration_oauth_state('example')";
    await target.query(consume);
    await assert.rejects(target.query(consume), /invalid_or_expired_state/);
    const lock = 'SELECT kdeck.claim_token_refresh_lock(user_id, plugin_id) AS ok FROM kdeck.user_cloud_connection_tokens';
    for (const expected of [true, false]) {
      const { rows: locks } = await target.query(lock);
      assert.ok(locks.length && locks.every(row => row.ok === expected));
    }
  });

  await t.test('existing target cannot be overwritten', async () => {
    await assert.rejects(migrate({ target, mode: 'seed', commit: true }), { code: '42P06' });
    assert.equal((await target.query('SELECT * FROM kdeck.accounts')).rowCount, 1);
  });

  await t.test('monthly reset uses configured credits and tolerates retries', async () => {
    await target.query(`
      UPDATE kdeck.platform_config SET value = '123' WHERE key = 'ai_pro_monthly_credits';
      SELECT kdeck.reset_due_credits();
      UPDATE kdeck.licenses SET credits_used = credits_used + 1;
      UPDATE kdeck.subscriptions SET credits_remaining = credits_remaining - 1;
      SELECT kdeck.reset_due_credits();
    `);
    const { rows } = await target.query(`
      SELECT credits_used, credits_remaining FROM kdeck.licenses
      JOIN kdeck.subscriptions USING(user_id)`);
    assert.deepEqual(rows, [{ credits_used: 1, credits_remaining: 122 }]);
  });
});
