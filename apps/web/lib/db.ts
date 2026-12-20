import { Pool, type QueryResultRow } from 'pg';
import { neon } from '@neondatabase/serverless';
import { getEnv } from './env';

let pool: Pool | undefined;

function connection() {
  const url = new URL(getEnv('NEON_DATABASE_URL'));
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (!local && !url.hostname.endsWith('.neon.tech')) throw new Error('Invalid database host');
  url.search = '';
  return { url, local };
}

export function database() {
  if (!pool) {
    const { url, local } = connection();
    pool = new Pool({
      connectionString: url.href,
      max: 5,
      connectionTimeoutMillis: 12000,
      idleTimeoutMillis: 15000,
      allowExitOnIdle: true,
      ssl: local ? false : { rejectUnauthorized: true },
      enableChannelBinding: true,
    });
    pool.on('error', () => console.error('[db] Idle connection lost'));
  }
  return pool;
}

// Values are always bound parameters. Keep SQL identifiers in the template itself.
export async function sql<T extends QueryResultRow = QueryResultRow>(
  parts: TemplateStringsArray,
  ...values: unknown[]
): Promise<T[]> {
  const text = parts.reduce((query, part, i) => query + '$' + i + part);
  // Sockets in Workers cannot be shared between requests.
  const rows = process.env.KDECK_NEON_HTTP === 'true'
    ? await neon(connection().url.href).query(text, values) as T[]
    : (await database().query<T>(text, values)).rows;
  for (const row of rows) {
    for (const [key, value] of Object.entries(row)) {
      if (value instanceof Date) Object.assign(row, { [key]: value.toISOString() });
    }
  }
  return rows;
}

export async function findAuthUserByEmail(email: string) {
  const [user] = await sql<{ id: string }>`SELECT id FROM kdeck.identities
    WHERE email = ${email.trim().toLowerCase()} AND deleted_at IS NULL`;
  return user ?? null;
}

export async function ensureAccount(email: string): Promise<string> {
  const normalized = email.toLowerCase().trim();
  const existing = await findAuthUserByEmail(normalized);
  if (existing) return existing.id;
  try {
    const [user] = await sql<{ id: string }>`
      WITH created AS (INSERT INTO kdeck.accounts(id) VALUES(gen_random_uuid()) RETURNING id)
      INSERT INTO kdeck.identities(id,email) SELECT id, ${normalized} FROM created RETURNING id`;
    return user.id;
  } catch (error) {
    const concurrent = await findAuthUserByEmail(normalized);
    if (concurrent) return concurrent.id;
    throw error;
  }
}
