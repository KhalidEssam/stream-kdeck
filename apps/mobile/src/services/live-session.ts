import { getPairingCrypto, getWebRTC } from './native-features';
import type { WebSocketService } from './websocket.service';

import type { LiveDisplay } from '../../../../packages/shared/src/paired-channel';

type LiveSocket = Pick<WebSocketService, 'isConnected' | 'onLive' | 'sendLive'>;

export type LiveScreens = { displays: LiveDisplay[]; displayId: string; touchSession?: string };

export function startLiveSession(
  ws: LiveSocket, show: (url: string) => void, ended: (reason: string) => void,
  options: { displayId?: string; onScreens?: (screens: LiveScreens) => void } = {},
) {
  if (!ws.isConnected()) throw new Error('Desktop disconnected');
  const { RTCPeerConnection } = getWebRTC();
  const session = getPairingCrypto().randomUUID();
  const pc = new RTCPeerConnection({ iceServers: [] });
  let closed = false;
  let offered = false;
  let answered = false;
  let video: string | undefined;
  const timeout = setTimeout(() => close('Video connection timed out'), 22000);
  const heartbeat = setInterval(() => {
    if (!ws.isConnected()) return close('Desktop disconnected');
    ws.sendLive({ type: 'LIVE_KEEPALIVE', session });
  }, 3000);

  function close(reason = '') {
    if (closed) return;
    closed = true;
    clearTimeout(timeout);
    clearInterval(heartbeat);
    unsubscribe();
    pc.close();
    ws.sendLive({ type: 'LIVE_STOP', session });
    if (reason) ended(reason);
  }

  function display() {
    if (!closed && video && pc.connectionState === 'connected') {
      clearTimeout(timeout);
      show(video);
    }
  }

  function sendAnswer() {
    if (closed || answered || pc.iceGatheringState !== 'complete' || !pc.localDescription?.sdp) return;
    answered = true;
    ws.sendLive({ type: 'LIVE_ANSWER', session, sdp: pc.localDescription.sdp });
  }

  async function answer(sdp: string) {
    await pc.setRemoteDescription({ type: 'offer', sdp });
    if (closed) return;
    const local = await pc.createAnswer();
    if (closed) return;
    await pc.setLocalDescription(local);
    sendAnswer();
  }

  const unsubscribe = ws.onLive(event => {
    if (closed || event.session !== session) return;
    if (event.type === 'LIVE_ENDED') return close(event.reason || 'Sharing stopped');
    if (offered || typeof event.sdp !== 'string' || event.sdp.length > 65536) return close('Invalid video offer');
    if (options.displayId !== undefined && event.displayId !== options.displayId) {
      return close('Selected display unavailable');
    }
    if (event.displayId && Array.isArray(event.displays)) {
      const displays = event.displays.filter(d => d && typeof d.id === 'string' && typeof d.label === 'string' &&
        Number.isFinite(d.width) && d.width > 0 && Number.isFinite(d.height) && d.height > 0);
      if (displays.some(d => d.id === event.displayId)) {
        options.onScreens?.({
          displays, displayId: event.displayId,
          touchSession: event.directTouch === true ? session : undefined,
        });
      }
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
  pc.addEventListener('icegatheringstatechange', sendAnswer);
  ws.sendLive({ type: 'LIVE_START', session, displayId: options.displayId });
  return () => close();
}
