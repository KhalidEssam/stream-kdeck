import { extractSubscriptionId, getPaymobTransaction, isSuccessfulPaymobTransaction } from './paymob-callback';
import { provisionPaidOrder } from './licenses';
import { isPlanId } from './plans';
import { sql } from './db';
import { digest } from './auth/store';
import { verifySubscription } from './paymob-subscriptions';

export async function processPaymobTransactionPayload(payload: unknown) {
  const transaction = getPaymobTransaction(payload);
  if (!transaction) throw new Error('INVALID_TRANSACTION');
  if (!isSuccessfulPaymobTransaction(transaction)) return { status: 'ignored_unsuccessful_transaction' };
  const order = transaction.order as { id?: unknown };
  const paymobOrderId = String(order?.id ?? '');
  if (!paymobOrderId || ('order.id' in transaction && String(transaction['order.id']) !== paymobOrderId))
    throw new Error('INVALID_TRANSACTION');
  // Only a server-created intention can select a buyer. Callback email and plan are not authoritative.
  const [binding] = await sql`SELECT o.*,i.email FROM kdeck.checkout_orders o
    JOIN kdeck.identities i ON i.id=o.user_id AND i.deleted_at IS NULL
    WHERE o.order_id=${paymobOrderId} AND o.expires_at>now()
      AND NOT EXISTS(SELECT FROM kdeck.billing_receipts WHERE reference_hash=${digest(paymobOrderId)})`;
  if (!binding) {
    // A late charge needs review even when the original account no longer exists.
    await sql`INSERT INTO kdeck.billing_receipts(reference_hash,unmatched_at,expires_at)
      VALUES(${digest(paymobOrderId)},now(),now()+interval '90 days')
      ON CONFLICT (reference_hash) DO UPDATE SET unmatched_at=now()
      WHERE billing_receipts.unmatched_at IS NULL`;
    return { status: 'ignored_unbound_order' };
  }
  if (!isPlanId(binding.plan) || Number(transaction.amount_cents)!==binding.amount_cents ||
      transaction.currency!==binding.currency) throw new Error('INVALID_TRANSACTION');
  const subscription = extractSubscriptionId(payload, transaction);
  if (subscription) await verifySubscription(subscription,binding.email,String(transaction.id));
  const result = await provisionPaidOrder({
    userId: binding.user_id, email: binding.email, plan: binding.plan, paymobOrderId,
    paymobTransactionId: String(transaction.id), paymobSubscriptionId: subscription,
  });
  return { status: result.status, paymobOrderId };
}
