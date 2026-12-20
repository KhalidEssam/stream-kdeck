import { dialogBrand, dialogStyle } from '../dialog-theme';
import { Injectable } from '@nestjs/common';
import { BrowserWindow, ipcMain } from 'electron';
import { LicenseActivationError, LicenseService } from './license.service';

@Injectable()
export class ActivationDialogService {
  private window: BrowserWindow | null = null;
  private activatedCallbacks: Array<() => void> = [];

  onActivated(cb: () => void): void {
    this.activatedCallbacks.push(cb);
  }

  constructor(private readonly licenseService: LicenseService) {
    ipcMain.handle('cs:activate', async (_event, key: string) => {
      return this.handleActivation(key);
    });
  }

  open(): void {
    if (this.window && !this.window.isDestroyed()) {
      this.window.focus();
      return;
    }

    this.window = new BrowserWindow({
      width:     480,
      height:    390,
      useContentSize: true,
      backgroundColor: '#0d0d13',
      resizable: false,
      center:    true,
      title:     'Activate KDeck',
      webPreferences: {
        nodeIntegration:  true,
        contextIsolation: false,
      },
    });

    this.window.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(this.buildHtml())}`,
    );
    this.window.on('closed', () => { this.window = null; });
  }

  private async handleActivation(key: string): Promise<{ success: boolean; error?: string }> {
    try {
      await this.licenseService.activateWithLicenseKey(key);
      this.activatedCallbacks.forEach((cb) => cb());
      this.window?.close();
      return { success: true };
    } catch (error) {
      if (error instanceof LicenseActivationError) {
        console.error(`[License] Activation failed - HTTP ${error.status ?? 'n/a'}, code: ${error.code}`);
        const msg: Record<string, string> = {
          INVALID_KEY:               'Invalid license key. Check your purchase email.',
          REVOKED:                   'This license has been revoked. Contact support.',
          DEVICE_MISMATCH:           'Key is already activated on another machine. Contact support.',
          USER_NOT_FOUND:            'Account not found for this license. Contact support.',
          SESSION_GENERATION_FAILED: 'Server error creating session. Contact support.',
          AGENT_NOT_CONFIGURED:      'Agent not configured. Set KDECK_API_URL in .env file.',
          NETWORK_ERROR:             'Check your internet connection and try again.',
        };
        return { success: false, error: msg[error.code] ?? `Activation failed (${error.code}). Contact support.` };
      }
      return { success: false, error: 'Check your internet connection and try again.' };
    }
  }

  private buildHtml(): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <style>
    ${dialogStyle}
    label { display: block; font-weight: 600; margin-bottom: 6px; }
    #err { color: #ff858f; }
    #ok { color: #61dbbc; }
    #err:not(:empty), #ok:not(:empty) { margin-top: 8px; }
  </style>
</head>
<body>
  ${dialogBrand()}
  <h1>Activate this desktop</h1>
  <p>Find your key in your purchase email or KDeck dashboard.</p>
  <form onsubmit="event.preventDefault(); go()">
    <label for="k">License key</label>
    <input id="k" type="text" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" autocomplete="off" spellcheck="false">
    <div id="err" role="alert"></div>
    <div id="ok" role="status"></div>
    <button id="btn" class="full" type="submit">Activate</button>
  </form>
  <script>
    const { ipcRenderer } = require('electron');
    async function go() {
      const key = document.getElementById('k').value.trim();
      const btn = document.getElementById('btn');
      const err = document.getElementById('err');
      const ok  = document.getElementById('ok');
      if (!key) { err.textContent = 'Please enter your license key.'; return; }
      btn.disabled = true; btn.textContent = 'Activating...';
      err.textContent = ''; ok.textContent = '';
      const result = await ipcRenderer.invoke('cs:activate', key).catch(() => ({
        success: false, error: 'Could not reach KDeck Agent. Try again.'
      }));
      if (result.success) {
        ok.textContent = 'Activated! You can close this window.';
        btn.textContent = 'Done';
      } else {
        err.textContent = result.error;
        btn.disabled = false; btn.textContent = 'Activate';
      }
    }
  </script>
</body>
</html>`;
  }
}
