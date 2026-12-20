import { NextRequest, NextResponse } from 'next/server';
import { getPluginBySlug, isPluginInstalled } from '@/lib/integrations/catalog';
import { requireIntegrationApiSession, integrationApiErrorResponse } from '@/lib/integrations/session';
import { revokeGrant } from '@/lib/integrations/oauth/revoke';
import {
  deleteCloudToken,
  getCloudToken,
  setCloudConnectionStatus,
} from '@/lib/integrations/oauth/tokens';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ slug: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { slug } = await context.params;
    const session = await requireIntegrationApiSession(request);
    const plugin = await getPluginBySlug(slug);

    if (!plugin) {
      return NextResponse.json({ error: 'PLUGIN_NOT_FOUND' }, { status: 404 });
    }
    if (!(await isPluginInstalled(session.userId, plugin.id))) {
      return NextResponse.json({ error: 'PLUGIN_NOT_INSTALLED' }, { status: 409 });
    }

    const token = await getCloudToken(session.userId, plugin.id);
    if (token) {
      await revokeGrant(token);
    }

    await deleteCloudToken(session.userId, plugin.id);
    await setCloudConnectionStatus({
      userId: session.userId,
      pluginId: plugin.id,
      status: 'not_configured',
      displayName: null,
      metadata: {},
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return integrationApiErrorResponse(err);
  }
}
