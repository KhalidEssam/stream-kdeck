import { dialogBrand, dialogStyle } from '../dialog-theme';
import { BrowserWindow, clipboard } from 'electron';
import path from 'node:path';
import { getLanWebSocketUrls } from './agent-addresses';

export function openConnectionInfoDialog(port: number): Promise<void> {
  const urls = getLanWebSocketUrls(port);

  return new Promise((resolve) => {
    const window = new BrowserWindow({
      width: 520,
      height: 450,
      useContentSize: true,
      backgroundColor: '#0d0d13',
      resizable: false,
      center: true,
      title: 'KDeck Agent address',
      webPreferences: {
        preload: path.join(__dirname, 'connection-info-preload.js'),
      },
    });

    window.webContents.ipc.handle('kdeck:copy-address', async (_event, index: unknown) => {
      if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= urls.length) {
        throw new Error('Invalid address index');
      }
      await clipboard.writeText(urls[index]);
    });

    window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(buildHtml(urls, port))}`);
    window.on('closed', resolve);
  });
}

function buildHtml(urls: string[], port: number): string {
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
  <style>
    ${dialogStyle}
    .url-list { display: grid; gap: 10px; max-height: 168px; overflow-y: auto; padding: 4px; margin: -4px; }
    .url-row { display: grid; grid-template-columns: 1fr 100px; gap: 8px; }
    .warning { color: #ffbc7c; }
    .port { color: #61dbbc; margin-left: auto; font-size: 13px; }
    .full { background: #21212e; }
    .full:hover { background: #332d4d; }
  </style>
</head>
<body>
  ${dialogBrand(port)}
  <h1>Connect your phone</h1>
  <p>Use the same Wi-Fi network on both devices. If discovery fails, enter the matching address under <strong>Connect manually</strong> on your phone.</p>
  <div class="url-list">${list}</div>
  <button class="full" onclick="window.close()">Done</button>
  <script>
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
