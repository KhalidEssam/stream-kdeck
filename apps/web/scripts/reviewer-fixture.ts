import { hash, truncates } from 'bcryptjs';
import { Client } from 'pg';
import { digest } from '../lib/auth/store';

export const reviewerEmail = 'reviewer@example.invalid';

// Use normal password login and license activation in a disposable review database.
// Refuse to overwrite an account or seed a hosted database.
export async function seedReviewer(databaseUrl: string, password: string, license: string) {
  const url = new URL(databaseUrl);
  if (!['localhost','127.0.0.1'].includes(url.hostname) || !/^\/kdeck_review_[a-z0-9_]+$/.test(url.pathname) ||
      !['postgresql:', 'postgres:'].includes(url.protocol) || url.search || url.hash) {
    throw new Error('Expected an isolated loopback review database');
  }
  if (password.length < 16 || truncates(password) || !/^CS-(?:[A-F0-9]{4}-){4}[A-F0-9]{4}$/.test(license)) {
    throw new Error('Use a strong unique password and a dedicated review license key');
  }
  const client = new Client({ connectionString: url.href });
  await client.connect();
  try {
    const result = await client.query(`
      WITH account AS (
        INSERT INTO kdeck.accounts(id) SELECT gen_random_uuid()
        WHERE NOT EXISTS (SELECT FROM kdeck.accounts) RETURNING id
      ), customer AS (
        INSERT INTO kdeck.identities(id,email,password_hash) SELECT id,$1,$2 FROM account RETURNING id
      )
      INSERT INTO kdeck.licenses(user_id,key_hash,monthly_ai_credits)
        SELECT id,$3,0 FROM customer RETURNING user_id`,
      [reviewerEmail, await hash(password, 12), digest(license.toLowerCase())]);
    if (result.rowCount !== 1) throw new Error('Expected a clean review snapshot');
    return result.rows[0].user_id as string;
  } finally {
    await client.end();
  }
}
