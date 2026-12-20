import { sql } from './db';
import { getEnv } from './env';
import { cancelSubscriptions } from './paymob-subscriptions';
import { deleteCloudToken, getCloudToken } from './integrations/oauth/tokens';
import { revokeGrant } from './integrations/oauth/revoke';

// Claim one account per invocation. Work outside the transaction, then finalize under a fresh lease check.
export async function processDeletion() {
  const [job] = await sql`WITH due AS (
    SELECT receipt FROM kdeck.deletions WHERE completed_at IS NULL AND next_attempt<=now()
    ORDER BY next_attempt FOR UPDATE SKIP LOCKED LIMIT 1)
    UPDATE kdeck.deletions d SET attempts=attempts+1,lease=gen_random_uuid(),next_attempt=now()+interval '10 minutes'
    FROM due WHERE d.receipt=due.receipt RETURNING d.receipt,d.user_id,d.lease`;
  if (!job) return 'idle';
  let stage = 'billing';
  try {
    const paid = await cancelSubscriptions(job.user_id);
    stage = 'connections';
    const rows = await sql`SELECT plugin_id FROM kdeck.user_cloud_connection_tokens WHERE user_id=${job.user_id}`;
    let pending = false;
    for (const row of rows) {
      try {
        const token = await getCloudToken(job.user_id,row.plugin_id);
        if (!token) continue;
        if (!await revokeGrant(token)) {
          await sql`UPDATE kdeck.deletions SET manual_disconnect=true WHERE receipt=${job.receipt}`;
        }
        await deleteCloudToken(job.user_id,row.plugin_id);
      } catch { pending = true; }
    }
    if (!paid || pending) {
      stage = !paid ? 'billing' : 'connections';
      throw new Error('External work pending');
    }
    stage = 'cleanup';
    const [row] = await sql`SELECT kdeck.finish_deletion(${job.receipt},${job.lease}) AS done`;
    if (!row.done) throw new Error('Cleanup incomplete');
    return 'complete';
  } catch {
    await sql`UPDATE kdeck.deletions SET issue=${stage},lease=NULL,
      next_attempt=now()+least(360,5*power(2,least(attempts,7)))*interval '1 minute'
      WHERE receipt=${job.receipt} AND lease=${job.lease} AND completed_at IS NULL`;
    return stage;
  }
}

// Record delivery only after provider acceptance. The support inbox never gets a customer identifier.
async function alertSupport() {
  const [review] = await sql`SELECT now() AS cutoff,
    (SELECT count(*)::int FROM kdeck.deletions WHERE completed_at IS NULL AND alerted_at IS NULL
      AND (attempts>=3 OR requested_at<now()-interval '24 hours')) AS delayed,
    (SELECT count(*)::int FROM kdeck.billing_receipts WHERE unmatched_at IS NOT NULL AND alerted_at IS NULL) AS unmatched`;
  if (!review.delayed && !review.unmatched) return;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Bearer ' + getEnv('RESEND_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: getEnv('EMAIL_FROM'), to: 'support@kdeck.rwaq.app', subject: 'KDeck account and billing review required',
      text: `Review the restricted deletion queue and Paymob reconciliation records. ${review.delayed} delayed requests and ${review.unmatched} unmatched orders need attention. Check for continued charges before closing a case.`,
    }),
  });
  if (!response.ok) throw new Error('Support notification pending');
  await sql`UPDATE kdeck.deletions SET alerted_at=now() WHERE completed_at IS NULL AND alerted_at IS NULL
    AND requested_at<=${review.cutoff} AND (attempts>=3 OR requested_at<${review.cutoff}::timestamptz-interval '24 hours')`;
  await sql`UPDATE kdeck.billing_receipts SET alerted_at=now() WHERE unmatched_at<=${review.cutoff} AND alerted_at IS NULL`;
}

export async function deletionMaintenance() {
  await Promise.all([
    sql`DELETE FROM kdeck.device_erasure WHERE expires_at<=now()`,
    sql`DELETE FROM kdeck.deletion_codes WHERE expires_at<=now()`,
    sql`UPDATE kdeck.deletions SET proof=NULL,proof_until=NULL WHERE proof_until<=now()`,
    sql`DELETE FROM kdeck.deletions WHERE completed_at<=now()-interval '90 days'`,
    sql`DELETE FROM kdeck.billing_receipts WHERE expires_at<=now()`,
    sql`DELETE FROM kdeck.checkout_orders WHERE expires_at<=now()`,
  ]);
  const outcome = await processDeletion();
  await alertSupport();
  const [monitor] = await sql<{ pending: number; overdue: number }>`SELECT count(*)::int AS pending,
    count(*) FILTER (WHERE attempts>=3 OR requested_at<now()-interval '24 hours')::int AS overdue
    FROM kdeck.deletions WHERE completed_at IS NULL`;
  if (monitor.overdue) console.error('[deletion] Support review required', monitor.overdue);
  return { outcome, ...monitor };
}
