import { NextRequest } from 'next/server';
import { apiAuthErrorResponse, requireApiStaff } from '@/lib/auth/guards';
import { sql } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireApiStaff();
    const { id } = await params;
    const body = (await request.json()) as { action?: unknown };
    const action = typeof body.action === 'string' ? body.action : '';

    if (action === 'revoke') {
      await sql`UPDATE kdeck.licenses SET status='revoked' WHERE id=${id}`;
      return Response.json({ ok: true });
    }

    if (action === 'reset_credits') {
      await sql`UPDATE kdeck.licenses SET credits_used=0 WHERE id=${id}`;
      return Response.json({ ok: true });
    }

    return Response.json({ error: 'INVALID_ACTION' }, { status: 400 });
  } catch (err) {
    return apiAuthErrorResponse(err);
  }
}
