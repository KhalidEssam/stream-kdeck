import { Platform, TurboModuleRegistry } from 'react-native';
import * as Updates from 'expo-updates';

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
type GoogleModule = typeof import('@react-native-google-signin/google-signin');
let configured: GoogleModule | undefined;

// Older dev clients lack the native registration. Importing the SDK before
// checking the module would prevent those clients from using email login.
export function googleSdk(): GoogleModule | undefined {
  if (configured) return configured;
  if (!webClientId || (Platform.OS !== 'android' && Platform.OS !== 'ios')) return;
  if (Platform.OS === 'ios' && !iosClientId) return;
  if (!TurboModuleRegistry.get('RNGoogleSignin')) return;
  const sdk: GoogleModule = require('@react-native-google-signin/google-signin');
  sdk.GoogleSignin.configure({ webClientId, iosClientId });
  configured = sdk;
  return sdk;
}

// Only expose short status codes on the Play internal build. Native messages
// and account data must never be included in a diagnostic.
function googleFailure(stage: 'PLAY' | 'SIGNIN', code: unknown) {
  const message = code === 'PLAY_SERVICES_NOT_AVAILABLE'
    ? 'Update Google Play services or sign in by email.'
    : 'Could not sign in with Google. Try again or use your email.';
  if (Platform.OS !== 'android' || Updates.channel !== 'preview' || !Updates.runtimeVersion?.endsWith('-play')) {
    return new Error(message);
  }
  const value = typeof code === 'number' ? String(code) : code;
  const labels = new Map([
    ['PLAY_SERVICES_NOT_AVAILABLE', 'UNAVAILABLE'], ['ASYNC_OP_IN_PROGRESS', 'BUSY'],
    ['NULL_PRESENTER', 'NO_ACTIVITY'], ['RNGoogleSignin', 'NO_CLIENT'],
    ['signIn', 'NATIVE'], ['NO_TOKEN', 'NO_TOKEN'],
  ]);
  const status = typeof value !== 'string' ? 'UNKNOWN'
    : /^\d{1,5}$/.test(value) ? value : labels.get(value) ?? 'UNKNOWN';
  return new Error(message + '\nG-' + stage + '-' + status);
}

export async function chooseGoogleAccount() {
  const sdk = googleSdk();
  if (!sdk) throw new Error('Google sign-in needs the latest KDeck build.');
  let stage: 'PLAY' | 'SIGNIN' = 'PLAY';
  try {
    await sdk.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    stage = 'SIGNIN';
    const result = await sdk.GoogleSignin.signIn();
    if (result.type === 'cancelled') return null;
    if (result.data.idToken) return result.data.idToken;
  } catch (error) {
    const code = sdk.isErrorWithCode(error) ? error.code : undefined;
    if (code === sdk.statusCodes.SIGN_IN_CANCELLED) return null;
    throw googleFailure(stage, code);
  }
  throw googleFailure('SIGNIN', 'NO_TOKEN');
}
