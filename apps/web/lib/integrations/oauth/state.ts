import { sql } from '../../db';
import { encryptSecret, generateRawState, hashOAuthState } from './crypto';

const DEFAULT_STATE_TTL_MS = 10 * 60 * 1000;

export interface CreatedOAuthState {
  rawState: string;
  expiresAt: Date;
}

export interface ConsumedOAuthState {
  id: string;
  userId: string;
  pluginId: string;
  provider: string;
  requestedScopes: string[];
  codeVerifierCiphertext?: string;
  redirectUri: string;
  returnUrl?: string;
  deviceId?: string;
}

interface RawOAuthState {
  id: string;
  user_id: string;
  plugin_id: string;
  provider: string;
  requested_scopes: string[] | null;
  code_verifier_ciphertext: string | null;
  redirect_uri: string;
  return_url: string | null;
  device_id: string | null;
}

export async function createOAuthState(input: {
  userId: string;
  pluginId: string;
  provider: string;
  requestedScopes: string[];
  redirectUri: string;
  returnUrl?: string;
  deviceId?: string;
  codeVerifier?: string;
  ttlMs?: number;
}): Promise<CreatedOAuthState> {
  const rawState = generateRawState();
  const expiresAt = new Date(Date.now() + (input.ttlMs ?? DEFAULT_STATE_TTL_MS));

  await sql`INSERT INTO kdeck.integration_oauth_states (state_hash,user_id,plugin_id,provider,
    requested_scopes,code_verifier_ciphertext,redirect_uri,return_url,device_id,expires_at)
    VALUES (${hashOAuthState(rawState)},${input.userId},${input.pluginId},${input.provider},
      ${input.requestedScopes},${input.codeVerifier ? encryptSecret(input.codeVerifier) : null},
      ${input.redirectUri},${input.returnUrl},${input.deviceId},${expiresAt})`;
  return { rawState, expiresAt };
}

export async function consumeOAuthState(rawState: string): Promise<ConsumedOAuthState> {
  const [row] = await sql<RawOAuthState>`SELECT * FROM kdeck.consume_integration_oauth_state(${hashOAuthState(rawState)})`;
  return mapOAuthState(row);
}

// The OAuth table's device reference is an opaque session identifier. Never store the bearer.
export async function activeDeviceGrant(state: ConsumedOAuthState): Promise<boolean> {
  if (!state.deviceId?.startsWith('session:')) return false;
  const [row] = await sql`SELECT 1 FROM kdeck.integration_oauth_states o
    JOIN kdeck.sessions s ON s.user_id=o.user_id AND s.digest=${state.deviceId.slice(8)}
    JOIN kdeck.identities i ON i.id=s.user_id AND i.deleted_at IS NULL
    JOIN kdeck.licenses l ON l.id=s.license_id AND l.user_id=s.user_id
      AND l.device_fingerprint=s.device_id AND l.status='active'
    JOIN kdeck.user_plugin_installs p ON p.user_id=o.user_id AND p.plugin_id=o.plugin_id
    WHERE o.id=${state.id} AND o.expires_at>now() AND s.scope='device' AND s.expires_at>now()
      AND p.status='installed' AND p.deleted_at IS NULL AND p.updated_at<=o.created_at`;
  return !!row;
}

export async function cancelOAuthStates(userId: string, pluginId: string) {
  await sql`DELETE FROM kdeck.integration_oauth_states WHERE user_id=${userId} AND plugin_id=${pluginId}`;
}

function mapOAuthState(raw: RawOAuthState): ConsumedOAuthState {
  return {
    id: raw.id,
    userId: raw.user_id,
    pluginId: raw.plugin_id,
    provider: raw.provider,
    requestedScopes: raw.requested_scopes ?? [],
    codeVerifierCiphertext: raw.code_verifier_ciphertext ?? undefined,
    redirectUri: raw.redirect_uri,
    returnUrl: raw.return_url ?? undefined,
    deviceId: raw.device_id ?? undefined,
  };
}
