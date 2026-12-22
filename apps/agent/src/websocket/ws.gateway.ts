import { WebSocketGateway, OnGatewayConnection } from '@nestjs/websockets';
import { version as agentVersion } from '../../package.json';
import { runLocalControl } from '../command/local-controls';
import { PairingService } from './pairing.service';
import { PairedClient } from './paired-client';
import { ScreenStreamService } from '../streaming/screen-stream.service';
import { WebSocket } from 'ws';
import { KeystrokeService } from '../keystroke/keystroke.service';
import { hostname, platform } from 'os';
import {
  allowsLocalMessage,
  deckAccess,
  isActionEnabled,
  isPluginEnabled,
  visiblePlugins,
  releaseFeatures,
  visiblePacks,
  LiveCommand,
  ConnectedMessage,
  MobileMessage,
  ActionResultMessage,
  DeckConfigMessage,
  LicenseStatusMessage,
  AiQuotaExceededMessage,
  SearchAppsResultMessage,
  ValidatePathResultMessage,
  ContextShortcutsMessage,
  ContextProfilesMessage,
  AddContextShortcutMessage,
  RemoveContextShortcutMessage,
  PackRegistryMessage,
  MediaVolumeDeltaMessage,
  MediaSetMuteMessage,
  MediaBringToFrontMessage,
  MediaPinAppMessage,
  MediaSetVolumeMessage,
  MediaStateMessage,
  MediaSession,
  PluginCatalogMessage,
  InstalledPluginsMessage,
  PluginInstallStatusMessage,
  IntegrationStateMessage,
  PluginConnectionStatusMessage,
  PluginOAuthStartMessage,
  ButtonAction,
  ReorderTilesMessage,
  ContextPermissionResponseMessage,
  RunHistoryMessage,
  UserContextResponseMessage,
} from '@control-surface/shared';
import { MediaService } from '../media/media.service';
import { CommandService } from '../command/command.service';
import { AppRegistryService } from '../app-launch/app-registry.service';
import { AppSearchService } from '../app-search/app-search.service';
import { LicenseService } from '../license/license.service';
import { ActivationDialogService } from '../license/activation-dialog.service';
import { ActiveWindowService } from '../active-window/active-window.service';
import { ContextProfileService } from '../context-profile/context-profile.service';
import { ContextProfile } from '../context-profile/context-profile.service';
import { MouseService } from '../mouse/mouse.service';
import { PackRegistryService } from '../packs/pack-registry.service';
import { ConnectorService, obsSettings } from '../integrations/connector.service';
import { CloudIntegrationClientService } from '../integrations/cloud-integration-client.service';
import { IntegrationRouterService } from '../integrations/integration-router.service';
import { IntegrationStateService } from '../integrations/integration-state.service';
import { ObsService } from '../integrations/obs/obs.service';
import { PluginCatalogService } from '../integrations/plugin-catalog.service';
import { PluginInstallService } from '../integrations/plugin-install.service';
import { RunHistoryService } from '../history/run-history.service';
import { ConsentStoreService } from '../context/consent-store.service';
import { ConsentRequestService } from '../context/consent-request.service';
import { UserContextRequestService } from '../context/user-context-request.service';

function actionIncludesIntegration(action: ButtonAction): boolean {
  if (action.kind === 'INTEGRATION_ACTION') return true;
  if (action.kind === 'WORKFLOW') {
    return action.steps.some((step) => actionIncludesIntegration(step.action));
  }
  return false;
}

@WebSocketGateway({ maxPayload: 2 * 1024 * 1024 })
export class WsGateway implements OnGatewayConnection {
  private readonly clients = new Set<PairedClient>();
  private dragOwner?: PairedClient;

  private readonly pluginsReady: Promise<void>;

  constructor(
    private readonly pairing: PairingService,
    private readonly live: ScreenStreamService,
    private readonly commandService: CommandService,
    private readonly appRegistry: AppRegistryService,
    private readonly appSearch: AppSearchService,
    private readonly licenseService: LicenseService,
    private readonly activationDialog: ActivationDialogService,
    private readonly activeWindow: ActiveWindowService,
    private readonly contextProfile: ContextProfileService,
    private readonly mouseService: MouseService,
    private readonly keystroke: KeystrokeService,
    private readonly packRegistry: PackRegistryService,
    private readonly mediaService: MediaService,
    private readonly pluginCatalog: PluginCatalogService,
    private readonly pluginInstall: PluginInstallService,
    private readonly integrationState: IntegrationStateService,
    private readonly integrationRouter: IntegrationRouterService,
    private readonly obsService: ObsService,
    private readonly connectorService: ConnectorService,
    private readonly cloudIntegrationClient: CloudIntegrationClientService,
    private readonly runHistoryService: RunHistoryService,
    private readonly consentStore: ConsentStoreService,
    private readonly consentRequestService: ConsentRequestService,
    private readonly userContextRequestService: UserContextRequestService,
  ) {
    this.activationDialog.onActivated?.(() => this.broadcastLicenseStatus());
    this.licenseService.onAccountDeleted?.(() => {
      this.forgetPhones();
      this.runHistoryService.clear();
      this.appRegistry.clearProfile();
      this.contextProfile.clearProfile();
      this.mediaService.clearProfile();
    });
    let account = this.licenseService.getUserId();
    this.licenseService.onClaimsChanged?.(() => {
      this.credentials = undefined;
      const current = this.licenseService.getUserId();
      const switched = current !== account;
      if (switched) this.pairing.cancelInvite();
      account = current;
      if (switched || !this.licenseService.canControl() ||
          [...this.clients].some(client => client.identity.accountId !== current)) {
        this.stopControls();
        this.obsService.reset();
        try { this.revokePermissions(); }
        catch { console.warn('[Agent] Could not clear saved permissions'); }
      }
      this.broadcastLicenseStatus();
    });
    this.activeWindow.on('appChanged', (processName: string | null) => {
      void this.handleAppChanged(processName);
    });
    this.appRegistry.on('tilesUpdated', () => this.broadcastDeckConfig());
    void this.packRegistry.load();
    this.mediaService.setBroadcastFn((sessions, plt) => this.broadcastMediaState(sessions, plt));

    if (releaseFeatures.obs) this.integrationRouter.register(this.obsService);
    const catalogLoad = process.env.KDECK_API_URL || (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY)
      ? this.pluginCatalog.load()
      : Promise.resolve();
    this.pluginsReady = Promise.all([
      catalogLoad,
      this.pluginInstall.fetchInstalled(),
    ]).then(() => undefined);
    this.integrationState.setBroadcastFn((msg: IntegrationStateMessage) => this.broadcastIntegrationState(msg));
    this.integrationState.startPolling();
  }

  private deckConfig(): DeckConfigMessage {
    return {
      type: 'DECK_CONFIG',
      tiles: this.appRegistry.getTiles().filter(tile => isActionEnabled(tile.action)),
    };
  }

  private sendDeckConfig(client: PairedClient): void {
    client.send(JSON.stringify(this.deckConfig()));
  }

  private locked = false;

  setLocked(locked: boolean) {
    this.locked = locked;
    if (locked) {
      this.pairing.cancelInvite();
      this.stopControls();
    }
  }

  // Avoid decrypting the credential file for each trackpad movement.
  private credentials?: { account: string | null; stored: boolean };
  private hasCredentials() {
    const account = this.licenseService.getUserId();
    if (this.credentials?.account !== account) {
      this.credentials = { account, stored: this.licenseService.hasRefreshToken() };
    }
    return this.credentials.stored;
  }

  get localMode() {
    return !this.licenseService.getUserId() && !this.hasCredentials() && !this.licenseService.isLicensed();
  }

  private pairingIdentity() {
    if (this.locked) return null;
    return this.localMode ? this.pairing.localId : this.licenseService.getUserId();
  }

  private access(client: PairedClient) {
    return this.locked ? 'blocked' : deckAccess(client.identity.accountId, this.pairing.localId,
      this.licenseService.getUserId(), this.hasCredentials(), this.licenseService.canControl());
  }

  private canSendData(client: PairedClient) {
    return client.readyState === WebSocket.OPEN && this.access(client) === 'licensed';
  }

  private broadcastDeckConfig(): void {
    const payload = JSON.stringify(this.deckConfig());
    this.clients.forEach((client) => {
      if (this.canSendData(client)) client.send(payload);
    });
  }

  private broadcastLicenseStatus(): void {
    const payload = JSON.stringify(this.buildLicenseStatusMsg());
    this.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN && client.identity.accountId === this.licenseService.getUserId()) {
        client.send(payload);
      }
    });
  }

  private buildLicenseStatusMsg(): LicenseStatusMessage {
    const claims = this.licenseService.getClaims();
    return {
      type:             'LICENSE_STATUS',
      licensed:         this.hasCredentials() && this.licenseService.canControl(),
      aiPro:            claims.ai_pro,
      creditsRemaining: claims.credits_remaining,
      creditQuota:      claims.credit_quota,
    };
  }

  private sendLicenseStatus(client: PairedClient): void {
    client.send(JSON.stringify(this.buildLicenseStatusMsg()));
  }

  private handleAppChanged(processName: string | null): void {
    // Window changes only select local shortcuts. They never authorize cloud generation.
    const profile = this.contextProfile.getProfile(processName);
    this.broadcastContextShortcuts(processName, profile);
  }

  private buildContextMsg(
    processName: string | null,
    profile: ContextProfile | null,
  ): ContextShortcutsMessage {
    const hasContent = profile && profile.shortcuts.length > 0;
    return {
      type:        'CONTEXT_SHORTCUTS',
      processName: processName ?? '',
      appLabel:    hasContent ? profile.appLabel : '',
      iconId:      hasContent ? profile.iconId   : '',
      shortcuts:   hasContent ? profile.shortcuts : [],
    };
  }

  private broadcastContextShortcuts(
    processName: string | null,
    profile: ContextProfile | null,
  ): void {
    const payload = JSON.stringify(this.buildContextMsg(processName, profile));
    this.clients.forEach((client) => {
      if (this.canSendData(client)) client.send(payload);
    });
  }

  private sendContextShortcuts(client: PairedClient): void {
    const pn = this.activeWindow.current;
    const profile = this.contextProfile.getProfile(pn);
    client.send(JSON.stringify(this.buildContextMsg(pn, profile)));
  }

  private sendPackRegistry(client: PairedClient): void {
    const msg: PackRegistryMessage = { type: 'PACK_REGISTRY', packs: visiblePacks(this.packRegistry.getPacks()) };
    client.send(JSON.stringify(msg));
  }

  private sendPluginCatalog(client: PairedClient): void {
    const msg: PluginCatalogMessage = { type: 'PLUGIN_CATALOG', plugins: visiblePlugins(this.pluginCatalog.getPlugins()) };
    client.send(JSON.stringify(msg));
  }

  private sendInstalledPlugins(client: PairedClient): void {
    const msg: InstalledPluginsMessage = {
      type: 'INSTALLED_PLUGINS',
      installedPluginIds: this.pluginInstall.getInstalledPluginIds(),
    };
    client.send(JSON.stringify(msg));
  }

  private broadcastInstalledPlugins(): void {
    const msg: InstalledPluginsMessage = {
      type: 'INSTALLED_PLUGINS',
      installedPluginIds: this.pluginInstall.getInstalledPluginIds(),
    };
    const payload = JSON.stringify(msg);
    this.clients.forEach((client) => {
      if (this.canSendData(client)) client.send(payload);
    });
  }

  private sendPluginInstallStatus(client: PairedClient, msg: Omit<PluginInstallStatusMessage, 'type'>): void {
    client.send(JSON.stringify({ type: 'PLUGIN_INSTALL_STATUS', ...msg } satisfies PluginInstallStatusMessage));
  }

  private broadcastIntegrationState(msg: IntegrationStateMessage): void {
    const payload = JSON.stringify(msg);
    this.clients.forEach((client) => {
      if (this.canSendData(client)) client.send(payload);
    });
  }

  private broadcastMediaState(sessions: MediaSession[], plt: 'win32' | 'darwin'): void {
    const msg: MediaStateMessage = { type: 'MEDIA_STATE', sessions, platform: plt };
    const payload = JSON.stringify(msg);
    this.clients.forEach((client) => {
      if (this.canSendData(client)) client.send(payload);
    });
  }

  private sendMediaState(client: PairedClient): void {
    this.mediaService.startPolling();
    void this.mediaService.getSessions().then((sessions) => {
      if (!this.canSendData(client)) return;
      const msg: MediaStateMessage = {
        type: 'MEDIA_STATE',
        sessions: this.mediaService.buildMediaState(sessions),
        platform: platform() as 'win32' | 'darwin',
      };
      client.send(JSON.stringify(msg));
    });
  }

  handleConnection(socket: WebSocket): void {
    this.acceptSocket(socket);
  }

  acceptSocket(socket: WebSocket, remoteAllowed?: () => boolean): void {
    const identity = () => {
      if (remoteAllowed && (!remoteAllowed() || this.localMode || !this.licenseService.canControl())) return null;
      return this.pairingIdentity();
    };
    this.pairing.connect(socket, identity,
      client => this.connected(client),
      async (client, raw) => {
        if (remoteAllowed && !identity()) return client.close();
        await this.receive(client, raw);
      },
      client => {
        this.clients.delete(client);
        this.live.disconnect(client);
        if (this.dragOwner === client) {
          this.dragOwner = undefined;
          void this.mouseService.clickMouse('left', 'up').catch(() => console.warn('[Agent] Cannot release drag'));
        }
        this.consentRequestService.cancelForClient(client);
        this.consentStore.clearSession(client.identity.sessionId);
        this.userContextRequestService.cancelForClient(client);
        this.commandService.stopAllSpam();
      }, !!remoteAllowed);
  }

  revokePermissions() {
    for (const client of this.clients) {
      this.consentRequestService.cancelForClient(client);
      this.userContextRequestService.cancelForClient(client);
    }
    this.consentStore.revokeAll();
  }

  enforceOfflineLimit() {
    if (!this.licenseService.canControl() && this.licenseService.isLicensed()) this.stopControls();
  }

  private stopControls() {
    this.live.stop();
    this.commandService.stopAllSpam();
    for (const client of this.clients) client.close();
  }

  forgetPhones() {
    this.stopControls();
    this.pairing.forgetAll();
    this.revokePermissions();
  }

  private connected(client: PairedClient) {
    if (client.identity.accountId !== this.pairingIdentity()) return client.close();
    const access = this.access(client);
    this.clients.add(client);
    const connected: ConnectedMessage = {
      type:         'CONNECTED',
      agentVersion,
      ...(access !== 'blocked' ? { desktopName: hostname(), basicTyping: true, systemControls: true } : {}),
      ...(client.identity.remote ? { remote: true } : {}),
      access,
      localObsStorage: access === 'licensed' && releaseFeatures.obs,
      platform:     platform() as 'darwin' | 'win32' | 'linux',
      userId:       this.licenseService.getUserId(),
    };
    client.send(JSON.stringify(connected));
    if (access === 'local') return;
    this.sendLicenseStatus(client);
    if (access !== 'licensed') return;
    this.sendDeckConfig(client);
    this.sendContextShortcuts(client);
    this.sendPackRegistry(client);
    this.sendPluginCatalog(client);
    this.sendInstalledPlugins(client);
    this.sendMediaState(client);
    void this.pluginsReady.then(() => {
      if (!this.canSendData(client)) return;
      this.sendPluginCatalog(client);
      this.sendInstalledPlugins(client);
    });
    void this.pluginInstall.fetchInstalled().then(() => {
      if (this.canSendData(client)) this.sendInstalledPlugins(client);
    });

    console.log('[Agent] Mobile client connected');
  }

  private async mouseInput(data: Extract<MobileMessage, { type: 'MOUSE_MOVE' | 'MOUSE_CLICK' | 'MOUSE_SCROLL' }>, client: PairedClient) {
    try {
      if (data.type === 'MOUSE_MOVE') await this.mouseService.moveMouse(data.dx, data.dy);
      else if (data.type === 'MOUSE_CLICK') {
        await this.mouseService.clickMouse(data.button, data.action);
        if (data.button === 'left') this.dragOwner = data.action === 'down' ? client : undefined;
      } else await this.mouseService.scrollMouse(data.dx, data.dy);
    } catch { console.warn('[agent] Mouse input failed'); }
  }

  private async receive(client: PairedClient, raw: string) {
    try {
      if (client.identity.accountId !== this.pairingIdentity()) return client.close();
      const data = JSON.parse(raw) as MobileMessage | LiveCommand;
      const access = this.access(client);
      // Shared remote buttons never dispatch arbitrary deck commands or record typed text.
      if (data.type === 'BASIC_KEY' || data.type === 'LOCAL_CONTROL') {
        if (access === 'blocked' || !allowsLocalMessage(data)) return;
        if (data.type === 'BASIC_KEY') {
          try {
            await this.keystroke.typeKey(data.key);
          } catch {
            client.send(JSON.stringify({ type: 'ACTION_RESULT', buttonId: 'keyboard-key', success: false }));
          }
          return;
        }
        let success = false;
        try { await runLocalControl(data.control); success = true; } catch { /* never expose paths */ }
        client.send(JSON.stringify({ type: 'ACTION_RESULT', buttonId: data.control, success }));
        return;
      }
      if (access === 'local') {
        if (allowsLocalMessage(data)) return this.mouseInput(data, client);
        return;
      }
      if (access !== 'licensed' && !['OPEN_ACTIVATION_DIALOG','REVALIDATE_LICENSE','GET_LICENSE_STATUS'].includes(data.type)) {
        this.sendLicenseStatus(client);
        return;
      }
      if (data.type === 'BUTTON_TAP' && !isActionEnabled(data.action)) {
        client.send(JSON.stringify({ type: 'ACTION_RESULT', buttonId: data.buttonId,
          success: false, error: 'This tool is temporarily unavailable.' } satisfies ActionResultMessage));
        return;
      }
      if (data.type === 'ADD_TILE' && !isActionEnabled(data.tile.action)) {
        this.sendDeckConfig(client);
        return;
      }
      if (!releaseFeatures.obs && (data.type === 'SET_PLUGIN_CONNECTION' || data.type === 'TEST_PLUGIN_CONNECTION')) {
        this.sendPluginConnectionStatus(client, { pluginId: data.pluginId, status: 'error',
          error: 'Local plugin connections are temporarily unavailable.' });
        return;
      }
      if (data.type === 'LIVE_START' || data.type === 'LIVE_STOP' || data.type === 'LIVE_POINTER' ||
          data.type === 'LIVE_TRACK_CURSOR' || data.type === 'LIVE_FOLLOW' || data.type === 'LIVE_KEEPALIVE' || data.type === 'LIVE_ANSWER') {
        this.live.handle(client, data);
        return;
      }

      if (data.type === 'MEDIA_VOLUME_DELTA') {
        const d = data as MediaVolumeDeltaMessage;
        this.mediaService.adjustVolume(d.processName, d.delta);
        return;
      }

      if (data.type === 'MEDIA_SET_MUTE') {
        const d = data as MediaSetMuteMessage;
        this.mediaService.setMute(d.processName, d.muted);
        return;
      }

      if (data.type === 'MEDIA_BRING_TO_FRONT') {
        const d = data as MediaBringToFrontMessage;
        this.mediaService.bringToFront(d.processName);
        return;
      }

      if (data.type === 'MEDIA_PIN_APP') {
        const d = data as MediaPinAppMessage;
        this.mediaService.pinApp(d.processName, d.label, d.pinned, d.iconBase64);
        return;
      }

      if (data.type === 'MEDIA_SET_VOLUME') {
        const d = data as MediaSetVolumeMessage;
        this.mediaService.setVolume(d.processName, d.volume);
        return;
      }

      if (data.type === 'GET_MEDIA_STATE') {
        this.sendMediaState(client);
        return;
      }

      if (data.type === 'GET_PLUGIN_CATALOG') {
        this.sendPluginCatalog(client);
        return;
      }

      if (data.type === 'INSTALL_PLUGIN') {
        if (!this.pluginCatalog.getPlugins().some(p => p.id === data.pluginId && isPluginEnabled(p))) {
          this.sendPluginInstallStatus(client, { pluginId: data.pluginId, status: 'error', error: 'Plugin unavailable' });
          return;
        }
        const result = await this.safePluginInstall(() => this.pluginInstall.install(data.pluginId));
        this.sendPluginInstallStatus(client, {
          pluginId: data.pluginId,
          status: result.success ? 'installed' : 'error',
          error: result.error,
        });
        this.broadcastInstalledPlugins();
        return;
      }

      if (data.type === 'UNINSTALL_PLUGIN') {
        const result = await this.safePluginInstall(() => this.pluginInstall.uninstall(data.pluginId));
        this.sendPluginInstallStatus(client, {
          pluginId: data.pluginId,
          status: result.success ? 'uninstalled' : 'error',
          error: result.error,
        });
        this.broadcastInstalledPlugins();
        return;
      }

      if (data.type === 'START_PLUGIN_OAUTH') {
        const plugin = this.pluginCatalog.getPlugins().find((item) => item.id === data.pluginId);
        if (!plugin) {
          this.sendPluginConnectionStatus(client, {
            pluginId: data.pluginId,
            status: 'error',
            error: 'Plugin not found',
          });
          return;
        }
        if (plugin.connectorType !== 'oauth2' || !isPluginEnabled(plugin)) {
          this.sendPluginConnectionStatus(client, {
            pluginId: data.pluginId,
            status: 'error',
            error: 'Plugin does not use OAuth',
          });
          return;
        }

        const result = await this.cloudIntegrationClient.startOAuth(plugin.slug);
        if (!result.success || !result.authorizeUrl || !result.expiresAt) {
          this.sendPluginConnectionStatus(client, {
            pluginId: data.pluginId,
            status: 'error',
            error: result.error ?? 'OAuth start failed',
          });
          return;
        }

        const msg: PluginOAuthStartMessage = {
          type: 'PLUGIN_OAUTH_START',
          pluginId: data.pluginId,
          authorizeUrl: result.authorizeUrl,
          expiresAt: result.expiresAt,
        };
        client.send(JSON.stringify(msg));
        return;
      }

      if (data.type === 'GET_PLUGIN_CONNECTION_STATUS') {
        const plugin = this.pluginCatalog.getPlugins().find((item) => item.id === data.pluginId);
        if (!plugin) {
          this.sendPluginConnectionStatus(client, {
            pluginId: data.pluginId,
            status: 'error',
            error: 'Plugin not found',
          });
          return;
        }

        if (plugin.connectorType === 'oauth2' || plugin.connectorType === 'api-key') {
          const status = await this.cloudIntegrationClient.getConnectionStatus(plugin.slug);
          this.sendPluginConnectionStatus(client, {
            pluginId: data.pluginId,
            status: status.status,
            displayName: status.displayName,
            providerAccountName: status.providerAccountName,
            scopes: status.scopes,
            expiresAt: status.expiresAt,
            error: status.error,
          });
          return;
        }

        const configured = releaseFeatures.obs && plugin.slug === 'obs' &&
          await this.connectorService.getDeviceConnection(plugin.id);
        const statusMsg: PluginConnectionStatusMessage = {
          type: 'PLUGIN_CONNECTION_STATUS',
          pluginId: data.pluginId,
          status: configured ? 'connected' : 'not_configured',
        };
        client.send(JSON.stringify(statusMsg));
        return;
      }

      if (data.type === 'DISCONNECT_PLUGIN') {
        const plugin = this.pluginCatalog.getPlugins().find((item) => item.id === data.pluginId);
        if (!plugin) {
          this.sendPluginConnectionStatus(client, {
            pluginId: data.pluginId,
            status: 'error',
            error: 'Plugin not found',
          });
          return;
        }

        if (plugin.connectorType === 'oauth2' || plugin.connectorType === 'api-key') {
          const result = await this.cloudIntegrationClient.disconnect(plugin.slug);
          this.sendPluginConnectionStatus(client, {
            pluginId: data.pluginId,
            status: result.success ? 'not_configured' : 'error',
            error: result.error,
          });
          return;
        }

        await this.connectorService.clearDeviceConnection(data.pluginId);
        if (plugin.slug === 'obs') this.obsService.reset();
        this.sendPluginConnectionStatus(client, {
          pluginId: data.pluginId,
          status: 'not_configured',
        });
        return;
      }

      if (data.type === 'SET_PLUGIN_CONNECTION') {
        const plugin = this.pluginCatalog.getPlugins().find((item) => item.id === data.pluginId);
        const settings = obsSettings(data.metadata);
        if (plugin?.slug !== 'obs' || plugin.connectorType !== 'local-websocket' || !settings ||
            !client.identity.accountId || client.identity.accountId !== this.licenseService.getUserId()) {
          this.sendPluginConnectionStatus(client, { pluginId: data.pluginId, status: 'error', error: 'Invalid OBS settings.' });
          return;
        }
        try {
          const test = await this.obsService.testConnection(settings);
          if (!test.success || client.readyState !== WebSocket.OPEN ||
              client.identity.accountId !== this.licenseService.getUserId()) throw new Error();
          await this.connectorService.setDeviceConnection(data.pluginId, settings);
          this.obsService.reset();
        } catch {
          this.sendPluginConnectionStatus(client, { pluginId: data.pluginId, status: 'error',
            error: 'Could not connect or save securely. Check OBS and desktop key storage.' });
          return;
        }
        const statusMsg: PluginConnectionStatusMessage = {
          type: 'PLUGIN_CONNECTION_STATUS',
          pluginId: data.pluginId,
          status: 'connected',
        };
        client.send(JSON.stringify(statusMsg));
        return;
      }

      if (data.type === 'TEST_PLUGIN_CONNECTION') {
        const statusMsg: PluginConnectionStatusMessage = {
          type: 'PLUGIN_CONNECTION_STATUS',
          pluginId: data.pluginId,
          status: 'not_configured',
        };
        client.send(JSON.stringify(statusMsg));
        return;
      }

      if (data.type === 'OPEN_ACTIVATION_DIALOG') {
        this.activationDialog.open();
        return;
      }

      if (data.type === 'REVALIDATE_LICENSE') {
        await this.licenseService.refreshSession();
        this.broadcastLicenseStatus();
        return;
      }

      if (data.type === 'GET_LICENSE_STATUS') {
        this.sendLicenseStatus(client);
        return;
      }

      if (data.type === 'ADD_TILE') {
        this.appRegistry.addTile(data.tile);
        this.sendDeckConfig(client);
        return;
      }

      if (data.type === 'REMOVE_TILE') {
        this.appRegistry.removeTile(data.tileId);
        this.sendDeckConfig(client);
        return;
      }

      if (data.type === 'SET_TILE_PINNED') {
        this.appRegistry.setTilePinned(data.tileId, data.pinned);
        this.sendDeckConfig(client);
        return;
      }

      if (data.type === 'SET_TILE_ICON') {
        this.appRegistry.setTileIcon(data.tileId, data.customIcon);
        this.sendDeckConfig(client);
        return;
      }

      if (data.type === 'REORDER_TILES') {
        if (Array.isArray(data.tileIds)) {
          this.appRegistry.reorderTiles(data.tileIds as string[]);
        }
        this.sendDeckConfig(client);
        return;
      }

      if (data.type === 'SEARCH_APPS') {
        const results = await this.appSearch.searchApps(data.query);
        const response: SearchAppsResultMessage = { type: 'SEARCH_APPS_RESULT', results };
        client.send(JSON.stringify(response));
        return;
      }

      if (data.type === 'VALIDATE_PATH') {
        const outcome = await this.appSearch.validatePath(data.exePath);
        const response: ValidatePathResultMessage = { type: 'VALIDATE_PATH_RESULT', ...outcome };
        client.send(JSON.stringify(response));
        return;
      }

      if (data.type === 'ADD_CONTEXT_SHORTCUT') {
        const d = data as AddContextShortcutMessage;
        this.contextProfile.addShortcut(d.processName, d.appLabel, d.iconId, d.shortcut);
        const profile = this.contextProfile.getProfile(d.processName);
        client.send(JSON.stringify(this.buildContextMsg(d.processName, profile)));
        return;
      }

      if (data.type === 'REMOVE_CONTEXT_SHORTCUT') {
        const d = data as RemoveContextShortcutMessage;
        this.contextProfile.removeShortcut(d.processName, d.shortcutId);
        const profile = this.contextProfile.getProfile(d.processName);
        client.send(JSON.stringify(this.buildContextMsg(d.processName, profile)));
        return;
      }

      if (data.type === 'GET_CONTEXT_PROFILES') {
        const msg: ContextProfilesMessage = {
          type:     'CONTEXT_PROFILES',
          profiles: this.contextProfile.getAllProfiles(),
        };
        client.send(JSON.stringify(msg));
        return;
      }

      if (data.type === 'MOUSE_MOVE' || data.type === 'MOUSE_CLICK' || data.type === 'MOUSE_SCROLL') {
        return this.mouseInput(data, client);
      }

      if (data.type === 'CONTEXT_PERMISSION_RESPONSE') {
        const d = data as ContextPermissionResponseMessage;
        this.consentRequestService.handleResponse(client, d.requestId, d.granted, d.scope);
        return;
      }

      if (data.type === 'USER_CONTEXT_RESPONSE') {
        const d = data as UserContextResponseMessage;
        this.userContextRequestService.handleResponse(client, d.requestId, d.canceled, d.text);
        return;
      }

      if (data.type === 'GET_RUN_HISTORY') {
        const msg: RunHistoryMessage = {
          type: 'RUN_HISTORY',
          records: this.runHistoryService.getAll().filter(record => isActionEnabled(record.action)),
        };
        client.send(JSON.stringify(msg));
        return;
      }

      if (data.type !== 'BUTTON_TAP') return;

      const result = await this.commandService.execute(data.action, client, data.buttonId);

      if (result.quotaExceeded) {
        const quotaMsg: AiQuotaExceededMessage = { type: 'AI_QUOTA_EXCEEDED', reason: 'credits_exhausted' };
        client.send(JSON.stringify(quotaMsg));
        this.sendLicenseStatus(client);
        return;
      }

      if (!result.success) {
        console.error('[Agent] Action failed');
      }

      const response: ActionResultMessage = {
        type:     'ACTION_RESULT',
        buttonId: data.buttonId,
        success:  result.success,
        output:   result.output,
        error:    result.error,
      };
      client.send(JSON.stringify(response));

      if (result.success && actionIncludesIntegration(data.action)) {
        void this.integrationState.pollNow();
      }

      if (data.action.kind === 'AI_CLIPBOARD') {
        this.sendLicenseStatus(client);
      }
    } catch {
      // Invalid commands must not leak their arguments or become unhandled rejections.
      client.close();
    }
  }

  private async safePluginInstall(
    operation: () => Promise<{ success: boolean; error?: string }>,
  ): Promise<{ success: boolean; error?: string }> {
    try {
      return await operation();
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  private sendPluginConnectionStatus(
    client: PairedClient,
    msg: Omit<PluginConnectionStatusMessage, 'type'>,
  ): void {
    client.send(JSON.stringify({ type: 'PLUGIN_CONNECTION_STATUS', ...msg } satisfies PluginConnectionStatusMessage));
  }
}
