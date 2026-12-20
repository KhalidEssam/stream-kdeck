import { Platform, TurboModuleRegistry } from 'react-native';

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

export async function chooseGoogleAccount() {
  const sdk = googleSdk();
  if (!sdk) throw new Error('Google sign-in needs the latest KDeck build.');
  try {
    await sdk.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const result = await sdk.GoogleSignin.signIn();
    if (result.type === 'cancelled') return null;
    if (result.data.idToken) return result.data.idToken;
  } catch (error) {
    if (sdk.isErrorWithCode(error) && error.code === sdk.statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new Error('Update Google Play services or sign in by email.');
    }
  }
  throw new Error('Could not sign in with Google. Try again or use your email.');
}
