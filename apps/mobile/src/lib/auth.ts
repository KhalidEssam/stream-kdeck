import AsyncStorage from '@react-native-async-storage/async-storage';
import { forgetDesktops } from './pairedDevices';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { chooseGoogleAccount, googleSdk } from './google';
import { webBase as base } from './webBase';

const key = 'kdeck.session.v1';
type Session = { token: string; id: string; passwordSet: boolean; google?: boolean };
let current: Session | null = null;

async function save(session: Session | null) {
  if (Platform.OS === 'web') {
    if (session) sessionStorage.setItem(key, JSON.stringify(session));
    else sessionStorage.removeItem(key);
  } else if (session) await SecureStore.setItemAsync(key, JSON.stringify(session));
  else await SecureStore.deleteItemAsync(key);
  current = session;
}

async function api(action: string, body: object, token?: string) {
  if (!base) throw new Error(__DEV__ ? 'Set EXPO_PUBLIC_KDECK_WEB_URL to the KDeck API address.' : 'The KDeck server URL is missing.');
  if (!__DEV__ && !base.startsWith('https://')) throw new Error('KDeck requires HTTPS.');
  let result: Response;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(),15000);
  try {
    result = await fetch(base + '/api/mobile/' + action, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(__DEV__
      ? `Cannot reach KDeck at ${base}. Check that the web server is running and your phone can reach it.`
      : 'Cannot reach KDeck. Check your connection and try again.');
  } finally { clearTimeout(timeout); }
  if (result.status === 401 && action === 'session') return null;
  if (action === 'google' && (result.status === 401 || result.status === 403))
    throw new Error('Choose the Google account with your KDeck email or sign in by email.');
  if (result.status === 401)
    throw new Error('Check your password or code. You can request a new sign-in code.');
  if (!result.ok) throw new Error('KDeck could not complete sign-in. Try again later.');
  return result.json();
}

export async function restoreUser() {
  const raw = Platform.OS === 'web' ? sessionStorage.getItem(key) : await SecureStore.getItemAsync(key);
  if (!raw) return null;
  const session: Session = JSON.parse(raw);
  if (!session.token || !session.id || (!session.passwordSet && !session.google)) return null;
  const result = await api('session', {}, session.token);
  if (!result || result.id !== session.id || (!result.passwordSet && !result.google)) {
    await invalidateLocalSession(session.id);
    return null;
  }
  current = session;
  return session.id;
}

export async function invalidateLocalSession(id = current?.id) {
  const token = current?.token;
  const google = current?.google;
  current = null;
  if (google) void googleSdk()?.GoogleSignin.signOut().catch(() => undefined);
  if (token) void api('logout', {}, token).catch(() => undefined);
  const clearCache = () => AsyncStorage.multiRemove(['kdeck.agentUrl','kdeck.tileLayoutPreset','kdeck.lastTab','kdeck.shortcutsPinned',
      'onboarded','kdeck.tourSeen','trackpad_sensitivity','trackpad_orientation']);
  await Promise.all([save(null), clearCache(), id && Platform.OS !== 'web' ? forgetDesktops(id) : undefined]);
}

export async function validateCurrentSession() {
  const session = current;
  if (!session) return false;
  const result = await api('session', {}, session.token);
  return current !== session || !!result && result.id === session.id && (result.passwordSet === true || result.google === true);
}

export const currentUserId = () => current?.id;
export const requestCode = (email: string) => api('code', { email });

export async function signInWithGoogle() {
  const credential = await chooseGoogleAccount();
  if (!credential) return false;
  const session: Session = await api('google', { credential });
  if (!session.token || !session.id || !session.google) throw new Error('Google sign-in failed.');
  await save({ token: session.token, id: session.id, passwordSet: session.passwordSet, google: true });
  return true;
}

export async function signIn(email: string, credentials: { password: string } | { code: string }) {
  const session: Session = await api('code' in credentials ? 'verify' : 'password-login', {
    email,
    ...credentials,
  });
  if (!session.token || !session.id) throw new Error('Sign-in failed.');
  if (session.passwordSet) await save(session);
  else current = session;
  return session.passwordSet;
}

export async function setPassword(password: string) {
  const session = current;
  if (!session) throw new Error('Request a new code.');
  await api('set-password', { password }, session.token);
  await save({ ...session, passwordSet: true });
}

export async function signOut() {
  const google = current?.google;
  const token = current?.token;
  current = null;
  await save(null);
  if (token) await api('logout', {}, token).catch(() => undefined);
  if (google) await googleSdk()?.GoogleSignin.signOut().catch(() => undefined);
}

export async function remoteConnection(desktop: string) {
  const session = current;
  if (!session || !base || !/^https:\/\/[\w.-]+(:\d+)?$/.test(base) || !/^[a-f0-9]{64}$/.test(desktop)) {
    throw new Error('Remote access requires a signed-in account and the HTTPS KDeck service.');
  }
  const result = await api('remote-ticket', { desktop }, session.token);
  if (current !== session || !result?.ticket || typeof result.ticket !== 'string') {
    throw new Error('Remote access unavailable.');
  }
  return { url: base.replace('https:', 'wss:') + '/api/remote/socket', ticket: result.ticket };
}
