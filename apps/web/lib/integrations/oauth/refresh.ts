import { playbackGrant } from '../../../../../packages/shared/src/oauth-endpoints';
import { sql } from '../../db';
import { OAuthProviderConfig, getProviderClientId, getProviderClientSecret } from './providers';
import {
  CloudTokenRow,
  OAuthTokenResponse,
  getCloudToken,
  scopesFromTokenResponse,
  setCloudConnectionStatus,
  upsertCloudTokens,
} from './tokens';

const REFRESH_SKEW_MS = 60_000;

export async function getFreshAccessToken(input: {
  userId: string;
  pluginId: string;
  provider: OAuthProviderConfig;
}): Promise<CloudTokenRow> {
  const token = await getCloudToken(input.userId, input.pluginId);
  if (!token || token.provider !== input.provider.slug || !playbackGrant(token.scopes)) {
    throw new Error('Cloud account is not connected');
  }

  if (!needsRefresh(token)) {
    return token;
  }

  if (!token.refreshToken) {
    await setCloudConnectionStatus({ userId: input.userId, pluginId: input.pluginId, status: 'expired' });
    throw new Error('Cloud account needs to be reconnected');
  }

  const claimed = await claimRefreshLock(input.userId, input.pluginId);
  if (!claimed) {
    throw new Error('Cloud token refresh already in progress. Try again in a moment.');
  }

  try {
    const refreshed = await refreshProviderToken(input.provider, token.refreshToken);
    if (!playbackGrant(scopesFromTokenResponse(refreshed, token.scopes))) throw new Error('Invalid playback permissions');
    await upsertCloudTokens({
      refresh: true,
      userId: input.userId,
      pluginId: input.pluginId,
      provider: input.provider.slug,
      tokenResponse: {
        ...refreshed,
        refresh_token: refreshed.refresh_token ?? token.refreshToken,
      },
      fallbackScopes: token.scopes,
      providerAccountId: token.providerAccountId,
      providerAccountName: token.providerAccountName,
    });

    const fresh = await getCloudToken(input.userId, input.pluginId);
    if (!fresh) throw new Error('Token refresh did not persist');
    await setCloudConnectionStatus({ userId: input.userId, pluginId: input.pluginId, status: 'connected' });
    return fresh;
  } catch (err) {
    await setCloudConnectionStatus({ userId: input.userId, pluginId: input.pluginId, status: 'expired' });
    throw err;
  }
}

async function refreshProviderToken(config: OAuthProviderConfig, refreshToken: string): Promise<OAuthTokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: getProviderClientId(config),
  });

  if (config.clientSecretEnv) {
    body.set('client_secret', getProviderClientSecret(config));
  }

  const response = await fetch(config.tokenUrl, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  const json = (await response.json().catch(() => ({}))) as OAuthTokenResponse & { error?: string; error_description?: string };
  if (!response.ok || !json.access_token) {
    throw new Error(json.error_description ?? json.error ?? `Provider token refresh failed (${response.status})`);
  }

  return json;
}

function needsRefresh(token: CloudTokenRow): boolean {
  if (!token.expiresAt) return false;
  return token.expiresAt.getTime() - Date.now() <= REFRESH_SKEW_MS;
}

async function claimRefreshLock(userId: string, pluginId: string): Promise<boolean> {
  const [row] = await sql`SELECT kdeck.claim_token_refresh_lock(${userId},${pluginId},30) AS acquired`;
  return row.acquired === true;
}
