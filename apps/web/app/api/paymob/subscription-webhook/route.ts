import { NextRequest } from 'next/server';
import {
  extractSubscriptionId,
  getPaymobTransaction,
} from '@/lib/paymob-callback';
import { verifyPaymobHmac } from '@/lib/paymob-hmac';
import { reconcileSubscription } from '@/lib/paymob-subscriptions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: 'INVALID_BODY' }, { status: 400 });
  }

  const receivedHmac =
    request.nextUrl.searchParams.get('hmac') ??
    (isRecord(payload) && typeof payload.hmac === 'string' ? payload.hmac : null);
  if (!verifyPaymobHmac(payload, receivedHmac)) {
    return Response.json({ error: 'INVALID_HMAC' }, { status: 401 });
  }

  const transaction = getPaymobTransaction(payload);
  if (!transaction) {
    return Response.json({ error: 'INVALID_TRANSACTION' }, { status: 400 });
  }

  const paymobSubscriptionId = extractSubscriptionId(payload, transaction);
  const order = isRecord(transaction.order) ? String(transaction.order.id ?? '') : '';
  if (!order || !transaction.id || ('order.id' in transaction && String(transaction['order.id']) !== order)) {
    return Response.json({ error: 'INVALID_TRANSACTION' }, { status: 400 });
  }
  try {
    const status = await reconcileSubscription(order, paymobSubscriptionId, String(transaction.id));
    return Response.json({ ok: true, status });
  } catch {
    return Response.json({ error: 'RECONCILIATION_PENDING' }, { status: 503 });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
