import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const renderer = readFileSync(join(__dirname, '../assets/live.js'), 'utf8');
const relay = 'a=candidate:2 1 udp 90 192.0.2.2 1001 typ relay raddr 0.0.0.0\r\n';

async function start(remote: boolean) {
  const offer = jest.fn();
  const pc = {
    iceGatheringState: 'gathering',
    localDescription: { sdp: 'v=0\r\na=candidate:1 1 udp 100 192.0.2.1 1000 typ host\r\n' },
    onicecandidate: () => {},
    onicegatheringstatechange: () => {},
    addTrack: () => ({ getParameters: () => ({ encodings: [] }) }),
    createOffer: async () => ({}),
    setLocalDescription: async () => {},
  };
  await runInNewContext(renderer + '\nstartLive(remote)', {
    remote, setTimeout, clearTimeout,
    window: { live: { offer, answer: jest.fn(), ice: async () => [] } },
    navigator: { mediaDevices: { getDisplayMedia: async () => ({ getVideoTracks: () => [{}] }) } },
    RTCPeerConnection: jest.fn(() => pc),
  });
  return { pc, offer };
}

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

it('offers a relay before stalled interfaces finish and includes nearby alternatives only once', async () => {
  const { pc, offer } = await start(true);
  pc.onicecandidate();
  jest.advanceTimersByTime(500);
  expect(offer).not.toHaveBeenCalled();
  pc.localDescription.sdp += relay;
  pc.onicecandidate();
  jest.advanceTimersByTime(250);
  expect(offer).not.toHaveBeenCalled();
  pc.localDescription.sdp += relay.replace('1001', '1002');
  pc.onicecandidate();
  jest.advanceTimersByTime(100);
  expect(offer).toHaveBeenCalledWith(pc.localDescription.sdp);
  pc.iceGatheringState = 'complete';
  pc.onicegatheringstatechange();
  expect(offer).toHaveBeenCalledTimes(1);
});

it.each([true, false])('sends immediately on completion with remote=%s', async remote => {
  const { pc, offer } = await start(remote);
  if (remote) pc.localDescription.sdp += relay;
  pc.onicecandidate();
  expect(offer).not.toHaveBeenCalled();
  pc.iceGatheringState = 'complete';
  pc.onicegatheringstatechange();
  expect(offer).toHaveBeenCalledWith(pc.localDescription.sdp);
  expect(jest.getTimerCount()).toBe(0);
  pc.onicecandidate();
  expect(offer).toHaveBeenCalledTimes(1);
});
