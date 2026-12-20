import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';
import { database, ensureAccount, sql } from '../lib/db';
import {
  createSession,
  consumeChallenge,
  digest,
  issueChallenge,
  passwordLogin,
  readSession,
  revoke,
  setPassword,
} from '../lib/auth/store';
import { activate, deviceAction } from '../lib/agent';
import { GET as catalog, POST as agentPost } from '../app/api/agent/[action]/route';
import { generate } from '../lib/ai';
import { handler } from '../lib/auth/handlers';
import { getCustomerDashboard } from '../lib/dashboard-data';
import { provisionPaidOrder } from '../lib/licenses';
import { checkExistingSubscriptionForCheckout } from '../lib/subscriptions';
import { listUsers } from '../lib/admin-data';
import { createOAuthState, consumeOAuthState } from '../lib/integrations/oauth/state';
import { getCloudToken, upsertCloudTokens } from '../lib/integrations/oauth/tokens';

test('Neon server flows', async (t) => {
  const url = new URL(process.env.KDECK_TEST_URL!);
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
  url.search = '';
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  const name = 'kdeck_test_' + randomUUID().replaceAll('-', '');
  await admin.query('CREATE DATABASE ' + name);
  process.env.NEON_DATABASE_URL = new URL('/' + name, url).href;
  process.env.KDECK_AUTH_SECRET = randomUUID();
  process.env.OAUTH_TOKEN_ENCRYPTION_KEY = 'ab'.repeat(32);
  process.env.GEMINI_API_KEY = 'synthetic';
  process.env.RESEND_API_KEY = 'synthetic';
  process.env.EMAIL_FROM = 'test@example.invalid';
  const original = global.fetch;
  t.after(async () => {
    global.fetch = original;
    await database().end();
    try {
      await admin.query('DROP DATABASE ' + name);
    } finally {
      await admin.end();
    }
  });
  for (const file of ['schema.sql', 'auth.sql']) {
    await database().query(await readFile(new URL('../../../neon/' + file, import.meta.url), 'utf8'));
  }
  const email = 'test@example.invalid';
  const id = await ensureAccount(email);
  await sql`UPDATE kdeck.identities SET role='admin' WHERE id=${id}`;
  const [plugin] = await sql`INSERT INTO kdeck.integration_plugins(slug,name,category,icon,status)
    VALUES ('test','test','test','test','published') RETURNING id`;
  await t.test('imported passwords require email access, including during checkout', async () => {
    assert.equal(await passwordLogin(email, 'new-password', true), null);
    const link = await issueChallenge(id, 'link');
    const hits = await Promise.all([consumeChallenge('link', link), consumeChallenge('link', link)]);
    assert.equal(hits.filter(Boolean).length, 1);
    const account = await createSession(id, 'account');
    assert.equal((await readSession(account.token))?.role, null);
    assert.ok(await setPassword(account.token, 'new-password'));
    assert.equal((await passwordLogin(email, 'new-password'))?.id, id);
    assert.equal(await passwordLogin(email, 'bad-password'), null);
    const code = await issueChallenge(id, 'staff');
    assert.equal(await consumeChallenge('code', code, email), null);
    assert.equal((await consumeChallenge('staff', code, email))?.id, id);
    const staff = await createSession(id, 'staff');
    assert.equal((await readSession(staff.token))?.role, 'admin');
    await revoke(staff.token);
    assert.equal(await readSession(staff.token), null);
    assert.equal((await listUsers())[0].id, id);
  });

  await t.test('mobile code delivery, replay protection, password setup and logout', async () => {
    const email = 'mobile@example.invalid';
    const mobile = await ensureAccount(email);
    let code = '';
    global.fetch = async (_url, options) => {
      code = JSON.parse(String(options?.body)).text.match(/\d{8}/)[0];
      return Response.json({ ok: true });
    };
    const post = (action: Parameters<typeof handler>[0], body: object, token = '') =>
      handler(
        action,
        true,
      )(
        new Request('https://example.invalid', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
          body: JSON.stringify(body),
        }),
      );
    assert.equal((await post('code', { email })).status, 200);
    assert.equal((await post('verify', { email, code: '000' })).status, 401);
    const session = await (await post('verify', { email, code })).json();
    assert.equal(session.id, mobile);
    assert.equal(session.passwordSet, false);
    assert.equal((await post('verify', { email, code })).status, 401);
    assert.equal(
      (await post('set-password', { password: 'strong-new-password' }, session.token)).status,
      200,
    );
    assert.equal((await post('session', {}, session.token)).status, 200);
    assert.equal((await post('logout', {}, session.token)).status, 200);
    assert.equal((await post('session', {}, session.token)).status, 401);
    const passwordSession = await (await post('password-login', { email, password: 'strong-new-password' })).json();
    assert.equal(passwordSession.id, mobile);
    assert.equal(passwordSession.passwordSet, true);
    assert.equal((await post('logout', {}, passwordSession.token)).status, 200);
  });

  await t.test('the public agent API holds AI and local plugins without disabling commands or OAuth', async () => {
    const context = (action: string) => ({ params: Promise.resolve({ action }) });
    const request = new Request('https://example.invalid/api/agent');
    for (const action of ['ai', 'connect', 'connection']) {
      const result = await agentPost(request, context(action));
      assert.equal(result.status, 403);
      assert.deepEqual(await result.json(), { error: 'FEATURE_UNAVAILABLE' });
    }
    await sql`INSERT INTO kdeck.integration_plugins(slug,name,category,icon,status,connector_type)
      VALUES ('obs','OBS','test','test','published','local-websocket')`;
    const plugins = await (await catalog(request, context('plugins'))).json();
    assert.deepEqual(plugins.map((p: {slug: string}) => p.slug), ['test']);
    const [pack] = await sql`INSERT INTO kdeck.packs(slug,name,icon) VALUES ('test','test','test') RETURNING id`;
    await sql`INSERT INTO kdeck.pack_tools(pack_id,label,prompt,output_mode,kind,command)
      VALUES (${pack.id},'hidden','synthetic','viewer','ai',NULL),(${pack.id},'visible','','viewer','command','echo')`;
    const packs = await (await catalog(request, context('packs'))).json();
    assert.deepEqual(packs[0].pack_tools.map((t: {kind: string}) => t.kind), ['command']);
  });

  await t.test('device access, account separation, connection data and credit limits', async () => {
    await sql`INSERT INTO kdeck.licenses(user_id,key_hash,credits_used) VALUES (${id},${digest('demo')},49)`;
    const key = 'demo';
    const result = await activate({ key, deviceFingerprint: 'device' }, 'test');
    assert.equal(result.status, 200);
    const { token } = await result.json();
    const user = (await readSession(token))!;
    assert.equal(user.creditsRemaining, 1);
    assert.equal(user.role, null);
    assert.equal(await setPassword(token, 'unauthorized'), false);
    assert.equal((await activate({ key, deviceFingerprint: 'other' }, 'test')).status, 409);
    const body = { pluginId: plugin.id };
    await deviceAction('install', user, body);
    assert.deepEqual(await (await deviceAction('installed', user, {})).json(), [plugin.id]);
    const metadata = { nested: [{ password: 'synthetic-obs' }] };
    assert.equal((await deviceAction('connect', user, { ...body, metadata })).status, 403);
    assert.equal((await deviceAction('install', user, { ...body, metadata })).status, 400);
    assert.equal((await sql`SELECT 1 FROM kdeck.user_device_connections`).length, 0);
    await sql`INSERT INTO kdeck.user_device_connections(user_id,device_id,plugin_id,status,metadata)
      VALUES (${id},${user.deviceId},${plugin.id},'connected',${metadata})`;
    const legacy = await deviceAction('connection', user, body);
    assert.equal(legacy.status, 403);
    assert.ok(!(await legacy.text()).includes('synthetic-obs'));
    assert.equal((await deviceAction('disconnect', user, body)).status, 200);
    assert.deepEqual(await sql`SELECT metadata,status FROM kdeck.user_device_connections`,
      [{ metadata: {}, status: 'not_configured' }]);
    global.fetch = async () => new Response('', { status: 500 });
    assert.equal((await generate(user, token, { prompt: 'test' })).status, 502);
    assert.equal((await readSession(token))?.creditsRemaining, 1);
    global.fetch = async () => Response.json({ candidates: [{ content: { parts: [{ text: 'result' }] } }] });
    const calls = await Promise.all([1, 2].map(() => generate(user, token, { prompt: 'test' })));
    assert.deepEqual(calls.map((r) => r.status).sort(), [200, 402]);
    assert.equal((await getCustomerDashboard(id, email)).credits.remaining, 0);
    await sql`UPDATE kdeck.licenses SET status='revoked' WHERE user_id=${id}`;
    assert.equal(await readSession(token), null);
  });

  await t.test('payment retries and upgrades preserve the original license and account', async () => {
    process.env.LICENSE_KEY_SECRET = randomUUID();
    const email = 'buyer@example.invalid';
    const buyer = await ensureAccount(email);
    const order = { email, plan: 'desktop_license' as const, paymobOrderId: 'order-1' };
    const upgrade = { email, plan: 'ai_pro_yearly' as const, paymobOrderId: 'order-2' };
    const keys = new Set<string>();
    global.fetch = async (_url, options) => {
      const message = JSON.parse(String(options?.body));
      assert.equal(message.to, email);
      keys.add(message.text.match(/CS-[A-F0-9-]+/)[0]);
      return Response.json({ ok: true });
    };
    for (const input of [order, upgrade]) {
      assert.equal((await provisionPaidOrder(input)).status, 'created');
      assert.equal((await provisionPaidOrder(input)).status, 'already_processed');
    }
    assert.equal(keys.size, 1);
    const [key] = keys;
    assert.deepEqual(await sql`SELECT key_hash FROM kdeck.licenses WHERE user_id=${buyer}`,
      [{ key_hash: digest(key.toLowerCase()) }]);
    assert.deepEqual(await sql`SELECT paymob_order_id FROM kdeck.subscriptions WHERE user_id=${buyer}`,
      [{ paymob_order_id: 'order-2' }]);
    assert.equal((await checkExistingSubscriptionForCheckout(upgrade)).exists, true);
    assert.equal(await passwordLogin(email, 'unverified', true), null);
  });

  await t.test('OAuth state is single-use and encrypted tokens round-trip', async () => {
    const account = { userId: id, pluginId: plugin.id, provider: 'test' };
    const { rawState } = await createOAuthState({
      ...account,
      requestedScopes: ['read'],
      redirectUri: 'https://example.invalid',
    });
    assert.equal((await consumeOAuthState(rawState)).userId, id);
    await assert.rejects(consumeOAuthState(rawState));
    await upsertCloudTokens({
      ...account,
      tokenResponse: { access_token: 'dummy' },
      fallbackScopes: ['read'],
    });
    assert.equal((await getCloudToken(id, plugin.id))?.accessToken, 'dummy');
  });
});
