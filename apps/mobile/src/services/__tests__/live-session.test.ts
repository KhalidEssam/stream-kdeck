import { startLiveSession } from '../live-session';
import type { LiveEvent } from '../../../../../packages/shared/src/paired-channel';

jest.mock('react-native', () => ({ NativeModules: { WebRTCModule: {} } }));
jest.mock('expo', () => ({ requireOptionalNativeModule: () => ({}) }));

const mockPeer = {
  addEventListener: jest.fn(),
  setRemoteDescription: jest.fn(),
  createAnswer: jest.fn().mockResolvedValue({ type: 'answer', sdp: 'local' }),
  setLocalDescription: jest.fn(),
  localDescription: { sdp: 'local-with-ice' },
  connectionState: 'new',
  iceGatheringState: 'new',
  close: jest.fn(),
};
jest.mock('react-native-webrtc', () => ({ RTCPeerConnection: jest.fn(() => mockPeer) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'session' }));

function setup(displayId?: string) {
  const onScreens = jest.fn();
  const show = jest.fn();
  const ended = jest.fn();
  const unsubscribe = jest.fn();
  let receive!: (msg: LiveEvent) => void;
  const ws = {
    isConnected: () => true, sendLive: jest.fn(),
    onLive: (fn: typeof receive) => { receive = fn; return unsubscribe; },
  };
  const stop = startLiveSession(ws, show, ended, { displayId, onScreens });
  const emit = (name: string, value?: unknown) => mockPeer.addEventListener.mock.calls.find(([n]) => n === name)![1](value);
  return { show, onScreens, ended, unsubscribe, receive, ws, stop, emit };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockPeer.connectionState = 'new';
  mockPeer.iceGatheringState = 'new';
});
afterEach(() => { jest.useRealTimers(); });

it('negotiates a single video, ignores stale events and stops exactly once', async () => {
  const { show, receive, ws, stop, unsubscribe, emit } = setup();
  receive({ type: 'LIVE_ENDED', session: 'old', reason: 'old' });
  receive({ type: 'LIVE_OFFER', session: 'session', sdp: 'offer' });
  await jest.advanceTimersByTimeAsync(1);
  expect(mockPeer.setLocalDescription).toHaveBeenCalled();
  expect(ws.sendLive).toHaveBeenCalledTimes(1);
  mockPeer.iceGatheringState = 'complete';
  emit('icegatheringstatechange');
  expect(ws.sendLive).toHaveBeenCalledWith({ type: 'LIVE_ANSWER', session: 'session', sdp: 'local-with-ice' });
  emit('track', { track: { kind: 'video' }, streams: [{ toURL: () => 'screen' }] });
  expect(show).not.toHaveBeenCalled();
  mockPeer.connectionState = 'connected';
  emit('connectionstatechange');
  expect(show).toHaveBeenCalledWith('screen');
  jest.advanceTimersByTime(30000);
  expect(mockPeer.close).not.toHaveBeenCalled();
  stop();
  stop();
  expect(mockPeer.close).toHaveBeenCalledTimes(1);
  expect(unsubscribe).toHaveBeenCalled();
  expect(ws.sendLive).toHaveBeenLastCalledWith({ type: 'LIVE_STOP', session: 'session' });
  expect(jest.getTimerCount()).toBe(0);
});

it('tears down on desktop stop or timeout', () => {
  const first = setup();
  first.receive({ type: 'LIVE_ENDED', session: 'session', reason: 'Desktop locked' });
  expect(first.ended).toHaveBeenCalledWith('Desktop locked');
  const next = setup();
  jest.advanceTimersByTime(23000);
  expect(next.ended).toHaveBeenCalledWith('Video connection timed out');
  expect(jest.getTimerCount()).toBe(0);
});

it('requests the selected monitor and accepts its metadata only for the current session', () => {
  const { ws, receive, onScreens, stop } = setup('9');
  expect(ws.sendLive).toHaveBeenCalledWith({ type: 'LIVE_START', session: 'session', displayId: '9' });
  const displays = [
    { id: '3', primary: true, label: 'Desk', width: 1920, height: 1080 },
    { id: '9', primary: false, label: 'Side', width: 1080, height: 1920 },
  ];
  const offer = { type: 'LIVE_OFFER' as const, sdp: 'offer', displayId: '9', displays, directTouch: true };
  receive({ ...offer, session: 'old' });
  expect(onScreens).not.toHaveBeenCalled();
  receive({ ...offer, session: 'session' });
  expect(onScreens).toHaveBeenCalledWith({ displayId: '9', displays, touchSession: 'session' });
  stop();
});

it('keeps direct touch disabled for older agents', () => {
  const { receive, onScreens, stop } = setup();
  receive({ type: 'LIVE_OFFER', sdp: 'offer', session: 'session', displayId: '3',
    displays: [{ id: '3', primary: true, label: 'Desk', width: 1920, height: 1080 }] });
  expect(onScreens.mock.calls[0][0].touchSession).toBeUndefined();
  stop();
});

it('closes instead of showing a different monitor', () => {
  const { ended, receive } = setup('9');
  receive({ type: 'LIVE_OFFER', session: 'session', sdp: 'offer', displayId: '3' });
  expect(ended).toHaveBeenCalledWith('Selected display unavailable');
  expect(mockPeer.setRemoteDescription).not.toHaveBeenCalled();
});
