import { requireApiSession, apiAuthErrorResponse } from '@/lib/auth/guards';
import { sameOrigin } from '@/lib/deletion-request';
import { allowAttempt } from '@/lib/auth/store';
import { cancelTransfer, reasons, requestTransfer } from '@/lib/license-transfer';
import { isId } from '@/lib/id';

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: 'FORBIDDEN' }, { status: 403 });
  try {
    const { user } = await requireApiSession();
    if (!['account','google'].includes(user.scope)) return Response.json({ error: 'FORBIDDEN' }, { status: 403 });
    const body = await request.json().catch(() => null);
    if (!isId(body?.licenseId) || !(body.action === 'cancel' && isId(body.requestId) ||
      body.action === 'request' && typeof body.reason === 'string' && Object.hasOwn(reasons, body.reason))) {
      return Response.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }
    if (body.action === 'request' && !await allowAttempt('transfer:' + user.sub, 5)) {
      return Response.json({ error: 'RATE_LIMITED' }, { status: 429 });
    }
    const ok = body.action === 'cancel'
      ? await cancelTransfer(user, body.licenseId, body.requestId)
      : await requestTransfer(user, body.licenseId, body.reason);
    return Response.json({ ok }, { status: ok ? 200 : 409 });
  } catch (err) { return apiAuthErrorResponse(err); }
}
