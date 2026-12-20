import type { BrowserWindow } from 'electron';
import QRCode from 'qrcode';
import { PAIRING_TIMEOUT_MS, PairingService } from '../websocket/pairing.service';

export interface PairingOptions {
  pairing: PairingService;
  stopLive: () => void;
  showCode: boolean;
  local?: boolean;
}

// Keep the one-time credential out of the window URL and navigation history.
export function attachPairing(window: BrowserWindow, { pairing, stopLive }: PairingOptions) {
  let activeToken: string | undefined;
  window.setContentProtection(true);
  window.on('closed', () => {
    if (activeToken) pairing.cancelInvite(activeToken);
  });
  window.webContents.ipc.handle('kdeck:pair-phone', async event => {
    if (event.senderFrame !== window.webContents.mainFrame || !pairing.available) return null;
    stopLive();
    const invite = pairing.invite(paired => {
      clearTimeout(timer);
      activeToken = undefined;
      if (!window.isDestroyed()) window.webContents.send('kdeck:code-ended', paired);
    });
    activeToken = invite.token;
    const timer = setTimeout(() => pairing.cancelInvite(invite.token), PAIRING_TIMEOUT_MS);
    try {
      const image = await QRCode.toDataURL(JSON.stringify(invite), { width: 248, margin: 4 });
      return activeToken === invite.token ? image : null;
    } catch {
      pairing.cancelInvite(invite.token);
      return null;
    }
  });
}
