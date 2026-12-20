import { apiAuthErrorResponse, requireApiStaff } from '@/lib/auth/guards';
import { sql } from '@/lib/db';
import { issueChallenge } from '@/lib/auth/store';
import { getSiteUrl } from '@/lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireApiStaff();
    const { id } = await params;
    const [user] =
      await sql`SELECT id FROM kdeck.identities WHERE id=${id} AND role IS NULL AND deleted_at IS NULL`;
    if (!user) return Response.json({ error: 'FORBIDDEN' }, { status: 403 });
    const token = await issueChallenge(id, 'support');
    return Response.json({ actionLink: getSiteUrl() + '/login/confirm#purpose=support&token=' + token });
  } catch (err) {
    return apiAuthErrorResponse(err);
  }
}
