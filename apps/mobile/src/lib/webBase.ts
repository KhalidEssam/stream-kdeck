import 'react-native-url-polyfill/auto';
import Constants from 'expo-constants';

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

export const webBase = resolveWebBase(
  process.env.EXPO_PUBLIC_KDECK_WEB_URL,
  __DEV__ ? Constants.expoConfig?.hostUri ?? Constants.expoGoConfig?.debuggerHost ?? '127.0.0.1' : undefined,
);
