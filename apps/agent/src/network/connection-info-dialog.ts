import { dialogBrand, dialogStyle } from '../dialog-theme';
import { BrowserWindow, clipboard } from 'electron';
import path from 'node:path';
import { getLanWebSocketUrls } from './agent-addresses';
import { attachPairing, type PairingOptions } from './pairing-dialog';

let current: BrowserWindow | undefined;

export function openConnectionInfoDialog(port: number, options: PairingOptions): Promise<void> {
  if (current && !current.isDestroyed()) {
    if (current.isMinimized()) current.restore();
    current.show();
    current.focus();
    if (options.showCode) current.webContents.send('kdeck:show-code');
    return Promise.resolve();
  }
  const urls = getLanWebSocketUrls(port);

  return new Promise((resolve, reject) => {
    const window = new BrowserWindow({
      width: 560,
      height: 660,
      useContentSize: true,
      backgroundColor: '#0d0d13',
      resizable: false,
      center: true,
      title: 'KDeck Agent • Connect your phone',
      autoHideMenuBar: true,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        preload: path.join(__dirname, 'connection-info-preload.js'),
      },
    });

    window.webContents.ipc.handle('kdeck:copy-address', async (_event, index: unknown) => {
      if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= urls.length) {
        throw new Error('Invalid address index');
      }
      await clipboard.writeText(urls[index]);
    });

    current = window;
    attachPairing(window, options);
    window.webContents.on('will-navigate', e => e.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const html = buildHtml(urls, port, options);
    window.on('closed', () => {
      if (current === window) current = undefined;
      resolve();
    });
    void window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => {
      if (window.isDestroyed()) return;
      reject(new Error('Could not open the KDeck pairing window.'));
      window.destroy();
    });
  });
}

function buildHtml(urls: string[], port: number, { pairing, showCode, local }: PairingOptions): string {
  const list = urls.length
    ? urls.map((url, index) => `
      <div class="url-row">
        <input readonly value="${escapeAttr(url)}" aria-label="KDeck Agent address ${index + 1}">
        <button aria-label="Copy address ${index + 1}" aria-live="polite" onclick="copyAddress(${index}, this)">Copy</button>
      </div>
    `).join('')
    : `<p class="warning">No LAN IP address was detected. Make sure Wi-Fi or Ethernet is connected, then restart KDeck Agent.</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
  <style>
    ${dialogStyle}
    .url-list { display: grid; gap: 8px; max-height: 104px; overflow-y: auto; padding: 4px; margin: -4px; }
    .url-row { display: grid; grid-template-columns: 1fr 100px; gap: 8px; }
    .warning { color: #ffbc7c; }
    .port { color: #61dbbc; margin-left: auto; font-size: 13px; }
    .pair { display: flex; gap: 20px; align-items: center; margin: 16px 0 20px; }
    #qr { width: 248px; height: 248px; border-radius: 10px; flex: none; }
    #status { margin: 0 0 12px; }
    .label { font-size: 13px; color: #abaaba; margin-bottom: 10px; }
    .full { background: #21212e; }
    .full:hover { background: #332d4d; }
  </style>
</head>
<body>
  ${dialogBrand(port)}
  <h1>Connect your phone</h1>
  <p>Open KDeck on the same Wi-Fi. ${local ? 'Choose Free controls and scan to allow Files, Calculator, media keys, mouse control and basic typing. For an existing license, first select Activate License from the tray.' : 'Sign in to the same account. Scan to allow remote control and Live screen viewing.'} Only pair a phone you trust.</p>
  <div class="pair">
    <img hidden id="qr" alt="One-time KDeck pairing code">
    <div>
      <p id="status" role="status">${pairing.available ? 'Use a new code to pair another phone.' : 'Pairing unavailable. Check system key storage and restart KDeck Agent.'}</p>
      <button id="pair" ${pairing.available ? '' : 'hidden'}>Show pairing QR</button>
    </div>
  </div>
  <p class="label">If KDeck cannot find this PC, enter an address manually.</p>
  <div class="url-list">${list}</div>
  <button class="full" onclick="window.close()">Done</button>
  <script>
    const qr = document.getElementById('qr');
    const pair = document.getElementById('pair');
    const statusText = document.getElementById('status');
    function hideCode(message) {
      qr.hidden = true;
      qr.removeAttribute('src');
      pair.textContent = 'Show new QR';
      statusText.textContent = message;
    }
    async function showCode() {
      if (pair.disabled || pair.hidden) return;
      pair.disabled = true;
      try {
        const src = await window.kdeck.pairPhone();
        if (!src) throw new Error();
        qr.src = src;
        qr.hidden = false;
        statusText.textContent = 'One use only. Expires in 2 minutes. Keep this code private.';
        pair.textContent = 'Refresh QR';
      } catch {
        hideCode('Could not create a code. Try again or restart KDeck Agent.');
      } finally {
        pair.disabled = false;
      }
    }
    pair.onclick = showCode;
    window.kdeck.onCodeEnded(paired => hideCode(paired ? 'Phone paired. You can close this window.' : 'Code no longer active.'));
    window.kdeck.onShowCode(showCode);
    if (${showCode}) showCode();
    async function copyAddress(index, button) {
      const old = button.textContent;
      button.disabled = true;
      try {
        await window.kdeck.copyAddress(index);
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Copy failed';
      }
      setTimeout(() => {
        button.textContent = old;
        button.disabled = false;
      }, 1200);
    }
  </script>
</body>
</html>`;
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
