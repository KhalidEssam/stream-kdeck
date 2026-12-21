// Simulate an iOS binary without the optional native modules. Every package
// below would fail during JS evaluation if the app imported it unconditionally.
jest.mock('react-native', () => ({ NativeModules: {}, Platform: { OS: 'ios' }, StyleSheet: { create: (styles: object) => styles } }));
jest.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
jest.mock('react-native-webrtc', () => { throw new Error('NativeEventEmitter missing'); });
jest.mock('expo-camera', () => { throw new Error('No camera module'); });
jest.mock('expo-crypto', () => { throw new Error('No crypto module'); });
jest.mock('expo-secure-store', () => ({}));
jest.mock('../../lib/webBase', () => ({ webBase: 'https://example.invalid' }));
jest.mock('../../lib/auth', () => ({}));
jest.mock('../../components/Brand', () => ({}));
jest.mock('react-native-safe-area-context', () => ({}));

import { startLiveSession } from '../live-session';
import { getPairingCamera, getPairingCrypto, MissingNativeFeature } from '../native-features';

it('loads trackpad video, socket and pairing screens without native feature packages', () => {
  expect(require('../../components/LiveScreenView').LiveScreenView).toBeDefined();
  expect(require('../../screens/PairPhoneScreen').PairPhoneScreen).toBeDefined();
  expect(require('../websocket.service').WebSocketService).toBeDefined();
});

it('keeps fullscreen available on Android clients without the immersive view', () => {
  jest.isolateModules(() => {
    require('react-native').Platform.OS = 'android';
    const { ImmersiveBars } = require('../../components/ImmersiveBars');
    expect(ImmersiveBars({ forceLandscape: true })).toBeNull();
  });
});

it('keeps Live local when the build lacks WebRTC and never starts capture', () => {
  const socket = { isConnected: () => true, onLive: jest.fn(), sendLive: jest.fn() };
  expect(() => startLiveSession(socket, jest.fn(), jest.fn())).toThrow(/Update KDeck to use Live/);
  expect(socket.sendLive).not.toHaveBeenCalled();
  expect(socket.onLive).not.toHaveBeenCalled();
});

it('requires native crypto for secure pairing and handles a missing QR scanner', () => {
  expect(getPairingCamera()).toBeNull();
  expect(getPairingCrypto).toThrow(MissingNativeFeature);
});
