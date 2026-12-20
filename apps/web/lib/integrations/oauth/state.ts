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
