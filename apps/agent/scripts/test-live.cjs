'use strict';

// Run after the agent build with Electron. Substitute a private test window for
// the primary display so this check never captures the developer's desktop.
const { app, BrowserWindow, desktopCapturer, screen } = require('electron');
const { ScreenStreamService } = require('../dist/streaming/screen-stream.service');
const { PairingService } = require('../dist/websocket/pairing.service');
const { openConnectionInfoDialog } = require('../dist/network/connection-info-dialog');
const { randomUUID } = require('node:crypto');
const { mkdtempSync } = require('node:fs');
const { join } = require('node:path');

app.setPath('userData', mkdtempSync(join(app.getPath('temp'), 'kdeck-live-test-')));

const session = randomUUID();
const live = new ScreenStreamService({ pairing: false }, {
  moveToDisplay() { fail('Initial Live session attempted to move the cursor'); },
});
const fail = error => {
  console.error(error);
  app.exit(1);
};
setTimeout(() => fail('WebRTC timed out'), 25000);

app.on('web-contents-created', (_, web) => {
  web.on('preload-error', (_ev, _path, error) => fail(error));
  web.on('console-message', details => {
    if (details.level === 'error') console.error(details.message);
  });
});

app.whenReady().then(async () => {
  const pairing = new PairingService();
  const restored = new PairingService();
  await pairing.onModuleInit();
  await restored.onModuleInit();
  if (pairing.invite(() => {}).desktop !== restored.invite(() => {}).desktop) {
    throw new Error('Could not restore the protected desktop identity');
  }
  console.log('Protected desktop identity restored');
  const source = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await source.loadURL('data:text/html,<body style="background:teal">KDeck test</body>');
  const closed = openConnectionInfoDialog(3001, { pairing, stopLive: () => {}, showCode: true });
  const dialog = BrowserWindow.getAllWindows().find(win => win !== source);
  dialog.hide();
  const rendered = await dialog.webContents.executeJavaScript(`(async () => {
    const img = document.querySelector('#qr');
    for (let i = 0; i < 50; i++) {
      if (img && !img.hidden && img.naturalWidth > 0 && img.clientWidth > 0) return true;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return false;
  })()`);
  if (!rendered || !pairing.pairing) throw new Error('Pairing QR failed to render');
  dialog.close();
  await closed;
  if (pairing.pairing) throw new Error('Pairing code still valid after window closed');
  console.log('Pairing code rendered and invalidated on close');
  const frame = source.webContents.mainFrame;
  Object.defineProperty(frame, 'display_id', { value: String(screen.getPrimaryDisplay().id) });
  desktopCapturer.getSources = async () => [frame];

  const receiver = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await receiver.loadFile(require('node:path').join(__dirname, '../assets/live.html'));
  const client = { send: async raw => {
    try {
      const event = JSON.parse(raw);
      if (event.type === 'LIVE_ENDED') {
        if (event.reason !== 'Sharing stopped') fail(event.reason);
        return;
      }
      const answer = await receiver.webContents.executeJavaScript(`(async () => {
        const pc = new RTCPeerConnection({iceServers:[]});
        window.peer = pc;
        await pc.setRemoteDescription({type:'offer',sdp:${JSON.stringify(event.sdp)}});
        const gathered = new Promise(resolve => {
          pc.onicegatheringstatechange = () => { if(pc.iceGatheringState === 'complete') resolve(); };
        });
        await pc.setLocalDescription(await pc.createAnswer());
        await gathered;
        return pc.localDescription.sdp;
      })()`);
      live.handle(client, { type: 'LIVE_ANSWER', session, sdp: answer });
      const frames = await receiver.webContents.executeJavaScript(`(async () => {
        for (let i = 0; i < 60; i++) {
          for (const stat of (await peer.getStats()).values()) {
            if (stat.type === 'inbound-rtp' && stat.framesDecoded > 0) return stat.framesDecoded;
          }
          await new Promise(resolve => setTimeout(resolve, 200));
        }
        return 0;
      })()`);
      if (!frames) throw new Error('No decoded frames');
      live.handle(client, { type: 'LIVE_STOP', session });
      if (live.active) throw new Error('Session leaked');
      console.log('WebRTC decoded frames and stopped successfully:', frames);
      app.exit(0);
    } catch (error) { fail(error); }
  } };
  live.handle(client, { type: 'LIVE_START', session });
  setInterval(() => live.handle(client, { type: 'LIVE_KEEPALIVE', session }), 3000);
}).catch(fail);
