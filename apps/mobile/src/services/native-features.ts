import { requireOptionalNativeModule } from 'expo';
import { NativeModules } from 'react-native';

export class MissingNativeFeature extends Error {}

// react-native-webrtc constructs a NativeEventEmitter during module evaluation.
// iOS throws before React mounts if that native module is absent.
export function getWebRTC(): typeof import('react-native-webrtc') {
  if (!NativeModules.WebRTCModule) {
    throw new MissingNativeFeature('Live requires a new KDeck development build with WebRTC. The trackpad still works.');
  }
  return require('react-native-webrtc');
}

export function getPairingCrypto(): typeof import('expo-crypto') {
  if (!requireOptionalNativeModule('ExpoCrypto')) {
    throw new MissingNativeFeature('Install the latest KDeck development build to pair securely.');
  }
  return require('expo-crypto');
}

export function getPairingCamera(): typeof import('expo-camera') | null {
  if (!requireOptionalNativeModule('ExpoCamera')) return null;
  return require('expo-camera');
}
