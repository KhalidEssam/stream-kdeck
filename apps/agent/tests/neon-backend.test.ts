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
