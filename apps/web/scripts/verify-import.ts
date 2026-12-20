import { database, sql } from '../lib/db';
import { deriveLicenseKey } from '../lib/licenses';
import { digest } from '../lib/auth/store';
import { decryptSecret } from '../lib/integrations/oauth/crypto';

// Never log license keys, credentials, encrypted payloads or identifying information.
async function verify() {
  const [summary] = await sql`SELECT count(*) AS identities,count(role) AS staff,
    count(password_hash) AS passwords,(SELECT count(*) FROM kdeck.sessions) AS sessions
    FROM kdeck.identities`;
  const licenses = await sql`SELECT email,plan_id,paymob_order_id,key_hash FROM kdeck.licenses
    JOIN kdeck.identities i ON i.id=user_id WHERE status='active'`;
  const matching = licenses.filter((row) => {
    const license = deriveLicenseKey({
      email: row.email,
      plan: row.plan_id,
      paymobOrderId: row.paymob_order_id,
    });
    return digest(license.toLowerCase()) === row.key_hash;
  });
  const tokens = await sql`SELECT access_token_ciphertext,refresh_token_ciphertext
    FROM kdeck.user_cloud_connection_tokens`;
  const readable = tokens.filter((row) => {
    try {
      return (
        decryptSecret(row.access_token_ciphertext) &&
        (!row.refresh_token_ciphertext || decryptSecret(row.refresh_token_ciphertext))
      );
    } catch {
      return false;
    }
  });
  console.log({
    ...summary,
    licenses: licenses.length,
    matching: matching.length,
    tokens: tokens.length,
    readable: readable.length,
  });
  if (matching.length !== licenses.length || readable.length !== tokens.length) process.exitCode = 1;
}
verify()
  .catch(() => {
    console.error('Import verification failed');
    process.exitCode = 1;
  })
  .finally(() => database().end());
