import { playbackGrant } from '../../../../../packages/shared/src/oauth-endpoints';
import { sql } from '../../db';
import { decryptSecret, encryptSecret } from './crypto';

export interface OAuthTokenResponse {
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  refresh_expires_in?: number;
  scope?: string;
  scopes?: string[];
  [key: string]: unknown;
}

export interface CloudTokenRow {
  userId: string;
  pluginId: string;
  provider: string;
  providerAccountId?: string;
  providerAccountName?: string;
  tokenType?: string;
  scopes: string[];
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
}

interface RawTokenRow {
  user_id: string;
  plugin_id: string;
  provider: string;
  provider_account_id: string | null;
  provider_account_name: string | null;
  token_type: string | null;
  scopes: string[] | null;
  access_token_ciphertext: string;
  refresh_token_ciphertext: string | null;
  expires_at: string | null;
}

export async function upsertCloudTokens(input: {
  userId: string;
  pluginId: string;
  provider: string;
  tokenResponse: OAuthTokenResponse;
  fallbackScopes: string[];
  refresh?: boolean;
  grantId?: string;
  providerAccountId?: string;
  providerAccountName?: string;
}): Promise<void> {
  const accessToken = stringValue(input.tokenResponse.access_token);
  if (!accessToken) throw new Error('Provider token response did not include an access token');

  const refreshToken = stringValue(input.tokenResponse.refresh_token);
  const expiresIn = numberValue(input.tokenResponse.expires_in);
  const refreshExpiresIn = numberValue(input.tokenResponse.refresh_expires_in);
  const scopes = scopesFromTokenResponse(input.tokenResponse, input.fallbackScopes);
  const now = Date.now();

  const [saved] = await sql`INSERT INTO kdeck.user_cloud_connection_tokens AS tokens
    (user_id, plugin_id, provider, provider_account_id, provider_account_name, token_type, scopes,
     access_token_ciphertext, refresh_token_ciphertext, expires_at, refresh_token_expires_at, last_refreshed_at)
    SELECT ${input.userId},${input.pluginId},${input.provider},${input.providerAccountId},${input.providerAccountName},
      ${stringValue(input.tokenResponse.token_type) ?? 'Bearer'},${scopes},${encryptSecret(accessToken)},
      ${refreshToken ? encryptSecret(refreshToken) : null},${expiresIn ? new Date(now + expiresIn * 1000) : null},
      ${refreshExpiresIn ? new Date(now + refreshExpiresIn * 1000) : null},now()
    WHERE (NOT ${input.refresh === true} OR EXISTS (
      SELECT 1 FROM kdeck.user_cloud_connection_tokens WHERE user_id=${input.userId} AND plugin_id=${input.pluginId}
        AND refresh_lock_until > now() FOR UPDATE))
      AND (${input.grantId}::uuid IS NULL OR EXISTS (
        SELECT 1 FROM kdeck.integration_oauth_states WHERE id=${input.grantId}
          AND user_id=${input.userId} AND plugin_id=${input.pluginId} AND consumed_at IS NOT NULL FOR UPDATE))
    ON CONFLICT (user_id,plugin_id) DO UPDATE SET
      provider = excluded.provider, provider_account_id = excluded.provider_account_id,
      provider_account_name = excluded.provider_account_name, token_type = excluded.token_type,
      scopes = excluded.scopes, access_token_ciphertext = excluded.access_token_ciphertext,
      refresh_token_ciphertext = excluded.refresh_token_ciphertext, expires_at = excluded.expires_at,
      refresh_token_expires_at = excluded.refresh_token_expires_at, refresh_lock_until = null,
      last_refreshed_at = now(), updated_at = now()
    WHERE ${input.grantId}::uuid IS NULL OR tokens.provider_account_id=excluded.provider_account_id
    RETURNING user_id`;
  if (!saved) throw new Error('Grant changed during authorization');
}

export async function getCloudToken(userId: string, pluginId: string): Promise<CloudTokenRow | null> {
  const [data] = await sql<RawTokenRow>`SELECT * FROM kdeck.user_cloud_connection_tokens
    WHERE user_id = ${userId} AND plugin_id = ${pluginId}`;
  if (!data) return null;
  return mapTokenRow(data as RawTokenRow);
}

export async function deleteCloudToken(userId: string, pluginId: string): Promise<void> {
  await sql`DELETE FROM kdeck.user_cloud_connection_tokens WHERE user_id = ${userId} AND plugin_id = ${pluginId}`;
}

export async function setCloudConnectionStatus(input: {
  userId: string;
  pluginId: string;
  status: 'not_configured' | 'connected' | 'error' | 'expired';
  displayName?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await sql`INSERT INTO kdeck.user_cloud_connections (user_id,plugin_id,status,display_name,metadata)
    VALUES (${input.userId},${input.pluginId},${input.status},${input.displayName},${input.metadata ?? {}})
    ON CONFLICT (user_id,plugin_id) DO UPDATE SET status=excluded.status,display_name=excluded.display_name,
      metadata=excluded.metadata,updated_at=now()`;
}

export async function getCloudConnectionStatus(userId: string, pluginId: string): Promise<{
  status: 'not_configured' | 'connected' | 'error' | 'expired';
  displayName?: string;
  metadata: Record<string, unknown>;
  scopes: string[];
  expiresAt?: string;
}> {
  const [[connection], token] = await Promise.all([
    sql`SELECT status, display_name, metadata FROM kdeck.user_cloud_connections
      WHERE user_id = ${userId} AND plugin_id = ${pluginId}`,
    getCloudToken(userId, pluginId),
  ]);

  const row = connection as { status?: string; display_name?: string | null; metadata?: Record<string, unknown> | null } | null;
  return {
    status: row?.status === 'connected' && (!token || !playbackGrant(token.scopes) ||
      (token.expiresAt && token.expiresAt.getTime() <= Date.now() && !token.refreshToken))
      ? 'expired' : isConnectionStatus(row?.status) ? row.status : 'not_configured',
    displayName: row?.display_name ?? token?.providerAccountName,
    metadata: row?.metadata ?? {},
    scopes: token?.scopes ?? [],
    expiresAt: token?.expiresAt?.toISOString(),
  };
}

function mapTokenRow(raw: RawTokenRow): CloudTokenRow {
  return {
    userId: raw.user_id,
    pluginId: raw.plugin_id,
    provider: raw.provider,
    providerAccountId: raw.provider_account_id ?? undefined,
    providerAccountName: raw.provider_account_name ?? undefined,
    tokenType: raw.token_type ?? undefined,
    scopes: raw.scopes ?? [],
    accessToken: decryptSecret(raw.access_token_ciphertext),
    refreshToken: raw.refresh_token_ciphertext ? decryptSecret(raw.refresh_token_ciphertext) : undefined,
    expiresAt: raw.expires_at ? new Date(raw.expires_at) : undefined,
  };
}

export function scopesFromTokenResponse(response: OAuthTokenResponse, fallback: string[]): string[] {
  if (Array.isArray(response.scopes)) return response.scopes.filter((scope): scope is string => typeof scope === 'string');
  if (typeof response.scope === 'string') return response.scope.split(/[,\s]+/).filter(Boolean);
  return fallback;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function isConnectionStatus(value: unknown): value is 'not_configured' | 'connected' | 'error' | 'expired' {
  return value === 'not_configured' || value === 'connected' || value === 'error' || value === 'expired';
}
