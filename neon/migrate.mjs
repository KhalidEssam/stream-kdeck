import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Client } from 'pg';

const sql = path => readFile(new URL(path, import.meta.url), 'utf8');

// Foreign keys require accounts, catalogs and tools before user-owned rows.
export const tables = [
  'accounts', 'platform_config', 'licenses', 'subscriptions', 'ai_usage_log',
  'packs', 'pack_tools', 'integration_plugins', 'integration_tools',
  'user_plugin_installs', 'user_device_connections', 'user_cloud_connections',
  'integration_oauth_states', 'user_cloud_connection_tokens', 'integration_action_runs',
];

async function seed(client) {
  await client.query(`INSERT INTO kdeck.platform_config (key, value) VALUES
    ('license_amount_cents', '1900'), ('ai_pro_monthly_amount_cents', '800'),
    ('ai_pro_yearly_amount_cents', '5900'), ('desktop_monthly_ai_credits', '50'),
    ('ai_pro_monthly_credits', '500'), ('free_tier_credits', '0')`);

  // Reuse only the catalog data. The runner owns the outer transaction.
  for (const file of [
    'seed/packs.sql', 'seed/git-pack.sql',
    'migrations/20260524000018_fix_git_tool_provider_mapping.sql',
    'migrations/20260524000019_ai_pack_context_requirements.sql',
    'migrations/20260525000020_gamer_user_input_requirements.sql',
    'migrations/20260525000021_required_user_input_packs.sql',
    'migrations/20260521000014_plugins_seed.sql',
    'migrations/20260525000001_obs_catalog_expansion.sql',
    'migrations/20260525000003_twitch_cloud_plugin_seed.sql',
    'migrations/20260526000022_github_cloud_plugin_seed.sql',
    'migrations/20260526000023_spotify_cloud_plugin_seed.sql',
  ]) {
    const contents = await sql('../supabase/' + file);
    await client.query(contents.replace(/^(?:begin|commit);\r?$/gim, '').replaceAll('public.', 'kdeck.'));
  }
}

export async function columns(client, table) {
  const { rows } = await client.query(`SELECT attname, format_type(atttypid, atttypmod) AS type
    FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped
    ORDER BY attname COLLATE "C"`, [table]);
  return JSON.stringify(rows);
}

// Project at the source so local settings never reach the migration client or its snapshots.
export function sourceProjection(table) {
  if (table === 'accounts') return 'id';
  if (table === 'user_device_connections') {
    return "user_id, device_id, plugin_id, 'not_configured'::text AS status, NULL::text AS display_name, '{}'::jsonb AS metadata, updated_at";
  }
  return '*';
}

async function copyTable(source, target, table) {
  const accounts = table === 'accounts';
  const from = accounts ? 'auth.users' : 'public.' + table;
  const into = 'kdeck.' + table;
  if (!accounts && await columns(source, from) !== await columns(target, into)) {
    throw new Error('Schema mismatch for ' + table);
  }

  // Keep timestamps, JSON numbers and arrays in Postgres' own representation.
  // Only UUIDs cross the auth boundary. No credentials or sessions are selected.
  const projection = sourceProjection(table);
  await source.query(`DECLARE batch NO SCROLL CURSOR FOR
    SELECT to_jsonb(r)::text AS item FROM (SELECT ${projection} FROM ${from}) r`);
  let count = 0;
  for (;;) {
    const { rows } = await source.query('FETCH 250 FROM batch');
    if (!rows.length) break;
    const json = '[' + rows.map(row => row.item).join(',') + ']';
    await insertBatch(target, table, json);
    count += rows.length;
  }
  await source.query('CLOSE batch');
  const { rows: [result] } = await target.query(`SELECT count(*) FROM ${into}`);
  if (Number(result.count) !== count) throw new Error('Count mismatch for ' + table);
  return count;
}

export async function insertBatch(target, table, json) {
  if (!tables.includes(table)) throw new Error('Unknown destination table');
  const { rows: [check] } = await target.query(`
    WITH inserted AS (
      INSERT INTO kdeck.${table}
      SELECT * FROM jsonb_populate_recordset(NULL::kdeck.${table}, $1::jsonb)
      RETURNING ${table === 'accounts' ? 'id' : '*'}
    )
    SELECT NOT EXISTS (
      SELECT value FROM jsonb_array_elements($1::jsonb)
      EXCEPT ALL SELECT to_jsonb(i) FROM inserted i
    ) AS matches, (SELECT count(*)::int FROM inserted) AS copied,
       jsonb_array_length($1::jsonb) AS expected`, [json]);
  if (!check.matches || check.copied !== check.expected) throw new Error('Data mismatch for ' + table);
  return check.copied;
}

export async function migrate({ source, target, mode, commit = false }) {
  if (!['seed', 'copy'].includes(mode)) throw new Error('Expected seed or copy');
  const counts = {};
  try {
    if (mode === 'copy') {
      await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      // Abort if a policy would filter rows from the snapshot.
      await source.query("SET LOCAL row_security = off; SET LOCAL TIME ZONE 'UTC'");
      const { rows } = await source.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
      if (rows.some(({ tablename }) => !tables.slice(1).includes(tablename))) {
        throw new Error('Unexpected public tables. Review schema drift before copying.');
      }
    }
    await target.query("BEGIN; SET LOCAL TIME ZONE 'UTC'");
    await target.query(await sql('./schema.sql'));
    await target.query(await sql('./auth.sql'));
    if (mode === 'seed') await seed(target);
    for (const table of tables) {
      if (mode === 'copy') counts[table] = await copyTable(source, target, table);
      else counts[table] = Number((await target.query('SELECT count(*) FROM kdeck.' + table)).rows[0].count);
    }
    await target.query(await sql('./deletion.sql'));
    await target.query(await sql('./license-transfers.sql'));
    if (mode === 'copy') await source.query('ROLLBACK');
    await target.query(commit ? 'COMMIT' : 'ROLLBACK');
    return counts;
  } catch (error) {
    await Promise.allSettled([target.query('ROLLBACK'), source?.query('ROLLBACK')]);
    throw error;
  }
}

export function connection(name, hosts) {
  if (!process.env[name]) throw new Error('Missing ' + name);
  const url = new URL(process.env[name]);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      (!local && (!hosts.some(suffix => url.hostname.endsWith(suffix)) ||
        (url.port && url.port !== '5432') || url.hostname.includes('-pooler.')))) {
    throw new Error('Unexpected host for ' + name);
  }
  // Ignore connection string overrides such as host, options and sslmode.
  url.search = '';
  return new Client({ connectionString: url.href, connectionTimeoutMillis: 15000,
    ssl: local ? false : { rejectUnauthorized: true }, enableChannelBinding: true });
}

async function run() {
  const [mode, flag, ...extra] = process.argv.slice(2);
  if (!['seed', 'copy'].includes(mode) || (flag !== undefined && flag !== '--commit') || extra.length) {
    throw new Error('Usage: node neon/migrate.mjs seed|copy [--commit]');
  }
  const target = connection('NEON_DATABASE_URL', ['.neon.tech']);
  const source = mode === 'copy'
    ? connection('SUPABASE_DATABASE_URL', ['.supabase.co', '.pooler.supabase.com'])
    : undefined;
  try {
    await source?.connect();
    await target.connect();
    const commit = flag === '--commit';
    console.table(await migrate({ source, target, mode, commit }));
    console.log(commit ? 'Committed the kdeck schema.' : 'Rehearsal complete. Target rolled back.');
  } finally {
    await Promise.allSettled([source?.end(), target.end()]);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(error => {
    // Driver errors can include customer values, SQL parameters or connection URLs.
    console.error('Migration failed.', error.constructor === Error && !error.code ? error.message : error.code ?? 'Check configuration.');
    process.exitCode = 1;
  });
}
