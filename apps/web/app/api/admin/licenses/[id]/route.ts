import { apiAuthErrorResponse, requireApiStaff } from '@/lib/auth/guards';
import { sql } from '@/lib/db';
import { isId } from '@/lib/id';
import { sameOrigin } from '@/lib/deletion-request';
import { reviewTransfer } from '@/lib/license-transfer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return Response.json({ error: 'FORBIDDEN' }, { status: 403 });
  try {
    const { user } = await requireApiStaff();
    const { id } = await params;
    const body = await request.json().catch(() => null);
    const action = body?.action;
    if (!isId(id)) return Response.json({ error: 'INVALID_ID' }, { status: 400 });

    let ok: boolean;
    if ((action === 'approve' || action === 'decline') && isId(body.requestId)) {
      ok = await reviewTransfer(user, id, body.requestId, action);
    } else if (action === 'revoke') {
      const rows = await sql`WITH revoked AS (
        UPDATE kdeck.licenses SET status='revoked' WHERE id=${id} AND status<>'revoked' RETURNING id
      ), closed AS (
        UPDATE kdeck.license_transfers SET status='declined',resolved_at=now(),reviewed_by=${user.sub}
        WHERE license_id IN (SELECT id FROM revoked) AND status='pending'
      ) SELECT id FROM revoked`;
      ok = rows.length === 1;
    } else if (action === 'reset_credits') {
      const rows = await sql`UPDATE kdeck.licenses SET credits_used=0 WHERE id=${id} AND status<>'revoked' RETURNING id`;
      ok = rows.length === 1;
    } else {
      return Response.json({ error: 'INVALID_ACTION' }, { status: 400 });
    }
    return Response.json({ ok }, { status: ok ? 200 : 409 });
  } catch (err) { return apiAuthErrorResponse(err); }
}
