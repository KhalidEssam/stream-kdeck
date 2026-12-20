'use strict';

// A separate renderer owns the track and peer. Destroying the window also
// releases both if capture is still starting or the phone disappears.
async function startLive() {
  const pc = new RTCPeerConnection({ iceServers: [] });
  const fail = () => window.live.status('failed');
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') window.live.status('connected');
    if (['disconnected', 'closed', 'failed'].includes(pc.connectionState)) fail();
  };
  const stream = await navigator.mediaDevices.getDisplayMedia({
    audio: false,
    video: { width: { max: 1280 }, height: { max: 720 }, frameRate: { max: 30 } },
  });
  const [track] = stream.getVideoTracks();
  track.onended = fail;
  track.contentHint = 'detail';
  const sender = pc.addTrack(track, stream);
  const params = sender.getParameters();
  if (params.encodings.length) {
    params.encodings[0].maxBitrate = 4_000_000;
    await sender.setParameters(params).catch(() => {});
  }
  window.live.answer(sdp => pc.setRemoteDescription({ type: 'answer', sdp }).catch(fail));
  // No STUN/TURN. Gather host candidates into the offer before sending it.
  pc.onicegatheringstatechange = () => {
    if (pc.iceGatheringState === 'complete') window.live.offer(pc.localDescription.sdp);
  };
  await pc.setLocalDescription(await pc.createOffer());
}
