jest.mock('expo-constants', () => ({ expoConfig: { hostUri: '192.168.1.42:8081' } }));
jest.mock('react-native-url-polyfill/auto', () => ({}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-secure-store', () => {
  const data = new Map<string, string>();
  return {
    setItemAsync: async (key: string, value: string) => data.set(key, value),
    getItemAsync: async (key: string) => data.get(key),
    deleteItemAsync: async (key: string) => data.delete(key),
  };
});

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

  it('signs in, restores the account and clears the local session on logout in preview', async () => {
    runtime.__DEV__ = false;
    const origin = 'https://kdeck.rwaq.app';
    jest.replaceProperty(process, 'env', { ...process.env, EXPO_PUBLIC_KDECK_WEB_URL: origin });
    const account = { token: 'synthetic', id: 'demo', passwordSet: true };
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => account });
    const auth = require('./auth');
    expect(await auth.signIn('demo@example.invalid', { password: 'synthetic' })).toBe(true);
    expect(await auth.restoreUser()).toBe('demo');
    await auth.signOut();
    expect(await auth.restoreUser()).toBeNull();
    expect((global.fetch as jest.Mock).mock.calls.map(([url]) => url)).toEqual(
      ['password-login', 'session', 'logout'].map(action => origin + '/api/mobile/' + action));
  });

  it.each(['http://kdeck.rwaq.app', 'https://kdeck-stream.vercel.app', 'https://kdeck.rwaq.app.example.org'])(
    'refuses an unexpected release API origin %s', async origin => {
      runtime.__DEV__ = false;
      jest.replaceProperty(process, 'env', { ...process.env, EXPO_PUBLIC_KDECK_WEB_URL: origin });
      global.fetch = jest.fn();
      await expect(require('./auth').requestCode('test@example.invalid')).rejects.toThrow();
      expect(global.fetch).not.toHaveBeenCalled();
    });
});
