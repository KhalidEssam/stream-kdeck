import { apiAuthErrorResponse, requireApiSession } from '@/lib/auth/guards';
import { allowAttempt } from '@/lib/auth/store';
import { sameOrigin } from '@/lib/deletion-request';
import { cancelSubscriptions } from '@/lib/paymob-subscriptions';

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: 'FORBIDDEN' }, { status: 403 });
  try {
    const { user } = await requireApiSession();
    if (!['account','google'].includes(user.scope)) return Response.json({ error: 'FORBIDDEN' }, { status: 403 });
    if (!await allowAttempt('cancel:' + user.sub, 5)) return Response.json({ error: 'RATE_LIMITED' }, { status: 429 });
    if (!await cancelSubscriptions(user.sub)) {
      return Response.json({ error: 'BILLING_PENDING', message: 'Cancellation is unconfirmed. Charges may continue. Retry or contact support@kdeck.rwaq.app.' }, { status: 503 });
    }
    return Response.json({ ok: true });
  } catch (err) { return apiAuthErrorResponse(err); }
}
