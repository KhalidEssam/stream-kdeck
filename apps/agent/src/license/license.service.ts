import { apiUrl, agentRequest, BackendError } from '../backend';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
import { DeviceFingerprintService } from './device-fingerprint.service';
import { SecureStorageService } from './secure-storage.service';

const LAST_CHECK = 'kdeck_verified_at';
const OFFLINE_LIMIT = 15 * 60_000;
const DEVICE_TOKEN = 'kdeck_device_session';
const REFRESH_TOKEN_KEY = 'refresh_token';
const CACHED_CLAIMS_KEY = 'cached_claims';
const LICENSE_KEY_KEY = 'license_key';

type SupabaseClientOptions = NonNullable<Parameters<typeof createClient>[2]>;
type SupabaseRealtimeTransport = NonNullable<SupabaseClientOptions['realtime']>['transport'];

export interface LicenseClaims {
  sub:               string;
  licensed:          boolean;
  ai_pro:            boolean;
  credits_remaining: number;
  credit_quota:      number;
}

const DEFAULT_CLAIMS: LicenseClaims = { sub: '', licensed: false, ai_pro: false, credits_remaining: 0, credit_quota: 0 };

export type LicenseActivationErrorCode =
  | 'INVALID_KEY'
  | 'REVOKED'
  | 'DEVICE_MISMATCH'
  | 'USER_NOT_FOUND'
  | 'SESSION_GENERATION_FAILED'
  | 'AGENT_NOT_CONFIGURED'
  | 'NETWORK_ERROR'
  | 'UNKNOWN';

export class LicenseActivationError extends Error {
  constructor(
    readonly code: LicenseActivationErrorCode,
    readonly status?: number,
  ) {
    super(code);
  }
}

@Injectable()
export class LicenseService implements OnApplicationBootstrap {
  private claims: LicenseClaims = { ...DEFAULT_CLAIMS };
  private readonly supabase?: SupabaseClient;
  private readonly claimsChangedCallbacks: Array<() => void> = [];
  private verifiedAt = 0;
  private deleted?: () => void;
  private initialRefresh: Promise<void> | null = null;

  constructor(
    private readonly storage: SecureStorageService,
    private readonly fingerprint: DeviceFingerprintService,
  ) {
    if (!apiUrl()) this.supabase = createClient(
      process.env.SUPABASE_URL ?? '',
      process.env.SUPABASE_ANON_KEY ?? '',
      {
        realtime: {
          transport: WebSocket as unknown as SupabaseRealtimeTransport,
        },
      },
    );
  }

  onApplicationBootstrap(): void {
    this.loadCachedClaims();
    if (!this.supabase) this.verifiedAt = Number(this.storage.get(LAST_CHECK)) || 0;
    this.initialRefresh = this.refreshSession().catch(() => {
      console.warn('[License] Background refresh failed');
    });
  }

  onAccountDeleted(cleanup: () => void) { this.deleted = cleanup; }

  canControl() {
    const age = Date.now() - this.verifiedAt;
    return this.isLicensed() && (!!this.supabase || (age >= 0 && age < OFFLINE_LIMIT));
  }

  onClaimsChanged(cb: () => void): void {
    this.claimsChangedCallbacks.push(cb);
  }

  async waitForInitialRefresh(): Promise<void> {
    await this.initialRefresh;
  }

  async refreshSession(): Promise<void> {
    if (!this.supabase) {
      const token = this.storage.get(DEVICE_TOKEN);
      if (!token) {
        if (!this.storage.get(LICENSE_KEY_KEY)) return;
        await this.handleRefreshFailure();
        return;
      }
      try {
        const { claims } = await agentRequest<{claims:LicenseClaims}>('session',token);
        if (this.storage.get(DEVICE_TOKEN) === token) this.cacheClaims(claims);
      } catch (error) {
        if (this.storage.get(DEVICE_TOKEN) !== token) return;
        if (error instanceof BackendError && error.status === 410 && error.message === 'ACCOUNT_DELETED') {
          this.verifiedAt = 0;
          // Block control first. Preserve the revoked device token for a retry if disk cleanup fails.
          this.notifyClaimsChanged();
          this.storage.delete(LAST_CHECK);
          this.storage.deleteObsForAccount?.(this.getUserId());
          this.deleted?.();
          await this.clearTokens();
          return;
        }
        if (error instanceof BackendError && error.status === 401) {
          this.verifiedAt = 0;
          this.storage.delete(LAST_CHECK);
          this.storage.delete(DEVICE_TOKEN);
          this.notifyClaimsChanged();
          await this.handleRefreshFailure();
        }
      }
      return;
    }
    const refreshToken = this.storage.get(REFRESH_TOKEN_KEY);
    if (!refreshToken) {
      await this.reactivateWithStoredLicenseKey();
      return;
    }

    try {
      const { data, error } = await this.supabase.auth.refreshSession({
        refresh_token: refreshToken,
      });

      if (error || !data.session) {
        await this.handleRefreshFailure();
        return;
      }

      this.storage.set(REFRESH_TOKEN_KEY, data.session.refresh_token);
      this.updateClaimsFromJwt(data.session.access_token);
      this.storage.set(CACHED_CLAIMS_KEY, JSON.stringify(this.claims));
      this.notifyClaimsChanged();
    } catch {
      // Keep cached claims when the license server is temporarily unavailable.
    }
  }

  async activateWithLicenseKey(licenseKey: string): Promise<void> {
    if (!this.supabase) {
      try {
        const {token, claims} = await agentRequest<{token:string; claims:LicenseClaims}>('activate', null, {
          key:licenseKey.trim(),deviceFingerprint:this.fingerprint.getFingerprint(),deviceName:this.fingerprint.getDeviceName(),
        });
        this.storage.set(DEVICE_TOKEN,token);
        this.storage.set(LICENSE_KEY_KEY,licenseKey.trim());
        this.cacheClaims(claims);
        return;
      } catch (error) {
        if (error instanceof BackendError) throw new LicenseActivationError(error.message as LicenseActivationErrorCode,error.status);
        throw new LicenseActivationError('NETWORK_ERROR');
      }
    }
    const hashedToken = await this.requestActivationToken(licenseKey);
    await this.activateWithHashedToken(hashedToken, licenseKey);
  }

  async activateWithHashedToken(hashedToken: string, licenseKey?: string): Promise<void> {
    if (!this.supabase) throw new LicenseActivationError('INVALID_KEY');
    const { data, error } = await this.supabase.auth.verifyOtp({
      token_hash: hashedToken,
      type: 'magiclink',
    });
    if (error || !data.session) {
      throw new Error(error?.message ?? 'Session creation failed');
    }
    this.storage.set(REFRESH_TOKEN_KEY, data.session.refresh_token);
    if (licenseKey) {
      this.storage.set(LICENSE_KEY_KEY, licenseKey.trim());
    }
    this.updateClaimsFromJwt(data.session.access_token);
    this.storage.set(CACHED_CLAIMS_KEY, JSON.stringify(this.claims));
    this.notifyClaimsChanged();
  }

  decrementCredit(): void {
    // The backend handles the authoritative DB write.
    // This only updates the local in-memory counter so the mobile gets
    // real-time feedback without waiting for a token refresh.
    if (this.claims.credits_remaining > 0) {
      this.claims.credits_remaining = Math.max(0, this.claims.credits_remaining - 1);
      this.notifyClaimsChanged();
    }
  }

  async clearTokens(): Promise<void> {
    this.verifiedAt = 0;
    this.storage.delete(LAST_CHECK);
    if (!this.supabase) {
      const token = this.storage.get(DEVICE_TOKEN);
      this.storage.delete(DEVICE_TOKEN);
      if (token) void agentRequest('logout',token).catch(() => undefined);
    }
    this.storage.delete(REFRESH_TOKEN_KEY);
    this.storage.delete(CACHED_CLAIMS_KEY);
    this.storage.delete(LICENSE_KEY_KEY);
    this.claims = { ...DEFAULT_CLAIMS };
    this.notifyClaimsChanged();
  }

  hasRefreshToken(): boolean {
    return !!this.storage.get(this.supabase ? REFRESH_TOKEN_KEY : DEVICE_TOKEN) || !!this.storage.get(LICENSE_KEY_KEY);
  }

  async getAccessToken(): Promise<string | null> {
    if (!this.supabase) {
      if (!this.storage.get(DEVICE_TOKEN)) await this.refreshSession();
      return this.storage.get(DEVICE_TOKEN);
    }
    let { data } = await this.supabase.auth.getSession();
    if (!data.session) {
      await this.refreshSession();
      ({ data } = await this.supabase.auth.getSession());
    }
    return data.session?.access_token ?? null;
  }

  isLicensed(): boolean          { return this.claims.licensed; }
  isAiPro(): boolean             { return this.claims.ai_pro; }
  creditsRemaining(): number     { return this.claims.credits_remaining; }
  getClaims(): LicenseClaims     { return { ...this.claims }; }
  remoteTicket(desktop: string) {
    return agentRequest<{ ticket: string }>('remote-ticket', this.storage.get(DEVICE_TOKEN), { desktop });
  }

  remoteIce() {
    return agentRequest<{ relay: import('@control-surface/shared').TurnCredentials | null }>(
      'remote-ice', this.storage.get(DEVICE_TOKEN));
  }

  getUserId(): string | null     { return this.claims.sub.trim() || null; }

  private cacheClaims(claims: LicenseClaims) {
    this.verifiedAt = Date.now();
    this.storage.set(LAST_CHECK, String(this.verifiedAt));
    this.claims = claims;
    this.storage.set(CACHED_CLAIMS_KEY,JSON.stringify(claims));
    this.notifyClaimsChanged();
  }

  private loadCachedClaims(): void {
    const cached = this.storage.get(CACHED_CLAIMS_KEY);
    if (!cached) return;
    try { this.claims = { ...DEFAULT_CLAIMS, ...JSON.parse(cached) }; } catch {}
  }

  private updateClaimsFromJwt(accessToken: string): void {
    try {
      const payload = JSON.parse(
        Buffer.from(accessToken.split('.')[1], 'base64url').toString(),
      );
      this.claims = {
        sub:               payload.sub               ?? '',
        licensed:          payload.licensed          ?? false,
        ai_pro:            payload.ai_pro            ?? false,
        credits_remaining: payload.credits_remaining ?? 0,
        credit_quota:      payload.credit_quota      ?? 0,
      };
    } catch {
      this.claims = { ...DEFAULT_CLAIMS };
    }
  }

  private async handleRefreshFailure(): Promise<void> {
    const reactivated = await this.reactivateWithStoredLicenseKey();
    if (reactivated === 'reactivated') {
      return;
    }
    if (reactivated === 'terminal-failure') {
      await this.clearTokens();
      return;
    }

    console.warn('[License] Session refresh failed. Using cached state.');
  }

  private async reactivateWithStoredLicenseKey(): Promise<'reactivated' | 'no-key' | 'transient-failure' | 'terminal-failure'> {
    const licenseKey = this.storage.get(LICENSE_KEY_KEY);
    if (!licenseKey) return 'no-key';

    try {
      await this.activateWithLicenseKey(licenseKey);
      return 'reactivated';
    } catch (error) {
      if (error instanceof LicenseActivationError && this.isTerminalActivationError(error)) {
        return 'terminal-failure';
      }
      return 'transient-failure';
    }
  }

  private isTerminalActivationError(error: LicenseActivationError): boolean {
    return ['INVALID_KEY', 'REVOKED', 'DEVICE_MISMATCH', 'USER_NOT_FOUND'].includes(error.code);
  }

  private notifyClaimsChanged(): void {
    for (const cb of this.claimsChangedCallbacks) cb();
  }

  private async requestActivationToken(licenseKey: string): Promise<string> {
    const activationUrl = process.env.SUPABASE_URL
      ? `${process.env.SUPABASE_URL}/functions/v1/licenses-activate`
      : '';
    if (!activationUrl) {
      throw new LicenseActivationError('AGENT_NOT_CONFIGURED');
    }

    try {
      const anonKey = process.env.SUPABASE_ANON_KEY ?? '';
      const res = await fetch(activationUrl, {
        method:  'POST',
        headers: {
          'Content-Type':  'application/json',
          'apikey':        anonKey,
          'Authorization': `Bearer ${anonKey}`,
        },
        body: JSON.stringify({
          key:               licenseKey.trim(),
          deviceFingerprint: this.fingerprint.getFingerprint(),
          deviceName:        this.fingerprint.getDeviceName(),
        }),
      });

      const json = await res.json() as { hashed_token?: string; error?: string; message?: string };
      if (!res.ok || !json.hashed_token) {
        throw new LicenseActivationError(
          (json.error ?? json.message ?? 'UNKNOWN') as LicenseActivationErrorCode,
          res.status,
        );
      }

      return json.hashed_token;
    } catch (error) {
      if (error instanceof LicenseActivationError) throw error;
      throw new LicenseActivationError('NETWORK_ERROR');
    }
  }
}
