import 'react-native-url-polyfill/auto';
import Constants from 'expo-constants';
import release from '../../../../release/kdeck.json';

// In a LAN development session, localhost on the phone is the phone itself.
// Metro and the KDeck API run on the same computer, on different ports.
export function resolveWebBase(configured?: string, metroHost?: string): string | undefined {
  const explicit = configured?.trim().replace(/\/+$/, '');
  if (explicit) return explicit;
  if (!metroHost) return undefined;
  try {
    const { hostname } = new URL(metroHost.includes('://') ? metroHost : 'http://' + metroHost);
    if (!hostname || hostname.endsWith('.exp.direct')) return undefined;
    return `http://${hostname}:3000`;
  } catch {
    return undefined;
  }
}

const configured = process.env.EXPO_PUBLIC_KDECK_WEB_URL;
export const webBase = __DEV__
  ? resolveWebBase(configured, Constants.expoConfig?.hostUri ?? Constants.expoGoConfig?.debuggerHost ?? '127.0.0.1')
  : configured === release.origin ? configured : undefined;
