import { sql } from '@/lib/db';
import { bearer, failure } from '@/lib/auth/handlers';
import { readSession, revoke } from '@/lib/auth/store';
import { activate, deviceAction } from '@/lib/agent';
import { generate } from '@/lib/ai';

type Context = { params: Promise<{ action: string }> };
export async function GET(_request: Request, { params }: Context) {
  const { action } = await params;
  if (action === 'packs')
    return Response.json(
      await sql`
    SELECT p.*, (SELECT jsonb_agg(t ORDER BY t."order") FROM kdeck.pack_tools t WHERE t.pack_id=p.id) AS pack_tools
    FROM kdeck.packs p ORDER BY p."order"`,
    );
  if (action === 'plugins')
    return Response.json(
      await sql`
    SELECT p.*, (SELECT jsonb_agg(t ORDER BY t.sort_order) FROM kdeck.integration_tools t
      WHERE t.plugin_id=p.id AND t.status='published') AS integration_tools
    FROM kdeck.integration_plugins p WHERE p.status='published' ORDER BY p.sort_order`,
    );
  return failure('NOT_FOUND', 404);
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { action } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return failure('INVALID_BODY');
    if (action === 'activate')
      return await activate(body, request.headers.get('cf-connecting-ip') ?? request.headers.get('x-vercel-forwarded-for') ?? 'local');
    const token = bearer(request);
    const user = await readSession(token);
    if (user?.scope !== 'device' || !user.licensed) return failure('UNAUTHORIZED', 401);
    if (action === 'logout') {
      await revoke(token);
      return Response.json({ ok: true });
    }
    if (action === 'ai') return await generate(user, token, body);
    return await deviceAction(action, user, body);
  } catch {
    return failure('AGENT_UNAVAILABLE', 503);
  }
}
