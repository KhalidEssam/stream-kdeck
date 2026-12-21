'use strict';

let switchLiveDisplay;

async function captureDisplay(fail) {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    audio: false,
    video: { width: { max: 1280 }, height: { max: 720 }, frameRate: { max: 30 } },
  });
  const [track] = stream.getVideoTracks();
  track.onended = fail;
  track.contentHint = 'detail';
  return { stream, track };
}

// A separate renderer owns the track and peer. Destroying the window also
// releases both if capture is still starting or the phone disappears.
async function startLive(remote = false) {
  const iceServers = remote ? await window.live.ice() : [];
  const pc = new RTCPeerConnection({ iceServers });
  const fail = () => window.live.status('failed');
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') window.live.status('connected');
    if (['disconnected', 'closed', 'failed'].includes(pc.connectionState)) fail();
  };
  const { stream, track } = await captureDisplay(fail);
  const sender = pc.addTrack(track, stream);
  switchLiveDisplay = async () => {
    const { track: next } = await captureDisplay(fail);
    const previous = sender.track;
    try {
      await sender.replaceTrack(next);
    } catch (error) {
      next.stop();
      throw error;
    }
    previous.stop();
  };
  const params = sender.getParameters();
  if (params.encodings.length) {
    params.encodings[0].maxBitrate = 4_000_000;
    await sender.setParameters(params).catch(() => {});
  }
  window.live.answer(sdp => pc.setRemoteDescription({ type: 'answer', sdp }).catch(fail));
  // Signaling carries one SDP. Collect nearby TCP/TLS alternatives after
  // the first relay, without waiting for unreachable interfaces to time out.
  let offered = false;
  let relayTimer;
  const sendOffer = () => {
    if (offered || !pc.localDescription?.sdp) return;
    offered = true;
    clearTimeout(relayTimer);
    window.live.offer(pc.localDescription.sdp);
  };
  const checkOffer = () => {
    if (offered) return;
    if (pc.iceGatheringState === 'complete') return sendOffer();
    if (remote && !relayTimer && /^a=candidate:.* typ relay\b/m.test(pc.localDescription?.sdp ?? '')) {
      relayTimer = setTimeout(sendOffer, 350);
    }
  };
  pc.onicecandidate = checkOffer;
  pc.onicegatheringstatechange = checkOffer;
  await pc.setLocalDescription(await pc.createOffer());
  checkOffer();
}
