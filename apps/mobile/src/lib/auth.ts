import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { webBase as base } from './webBase';

const key = 'kdeck.session.v1';
type Session = { token: string; id: string; passwordSet: boolean };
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
  try {
    result = await fetch(base + '/api/mobile/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(__DEV__
      ? `Cannot reach KDeck at ${base}. Check that the web server is running and your phone can reach it.`
      : 'Cannot reach KDeck. Check your connection and try again.');
  }
  if (result.status === 401)
    throw new Error('Check your password or code. You can request a new sign-in code.');
  if (!result.ok) throw new Error('KDeck could not complete sign-in. Try again later.');
  return result.json();
}

export async function restoreUser() {
  const raw = Platform.OS === 'web' ? sessionStorage.getItem(key) : await SecureStore.getItemAsync(key);
  if (!raw) return null;
  const session: Session = JSON.parse(raw);
  if (!session.token || !session.id || !session.passwordSet) return null;
  const result = await api('session', {}, session.token);
  if (result.id !== session.id || !result.passwordSet) return null;
  current = session;
  return session.id;
}

export const currentUserId = () => current?.id;
export const requestCode = (email: string) => api('code', { email });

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
  const token = current?.token;
  current = null;
  await save(null);
  if (token) await api('logout', {}, token).catch(() => undefined);
}
