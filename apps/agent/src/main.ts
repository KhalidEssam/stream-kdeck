import { releaseFeatures } from '@control-surface/shared';
import { ConsentStoreService } from './context/consent-store.service';
import { app, Tray, Menu, dialog, nativeImage, powerMonitor, screen, shell } from 'electron';
import { PairingService } from './websocket/pairing.service';
import { WsGateway } from './websocket/ws.gateway';
import { ScreenStreamService } from './streaming/screen-stream.service';
import fs from 'fs';
import path from 'path';
import { bootstrapNestJS } from './nestjs';
import { LicenseService } from './license/license.service';
import { ActivationDialogService } from './license/activation-dialog.service';
import { configureAgentAutoUpdates, type AgentUpdaterHandle } from './updater/agent-updater';
import { RemoteAgent } from './network/remote-agent';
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
  const licenseService = nestApp.get(LicenseService);
  live.fetchRelay = () => licenseService.remoteIce();
  const remote = new RemoteAgent(licenseService, pairing,
    (socket, allowed) => gateway.acceptSocket(socket, allowed), () => live.onChange?.());
  licenseService.onClaimsChanged(() => remote.check());
  const lock = () => {
    remote.stop();
    gateway.setLocked(true);
    live.setLocked(true);
  };
  const unlock = () => {
    const locked = powerMonitor.getSystemIdleState(1) === 'locked';
    gateway.setLocked(locked);
    live.setLocked(locked);
  };
  unlock();
  powerMonitor.on('lock-screen', lock);
  powerMonitor.on('suspend', lock);
  powerMonitor.on('unlock-screen', unlock);
  powerMonitor.on('resume', unlock);
  screen.on('display-added', () => live.stop('Display added. Restart Live to choose a screen.'));
  screen.on('display-removed', () => live.stop('Display disconnected'));
  screen.on('display-metrics-changed', () => live.stop('Display changed'));
  app.on('before-quit', () => { remote.stop(); live.stop(); });
  const showConnection = (showCode: boolean) =>
    openConnectionInfoDialog(port, { pairing, showCode, local: gateway.localMode, stopLive: () => live.stop() })
      .catch(() => dialog.showErrorBox('KDeck', 'Could not open the pairing window. Restart KDeck Agent.'));

  const consentStore = nestApp.get(ConsentStoreService);
  const activationDialog = nestApp.get(ActivationDialogService);
  const recheck = () => {
    remote.check();
    gateway.enforceOfflineLimit();
    void licenseService.refreshSession().catch(() => console.warn('[Agent] Account check unavailable'))
      .finally(() => gateway.enforceOfflineLimit());
  };
  const timer = setInterval(recheck, 60_000);
  powerMonitor.on('resume', recheck);
  app.on('before-quit', () => clearInterval(timer));
  const updateHandle = configureAgentAutoUpdates();
  updater = updateHandle;

  function openHelp(page: 'setup' | 'privacy' | 'terms' | 'delete-account') {
    const url = 'https://kdeck.rwaq.app/' + page;
    void shell.openExternal(url).catch(() => dialog.showErrorBox('KDeck', 'Open ' + url + ' in your browser.'));
  }

  const buildTrayMenu = () =>
    Menu.buildFromTemplate([
      { label: `KDeck Agent v${app.getVersion()}`, enabled: false },
      { label: 'Pair a phone…', enabled: pairing.available, click: () => void showConnection(true) },
      { label: remote.enabled ? 'Turn off remote access (' + remote.status + ')' :
          remote.status === 'unavailable' ? 'Remote access unavailable. Retry…' : 'Enable remote access…',
        visible: !gateway.localMode, click: async () => {
          if (remote.enabled) return remote.stop();
          if (!remote.available) {
            await dialog.showMessageBox({ message: 'Sign in and pair a phone on your home network first.' });
            return;
          }
          const account = licenseService.getUserId();
          const result = await dialog.showMessageBox({
            message: 'Allow remote access to this desktop?',
            detail: 'Phones already paired to your KDeck account can control this PC and view Live over the internet. Access ends when you lock, suspend or quit. You can turn it off here at any time.\n\nDesktop ID ends in ' + pairing.desktopId.slice(-8),
            buttons: ['Cancel', 'Enable remote access'], defaultId: 0, cancelId: 0,
          });
          if (result.response === 1 && account === licenseService.getUserId() &&
              powerMonitor.getSystemIdleState(1) !== 'locked') remote.start();
        } },
      { label: 'Help and policies', submenu: [
        { label: 'Setup guide', click: () => openHelp('setup') },
        { label: 'Privacy policy', click: () => openHelp('privacy') },
        { label: 'Terms of service', click: () => openHelp('terms') },
        { label: 'Delete account', click: () => openHelp('delete-account') },
      ] },
      { label: 'Show address…', click: () => void showConnection(false) },
      { label: 'Review AI permissions…', visible: !gateway.localMode && releaseFeatures.ai, click: async () => {
        const grants = consentStore.getAll().filter(p => p.accountId === licenseService.getUserId());
        const detail = grants.map(p => [
          'Phone …' + p.phoneId.slice(-6), p.providerId, p.packId, p.toolId, p.scope,
        ].join(' · ')).join('\n');
        const result = await dialog.showMessageBox({
          message: 'AI read permissions on this desktop',
          detail: (detail || 'No saved permissions for this account.') +
            '\n\nEvery cloud send needs separate approval. Revoking clears all phones and cancels pending requests.',
          buttons: ['Close', 'Revoke all'], cancelId: 0, defaultId: 0,
        });
        if (result.response === 1) {
          try { gateway.revokePermissions(); }
          catch { dialog.showErrorBox('KDeck', 'Could not remove saved permissions from disk. Check data folder access.'); }
        }
      } },
      { label: 'Forget all phones…', click: async () => {
        const result = await dialog.showMessageBox({
          message: 'Disconnect all phones and require a new pairing code?',
          buttons: ['Cancel', 'Forget all phones'], cancelId: 0, defaultId: 0,
        });
        if (result.response === 1) {
          try { remote.stop(); gateway.forgetPhones(); }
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
      { label: process.windowsStore ? 'Updates via Microsoft Store' :
        `Updates: ${updateHandle.enabled ? updateHandle.channel : 'disabled'}`, enabled: false },
      {
        label:   'Check for Updates',
        visible: !process.windowsStore,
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
      tray?.setToolTip(live.active ? 'KDeck • Sharing screen' : remote.enabled ? 'KDeck • Remote ' + remote.status : 'KDeck Agent');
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

  // Existing customers can activate from the tray. New desktops start in local mode.
}

function reportStartupFailure(): void {
  const detail = 'KDeck could not start. Check desktop permissions and restart the agent.';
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

app.on('window-all-closed', () => { /* tray-only - stay alive */ });
app.on('before-quit', () => {
  updater?.dispose();
  updater = null;
});
