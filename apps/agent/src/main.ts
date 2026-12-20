import { app, Tray, Menu, dialog, nativeImage, powerMonitor, screen } from 'electron';
import { PairingService } from './websocket/pairing.service';
import { WsGateway } from './websocket/ws.gateway';
import { ScreenStreamService } from './streaming/screen-stream.service';
import fs from 'fs';
import path from 'path';
import { bootstrapNestJS } from './nestjs';
import { LicenseService } from './license/license.service';
import { ActivationDialogService } from './license/activation-dialog.service';
import { configureAgentAutoUpdates, type AgentUpdaterHandle } from './updater/agent-updater';
import { openConnectionInfoDialog } from './network/connection-info-dialog';

let tray: Tray | null = null;
let updater: AgentUpdaterHandle | null = null;

app.whenReady().then(startAgent).catch(reportStartupFailure);

async function startAgent(): Promise<void> {
  app.dock?.hide();

  process.env.USER_DATA_PATH = app.getPath('userData');

  const { nestApp, port } = await bootstrapNestJS();
  const live = nestApp.get(ScreenStreamService);
  const pairing = nestApp.get(PairingService);
  const gateway = nestApp.get(WsGateway);
  const lock = () => {
    pairing.cancelInvite();
    live.setLocked(true);
  };
  const unlock = () => live.setLocked(powerMonitor.getSystemIdleState(1) === 'locked');
  unlock();
  powerMonitor.on('lock-screen', lock);
  powerMonitor.on('suspend', lock);
  powerMonitor.on('unlock-screen', () => live.setLocked(false));
  powerMonitor.on('resume', unlock);
  screen.on('display-added', () => live.stop('Display added. Restart Live to choose a screen.'));
  screen.on('display-removed', () => live.stop('Display disconnected'));
  screen.on('display-metrics-changed', () => live.stop('Display changed'));
  app.on('before-quit', () => live.stop());
  const showConnection = (showCode: boolean) =>
    openConnectionInfoDialog(port, { pairing, showCode, stopLive: () => live.stop() })
      .catch(() => dialog.showErrorBox('KDeck', 'Could not open the pairing window. Restart KDeck Agent.'));

  const licenseService   = nestApp.get(LicenseService);
  const activationDialog = nestApp.get(ActivationDialogService);
  const updateHandle = configureAgentAutoUpdates();
  updater = updateHandle;

  const buildTrayMenu = () =>
    Menu.buildFromTemplate([
      { label: `KDeck Agent v${app.getVersion()}`, enabled: false },
      { label: 'Pair a phone…', enabled: pairing.available, click: () => void showConnection(true) },
      { label: 'Show address…', click: () => void showConnection(false) },
      { label: 'Forget all phones…', click: async () => {
        const result = await dialog.showMessageBox({
          message: 'Disconnect all phones and require a new pairing code?',
          buttons: ['Cancel', 'Forget all phones'], cancelId: 0, defaultId: 0,
        });
        if (result.response === 1) {
          try { gateway.forgetPhones(); }
          catch { dialog.showErrorBox('KDeck', 'Could not update paired phones.'); }
        }
      } },
      { label: 'Stop sharing screen', visible: live.active, click: () => live.stop() },
      { type: 'separator' },
      {
        label:   licenseService.isLicensed() ? 'Licensed ✓' : 'Activate License…',
        enabled: !licenseService.isLicensed(),
        click:   () => activationDialog.open(),
      },
      { type: 'separator' },
      { label: `Updates: ${updateHandle.enabled ? updateHandle.channel : 'disabled'}`, enabled: false },
      {
        label:   'Check for Updates',
        enabled: updateHandle.enabled,
        click:   () => { void updateHandle.checkNow(); },
      },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ]);

  const iconPath = path.join(__dirname, '../assets/icon.png');
  try {
    tray = new Tray(iconPath);
    const normalIcon = nativeImage.createFromPath(iconPath).resize({ width: 32, height: 32 });
    const pixels = normalIcon.toBitmap();
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        if ((x - 23) ** 2 + (y - 9) ** 2 <= 81) pixels.set([70, 65, 255, 255], (y * 32 + x) * 4);
      }
    }
    const sharingIcon = nativeImage.createFromBitmap(pixels, { width: 32, height: 32 });
    live.onChange = () => {
      tray?.setImage(live.active ? sharingIcon : normalIcon);
      tray?.setToolTip(live.active ? 'KDeck • Sharing screen' : 'KDeck Agent');
      tray?.setContextMenu(buildTrayMenu());
    };
    live.onChange();
  } catch {
    live.disabled = true;
    console.warn('[Agent] Could not load tray icon — continuing without tray');
  }

  activationDialog.onActivated(() => {
    tray?.setContextMenu(buildTrayMenu());
  });

  const requestedPairing = !app.isPackaged && process.argv.includes(`--pair-phone=${port}`);
  await showConnection((requestedPairing || !pairing.hasPhones) && powerMonitor.getSystemIdleState(1) !== 'locked');

  if (!licenseService.hasRefreshToken()) {
    activationDialog.open();
  }
}

function reportStartupFailure(error: unknown): void {
  const detail = formatError(error);
  let message = detail;
  try {
    const logPath = path.join(app.getPath('userData'), 'startup-error.log');
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.writeFileSync(logPath, `[${new Date().toISOString()}]\n${detail}\n`, 'utf8');
    message = `${detail}\n\nA startup log was written to:\n${logPath}`;
  } catch {
    // Keep the original error visible even if logging fails.
  }

  dialog.showErrorBox('KDeck Agent failed to start', message);
  app.quit();
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.stack || error.message;
  }
  return String(error);
}

app.on('window-all-closed', () => { /* tray-only - stay alive */ });
app.on('before-quit', () => {
  updater?.dispose();
  updater = null;
});
