jest.mock('@react-native-async-storage/async-storage', () => ({ multiRemove: jest.fn() }));
jest.mock('expo-constants', () => ({ expoConfig: { hostUri: '192.168.1.42:8081' } }));
jest.mock('expo-updates', () => ({ channel: 'preview', runtimeVersion: '1.6.0-play' }));
jest.mock('react-native-url-polyfill/auto', () => ({}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' }, TurboModuleRegistry: { get: jest.fn() } }));
jest.mock('@react-native-google-signin/google-signin', () => ({
  isErrorWithCode: (error: unknown) => !!error && typeof error === 'object' && 'code' in error,
  statusCodes: { SIGN_IN_CANCELLED: '12501' },
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn().mockResolvedValue(true),
    signIn: jest.fn(),
    signOut: jest.fn().mockResolvedValue(undefined),
  },
}));
jest.mock('expo-secure-store', () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key),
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

  it('keeps email sign-in available when the native Google module is missing', () => {
    jest.replaceProperty(process, 'env', { ...process.env, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'test' });
    expect(require('./google').googleSdk()).toBeUndefined();
  });

  describe('Google sign-in diagnostics', () => {
    beforeEach(() => {
      jest.replaceProperty(process, 'env', { ...process.env, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'test' });
      require('react-native').TurboModuleRegistry.get.mockReturnValue({});
      global.fetch = jest.fn();
    });

    afterEach(() => { expect(global.fetch).not.toHaveBeenCalled(); });

    const failure = 'Could not sign in with Google. Try again or use your email.';
    it.each([
      ['10', '10'], [12500, '12500'], ['NULL_PRESENTER', 'NO_ACTIVITY'],
      ['10\nprivate@example.invalid', 'UNKNOWN'], ['12345678', 'UNKNOWN'],
      ['access-token', 'UNKNOWN'], [undefined, 'UNKNOWN'],
    ])('only exposes a safe SDK status for %p', async (code, expected) => {
      require('@react-native-google-signin/google-signin').GoogleSignin.signIn.mockRejectedValueOnce({
        code, message: 'private@example.invalid', idToken: 'private-token',
      });
      await expect(require('./auth').signInWithGoogle()).rejects.toMatchObject({
        message: failure + '\nG-SIGNIN-' + expected,
      });
    });

    it('distinguishes a Play services failure, a missing ID token and cancellation', async () => {
      const { GoogleSignin } = require('@react-native-google-signin/google-signin');
      const { signInWithGoogle } = require('./auth');
      GoogleSignin.hasPlayServices.mockRejectedValueOnce({ code: 'PLAY_SERVICES_NOT_AVAILABLE' });
      await expect(signInWithGoogle()).rejects.toThrow('G-PLAY-UNAVAILABLE');
      expect(GoogleSignin.signIn).not.toHaveBeenCalled();
      GoogleSignin.signIn.mockResolvedValueOnce({ type: 'success', data: { idToken: null } })
        .mockRejectedValueOnce({ code: '12501' });
      await expect(signInWithGoogle()).rejects.toThrow('G-SIGNIN-NO_TOKEN');
      await expect(signInWithGoogle()).resolves.toBe(false);
    });

    it.each([['production', '1.6.0-play'], ['preview', '1.6.0'], [null, null]])(
      'keeps the usual error on other builds (%s, %s)', async (channel, runtimeVersion) => {
        Object.assign(require('expo-updates'), { channel, runtimeVersion });
        require('@react-native-google-signin/google-signin').GoogleSignin.signIn.mockRejectedValueOnce({ code: '10' });
        await expect(require('./auth').signInWithGoogle()).rejects.toMatchObject({ message: failure });
      });
  });

  it('handles Google cancellation and restores a Google session without a password', async () => {
    jest.replaceProperty(process, 'env', { ...process.env, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'test' });
    require('react-native').TurboModuleRegistry.get.mockReturnValue({});
    const sdk = require('@react-native-google-signin/google-signin').GoogleSignin;
    sdk.signIn.mockResolvedValueOnce({ type: 'cancelled' })
      .mockResolvedValueOnce({ type: 'success', data: { idToken: 'google-token' } });
    const auth = require('./auth');
    const account = { token: 'kdeck-token', id: 'demo', passwordSet: false, google: true };
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => account });
    expect(await auth.signInWithGoogle()).toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(await auth.signInWithGoogle()).toBe(true);
    expect(global.fetch).toHaveBeenCalledWith('http://192.168.1.42:3000/api/mobile/google',
      expect.objectContaining({ body: JSON.stringify({ credential: 'google-token' }) }));
    expect(await auth.restoreUser()).toBe('demo');
    expect(await auth.validateCurrentSession()).toBe(true);
    await auth.signOut();
    expect(sdk.signOut).toHaveBeenCalled();
    expect(await auth.restoreUser()).toBeNull();
  });

  it('honors explicit URLs, local forwarding and emulator hosts', () => {
    const { resolveWebBase } = require('./webBase');
    expect(resolveWebBase('https://example.invalid/', '192.168.1.42:8081')).toBe('https://example.invalid');
    expect(resolveWebBase(undefined, 'localhost:8081')).toBe('http://localhost:3000');
    expect(resolveWebBase(undefined, 'exp://10.0.2.2:8081')).toBe('http://10.0.2.2:3000');
    expect(resolveWebBase(undefined, 'demo.exp.direct:80')).toBeUndefined();
  });

  it('clears local session and cached state on a rejected session, preserving it on network failure', async () => {
    const account = { token: 'synthetic', id: 'demo', passwordSet: true };
    global.fetch = jest.fn().mockResolvedValueOnce({ok:true,json:async()=>account})
      .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({status:401});
    const auth = require('./auth');
    await auth.signIn('test@example.invalid',{password:'synthetic'});
    await expect(auth.restoreUser()).rejects.toThrow();
    expect(auth.currentUserId()).toBe('demo');
    expect(await auth.restoreUser()).toBeNull();
    expect(auth.currentUserId()).toBeUndefined();
    expect(require('@react-native-async-storage/async-storage').multiRemove).toHaveBeenCalled();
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
