import { sql } from './db';
import { getEnv } from './env';

// Egyptian Paymob subscription APIs use a fresh authentication token, separate from checkout.
const base = 'https://accept.paymob.com/api';
async function provider(id: string | null, email: string) {
  if (!id || !/^\d+$/.test(id)) throw new Error('Missing subscription reference');
  const auth = await fetch(base + '/auth/tokens', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: getEnv('PAYMOB_API_KEY') }),
    redirect: 'error', signal: AbortSignal.timeout(5000),
  });
  if (!auth.ok) throw new Error('Billing unavailable');
  const { token } = await auth.json();
  if (!token || typeof token !== 'string') throw new Error('Invalid billing token');
  const request = async (cancel = false) => {
    const result = await fetch(base + '/acceptance/subscriptions/' + id + (cancel ? '/cancel' : ''), {
      method: cancel ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token },
      redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    if (!result.ok) throw new Error('Billing state unknown');
    const data = await result.json();
    if (String(data.id) !== id || typeof data.state !== 'string' ||
        (!cancel && data.client_info?.email?.trim().toLowerCase() !== email)) {
      throw new Error('Subscription mismatch');
    }
    return { state: data.state.toLowerCase() as string, initial: String(data.initial_transaction) };
  };
  return request;
}

const cancelled = (state: string) => ['cancelled','canceled'].includes(state);

export async function cancelPaymobSubscription(id: string | null, email: string) {
  const request = await provider(id, email);
  if (cancelled((await request()).state)) return;
  try {
    if (cancelled((await request(true)).state)) return;
  } catch { /* A timeout or a duplicate POST requires a read-back. */ }
  if (!cancelled((await request()).state)) throw new Error('Cancellation unconfirmed');
}

export async function cancelSubscriptions(userId: string): Promise<boolean> {
  const rows = await sql`SELECT s.id,s.paymob_subscription_id,i.email FROM kdeck.subscriptions s
    JOIN kdeck.identities i ON i.id=s.user_id LEFT JOIN kdeck.subscription_checks c ON c.subscription_id=s.id
    WHERE s.user_id=${userId} AND (s.status<>'cancelled' OR c.cancelled IS NOT TRUE)`;
  let done = true;
  for (const row of rows) {
    try {
      await cancelPaymobSubscription(row.paymob_subscription_id, row.email);
      const saved = await sql`WITH stopped AS (
        UPDATE kdeck.subscriptions SET status='cancelled' WHERE id=${row.id}
        AND paymob_subscription_id=${row.paymob_subscription_id} RETURNING id)
        INSERT INTO kdeck.subscription_checks(subscription_id,cancelled) SELECT id,true FROM stopped
        ON CONFLICT(subscription_id) DO UPDATE SET cancelled=true,checked_at=now() RETURNING subscription_id`;
      if (!saved.length) done = false;
    } catch { done = false; }
  }
  return done;
}

export async function verifySubscription(id: string, email: string, transaction: string) {
  const data = await (await provider(id, email))();
  if (data.initial !== transaction) throw new Error('Unverified subscription link');
  return data.state;
}

// A signed transaction triggers reconciliation. Unsigned event labels cannot change rights.
export async function reconcileSubscription(order: string, suppliedId: string | null, transaction: string) {
  const [row] = await sql`SELECT s.*,i.email FROM kdeck.subscriptions s JOIN kdeck.identities i ON i.id=s.user_id
    WHERE (s.paymob_order_id=${order} OR s.paymob_subscription_id=${suppliedId})
    ORDER BY (s.paymob_order_id=${order}) DESC NULLS LAST LIMIT 1`;
  if (!row || row.status === 'cancelled') return 'ignored';
  const id = row.paymob_subscription_id || suppliedId;
  if (!id || (suppliedId && id !== suppliedId)) throw new Error('Subscription mismatch');
  const state = row.paymob_subscription_id ? (await (await provider(id,row.email))()).state
    : await verifySubscription(id,row.email,transaction);
  const status = cancelled(state) ? 'cancelled' : state === 'active' ? 'active' :
    ['past_due','suspended','unpaid'].includes(state) ? 'past_due' : null;
  if (!status) throw new Error('Unknown provider state');
  const result = await sql`WITH changed AS (
    UPDATE kdeck.subscriptions SET status=${status},paymob_subscription_id=${id}
    WHERE id=${row.id} AND status<>'cancelled' AND (paymob_subscription_id IS NULL OR paymob_subscription_id=${id})
      AND (${status}::text='cancelled' OR EXISTS(SELECT FROM kdeck.identities WHERE id=${row.user_id} AND deleted_at IS NULL))
    RETURNING id)
    INSERT INTO kdeck.subscription_checks(subscription_id,cancelled) SELECT id,${status==='cancelled'} FROM changed
    ON CONFLICT(subscription_id) DO UPDATE SET checked_at=now(),cancelled=excluded.cancelled RETURNING subscription_id`;
  return result.length ? status : 'ignored';
}
