import { NextRequest } from 'next/server';
import {
  deriveSubscriptionStatus,
  extractPaymobOrderId,
  extractSubscriptionId,
  getPaymobTransaction,
} from '@/lib/paymob-callback';
import { verifyPaymobHmac } from '@/lib/paymob-hmac';
import { sql } from '@/lib/db';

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
  const paymobOrderId = extractPaymobOrderId(transaction);
  if (!paymobSubscriptionId && !paymobOrderId) {
    return Response.json({ error: 'MISSING_SUBSCRIPTION_REFERENCE' }, { status: 400 });
  }

  const status = deriveSubscriptionStatus(payload, transaction);
  const rows = await sql`UPDATE kdeck.subscriptions SET status=${status},
    paymob_subscription_id=coalesce(paymob_subscription_id,${paymobSubscriptionId}),
    credits_remaining=CASE WHEN ${status}::text='active' THEN
      coalesce((SELECT value::int FROM kdeck.platform_config WHERE key='ai_pro_monthly_credits'),500)
      ELSE credits_remaining END,
    credits_reset_at=CASE WHEN ${status}::text='active' THEN date_trunc('month',now())+interval '1 month'
      ELSE credits_reset_at END
    WHERE paymob_subscription_id=${paymobSubscriptionId} OR
      (paymob_order_id=${paymobOrderId} AND (paymob_subscription_id IS NULL OR ${paymobSubscriptionId}::text IS NULL)
        AND NOT EXISTS (SELECT 1 FROM kdeck.subscriptions WHERE paymob_subscription_id=${paymobSubscriptionId}))
    RETURNING id`;
  if (!rows.length) return Response.json({ error: 'UNKNOWN_SUBSCRIPTION' }, { status: 404 });
  return Response.json({ ok: true, status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
