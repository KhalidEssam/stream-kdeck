jest.mock('expo-constants', () => ({ expoConfig: { hostUri: '192.168.1.42:8081' } }));
jest.mock('react-native-url-polyfill/auto', () => ({}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-secure-store', () => ({}));

describe('KDeck mobile API', () => {
  const originalFetch = global.fetch;
  const runtime = globalThis as typeof globalThis & { __DEV__?: boolean };
  const dev = runtime.__DEV__;
  beforeEach(() => {
    jest.resetModules();
    runtime.__DEV__ = true;
    jest.replaceProperty(process, 'env', { ...process.env, EXPO_PUBLIC_KDECK_WEB_URL: '' });
  });
  afterEach(() => {
    runtime.__DEV__ = dev;
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('sends the code request to the PC hosting Expo', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
    const { requestCode } = require('./auth');
    await requestCode('test@example.invalid');
    expect(global.fetch).toHaveBeenCalledWith('http://192.168.1.42:3000/api/mobile/code',
      expect.objectContaining({ method: 'POST' }));
  });

  it('honors explicit URLs, local forwarding and emulator hosts', () => {
    const { resolveWebBase } = require('./webBase');
    expect(resolveWebBase('https://example.invalid/', '192.168.1.42:8081')).toBe('https://example.invalid');
    expect(resolveWebBase(undefined, 'localhost:8081')).toBe('http://localhost:3000');
    expect(resolveWebBase(undefined, 'exp://10.0.2.2:8081')).toBe('http://10.0.2.2:3000');
    expect(resolveWebBase(undefined, 'demo.exp.direct:80')).toBeUndefined();
  });

  it('never uses Metro as the API in a release build', () => {
    runtime.__DEV__ = false;
    expect(require('./webBase').webBase).toBeUndefined();
  });
});
