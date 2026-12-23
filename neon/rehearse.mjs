// Small, linked Supabase projects only. No dump files. A persistent import requires --commit-with-identities.
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { columns, connection, insertBatch, sourceProjection, tables } from './migrate.mjs';

// All tables are read in one statement. Transport each batch as text so that
// JS never parses the app data (particularly large numbers in JSONB).
const identityQuery = `CASE WHEN NOT row_security_active('auth.users')
    AND NOT EXISTS (SELECT FROM auth.users WHERE email IS NULL OR email_confirmed_at IS NULL
      OR is_anonymous OR deleted_at IS NOT NULL OR banned_until > now()
      OR raw_user_meta_data->>'deleted_at' IS NOT NULL)
    AND NOT EXISTS (SELECT FROM auth.mfa_factors WHERE status = 'verified')
    AND NOT EXISTS (SELECT FROM auth.identities WHERE provider <> 'email')
    THEN (SELECT jsonb_agg(row)::text FROM (
      SELECT id, lower(trim(email)) AS email, created_at, last_sign_in_at,
        CASE WHEN raw_app_meta_data->>'role' IN ('admin','owner')
          THEN raw_app_meta_data->>'role' END AS role
      FROM auth.users
    ) row) END`;

export const snapshotQuery = `
  SELECT current_setting('TimeZone') AS tz,
    (SELECT array_agg(tablename::text) FROM pg_tables WHERE schemaname = 'public') AS names,
    (SELECT jsonb_object_agg(c.relname, (
      SELECT jsonb_object_agg(a.attname, format_type(a.atttypid, a.atttypmod))
      FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    )) FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p')) AS definitions,
    jsonb_build_object(
      ${tables
        .map((table) => {
          const from = table === 'accounts' ? 'auth.users' : 'public.' + table;
          const select = sourceProjection(table);
          return `'${table}', CASE WHEN NOT row_security_active('${from}')
          THEN (SELECT coalesce(jsonb_agg(r), '[]')::text FROM (SELECT ${select} FROM ${from}) r) END`;
        })
        .join(',\n')}
    ) AS batches`;

// A CLI result may be truncated or contain an error envelope. Fail closed.
export const identitySnapshotQuery = snapshotQuery.replace(
  'SELECT current_setting',
  `SELECT ${identityQuery} AS identities, current_setting`,
);

async function readSnapshot(includeIdentities) {
  const ref = (await readFile(new URL('../supabase/.temp/project-ref', import.meta.url), 'utf8')).trim();
  if (!/^[a-z]{20}$/.test(ref) || ref !== process.env.SUPABASE_PROJECT_REF) {
    throw new Error('Check the linked Supabase project');
  }
  const env = { ...process.env };
  delete env.NEON_DATABASE_URL;
  const { stdout } = await promisify(execFile)(
    process.env.SUPABASE_CLI || 'supabase',
    [
      'db',
      'query',
      '--remote=' + ref,
      '--read-only',
      includeIdentities ? identitySnapshotQuery : snapshotQuery,
    ],
    { env, windowsHide: true, timeout: 90000, maxBuffer: 8 * 1024 * 1024 },
  );
  const result = JSON.parse(stdout);
  if (result.rows?.length !== 1) throw new Error('Expected one source snapshot');
  return result.rows[0];
}

export async function rehearse(target, snapshot, commit = false) {
  const { names, definitions, batches, tz } = snapshot;
  if (tz !== 'UTC' || !Array.isArray(names) || names.sort().join() !== tables.slice(1).sort().join()) {
    throw new Error('Unexpected source tables or timezone');
  }
  const counts = {};
  await target.query("BEGIN; SET LOCAL TIME ZONE 'UTC'");
  try {
    await target.query(await readFile(new URL('schema.sql', import.meta.url), 'utf8'));
    for (const table of tables) {
      if (typeof batches[table] !== 'string') throw new Error('Missing or filtered source batch');
      if (table !== 'accounts') {
        const fields = JSON.parse(await columns(target, 'kdeck.' + table));
        const source = definitions[table];
        if (
          fields.length !== Object.keys(source).length ||
          fields.some(({ attname, type }) => source[attname] !== type)
        ) {
          throw new Error('Unexpected source columns');
        }
      }
      counts[table] = await insertBatch(target, table, batches[table]);
    }
    await target.query(await readFile(new URL('auth.sql', import.meta.url), 'utf8'));
    await target.query(await readFile(new URL('deletion.sql', import.meta.url), 'utf8'));
    await target.query(await readFile(new URL('license-transfers.sql', import.meta.url), 'utf8'));
    if (commit) {
      if (typeof snapshot.identities !== 'string') throw new Error('Unsupported account state');
      const {
        rows: [check],
      } = await target.query(
        `
        WITH imported AS (
          INSERT INTO kdeck.identities(id,email,role,created_at,last_sign_in_at)
          SELECT id,email,role,created_at,last_sign_in_at
          FROM jsonb_populate_recordset(NULL::kdeck.identities,$1::jsonb)
          RETURNING id,email,role,created_at,last_sign_in_at
        )
        SELECT count(*)::int AS total, count(role)::int AS staff, NOT EXISTS (
          SELECT value FROM jsonb_array_elements($1::jsonb)
          EXCEPT ALL SELECT to_jsonb(i) FROM imported i
        ) AS matches FROM imported`,
        [snapshot.identities],
      );
      if (check.total !== counts.accounts || !check.matches) throw new Error('Identity mismatch');
      await target.query('COMMIT');
      return { ...counts, identities: check.total, staff: check.staff };
    }
  } catch (error) {
    await target.query('ROLLBACK');
    throw error;
  }
  await target.query('ROLLBACK');
  const {
    rows: [after],
  } = await target.query("SELECT to_regnamespace('kdeck') IS NULL AS clean");
  if (!after.clean) throw new Error('Rollback verification failed');
  return counts;
}

export async function compareSnapshot(target, snapshot) {
  if (snapshot.tz !== 'UTC' || snapshot.names.sort().join() !== tables.slice(1).sort().join()) {
    throw new Error('Unexpected source tables or timezone');
  }
  const changed = [];
  await target.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL TIME ZONE 'UTC'");
  try {
    for (const table of [...tables, 'identities']) {
      const batch = table === 'identities' ? snapshot.identities : snapshot.batches[table];
      if (typeof batch !== 'string') throw new Error('Missing or filtered source batch');
      const projection =
        table === 'accounts'
          ? 'id'
          : table === 'identities'
            ? 'id,email,role,created_at,last_sign_in_at'
            : '*';
      const {
        rows: [result],
      } = await target.query(
        `
        WITH dest AS (SELECT to_jsonb(r) AS value FROM (SELECT ${projection} FROM kdeck.${table}) r),
        src AS (SELECT value FROM jsonb_array_elements($1::jsonb))
        SELECT (SELECT count(*) FROM dest) = (SELECT count(*) FROM src)
          AND NOT EXISTS (SELECT value FROM src EXCEPT ALL SELECT value FROM dest) AS matches`,
        [batch],
      );
      if (result.matches && table !== 'identities') continue;
      if (table === 'identities') {
        const {
          rows: [identity],
        } = await target.query(
          `
          WITH src AS (SELECT * FROM jsonb_populate_recordset(NULL::kdeck.identities,$1::jsonb))
          SELECT count(*) FILTER (WHERE s.id IS NULL OR i.id IS NULL OR i.email<>s.email OR
              i.role IS DISTINCT FROM s.role OR i.created_at<>s.created_at OR i.deleted_at IS NOT NULL) AS changes,
            count(*) FILTER (WHERE i.last_sign_in_at IS DISTINCT FROM s.last_sign_in_at) AS logins
          FROM src s FULL JOIN kdeck.identities i ON i.id=s.id`,
          [batch],
        );
        if (Number(identity.changes) === 0) {
          if (Number(identity.logins)) changed.push('last_sign_in_at (' + identity.logins + ')');
          continue;
        }
      }
      changed.push(table);
    }
  } finally {
    await target.query('ROLLBACK');
  }
  return changed;
}

async function run() {
  const commit = process.argv[2] === '--commit-with-identities';
  const syncLogins = process.argv[2] === '--sync-sign-ins';
  const compare = process.argv[2] === '--compare' || syncLogins;
  if (process.argv.length !== (commit || compare ? 3 : 2)) throw new Error('Invalid command');
  const target = connection('NEON_DATABASE_URL', ['.neon.tech']);
  try {
    await target.connect();
    if (compare) {
      const snapshot = await readSnapshot(true);
      if (syncLogins && typeof snapshot.identities === 'string') {
        const { rowCount } = await target.query(
          `
          UPDATE kdeck.identities i SET last_sign_in_at=s.last_sign_in_at
          FROM jsonb_populate_recordset(NULL::kdeck.identities,$1::jsonb) s
          WHERE i.id=s.id AND i.email=s.email AND i.role IS NOT DISTINCT FROM s.role
            AND i.deleted_at IS NULL AND s.last_sign_in_at IS NOT NULL
            AND (i.last_sign_in_at IS NULL OR i.last_sign_in_at<s.last_sign_in_at)`,
          [snapshot.identities],
        );
        console.log('Updated %d sign-in timestamps.', rowCount);
      }
      const changed = await compareSnapshot(target, snapshot);
      console.log(changed.length ? 'Changed tables: ' + changed.join(', ') : 'All imported data matches.');
      if (changed.length) process.exitCode = 1;
      return;
    }
    const {
      rows: [check],
    } = await target.query("SELECT to_regnamespace('kdeck') IS NULL AS clean");
    if (!check.clean) throw new Error('Destination already populated');
    const snapshot = await readSnapshot(commit);
    console.table(await rehearse(target, snapshot, commit));
    console.log(
      commit
        ? 'Verified application data and passwordless identities committed.'
        : 'All batches verified. Rollback confirmed.',
    );
  } finally {
    await target.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((error) => {
    // Never log CLI output, parameters or connection strings.
    console.error(
      'Rehearsal failed.',
      error.code ?? error.name,
      error.stack?.match(/rehearse\.mjs:\d+/)?.[0],
    );
    process.exitCode = 1;
  });
}
