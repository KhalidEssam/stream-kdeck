import { LicenseService } from '../src/license/license.service';
import { PluginInstallService } from '../src/integrations/plugin-install.service';
import { AiRouterService } from '../src/ai/ai-router.service';

describe('KDeck API mode', () => {
  const original = process.env;
  const fetchBefore = global.fetch;
  afterEach(() => {
    process.env = original;
    global.fetch = fetchBefore;
  });

  it('bounds offline controls and processes a deletion notice without reactivation', async () => {
    process.env = { ...original, KDECK_API_URL: 'https://example.invalid' };
    const claims = { sub: 'account', licensed: true, ai_pro: false, credits_remaining: 0, credit_quota: 0 };
    const store = new Map([['kdeck_device_session','device'],['license_key','key'],['cached_claims',JSON.stringify(claims)],
      ['kdeck_verified_at',String(Date.now()-16*60000)]]);
    const storage = {
      get: (key: string) => store.get(key) ?? null, delete: (key: string) => store.delete(key),
      set: (key: string,value: string) => store.set(key,value), deleteObsForAccount: jest.fn(),
    };
    const service = new LicenseService(storage as never, {} as never);
    const cleanup = jest.fn();
    service.onAccountDeleted(cleanup);
    const network = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(Response.json({claims}))
      .mockResolvedValueOnce(Response.json({error:'ACCOUNT_DELETED'},{status:410})).mockResolvedValue(Response.json({}));
    global.fetch = network;
    service.onApplicationBootstrap();
    await service.waitForInitialRefresh();
    expect(service.canControl()).toBe(false);
    expect(cleanup).not.toHaveBeenCalled();
    await service.refreshSession();
    expect(service.canControl()).toBe(true);
    await service.refreshSession();
    expect(service.canControl()).toBe(false);
    expect(storage.deleteObsForAccount).toHaveBeenCalledWith('account');
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(service.hasRefreshToken()).toBe(false);
    expect(store.size).toBe(0);
    expect(network.mock.calls.some(([url]) => url.endsWith('/activate'))).toBe(false);
  });

  it('reactivates a stored license without forwarding Supabase credentials', async () => {
    process.env = { ...original, KDECK_API_URL: 'https://example.invalid' };
    const store = new Map([
      ['license_key', 'example-license'],
      ['refresh_token', 'legacy-secret'],
    ]);
    const storage = {
      get: (key: string) => store.get(key) ?? null,
      set: (key: string, value: string) => store.set(key, value),
      delete: (key: string) => store.delete(key),
    };
    const fingerprint = { getFingerprint: () => 'device', getDeviceName: () => 'desktop' };
    const mock = jest
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          token: 'device-token',
          claims: { sub: 'account', licensed: true, ai_pro: false, credits_remaining: 1, credit_quota: 50 },
        }),
      )
      .mockResolvedValueOnce(Response.json({ success: true }))
      .mockResolvedValueOnce(Response.json({ text: 'answer' }))
      .mockResolvedValueOnce(Response.json({ error: 'UNAUTHORIZED' }, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ error: 'REVOKED' }, { status: 403 }));
    global.fetch = mock;
    const service = new LicenseService(storage as never, fingerprint as never);
    await service.refreshSession();
    expect(service.getUserId()).toBe('account');
    expect(await service.getAccessToken()).toBe('device-token');
    expect(await new PluginInstallService(service).install('plugin')).toEqual({ success: true });
    expect(await new AiRouterService(service).call('ask', 'context', jest.fn())).toBe('answer');
    expect(mock.mock.calls.map((call) => call[0])).toEqual(
      ['activate', 'install', 'ai'].map((action) => 'https://example.invalid/api/agent/' + action),
    );
    expect(mock.mock.calls[1][1].headers.Authorization).toBe('Bearer device-token');
    expect(JSON.stringify(mock.mock.calls)).not.toContain('legacy-secret');
    await service.refreshSession();
    expect(service.isLicensed()).toBe(false);
    expect(service.hasRefreshToken()).toBe(false);
  });
});
