import { startLiveSession } from '../live-session';
import type { LiveEvent } from '../../../../../packages/shared/src/paired-channel';

jest.mock('react-native', () => ({ NativeModules: { WebRTCModule: {} } }));
jest.mock('expo', () => ({ requireOptionalNativeModule: () => ({}) }));

const mockPeer = {
  addEventListener: jest.fn(),
  setRemoteDescription: jest.fn(), setConfiguration: jest.fn(),
  createAnswer: jest.fn().mockResolvedValue({ type: 'answer', sdp: 'local' }),
  setLocalDescription: jest.fn(),
  localDescription: { sdp: 'local-with-ice' },
  connectionState: 'new',
  iceGatheringState: 'new',
  close: jest.fn(),
};
jest.mock('react-native-webrtc', () => ({ RTCPeerConnection: jest.fn(() => mockPeer) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'session' }));

function setup(displayId?: string, remote = false) {
  const onScreens = jest.fn();
  const show = jest.fn();
  const ended = jest.fn();
  const unsubscribe = jest.fn();
  let receive!: (msg: LiveEvent) => void;
  const ws = {
    remote, isConnected: () => true, sendLive: jest.fn(),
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
  mockPeer.localDescription.sdp = 'local-with-ice';
});
afterEach(() => { jest.useRealTimers(); });

const remoteOffer = { type: 'LIVE_OFFER' as const, session: 'session', sdp: 'offer',
  relay: { username: 'test', credential: 'temporary' } };

it('answers once with the latest relay routes while an interface is still gathering', async () => {
  const { receive, emit, ws, stop } = setup(undefined, true);
  receive(remoteOffer);
  await jest.advanceTimersByTimeAsync(1);
  mockPeer.iceGatheringState = 'gathering';
  mockPeer.localDescription.sdp = 'v=0\r\na=candidate:1 1 udp 100 192.0.2.1 1000 typ host\r\n';
  emit('icecandidate');
  jest.advanceTimersByTime(500);
  expect(ws.sendLive).toHaveBeenCalledTimes(1);
  mockPeer.localDescription.sdp += 'a=candidate:2 1 udp 90 192.0.2.2 1001 typ relay\r\n';
  emit('icecandidate');
  jest.advanceTimersByTime(250);
  mockPeer.localDescription.sdp += 'a=candidate:3 1 udp 80 192.0.2.3 1002 typ relay raddr 0.0.0.0\r\n';
  emit('icecandidate');
  jest.advanceTimersByTime(100);
  expect(ws.sendLive).toHaveBeenLastCalledWith({ type: 'LIVE_ANSWER', session: 'session', sdp: mockPeer.localDescription.sdp });
  mockPeer.iceGatheringState = 'complete';
  emit('icegatheringstatechange');
  expect(ws.sendLive).toHaveBeenCalledTimes(2);
  stop();
});

it('cancels a pending relay answer when Live closes', async () => {
  const { receive, emit, ws, stop } = setup(undefined, true);
  receive(remoteOffer);
  await jest.advanceTimersByTimeAsync(1);
  mockPeer.localDescription.sdp = 'a=candidate:1 1 udp 100 192.0.2.1 1000 typ relay\r\n';
  emit('icecandidate');
  stop();
  expect(jest.getTimerCount()).toBe(0);
  expect(ws.sendLive).toHaveBeenLastCalledWith({ type: 'LIVE_STOP', session: 'session' });
});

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
  expect(ws.sendLive).toHaveBeenCalledWith({ type: 'LIVE_START', session: 'session', displayId: '9', followCursor: true });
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
  expect(onScreens.mock.calls[0][0].subscribeCursor).toBeUndefined();
  stop();
});

it('subscribes only on demand and filters cursor events by session, bounds and active display', () => {
  const { receive, ws, onScreens, stop } = setup();
  const cursor = jest.fn();
  const event = { type: 'LIVE_CURSOR' as const, displayId: '3', session: 'session', x: 0.4, y: 0.7 };
  receive({ type: 'LIVE_OFFER', sdp: 'offer', session: 'session', displayId: '3', trackCursor: true,
    displays: [{ id: '3', primary: true, label: 'Desk', width: 1920, height: 1080 }] });
  expect(ws.sendLive).toHaveBeenCalledTimes(1);
  const unsubscribe = onScreens.mock.calls[0][0].subscribeCursor(cursor);
  const track = { type: 'LIVE_TRACK_CURSOR', session: 'session', enabled: true };
  expect(ws.sendLive).toHaveBeenLastCalledWith(track);
  receive({ ...event, displayId: '9' });
  receive({ ...event, session: 'old' });
  receive({ ...event, x: Infinity });
  receive({ ...event, y: -0.1 });
  receive(event);
  expect(cursor).toHaveBeenCalledWith({ x: 0.4, y: 0.7 });
  unsubscribe();
  expect(ws.sendLive).toHaveBeenLastCalledWith({ ...track, enabled: false });
  receive(event);
  expect(cursor).toHaveBeenCalledTimes(1);
  expect(mockPeer.close).not.toHaveBeenCalled();
  stop();
});

it('closes instead of showing a different monitor', () => {
  const { ended, receive } = setup('9');
  receive({ type: 'LIVE_OFFER', session: 'session', sdp: 'offer', displayId: '3' });
  expect(ended).toHaveBeenCalledWith('Selected display unavailable');
  expect(mockPeer.setRemoteDescription).not.toHaveBeenCalled();
});

it('updates the selected display on the same peer only for known displays and the active session', () => {
  const { receive, onScreens, stop } = setup();
  const displays = [
    { id: '3', primary: true, label: 'Desk', width: 1920, height: 1080 },
    { id: '9', primary: false, label: 'Side', width: 1080, height: 1920 },
  ];
  const update = { type: 'LIVE_DISPLAY' as const, session: 'session', displayId: '9', followCursor: true };
  receive(update);
  receive({ type: 'LIVE_OFFER', session: 'session', sdp: 'offer', displayId: '3', displays,
    directTouch: true, followCursor: true });
  receive({ ...update, session: 'old' });
  receive({ ...update, displayId: 'missing' });
  expect(onScreens).toHaveBeenCalledTimes(1);
  receive(update);
  expect(onScreens).toHaveBeenLastCalledWith({ displayId: '9', displays, touchSession: 'session',
    follow: { session: 'session', enabled: true } });
  receive({ ...update, followCursor: false });
  expect(onScreens.mock.calls[2][0].follow.enabled).toBe(false);
  expect(mockPeer.setRemoteDescription).toHaveBeenCalledTimes(1);
  expect(mockPeer.close).not.toHaveBeenCalled();
  stop();
});

it('configures trusted ICE servers for remote video only, before answering', () => {
  const offer = remoteOffer;
  const local = setup();
  local.receive(offer);
  local.stop();
  expect(mockPeer.setConfiguration).not.toHaveBeenCalled();
  const remote = setup(undefined, true);
  remote.receive(offer);
  expect(mockPeer.setConfiguration).toHaveBeenCalledWith({
    iceServers: [{ urls: ['stun:stun.cloudflare.com:3478'] },
      expect.objectContaining({ ...offer.relay, urls: expect.arrayContaining(['turns:turn.cloudflare.com:443?transport=tcp']) })],
  });
  expect(mockPeer.setConfiguration.mock.invocationCallOrder[0]).toBeLessThan(mockPeer.setRemoteDescription.mock.invocationCallOrder[1]);
  remote.stop();
});
