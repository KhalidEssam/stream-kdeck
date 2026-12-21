'use strict';

// Run after the agent build with Electron. Substitute private test windows for
// both displays so this check never captures the developer's desktop.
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
  const side = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await side.loadURL('data:text/html,<body style="background:red">Other display</body>');
  const displays = [source, side].map((win, id) => ({
    id, label: String(id), scaleFactor: 1, size: { width: 800, height: 600 },
    bounds: { x: id * 800, y: 0, width: 800, height: 600 },
  }));
  const sources = [source, side].map((win, id) =>
    Object.defineProperty(win.webContents.mainFrame, 'display_id', { value: String(id) }));
  let cursorX = 799;
  screen.getCursorScreenPoint = () => ({ x: cursorX, y: 10 });
  screen.getAllDisplays = () => displays;
  screen.getPrimaryDisplay = () => displays[0];
  desktopCapturer.getSources = async () => sources;

  const receiver = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await receiver.loadFile(require('node:path').join(__dirname, '../assets/live.html'));
  const checkColor = red => receiver.webContents.executeJavaScript(`(async () => {
    const ctx = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
    for (let i = 0; i < 60; i++) {
      if (window.video?.readyState >= 2) {
        ctx.drawImage(video, 0, 0, 100, 100);
        const [r,g,b] = ctx.getImageData(50, 50, 1, 1).data;
        if (${red} ? r > 180 && g < 60 : g > 80 && b > 80 && r < 60) return true;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return false;
  })()`);
  let offered = false;
  let checkedCursor = false;
  const client = { send: async raw => {
    try {
      const event = JSON.parse(raw);
      if (event.type === 'LIVE_ENDED') {
        if (event.reason !== 'Sharing stopped') fail(event.reason);
        return;
      }
      if (event.type === 'LIVE_CURSOR') {
        if (checkedCursor) return;
        if (event.session !== session || event.displayId !== '0' || event.x !== cursorX / 799 || event.y !== 10 / 599) {
          throw new Error('Incorrect zoom cursor position');
        }
        if (cursorX === 799) {
          cursorX = 400;
          return;
        }
        checkedCursor = true;
        console.log('Zoom received the initial cursor and its movement');
        cursorX = 800;
        return;
      }
      if (event.type === 'LIVE_DISPLAY') {
        const crossingRight = cursorX === 800;
        if (event.displayId !== (crossingRight ? '1' : '0') || !event.followCursor || !await checkColor(crossingRight)) {
          throw new Error('Display failed to decode after crossing');
        }
        if (crossingRight) {
          cursorX = 799;
          return;
        }
        live.handle(client, { type: 'LIVE_STOP', session });
        if (live.active) throw new Error('Session leaked');
        console.log('WebRTC decoded both crossings on one connection and stopped successfully');
        app.exit(0);
        return;
      }
      if (offered) throw new Error('Unexpected renegotiation');
      offered = true;
      const answer = await receiver.webContents.executeJavaScript(`(async () => {
        const pc = new RTCPeerConnection({iceServers:[]});
        window.peer = pc;
        pc.ontrack = ({streams}) => {
          window.video = document.createElement('video');
          video.muted = true;
          video.srcObject = streams[0];
          video.play();
        };
        await pc.setRemoteDescription({type:'offer',sdp:${JSON.stringify(event.sdp)}});
        const gathered = new Promise(resolve => {
          pc.onicegatheringstatechange = () => { if(pc.iceGatheringState === 'complete') resolve(); };
        });
        await pc.setLocalDescription(await pc.createAnswer());
        await gathered;
        return pc.localDescription.sdp;
      })()`);
      live.handle(client, { type: 'LIVE_ANSWER', session, sdp: answer });
      if (!await checkColor(false)) throw new Error('Primary display failed to decode');
      live.handle(client, { type: 'LIVE_TRACK_CURSOR', session, enabled: true });
    } catch (error) { fail(error); }
  } };
  live.handle(client, { type: 'LIVE_START', session, followCursor: true });
  setInterval(() => live.handle(client, { type: 'LIVE_KEEPALIVE', session }), 3000);
}).catch(fail);
