import { allowsLocalMessage, isBasicKey, type BasicKeyMessage, type LocalControl, type LocalControlMessage, type ConnectedMessage } from '../../../../packages/shared/src/schema';
import type { Invite, LiveCommand, LiveEvent } from '../../../../packages/shared/src/paired-channel';
import { remoteConnection } from '../lib/auth';
import { PhonePairing } from './phone-pairing';
import { isActionEnabled, visiblePlugins, releaseFeatures, visiblePacks } from '../../../../packages/shared/src/release-policy';
import { MissingNativeFeature } from './native-features';
import {
  AgentMessage,
  MobileMessage,
  ButtonAction,
  ButtonTapMessage,
  ActionResultMessage,
  DeckConfigMessage,
  TileConfig,
  TileIconOverride,
  AddTileMessage,
  RemoveTileMessage,
  SetTilePinnedMessage,
  SetTileIconMessage,
  SearchAppsMessage,
  ValidatePathMessage,
  SearchAppsResultMessage,
  ValidatePathResultMessage,
  LicenseStatusMessage,
  AiQuotaExceededMessage,
  OpenActivationDialogMessage,
  GetLicenseStatusMessage,
  RevalidateLicenseMessage,
  ContextShortcutsMessage,
  ContextProfilesMessage,
  AddContextShortcutMessage,
  RemoveContextShortcutMessage,
  GetContextProfilesMessage,
  ContextShortcut,
  MouseMoveMessage,
  MouseClickMessage,
  MouseScrollMessage,
  PackRegistryMessage,
  MediaStateMessage,
  MediaVolumeDeltaMessage,
  MediaSetMuteMessage,
  MediaBringToFrontMessage,
  MediaPinAppMessage,
  MediaSetVolumeMessage,
  IntegrationPlugin,
  IntegrationStateMessage,
  PluginInstallStatusMessage,
  PluginConnectionStatusMessage,
  GetPluginCatalogMessage,
  GetMediaStateMessage,
  InstallPluginMessage,
  UninstallPluginMessage,
  SetPluginConnectionMessage,
  TestPluginConnectionMessage,
  StartPluginOAuthMessage,
  GetPluginConnectionStatusMessage,
  DisconnectPluginMessage,
  PluginOAuthStartMessage,
  ReorderTilesMessage,
  ContextPermissionRequestMessage,
  ContextPermissionResponseMessage,
  ConsentScope,
  UserContextCancelMessage,
  UserContextRequestMessage,
  UserContextResponseMessage,
} from '../types/schema';

type Status = 'connecting' | 'connected' | 'disconnected';
type StatusCallback = (status: Status) => void;
export interface ConnectionErrorInfo {
  url: string;
  phase: 'open' | 'close';
  message: string;
  code?: number;
  reason?: string;
}
type ConnectionErrorCallback = (error: ConnectionErrorInfo) => void;
type ResultCallback = (msg: ActionResultMessage) => void;
type DeckConfigCallback = (msg: DeckConfigMessage) => void;
type SearchAppsResultCallback = (msg: SearchAppsResultMessage) => void;
type ValidatePathResultCallback = (msg: ValidatePathResultMessage) => void;
type LicenseStatusCallback = (msg: LicenseStatusMessage) => void;
type AiQuotaExceededCallback = (msg: AiQuotaExceededMessage) => void;
type ContextShortcutsCallback = (msg: ContextShortcutsMessage) => void;
type ContextProfilesCallback  = (msg: ContextProfilesMessage) => void;
type PackRegistryCallback = (msg: PackRegistryMessage) => void;
type MediaStateCallback = (msg: MediaStateMessage) => void;
type PluginCatalogCallback = (plugins: IntegrationPlugin[]) => void;
type InstalledPluginsCallback = (ids: string[]) => void;
type PluginInstallStatusCallback = (msg: PluginInstallStatusMessage) => void;
type IntegrationStateCallback = (msg: IntegrationStateMessage) => void;
type PluginConnectionStatusCallback = (msg: PluginConnectionStatusMessage) => void;
type PluginOAuthStartCallback = (msg: PluginOAuthStartMessage) => void;
type ConnectedCallback = (userId: string | null) => void;
type ConsentRequestCallback = (msg: ContextPermissionRequestMessage) => void;
type UserContextRequestCallback = (msg: UserContextRequestMessage) => void;
type UserContextCancelCallback = (requestId: string) => void;

export class WebSocketService {
  private ws: WebSocket | null = null;
  private statusCallbacks: StatusCallback[] = [];
  private connectionErrorCallbacks: ConnectionErrorCallback[] = [];
  private resultCallbacks: ResultCallback[] = [];
  private deckConfigCallbacks: DeckConfigCallback[] = [];
  private searchAppsCallbacks: SearchAppsResultCallback[] = [];
  private validatePathCallbacks: ValidatePathResultCallback[] = [];
  private licenseStatusCallbacks: LicenseStatusCallback[] = [];
  private aiQuotaExceededCallbacks: AiQuotaExceededCallback[] = [];
  private contextShortcutsCallbacks: ContextShortcutsCallback[] = [];
  private contextProfilesCallbacks:  ContextProfilesCallback[]  = [];
  private packRegistryCallbacks: PackRegistryCallback[] = [];
  private mediaStateCallbacks: MediaStateCallback[] = [];
  private pluginCatalog: IntegrationPlugin[] = [];
  private installedPluginIds: string[] = [];
  private integrationStates = new Map<string, IntegrationStateMessage['states']>();
  private pluginCatalogListeners: PluginCatalogCallback[] = [];
  private installedPluginsListeners: InstalledPluginsCallback[] = [];
  private pluginInstallStatusListeners: PluginInstallStatusCallback[] = [];
  private integrationStateListeners: IntegrationStateCallback[] = [];
  private pluginConnStatusListeners: PluginConnectionStatusCallback[] = [];
  private pluginOAuthStartListeners: PluginOAuthStartCallback[] = [];
  private connectedCallbacks: ConnectedCallback[] = [];
  private consentRequestCallbacks: ConsentRequestCallback[] = [];
  private userContextRequestCallbacks: UserContextRequestCallback[] = [];
  private userContextCancelCallbacks: UserContextCancelCallback[] = [];

  private pairing = new PhonePairing();
  private liveListeners = new Set<(event: LiveEvent) => void>();
  private localObsStorage = false;
  private desktop?: ConnectedMessage;
  get desktopName() { return this.desktop?.desktopName?.trim() || 'Desktop'; }
  get canType() { return !this.local || this.desktop?.basicTyping === true; }
  get canUseSystemControls() { return this.local || this.desktop?.systemControls === true; }
  private attempt = 0;
  private remoteHeartbeat?: ReturnType<typeof setInterval>;
  get pairedDesktop() {
    return this.pairing.verified && !this.local ? this.pairing.desktop : undefined;
  }
  get remote() { return !this.local && /^remote:[a-f0-9]{64}$/.test(this.url); }
  private handshakeTimeout?: ReturnType<typeof setTimeout>;

  constructor(private readonly url: string, private readonly requestPairing: (desktop: string, error?: string) => void, private readonly local = false) {
    this.connect();
  }

  private connect(invite?: Invite): void {
    this.desktop = undefined;
    this.localObsStorage = false;
    if (this.remote) {
      const attempt = ++this.attempt;
      const desktop = this.url.slice(7);
      void remoteConnection(desktop).then(({ url, ticket }) => {
        if (attempt !== this.attempt) return;
        // React Native supports request headers on the third argument. DOM types omit it.
        const NativeSocket = WebSocket as typeof WebSocket & {
          new (url: string, protocols: null, options: { headers: Record<string, string> }): WebSocket;
        };
        const socket = new NativeSocket(url, null, { headers: { Authorization: 'Bearer ' + ticket } });
        this.attach(socket, undefined, desktop);
      }).catch(() => {
        if (attempt !== this.attempt) return;
        this.notifyConnectionError({ url: 'Remote', phase: 'close',
          message: 'Remote access is unavailable. Check your KDeck account and remote service.' });
        this.notifyStatus('disconnected');
      });
      return;
    }
    this.attach(new WebSocket(this.url), invite);
  }

  private attach(socket: WebSocket, invite?: Invite, remoteDesktop?: string) {
    this.ws = socket;
    const pairing = this.pairing = new PhonePairing(this.local, remoteDesktop);
    const enrolling = !!invite;
    const fail = (message: string) => {
      this.disconnect();
      this.notifyStatus('disconnected');
      this.notifyConnectionError({ url: this.url, phase: 'close', message });
    };
    this.handshakeTimeout = setTimeout(() => fail('Desktop did not respond.'), 15000);

    let alive = true;
    this.ws.onopen = () => {
      if (socket !== this.ws) return;
      if (remoteDesktop) this.remoteHeartbeat = setInterval(() => {
        if (!alive || socket.readyState !== WebSocket.OPEN) return fail('Remote desktop disconnected.');
        alive = false;
        socket.send('KDECK_PING');
      }, 25000);
      this.notifyStatus('connecting');
    };

    this.ws.onmessage = (event: MessageEvent) => {
      if (socket !== this.ws) return;
      if (remoteDesktop && event.data === 'KDECK_PONG') { alive = true; return; }
      let msg: AgentMessage | LiveEvent;
      try {
        const plain = pairing.receive(event.data as string, proof => socket.send(proof), invite);
        invite = undefined;
        if (pairing.needsCode && pairing.desktop) {
          if (remoteDesktop) return fail('Pair this desktop on your home network first.');
          this.disconnect();
          this.requestPairing(pairing.desktop);
          return;
        }
        if (!plain) return;
        msg = JSON.parse(plain);
      } catch (error) {
        return fail(error instanceof MissingNativeFeature ? error.message :
          'Could not verify this desktop. Check storage and update KDeck Agent.');
      }
      if (this.local && msg.type !== 'CONNECTED' && msg.type !== 'ACTION_RESULT') return;
      if (msg.type === 'LIVE_OFFER' || msg.type === 'LIVE_DISPLAY' || msg.type === 'LIVE_CURSOR' || msg.type === 'LIVE_ENDED') {
        this.liveListeners.forEach(cb => cb(msg));
        return;
      }
      if (msg.type === 'CONNECTED') {
        clearTimeout(this.handshakeTimeout);
        this.desktop = msg;
        this.localObsStorage = msg.localObsStorage === true;
        const userId = msg.userId ?? null;
        this.connectedCallbacks.forEach((cb) => cb(userId));
      } else if (msg.type === 'ACTION_RESULT') {
        this.resultCallbacks.forEach((cb) => cb(msg));
      } else if (msg.type === 'DECK_CONFIG') {
        const deck = { ...msg, tiles: msg.tiles.filter(tile => isActionEnabled(tile.action)) };
        this.deckConfigCallbacks.forEach((cb) => cb(deck));
      } else if (msg.type === 'SEARCH_APPS_RESULT') {
        this.searchAppsCallbacks.forEach((cb) => cb(msg));
      } else if (msg.type === 'VALIDATE_PATH_RESULT') {
        this.validatePathCallbacks.forEach((cb) => cb(msg));
      } else if (msg.type === 'LICENSE_STATUS') {
        this.licenseStatusCallbacks.forEach((cb) => cb(msg));
      } else if (msg.type === 'AI_QUOTA_EXCEEDED') {
        this.aiQuotaExceededCallbacks.forEach((cb) => cb(msg));
      } else if (msg.type === 'CONTEXT_SHORTCUTS') {
        this.contextShortcutsCallbacks.forEach((cb) => cb(msg));
      } else if (msg.type === 'CONTEXT_PROFILES') {
        this.contextProfilesCallbacks.forEach((cb) => cb(msg));
      } else if (msg.type === 'PACK_REGISTRY') {
        const registry = { ...msg, packs: visiblePacks(msg.packs) };
        this.packRegistryCallbacks.forEach((cb) => cb(registry));
      } else if (msg.type === 'MEDIA_STATE') {
        this.mediaStateCallbacks.forEach((cb) => cb(msg as MediaStateMessage));
      } else if (msg.type === 'PLUGIN_CATALOG') {
        this.pluginCatalog = visiblePlugins(msg.plugins);
        this.pluginCatalogListeners.forEach((cb) => cb(this.pluginCatalog));
      } else if (msg.type === 'INSTALLED_PLUGINS') {
        this.installedPluginIds = msg.installedPluginIds;
        this.installedPluginsListeners.forEach((cb) => cb(this.installedPluginIds));
      } else if (msg.type === 'PLUGIN_INSTALL_STATUS') {
        this.pluginInstallStatusListeners.forEach((cb) => cb(msg));
      } else if (msg.type === 'INTEGRATION_STATE') {
        this.integrationStates.set(msg.pluginId, msg.states);
        this.integrationStateListeners.forEach((cb) => cb(msg));
      } else if (msg.type === 'PLUGIN_CONNECTION_STATUS') {
        this.pluginConnStatusListeners.forEach((cb) => cb(msg));
      } else if (msg.type === 'PLUGIN_OAUTH_START') {
        this.pluginOAuthStartListeners.forEach((cb) => cb(msg));
      } else if (msg.type === 'CONTEXT_PERMISSION_REQUEST') {
        if (!releaseFeatures.ai) return this.sendConsentResponse(msg.requestId, false);
        this.consentRequestCallbacks.forEach((cb) => cb(msg));
      } else if (msg.type === 'USER_CONTEXT_REQUEST') {
        if (!releaseFeatures.ai) return this.sendUserContextResponse(msg.requestId, true);
        this.userContextRequestCallbacks.forEach((cb) => cb(msg));
      } else if (msg.type === 'USER_CONTEXT_CANCEL') {
        this.userContextCancelCallbacks.forEach((cb) => cb((msg as UserContextCancelMessage).requestId));
      }
    };

    this.ws.onclose = event => {
      if (socket !== this.ws) return;
      clearTimeout(this.handshakeTimeout);
      if (remoteDesktop) return fail(pairing.verified ? 'Remote session ended. Reconnect to continue.'
        : 'Desktop unavailable. Check remote access in the KDeck Agent tray and pair on Wi-Fi first.');
      if (event.code === 4001 && pairing.desktop) {
        this.requestPairing(pairing.desktop, enrolling ? 'Code expired. Open a new code on your PC.' : undefined);
      } else if (event.code === 4002) {
        return fail(this.local ? 'This desktop needs account access. Choose a free desktop or sign in.'
          : 'Activate your license in the KDeck Agent tray and sign in to the same account.');
      } else if (!pairing.verified) {
        return fail('Pairing failed. Check KDeck Agent and retry.');
      }
      this.notifyStatus('disconnected');
    };

    this.ws.onerror = (event) => {
      if (socket !== this.ws) return;
      if (remoteDesktop) return fail('Could not reach this desktop. Check that it is awake, unlocked and remote access is enabled.');
      this.disconnect();
      this.notifyConnectionError({
        url: this.url,
        phase: 'open',
        message: getWebSocketEventMessage(event, 'WebSocket connection failed'),
      });
      this.notifyStatus('disconnected');
    };
  }

  tap(buttonId: string, action: ButtonAction): void {
    const msg: ButtonTapMessage = { type: 'BUTTON_TAP', buttonId, action };
    this.send(msg);
  }

  isConnected(): boolean {
    return this.pairing.verified && this.ws?.readyState === WebSocket.OPEN;
  }

  addTile(tile: Omit<TileConfig, 'id'>): void {
    const msg: AddTileMessage = { type: 'ADD_TILE', tile };
    this.send(msg);
  }

  removeTile(tileId: string): void {
    const msg: RemoveTileMessage = { type: 'REMOVE_TILE', tileId };
    this.send(msg);
  }

  setTilePinned(tileId: string, pinned: boolean): void {
    const msg: SetTilePinnedMessage = { type: 'SET_TILE_PINNED', tileId, pinned };
    this.send(msg);
  }

  setTileIcon(tileId: string, customIcon?: TileIconOverride): void {
    const msg: SetTileIconMessage = { type: 'SET_TILE_ICON', tileId, customIcon };
    this.send(msg);
  }

  reorderTiles(tileIds: string[]): void {
    const msg: ReorderTilesMessage = { type: 'REORDER_TILES', tileIds };
    this.send(msg);
  }

  searchApps(query: string): void {
    const msg: SearchAppsMessage = { type: 'SEARCH_APPS', query };
    this.send(msg);
  }

  validatePath(exePath: string): void {
    const msg: ValidatePathMessage = { type: 'VALIDATE_PATH', exePath };
    this.send(msg);
  }

  openActivationDialog(): void {
    const msg: OpenActivationDialogMessage = { type: 'OPEN_ACTIVATION_DIALOG' };
    this.send(msg);
  }

  revalidateLicense(): void {
    const msg: RevalidateLicenseMessage = { type: 'REVALIDATE_LICENSE' };
    this.send(msg);
  }

  requestLicenseStatus(): void {
    const msg: GetLicenseStatusMessage = { type: 'GET_LICENSE_STATUS' };
    this.send(msg);
  }

  addContextShortcut(
    processName: string,
    appLabel: string,
    iconId: string,
    shortcut: Omit<ContextShortcut, 'id'>,
  ): void {
    const msg: AddContextShortcutMessage = {
      type: 'ADD_CONTEXT_SHORTCUT',
      processName,
      appLabel,
      iconId,
      shortcut,
    };
    this.send(msg);
  }

  removeContextShortcut(processName: string, shortcutId: string): void {
    const msg: RemoveContextShortcutMessage = { type: 'REMOVE_CONTEXT_SHORTCUT', processName, shortcutId };
    this.send(msg);
  }

  requestContextProfiles(): void {
    const msg: GetContextProfilesMessage = { type: 'GET_CONTEXT_PROFILES' };
    this.send(msg);
  }

  moveMouse(dx: number, dy: number): void {
    const msg: MouseMoveMessage = { type: 'MOUSE_MOVE', dx, dy };
    this.send(msg);
  }

  clickMouse(button: 'left' | 'right' | 'middle', action: 'click' | 'down' | 'up'): void {
    const msg: MouseClickMessage = { type: 'MOUSE_CLICK', button, action };
    this.send(msg);
  }

  scrollMouse(dx: number, dy: number): void {
    const msg: MouseScrollMessage = { type: 'MOUSE_SCROLL', dx, dy };
    this.send(msg);
  }

  sendMediaVolumeDelta(processName: string, delta: number): void {
    const msg: MediaVolumeDeltaMessage = { type: 'MEDIA_VOLUME_DELTA', processName, delta };
    this.send(msg);
  }

  sendMediaSetMute(processName: string, muted: boolean): void {
    const msg: MediaSetMuteMessage = { type: 'MEDIA_SET_MUTE', processName, muted };
    this.send(msg);
  }

  sendMediaBringToFront(processName: string): void {
    const msg: MediaBringToFrontMessage = { type: 'MEDIA_BRING_TO_FRONT', processName };
    this.send(msg);
  }

  sendMediaPinApp(processName: string, label: string, pinned: boolean, iconBase64?: string): void {
    const msg: MediaPinAppMessage = { type: 'MEDIA_PIN_APP', processName, label, iconBase64, pinned };
    this.send(msg);
  }

  sendSetVolume(processName: string, volume: number): void {
    const msg: MediaSetVolumeMessage = { type: 'MEDIA_SET_VOLUME', processName, volume };
    this.send(msg);
  }

  requestMediaState(): void {
    const msg: GetMediaStateMessage = { type: 'GET_MEDIA_STATE' };
    this.send(msg);
  }

  requestPluginCatalog(): void {
    this.send({ type: 'GET_PLUGIN_CATALOG' } satisfies GetPluginCatalogMessage);
  }

  sendInstallPlugin(pluginId: string): void {
    this.send({ type: 'INSTALL_PLUGIN', pluginId } satisfies InstallPluginMessage);
  }

  sendUninstallPlugin(pluginId: string): void {
    this.send({ type: 'UNINSTALL_PLUGIN', pluginId } satisfies UninstallPluginMessage);
  }

  sendSetPluginConnection(pluginId: string, metadata: Record<string, unknown>): boolean {
    if (!this.localObsStorage || !releaseFeatures.obs || this.ws?.readyState !== WebSocket.OPEN) return false;
    this.send({ type: 'SET_PLUGIN_CONNECTION', pluginId, metadata } satisfies SetPluginConnectionMessage);
    return true;
  }

  sendTestPluginConnection(pluginId: string): void {
    this.send({ type: 'TEST_PLUGIN_CONNECTION', pluginId } satisfies TestPluginConnectionMessage);
  }

  sendStartPluginOAuth(pluginId: string): void {
    this.send({ type: 'START_PLUGIN_OAUTH', pluginId } satisfies StartPluginOAuthMessage);
  }

  sendGetPluginConnectionStatus(pluginId: string): void {
    this.send({ type: 'GET_PLUGIN_CONNECTION_STATUS', pluginId } satisfies GetPluginConnectionStatusMessage);
  }

  sendDisconnectPlugin(pluginId: string): void {
    this.send({ type: 'DISCONNECT_PLUGIN', pluginId } satisfies DisconnectPluginMessage);
  }

  onStatusChange(cb: StatusCallback): void {
    this.statusCallbacks.push(cb);
  }

  onConnected(cb: ConnectedCallback): void {
    this.connectedCallbacks.push(cb);
  }

  acceptConnection(): void {
    this.notifyStatus('connected');
  }

  onConnectionError(cb: ConnectionErrorCallback): () => void {
    this.connectionErrorCallbacks.push(cb);
    return () => {
      this.connectionErrorCallbacks = this.connectionErrorCallbacks.filter((c) => c !== cb);
    };
  }

  onResult(cb: ResultCallback): void {
    this.resultCallbacks.push(cb);
  }

  onDeckConfig(cb: DeckConfigCallback): void {
    this.deckConfigCallbacks.push(cb);
  }

  onLicenseStatus(cb: LicenseStatusCallback): () => void {
    this.licenseStatusCallbacks.push(cb);
    return () => {
      this.licenseStatusCallbacks = this.licenseStatusCallbacks.filter((c) => c !== cb);
    };
  }

  onAiQuotaExceeded(cb: AiQuotaExceededCallback): () => void {
    this.aiQuotaExceededCallbacks.push(cb);
    return () => {
      this.aiQuotaExceededCallbacks = this.aiQuotaExceededCallbacks.filter((c) => c !== cb);
    };
  }

  onSearchAppsResult(cb: SearchAppsResultCallback): () => void {
    this.searchAppsCallbacks.push(cb);
    return () => {
      this.searchAppsCallbacks = this.searchAppsCallbacks.filter((c) => c !== cb);
    };
  }

  onValidatePathResult(cb: ValidatePathResultCallback): () => void {
    this.validatePathCallbacks.push(cb);
    return () => {
      this.validatePathCallbacks = this.validatePathCallbacks.filter((c) => c !== cb);
    };
  }

  onContextShortcuts(cb: ContextShortcutsCallback): () => void {
    this.contextShortcutsCallbacks.push(cb);
    return () => {
      this.contextShortcutsCallbacks = this.contextShortcutsCallbacks.filter((c) => c !== cb);
    };
  }

  onContextProfiles(cb: ContextProfilesCallback): () => void {
    this.contextProfilesCallbacks.push(cb);
    return () => {
      this.contextProfilesCallbacks = this.contextProfilesCallbacks.filter((c) => c !== cb);
    };
  }

  onPackRegistry(cb: PackRegistryCallback): () => void {
    this.packRegistryCallbacks.push(cb);
    return () => {
      this.packRegistryCallbacks = this.packRegistryCallbacks.filter((c) => c !== cb);
    };
  }

  onMediaState(cb: MediaStateCallback): () => void {
    this.mediaStateCallbacks.push(cb);
    return () => {
      this.mediaStateCallbacks = this.mediaStateCallbacks.filter((c) => c !== cb);
    };
  }

  onPluginCatalog(cb: PluginCatalogCallback): () => void {
    this.pluginCatalogListeners.push(cb);
    if (this.pluginCatalog.length > 0) cb(this.pluginCatalog);
    return () => {
      this.pluginCatalogListeners = this.pluginCatalogListeners.filter((c) => c !== cb);
    };
  }

  onInstalledPlugins(cb: InstalledPluginsCallback): () => void {
    this.installedPluginsListeners.push(cb);
    cb(this.installedPluginIds);
    return () => {
      this.installedPluginsListeners = this.installedPluginsListeners.filter((c) => c !== cb);
    };
  }

  onPluginInstallStatus(cb: PluginInstallStatusCallback): () => void {
    this.pluginInstallStatusListeners.push(cb);
    return () => {
      this.pluginInstallStatusListeners = this.pluginInstallStatusListeners.filter((c) => c !== cb);
    };
  }

  onIntegrationState(cb: IntegrationStateCallback): () => void {
    this.integrationStateListeners.push(cb);
    return () => {
      this.integrationStateListeners = this.integrationStateListeners.filter((c) => c !== cb);
    };
  }

  onPluginConnectionStatus(cb: PluginConnectionStatusCallback): () => void {
    this.pluginConnStatusListeners.push(cb);
    return () => {
      this.pluginConnStatusListeners = this.pluginConnStatusListeners.filter((c) => c !== cb);
    };
  }

  onPluginOAuthStart(cb: PluginOAuthStartCallback): () => void {
    this.pluginOAuthStartListeners.push(cb);
    return () => {
      this.pluginOAuthStartListeners = this.pluginOAuthStartListeners.filter((c) => c !== cb);
    };
  }

  onConsentRequest(cb: ConsentRequestCallback): () => void {
    this.consentRequestCallbacks.push(cb);
    return () => {
      this.consentRequestCallbacks = this.consentRequestCallbacks.filter((c) => c !== cb);
    };
  }

  onUserContextRequest(cb: UserContextRequestCallback): () => void {
    this.userContextRequestCallbacks.push(cb);
    return () => {
      this.userContextRequestCallbacks = this.userContextRequestCallbacks.filter((c) => c !== cb);
    };
  }

  onUserContextCancel(cb: UserContextCancelCallback): () => void {
    this.userContextCancelCallbacks.push(cb);
    return () => {
      this.userContextCancelCallbacks = this.userContextCancelCallbacks.filter((c) => c !== cb);
    };
  }

  sendConsentResponse(requestId: string, granted: boolean, scope?: ConsentScope): void {
    const msg: ContextPermissionResponseMessage = {
      type: 'CONTEXT_PERMISSION_RESPONSE',
      requestId,
      granted,
      scope,
    };
    this.send(msg);
  }

  sendUserContextResponse(
    requestId: string,
    canceled: boolean,
    text?: string,
    modality: 'text' | 'speech' = 'text',
  ): void {
    const msg: UserContextResponseMessage = {
      type: 'USER_CONTEXT_RESPONSE',
      requestId,
      canceled,
      text,
      modality,
      capturedAt: new Date().toISOString(),
    };
    this.send(msg);
  }

  sendUserContextCancel(requestId: string): void {
    this.sendUserContextResponse(requestId, true);
  }

  getIntegrationStates(pluginId: string): IntegrationStateMessage['states'] {
    return this.integrationStates.get(pluginId) ?? [];
  }

  onLive(cb: (event: LiveEvent) => void) {
    this.liveListeners.add(cb);
    return () => { this.liveListeners.delete(cb); };
  }

  sendLive(msg: LiveCommand) { this.send(msg); }

  reconnect(invite?: Invite): void {
    this.disconnect();
    this.notifyStatus('connecting');
    this.connect(invite);
  }

  disconnect(): void {
    this.attempt++;
    clearInterval(this.remoteHeartbeat);
    clearTimeout(this.handshakeTimeout);
    const socket = this.ws;
    this.ws = null;
    socket?.close();
  }

  private notifyStatus(status: Status): void {
    this.statusCallbacks.forEach((cb) => cb(status));
  }

  private notifyConnectionError(error: ConnectionErrorInfo): void {
    this.connectionErrorCallbacks.forEach((cb) => cb(error));
  }

  typeKey(key: string) {
    if (!isBasicKey(key) || !this.canType) return;
    if (this.desktop?.basicTyping) this.send({ type: 'BASIC_KEY', key });
    else if (!this.local) this.tap('keyboard-key', { kind: 'KEYSTROKE', keys: [key] });
  }

  localControl(control: LocalControl) {
    if (this.canUseSystemControls) this.send({ type: 'LOCAL_CONTROL', control });
  }

  private send(msg: MobileMessage | LiveCommand | LocalControlMessage | BasicKeyMessage): void {
    if (this.local && !allowsLocalMessage(msg)) return;
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    if (msg.type === 'BUTTON_TAP' && !isActionEnabled(msg.action)) return;
    if (msg.type === 'ADD_TILE' && !isActionEnabled(msg.tile.action)) return;
    if (!releaseFeatures.obs && (msg.type === 'SET_PLUGIN_CONNECTION' || msg.type === 'TEST_PLUGIN_CONNECTION')) return;
    const record = this.pairing.seal(JSON.stringify(msg));
    if (record) this.ws.send(record);
  }
}

function getWebSocketEventMessage(event: Event, fallback: string): string {
  const candidate = event as Event & { message?: unknown; error?: unknown };
  if (typeof candidate.message === 'string' && candidate.message.trim()) {
    return candidate.message;
  }
  if (candidate.error instanceof Error && candidate.error.message.trim()) {
    return candidate.error.message;
  }
  if (typeof candidate.error === 'string' && candidate.error.trim()) {
    return candidate.error;
  }
  return fallback;
}
