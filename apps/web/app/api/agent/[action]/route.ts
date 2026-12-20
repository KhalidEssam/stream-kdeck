import { remoteAccess } from '@/lib/remote-access';
import { sql } from '@/lib/db';
import { bearer, failure } from '@/lib/auth/handlers';
import { digest, readSession, revoke } from '@/lib/auth/store';
import { activate, deviceAction } from '@/lib/agent';
import { generate } from '@/lib/ai';
import { playbackActions } from '../../../../../../packages/shared/src/oauth-endpoints';
import { releaseFeatures } from '../../../../../../packages/shared/src/release-policy';

type Context = { params: Promise<{ action: string }> };
export async function GET(_request: Request, { params }: Context) {
  const { action } = await params;
  if (action === 'packs')
    return Response.json(
      await sql`
    SELECT p.*, tools.pack_tools FROM kdeck.packs p
    CROSS JOIN LATERAL (SELECT jsonb_agg(t ORDER BY t."order") AS pack_tools FROM kdeck.pack_tools t
      WHERE t.pack_id=p.id AND (${releaseFeatures.ai} OR t.kind='command')) tools
    WHERE tools.pack_tools IS NOT NULL ORDER BY p."order"`,
    );
  if (action === 'plugins')
    return Response.json(
      await sql`
    SELECT p.*, (SELECT jsonb_agg(t ORDER BY t.sort_order) FROM kdeck.integration_tools t
      WHERE t.plugin_id=p.id AND t.status='published'
        AND ((p.connector_type IS DISTINCT FROM 'oauth2' AND t.execution_mode<>'cloud')
          OR (p.slug='spotify' AND t.action_id=ANY(${playbackActions}::text[])))) AS integration_tools
    FROM kdeck.integration_plugins p WHERE p.status='published'
      AND (p.connector_type IS DISTINCT FROM 'oauth2' OR p.slug='spotify')
      AND (${releaseFeatures.obs} OR (p.slug<>'obs' AND p.connector_type IS DISTINCT FROM 'local-websocket'))
    ORDER BY p.sort_order`,
    );
  return failure('NOT_FOUND', 404);
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { action } = await params;
    if ((!releaseFeatures.ai && action === 'ai') ||
        (!releaseFeatures.obs && (action === 'connect' || action === 'connection'))) {
      return failure('FEATURE_UNAVAILABLE', 403);
    }
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return failure('INVALID_BODY');
    if (action === 'activate')
      return await activate(body, request.headers.get('cf-connecting-ip') ?? request.headers.get('x-vercel-forwarded-for') ?? 'local');
    const token = bearer(request);
    const user = await readSession(token);
    if (!user && action === 'session' && token) {
      const [notice] = await sql`SELECT 1 FROM kdeck.device_erasure WHERE digest=${digest(token)} AND expires_at>now()`;
      if (notice) return failure('ACCOUNT_DELETED', 410);
    }
    if (user?.scope !== 'device' || !user.licensed) return failure('UNAUTHORIZED', 401);
    if (action === 'remote-ticket' || action === 'remote-ice') {
      return await remoteAccess(user, 'agent', body, action === 'remote-ice');
    }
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
