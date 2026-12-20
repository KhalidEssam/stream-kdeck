import { NextRequest, NextResponse } from 'next/server';
import { getPluginBySlug, isPluginInstalled } from '@/lib/integrations/catalog';
import { requireIntegrationApiSession, integrationApiErrorResponse } from '@/lib/integrations/session';
import { getFreshAccessToken } from '@/lib/integrations/oauth/refresh';
import { getProvider } from '@/lib/integrations/oauth/providers';
import { getCloudConnectionStatus } from '@/lib/integrations/oauth/tokens';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ slug: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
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

    let status = await getCloudConnectionStatus(session.userId, plugin.id);
    if (plugin.slug === 'spotify' && status.status === 'connected' && status.expiresAt &&
        Date.parse(status.expiresAt) <= Date.now()) {
      try {
        await getFreshAccessToken({ userId: session.userId, pluginId: plugin.id, provider: getProvider(plugin.slug) });
        status = await getCloudConnectionStatus(session.userId, plugin.id);
      } catch {
        return NextResponse.json({ pluginId: plugin.id, status: 'expired' }, { headers: { 'Cache-Control': 'no-store' } });
      }
    }
    return NextResponse.json({
      pluginId: plugin.id,
      status: status.status,
      displayName: status.displayName,
      metadata: status.metadata,
      scopes: status.scopes,
      expiresAt: status.expiresAt,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    return integrationApiErrorResponse(err);
  }
}
