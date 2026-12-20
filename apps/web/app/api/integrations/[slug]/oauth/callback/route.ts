import { NextRequest, NextResponse } from 'next/server';
import { playbackGrant } from '../../../../../../../../packages/shared/src/oauth-endpoints';
import { ACCESS_TOKEN_COOKIE } from '@/lib/auth/cookies';
import { readSession } from '@/lib/auth/store';
import { getSiteUrl } from '@/lib/env';
import { getPluginBySlug } from '@/lib/integrations/catalog';
import { decryptSecret } from '@/lib/integrations/oauth/crypto';
import { activeDeviceGrant, consumeOAuthState } from '@/lib/integrations/oauth/state';
import {
  OAuthProviderConfig,
  getProvider,
  getProviderClientId,
  getProviderClientSecret,
} from '@/lib/integrations/oauth/providers';
import {
  OAuthTokenResponse,
  getCloudToken,
  scopesFromTokenResponse,
  setCloudConnectionStatus,
  upsertCloudTokens,
} from '@/lib/integrations/oauth/tokens';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ slug: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const siteUrl = getSiteUrl();

  try {
    const { slug } = await context.params;
    const params = request.nextUrl.searchParams;
    const values = params.getAll('state');
    if (values.length !== 1 || !/^[a-f0-9]{64}$/.test(values[0])) return finish(siteUrl, false);
    const state = await consumeOAuthState(values[0]);
    const [code, extra] = params.getAll('code');
    if (params.has('error') || !code || extra !== undefined || slug !== 'spotify' ||
        state.provider !== slug || state.returnUrl !== '/integration-result' ||
        state.redirectUri !== siteUrl + '/api/integrations/spotify/oauth/callback' ||
        !state.codeVerifierCiphertext || !playbackGrant(state.requestedScopes)) return finish(siteUrl, false);

    const cookie = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
    if (cookie && (await readSession(cookie))?.sub !== state.userId) return finish(siteUrl, false);
    const plugin = await getPluginBySlug(slug);
    if (plugin?.id !== state.pluginId || plugin.status !== 'published' ||
        plugin.connectorType !== 'oauth2' || !(await activeDeviceGrant(state))) return finish(siteUrl, false);

    const provider = getProvider(slug);
    const tokenResponse = await exchangeCodeForToken({
      provider,
      code,
      redirectUri: state.redirectUri,
      codeVerifierCiphertext: state.codeVerifierCiphertext,
    });
    if (!playbackGrant(scopesFromTokenResponse(tokenResponse, state.requestedScopes))) return finish(siteUrl, false);
    const account = await readProviderAccount(provider, tokenResponse.access_token);
    const existing = await getCloudToken(state.userId, state.pluginId);
    if (!account.id || (existing && existing.providerAccountId !== account.id) ||
        !(await activeDeviceGrant(state))) return finish(siteUrl, false);

    await upsertCloudTokens({
      grantId: state.id,
      userId: state.userId,
      pluginId: state.pluginId,
      provider: provider.slug,
      tokenResponse,
      fallbackScopes: state.requestedScopes,
      providerAccountId: account.id,
      providerAccountName: account.name,
    });

    await setCloudConnectionStatus({
      userId: state.userId,
      pluginId: state.pluginId,
      status: 'connected',
      displayName: account.name,
      metadata: {
        provider: provider.slug,
        providerAccountId: account.id,
        providerAccountName: account.name,
        scopes: state.requestedScopes,
      },
    });

    return finish(siteUrl, true);
  } catch (err) {
    console.error('[web] OAuth callback failed');
    return finish(siteUrl, false);
  }
}

async function exchangeCodeForToken(input: {
  provider: OAuthProviderConfig;
  code: string;
  redirectUri: string;
  codeVerifierCiphertext?: string;
}): Promise<OAuthTokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: input.code,
    redirect_uri: input.redirectUri,
    client_id: getProviderClientId(input.provider),
  });

  if (input.provider.clientSecretEnv) {
    body.set('client_secret', getProviderClientSecret(input.provider));
  }

  if (input.codeVerifierCiphertext) {
    body.set('code_verifier', decryptSecret(input.codeVerifierCiphertext));
  }

  const response = await fetch(input.provider.tokenUrl, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  const json = (await response.json().catch(() => ({}))) as OAuthTokenResponse & { error?: string; error_description?: string };
  if (!response.ok || !json.access_token) {
    throw new Error(json.error_description ?? json.error ?? `Provider token exchange failed (${response.status})`);
  }

  return json;
}

async function readProviderAccount(
  provider: OAuthProviderConfig,
  accessToken: unknown,
): Promise<{ id?: string; name?: string }> {
  if (!provider.profileRequest || typeof accessToken !== 'string') return {};

  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: `Bearer ${accessToken}`,
  };

  const response = await fetch(provider.profileRequest.url, {
    method: provider.profileRequest.method, headers, redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) return {};
  const profile = await response.json();
  return {
    id: typeof profile?.account_id === 'string' ? profile.account_id : undefined,
    name: typeof profile?.display_name === 'string' ? profile.display_name : undefined,
  };
}

function finish(siteUrl: string, completed: boolean): NextResponse {
  const target = new URL('/integration-result', siteUrl);
  if (!completed) target.searchParams.set('incomplete', '1');
  return NextResponse.redirect(target, { headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
