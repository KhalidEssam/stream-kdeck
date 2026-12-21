import { getPairingCrypto, getWebRTC } from './native-features';
import type { Point } from '../lib/liveGestures';
import type { WebSocketService } from './websocket.service';

import { liveIceServers, type LiveDisplay } from '../../../../packages/shared/src/paired-channel';

type LiveSocket = Pick<WebSocketService, 'isConnected' | 'onLive' | 'sendLive'> & { readonly remote?: boolean };

export type LiveScreens = {
  displays: LiveDisplay[];
  displayId: string;
  touchSession?: string;
  subscribeCursor?: (listener: (point: Point) => void) => () => void;
  follow?: { session: string; enabled: boolean };
};

export function startLiveSession(
  ws: LiveSocket, show: (url: string) => void, ended: (reason: string) => void,
  options: { displayId?: string; followCursor?: boolean; onScreens?: (screens: LiveScreens) => void } = {},
) {
  if (!ws.isConnected()) throw new Error('Desktop disconnected');
  const { RTCPeerConnection } = getWebRTC();
  const session = getPairingCrypto().randomUUID();
  const pc = new RTCPeerConnection({ iceServers: [] });
  let closed = false;
  let offered = false;
  let answered = false;
  let relayTimer: ReturnType<typeof setTimeout> | undefined;
  let video: string | undefined;
  let screens: LiveScreens | undefined;
  let cursorListener: ((point: Point) => void) | undefined;
  const timeout = setTimeout(() => close('Video connection timed out'), 22000);
  const heartbeat = setInterval(() => {
    if (!ws.isConnected()) return close('Desktop disconnected');
    ws.sendLive({ type: 'LIVE_KEEPALIVE', session });
  }, 3000);

  function close(reason = '') {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    clearTimeout(relayTimer);
    clearInterval(heartbeat);
    unsubscribe();
    pc.close();
    ws.sendLive({ type: 'LIVE_STOP', session });
    if (reason) ended(reason);
  }

  function subscribeCursor(listener: (point: Point) => void) {
    if (closed) return () => {};
    cursorListener = listener;
    ws.sendLive({ type: 'LIVE_TRACK_CURSOR', session, enabled: true });
    return () => {
      if (cursorListener !== listener) return;
      cursorListener = undefined;
      if (!closed) ws.sendLive({ type: 'LIVE_TRACK_CURSOR', session, enabled: false });
    };
  }

  function display() {
    if (!closed && video && pc.connectionState === 'connected') {
      clearTimeout(timeout);
      show(video);
    }
  }

  function sendAnswer() {
    if (closed || answered || !pc.localDescription?.sdp) return;
    answered = true;
    clearTimeout(relayTimer);
    ws.sendLive({ type: 'LIVE_ANSWER', session, sdp: pc.localDescription.sdp });
  }

  function checkAnswer() {
    if (closed || answered) return;
    if (pc.iceGatheringState === 'complete') return sendAnswer();
    // Match the desktop's single-offer strategy. Wait briefly for alternate
    // relay transports, but don't block on unreachable network interfaces.
    if (ws.remote && !relayTimer && /^a=candidate:.* typ relay\b/m.test(pc.localDescription?.sdp ?? '')) {
      relayTimer = setTimeout(sendAnswer, 350);
    }
  }

  async function answer(sdp: string) {
    await pc.setRemoteDescription({ type: 'offer', sdp });
    if (closed) return;
    const local = await pc.createAnswer();
    if (closed) return;
    await pc.setLocalDescription(local);
    checkAnswer();
  }

  const unsubscribe = ws.onLive(event => {
    if (closed || event.session !== session) return;
    if (event.type === 'LIVE_ENDED') return close(event.reason || 'Sharing stopped');
    if (event.type === 'LIVE_CURSOR') {
      const { x, y } = event;
      if (screens?.displayId === event.displayId && Number.isFinite(x) && x >= 0 && x <= 1 &&
          Number.isFinite(y) && y >= 0 && y <= 1) cursorListener?.({ x, y });
      return;
    }
    if (event.type === 'LIVE_DISPLAY') {
      if (!screens?.follow || typeof event.followCursor !== 'boolean' ||
          !screens.displays.some(d => d.id === event.displayId)) return;
      screens = { ...screens, displayId: event.displayId, follow: { session, enabled: event.followCursor } };
      options.onScreens?.(screens);
      return;
    }
    if (offered || typeof event.sdp !== 'string' || event.sdp.length > 65536) return close('Invalid video offer');
    if (options.displayId !== undefined && event.displayId !== options.displayId) {
      return close('Selected display unavailable');
    }
    if (event.displayId && Array.isArray(event.displays)) {
      const displays = event.displays.filter(d => d && typeof d.id === 'string' && typeof d.label === 'string' &&
        Number.isFinite(d.width) && d.width > 0 && Number.isFinite(d.height) && d.height > 0);
      if (displays.some(d => d.id === event.displayId)) {
        screens = {
          displays, displayId: event.displayId,
          subscribeCursor: event.trackCursor === true ? subscribeCursor : undefined,
          touchSession: event.directTouch === true ? session : undefined,
          follow: typeof event.followCursor === 'boolean' ? { session, enabled: event.followCursor } : undefined,
        };
        options.onScreens?.(screens);
      }
    }
    if (ws.remote) {
      if (event.relay === undefined) return close('Remote video requires an updated agent');
      try { pc.setConfiguration({ iceServers: liveIceServers(event.relay) }); }
      catch { return close('Remote video configuration failed'); }
    }
    offered = true;
    void answer(event.sdp).catch(() => close('Could not connect video'));
  });
  pc.addEventListener('track', event => {
    if (event.track?.kind !== 'video' || !event.streams[0]) return;
    video = event.streams[0].toURL();
    display();
  });
  pc.addEventListener('connectionstatechange', () => {
    if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) close('Video disconnected');
    else display();
  });
  pc.addEventListener('icecandidate', checkAnswer);
  pc.addEventListener('icegatheringstatechange', checkAnswer);
  ws.sendLive({ type: 'LIVE_START', session, displayId: options.displayId, followCursor: options.followCursor ?? true });
  return () => close();
}
