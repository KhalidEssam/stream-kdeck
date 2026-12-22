import React, { useEffect, useMemo, useState, useRef } from 'react';
import {
  Animated,
  AppState,
  BackHandler,
  useWindowDimensions,
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Alert,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TileGrid } from '../components/TileGrid';
import { AddTileScreen } from './AddTileScreen';
import { BasicApps, ControlRow } from '../components/RemoteControls';
import { HomeScreen } from './HomeScreen';
import { localControls } from '../../../../packages/shared/src/schema';
import { StartScreen, LocalDeck } from './LocalDeck';
import { AuthScreen } from './AuthScreen';
import { LicenseGateScreen } from './LicenseGateScreen';
import { desktops } from '../lib/pairedDevices';
import { WebSocketService } from '../services/websocket.service';
import type { ConnectionErrorInfo } from '../services/websocket.service';
import {
  ButtonAction,
  IntegrationPlugin,
  IntegrationStateMessage,
  TileConfig,
  TileIconOverride,
  Pack,
  PackRegistryMessage,
  MediaSession,
} from '../types/schema';
import { currentUserId, restoreUser, signOut, invalidateLocalSession, validateCurrentSession } from '../lib/auth';
import { ClearAccountContext } from '../components/AccountHelp';
import { ContextStrip, ShortcutMode } from '../components/ContextStrip';
import { ContextShortcutsMessage, ContextShortcut } from '../types/schema';
import { ContextShortcutsScreen } from './ContextShortcutsScreen';
import { TrackpadScreen } from './TrackpadScreen';
import { discoverAgent, normalizeAgentWsUrl } from '../services/discovery.service';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { OnboardingScreen } from './OnboardingScreen';
import { WorkflowBuilderScreen } from './WorkflowBuilderScreen';
import { WorkflowStep, WorkflowStepAction } from '../types/schema';
import { DeckHeading, DeckMenu, DeckNavigation, DeckTab } from '../components/DeckNavigation';
import { MainNavigation } from '../components/MainNavigation';
import {
  LAST_DESTINATION_KEY, STARTUP_PREFERENCE_KEY, restoreNavigation, type Destination, type StartupPreference,
} from '../lib/mainNavigation';
import { DeckSearch } from '../components/DeckSearch';
import { AiActionList } from '../components/AiActionList';
import { MediaTab } from './MediaTab';
import { SettingsSheet } from '../components/SettingsSheet';
import { PluginLibraryScreen } from './PluginLibraryScreen';
import { PluginDetailScreen } from './PluginDetailScreen';
import { PluginConnectionScreen } from './PluginConnectionScreen';
import { normalizeTileLayoutPresetId } from '../components/tileLayout';
import type { TileLayoutPresetId } from '../components/tileLayout';
import { TileIconPickerSheet } from '../components/TileIconPickerSheet';
import { GuidedTour } from '../components/GuidedTour';
import { UserContextSheet } from '../components/UserContextSheet';
import { useUserContextRequest } from '../hooks/useUserContextRequest';

import { Brand } from '../components/Brand';
import { PairingScreen } from './PairingScreen';
import { PairPhoneScreen } from './PairPhoneScreen';
import { releaseFeatures } from '../../../../packages/shared/src/release-policy';
import { ink } from '../theme';
import { useReducedMotion } from 'react-native-reanimated';

// Set to 0 for the original control surfaces during internal comparison.
const homeEnabled = process.env.EXPO_PUBLIC_KDECK_HOME !== '0';
const TILE_LAYOUT_STORAGE_KEY = 'kdeck.tileLayoutPreset';

const TAB_STORAGE_KEY = 'kdeck.lastTab';
const SHORTCUT_PIN_KEY = 'kdeck.shortcutsPinned';

function showQuotaNotice() {
  Alert.alert('Monthly AI credits used', 'You can run AI tools again after the monthly reset. Your other controls are still available.');
}

type AddTab = 'apps' | 'plugins' | 'ai' | 'shortcut';

const OBS_STREAM_ACTION_IDS = new Set(['obs.stream.toggle', 'obs.stream.start', 'obs.stream.stop']);
const OBS_RECORD_ACTION_IDS = new Set(['obs.record.toggle', 'obs.record.start', 'obs.record.stop']);

type IntegrationStatesByPlugin = Map<string, IntegrationStateMessage['states']>;
type IntegrationStateEntry = IntegrationStateMessage['states'][number];
type IntegrationTool = IntegrationPlugin['tools'][number];

interface ConfirmationRequiredTool {
  plugin: IntegrationPlugin;
  tool: IntegrationTool;
}

interface TileRuntimeState {
  badge: string | null;
  active: boolean;
  displayLabel: string | null;
}

function getStateEntry(states: IntegrationStateMessage['states'], key: string): IntegrationStateEntry | undefined {
  return states.find((state) => state.key === key);
}

function getStateLabel(state: IntegrationStateEntry | undefined, fallback: string): string {
  return typeof state?.label === 'string' && state.label.trim() ? state.label : fallback;
}

function normalizeObsDeckTapAction(action: ButtonAction): ButtonAction {
  if (action.kind !== 'INTEGRATION_ACTION') return action;
  if (OBS_STREAM_ACTION_IDS.has(action.actionId)) {
    return { ...action, actionId: 'obs.stream.toggle' };
  }
  if (OBS_RECORD_ACTION_IDS.has(action.actionId)) {
    return { ...action, actionId: 'obs.record.toggle' };
  }
  return action;
}

function findIntegrationTool(
  action: ButtonAction,
  plugins: IntegrationPlugin[],
): ConfirmationRequiredTool | null {
  if (action.kind !== 'INTEGRATION_ACTION') return null;
  const plugin = plugins.find((item) => item.id === action.pluginId);
  const tool = plugin?.tools.find((item) => item.id === action.toolId);
  return plugin && tool ? { plugin, tool } : null;
}

function getConfirmationRequiredTools(
  action: ButtonAction,
  plugins: IntegrationPlugin[],
): ConfirmationRequiredTool[] {
  if (action.kind === 'WORKFLOW') {
    return action.steps.flatMap((step) => getConfirmationRequiredTools(step.action, plugins));
  }

  const match = findIntegrationTool(action, plugins);
  return match?.tool.requiresConfirmation ? [match] : [];
}

function markConfirmedIntegrationActions(action: ButtonAction, plugins: IntegrationPlugin[]): ButtonAction {
  if (action.kind === 'WORKFLOW') {
    return {
      ...action,
      steps: action.steps.map((step) => ({
        ...step,
        action: markConfirmedIntegrationActions(step.action, plugins) as WorkflowStepAction,
      })),
    };
  }

  const match = findIntegrationTool(action, plugins);
  if (action.kind === 'INTEGRATION_ACTION' && match?.tool.requiresConfirmation) {
    return { ...action, confirmed: true };
  }

  return action;
}

function formatConfirmationMessage(action: ButtonAction, required: ConfirmationRequiredTool[]): string {
  const toolNames = Array.from(new Set(required.map(({ tool }) => tool.name))).join(', ');
  const pluginNames = Array.from(new Set(required.map(({ plugin }) => plugin.name))).join(', ');

  if (action.kind === 'WORKFLOW') {
    return `This workflow will run ${required.length} confirmed action${required.length === 1 ? '' : 's'}: ${toolNames}. These may make public or external changes via ${pluginNames}.`;
  }

  return `This action may make public or external changes via ${pluginNames || 'the integration'}.`;
}

function getTileRuntimeState(
  action: ButtonAction,
  integrationStates: IntegrationStatesByPlugin,
): TileRuntimeState {
  if (action.kind !== 'INTEGRATION_ACTION') {
    return { badge: null, active: false, displayLabel: null };
  }

  const states = integrationStates.get(action.pluginId) ?? [];
  const streaming = getStateEntry(states, 'streaming');
  const recording = getStateEntry(states, 'recording');

  if (OBS_STREAM_ACTION_IDS.has(action.actionId)) {
    const active = streaming?.value === true;
    return {
      badge: active ? getStateLabel(streaming, 'Live') : null,
      active,
      displayLabel: active ? 'Stop Stream' : 'Start Stream',
    };
  }

  if (OBS_RECORD_ACTION_IDS.has(action.actionId)) {
    const active = recording?.value === true;
    return {
      badge: active ? getStateLabel(recording, 'Recording') : null,
      active,
      displayLabel: active ? 'Stop Recording' : 'Start Recording',
    };
  }

  if (action.actionId === 'obs.scene.switch') {
    const scene = getStateEntry(states, 'scene');
    return {
      badge: typeof scene?.label === 'string' && scene.label ? scene.label : null,
      active: false,
      displayLabel: null,
    };
  }

  if (action.actionId.startsWith('obs.')) {
    return { badge: null, active: false, displayLabel: null };
  }

  const activeState = states.find((state) => state.value === true && typeof state.label === 'string' && state.label);
  return {
    badge: typeof activeState?.label === 'string' ? activeState.label : null,
    active: false,
    displayLabel: null,
  };
}

function getManualInputFromAgentUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.port && parsed.port !== '3001'
      ? `${parsed.hostname}:${parsed.port}`
      : parsed.hostname;
  } catch {
    return url.replace(/^wss?:\/\//i, '').replace(/\/$/, '');
  }
}

function mergeReorderedTiles(
  allTiles: TileConfig[],
  reorderedVisible: TileConfig[],
  visibleIds: Set<string>,
): TileConfig[] {
  const result: TileConfig[] = [];
  let vi = 0;
  for (const tile of allTiles) {
    result.push(visibleIds.has(tile.id) ? reorderedVisible[vi++] : tile);
  }
  return result;
}

export function DeckScreen() {
  const [generation, reset] = useState(0);
  return <AccountDeck key={generation} reset={() => reset(value => value + 1)} />;
}

function AccountDeck({ reset }: { reset: () => void }) {
  const { width, height, fontScale } = useWindowDimensions();
  const [entry, setEntry] = useState<'start' | 'signin' | 'local' | 'practice'>('start');
  const local = entry === 'local';
  const agentStorageKey = local ? 'kdeck.local.agentUrl' : 'kdeck.agentUrl';
  const [feedback, setFeedback] = useState('');
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [licensed, setLicensed] = useState<boolean | null>(null);
  const [creditsRemaining, setCreditsRemaining] = useState(0);
  const [creditQuota, setCreditQuota] = useState(0);
  const [status, setStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [tiles, setTiles] = useState<TileConfig[] | null>(null); // null = waiting for DECK_CONFIG
  const [deckTab, setActiveTab] = useState<DeckTab>('apps');
  const [quickTab, setQuickTab] = useState<'apps' | 'media' | null>(null);
  const activeTab = quickTab ?? deckTab;
  const [mediaFocus, setMediaFocus] = useState<{ processName: string } | null>(null);
  const [shortcutMode, setShortcutMode] = useState<ShortcutMode>('closed');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [viewerText, setViewerText] = useState<string | null>(null);
  const [showAddTile, setShowAddTile] = useState(false);
  const [addTileInitialTab, setAddTileInitialTab] = useState<AddTab>('apps');
  const [actionTile, setActionTile] = useState<TileConfig | null>(null);
  const [iconEditingTile, setIconEditingTile] = useState<TileConfig | null>(null);
  const [wsService, setWsService] = useState<WebSocketService | null>(null);
  const {
    pending: userContextPending,
    submit: submitUserContext,
    cancel: cancelUserContext,
  } = useUserContextRequest(wsService);
  const wsRef = useRef<WebSocketService | null>(null);
  const retryCancelRef = useRef<(() => void) | null>(null);
  const rejectedUrls = useRef<Set<string>>(new Set());
  // Keep connection failures visible when the user entered an address manually.
  const manualAgentUrls = useRef<Set<string>>(new Set());
  const [agentUrl, setAgentUrl]             = useState<string | null>(null);
  const [discoveryError, setDiscoveryError] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<ConnectionErrorInfo | null>(null);
  const [discoveryAttempt, setDiscoveryAttempt] = useState(0);
  const [contextMsg, setContextMsg] = useState<ContextShortcutsMessage | null>(null);
  const [aiPro, setAiPro] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showContextSettings, setShowContextSettings] = useState(false);
  const [destination, setDestination] = useState<Destination | null>(null);
  const [startup, setStartup] = useState<StartupPreference>('last');
  const showHome = destination === 'home';
  const [trackpad, setTrackpad] = useState<'mouse' | 'live' | null>(null);
  const [pairing, setPairing] = useState<{ desktop: string; error?: string } | null>(null);
  const [packRegistry, setPackRegistry] = useState<Pack[] | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [convertingTile, setConvertingTile] = useState<TileConfig | null>(null);
  const [mediaSessions, setMediaSessions] = useState<MediaSession[]>([]);
  const [mediaPlatform, setMediaPlatform] = useState<'win32' | 'darwin' | null>(null);
  const [manualIpInput, setManualIpInput] = useState('');
  const [showPluginLibrary, setShowPluginLibrary] = useState(false);
  const [selectedPlugin, setSelectedPlugin] = useState<IntegrationPlugin | null>(null);
  const [showPluginDetail, setShowPluginDetail] = useState(false);
  const [showPluginConnection, setShowPluginConnection] = useState(false);
  const [plugins, setPlugins] = useState<IntegrationPlugin[]>([]);
  const [installedPluginIds, setInstalledPluginIds] = useState<string[]>([]);
  const [integrationStates, setIntegrationStates] = useState<Map<string, IntegrationStateMessage['states']>>(new Map());
  const [tileLayoutPresetId, setTileLayoutPresetId] = useState<TileLayoutPresetId>('comfortable');
  const [rearrangeMode, setRearrangeMode] = useState(false);
  const [pendingVisibleOrder, setPendingVisibleOrder] = useState<TileConfig[]>([]);
  const reducedMotion = useReducedMotion();
  const doneBarAnim = useRef(new Animated.Value(0)).current;

  const tileGridRef = useRef<React.ComponentRef<typeof View>>(null);
  const tabBarRef = useRef<React.ComponentRef<typeof View>>(null);
  const addRef = useRef<React.ComponentRef<typeof View>>(null);
  const menuRef = useRef<React.ComponentRef<typeof View>>(null);
  const contextStripRef = useRef<React.ComponentRef<typeof View>>(null);
  const [showTour, setShowTour] = useState(false);
  const guidedTourRefs = useMemo(() => ({
    tileGrid: tileGridRef,
    tabBar: tabBarRef,
    add: addRef,
    menu: menuRef,
    contextStrip: contextStripRef,
  }), []);

  const clearAccount = async () => {
    retryCancelRef.current?.();
    wsRef.current?.disconnect();
    setAuthenticated(false);
    try {
      await invalidateLocalSession();
    } finally { reset(); }
  };

  useEffect(() => {
    if (!authenticated) return;
    let active = true;
    let checking = false;
    let verified = Date.now();
    const verify = async () => {
      if (!active || checking || !currentUserId()) return;
      checking = true;
      try {
        const valid = await validateCurrentSession();
        if (!active) return;
        if (valid) verified = Date.now();
        else await clearAccount();
      } catch {
        if (active && Date.now() - verified >= 15 * 60_000) handleSwitchAccount();
      } finally { checking = false; }
    };
    const interval = setInterval(() => void verify(), 60_000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void verify(); });
    return () => { active = false; clearInterval(interval); subscription.remove(); };
  }, [authenticated]);

  useEffect(() => {
    let active = true;
    void restoreUser().then(id => {
      if (active) setAuthenticated(!!id);
    }).catch(() => {
      if (active) setAuthenticated(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    AsyncStorage.multiGet([TILE_LAYOUT_STORAGE_KEY, TAB_STORAGE_KEY, SHORTCUT_PIN_KEY,
      'kdeck.agentUrl', 'kdeck.tourSeen', LAST_DESTINATION_KEY, STARTUP_PREFERENCE_KEY])
      .then(([[, preset], [, tab], [, pinned], [, savedPC], [, toured], [, last], [, preference]]) => {
        const restored = restoreNavigation(preference, last, !!(savedPC || toured || tab));
        setStartup(restored.startup);
        setDestination(homeEnabled ? restored.destination : 'deck');
        setTileLayoutPresetId(normalizeTileLayoutPresetId(preset));
        if ((releaseFeatures.ai && tab === 'ai') || tab === 'media') setActiveTab(tab);
        if (pinned === 'true') setShortcutMode('pinned');
      })
      .catch(() => setDestination('deck'));
  }, []);

  const openDestination = (next: Destination) => {
    setTrackpad(null);
    setDestination(next);
    setQuickTab(null);
    setShortcutMode(mode => mode === 'pinned' ? mode : 'closed');
  };

  const changeStartup = (next: StartupPreference) => {
    setStartup(next);
    void AsyncStorage.setItem(STARTUP_PREFERENCE_KEY, next).catch(() => {
      Alert.alert('Could not save startup screen', 'Try selecting the screen again.');
    });
  };

  // Native modals handle Back before the underlying Deck.
  useEffect(() => {
    if (!homeEnabled || (showHome && !quickTab) || rearrangeMode || !licensed || status !== 'connected') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (shortcutMode === 'open') setShortcutMode('closed');
      else if (viewerText !== null) setViewerText(null);
      else openDestination('home');
      return true;
    });
    return () => back.remove();
  }, [showHome, quickTab, rearrangeMode, licensed, status, shortcutMode, viewerText]);

  useEffect(() => {
    if (!licensed) {
      setQuickTab(null);
      setTrackpad(null);
    } else if (homeEnabled && destination) {
      // Expanded mouse, Live and Home's temporary Apps/Mixer views never replace this value.
      void AsyncStorage.setItem(LAST_DESTINATION_KEY, destination).catch(() => undefined);
    }
  }, [destination, licensed]);

  const selectTab = (tab: DeckTab) => {
    if (tab === activeTab) return;
    if (quickTab && tab !== 'ai') setQuickTab(tab);
    else setActiveTab(tab);
    if (tab !== 'media') setMediaFocus(null);
    setShortcutMode(mode => mode === 'pinned' ? mode : 'closed');
    if (!quickTab) void AsyncStorage.setItem(TAB_STORAGE_KEY, tab).catch(() => undefined);
  };

  const changeShortcutMode = (mode: ShortcutMode) => {
    setShortcutMode(mode);
    if ((mode === 'pinned') !== (shortcutMode === 'pinned')) {
      void AsyncStorage.setItem(SHORTCUT_PIN_KEY, String(mode === 'pinned')).catch(() => undefined);
    }
  };

  useEffect(() => {
    Animated.timing(doneBarAnim, {
      toValue: rearrangeMode ? 1 : 0,
      duration: reducedMotion ? 0 : 220,
      useNativeDriver: true,
    }).start();
  }, [rearrangeMode, doneBarAnim, reducedMotion]);

  useEffect(() => {
    if (authenticated !== false || entry !== 'practice') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setEntry('start');
      return true;
    });
    return () => sub.remove();
  }, [authenticated, entry]);

  useEffect(() => {
    if (!rearrangeMode) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleCancelRearrange();
      return true;
    });
    return () => sub.remove();
  });

  const handleTileLayoutChange = (nextPresetId: TileLayoutPresetId) => {
    setTileLayoutPresetId(nextPresetId);
    void AsyncStorage.setItem(TILE_LAYOUT_STORAGE_KEY, nextPresetId).catch(() => undefined);
  };

  // Effect 1: reconnect to a saved agent first, then fall back to mDNS discovery.
  useEffect(() => {
    let cancelled = false;

    const stopDiscovery = () => {
      retryCancelRef.current?.();
      retryCancelRef.current = null;
    };

    const startDiscovery = () => {
      if (cancelled) return;

      const cancel = discoverAgent(
        (url) => {
          retryCancelRef.current = null;
          if (!cancelled) {
            manualAgentUrls.current.delete(url);
            setAgentUrl(url);
          }
        },
        (msg) => {
          retryCancelRef.current = null;
          if (!cancelled) setDiscoveryError(msg);
        },
        rejectedUrls.current,
      );
      retryCancelRef.current = cancel;
    };

    stopDiscovery();
    setAgentUrl(null);
    setDiscoveryError(null);
    setConnectionError(null);
    if (!authenticated && !local) {
      return () => {
        cancelled = true;
        stopDiscovery();
      };
    }

    AsyncStorage.getItem(agentStorageKey)
      .then((savedUrl) => {
        if (cancelled) return;

        const normalizedUrl = normalizeAgentWsUrl(savedUrl ?? undefined);
        if (normalizedUrl) {
          if (rejectedUrls.current.has(normalizedUrl)) {
            void AsyncStorage.removeItem(agentStorageKey).finally(startDiscovery);
            return;
          }
          manualAgentUrls.current.delete(normalizedUrl);
          setManualIpInput(getManualInputFromAgentUrl(normalizedUrl));
          setAgentUrl(normalizedUrl);
          return;
        }

        startDiscovery();
      })
      .catch(() => {
        startDiscovery();
      });

    return () => {
      cancelled = true;
      stopDiscovery();
    };
  }, [authenticated, local, discoveryAttempt]);

  // Effect 2: connect WebSocket once discovery succeeds
  useEffect(() => {
    if (!agentUrl) return;
    setConnectionError(null);
    setFeedback('');
    let connectionActive = true;
    const ws = new WebSocketService(agentUrl, (desktop, error) => {
      if (connectionActive) setPairing({ desktop, error });
    }, local);
    wsRef.current = ws;
    setWsService(ws);
    ws.onConnected(async (agentUserId) => {
      if (agentUserId !== null) {
        const myId = currentUserId();
        if (!connectionActive) return;
        if (!myId || agentUserId !== myId) {
          ws.disconnect();
          rejectedUrls.current.add(agentUrl);
          manualAgentUrls.current.delete(agentUrl);
          await AsyncStorage.removeItem(agentStorageKey).catch(() => undefined);
          if (!connectionActive) return;
          setStatus('connecting');
          setConnectionError(null);
          setAgentUrl(null);
          setDiscoveryAttempt((n) => n + 1);
          return;
        }
      }
      if (!connectionActive) return;
      ws.acceptConnection();
    });
    ws.onStatusChange((nextStatus) => {
      if (!connectionActive) return;
      if (nextStatus !== 'connected') {
        setTrackpad(null);
        setQuickTab(null);
      }
      setStatus(nextStatus);
      if (nextStatus === 'connected') {
        setConnectionError(null);
        manualAgentUrls.current.delete(agentUrl);
        if (!ws.remote) {
          setManualIpInput(getManualInputFromAgentUrl(agentUrl));
          void AsyncStorage.setItem(agentStorageKey, agentUrl);
        }
        if (!local) ws.requestLicenseStatus();
      }
    });
    const background = ws.remote ? AppState.addEventListener('change', state => {
      if (state !== 'background') return;
      ws.disconnect();
      setTrackpad(null);
      setStatus('disconnected');
      setConnectionError({ url: 'Remote', phase: 'close', message: 'Remote session paused. Reconnect to continue.' });
    }) : undefined;
    const unsubscribeConnectionError = ws.onConnectionError((error) => {
      setConnectionError(error);
      if (ws.remote || error.phase === 'close') return;
      if (error.url !== agentUrl || manualAgentUrls.current.has(agentUrl)) return;

      rejectedUrls.current.add(agentUrl);
      void AsyncStorage.removeItem(agentStorageKey).finally(() => {
        if (!connectionActive) return;
        setStatus('connecting');
        setAgentUrl(null);
        setDiscoveryAttempt((attempt) => attempt + 1);
      });
    });
    ws.onResult((result) => {
      if (!connectionActive) return;
      if (local || result.buttonId === 'keyboard-key' || localControls.some(control => control === result.buttonId)) {
        setFeedback(result.success ? '' : 'Could not send input. Check permissions on your PC.');
        return;
      }
      setLoadingId(null);
      if (result.output) setViewerText(result.output);
    });
    ws.onDeckConfig((msg) => {
      setTiles(msg.tiles);
    });
    const unsubscribeLicense = ws.onLicenseStatus((msg) => {
      setLicensed(msg.licensed);
      setCreditsRemaining(msg.creditsRemaining);
      setCreditQuota(msg.creditQuota);
      setAiPro(msg.aiPro);
    });
    const unsubscribeQuota = ws.onAiQuotaExceeded(() => {
      setLoadingId(null);
      setCreditsRemaining(0);
      if (releaseFeatures.ai) showQuotaNotice();
    });
    const unsubscribeContext = ws.onContextShortcuts((msg) => {
      setContextMsg(msg.shortcuts.length > 0 ? msg : null);
    });
    const unsubscribePackRegistry = ws.onPackRegistry((msg: PackRegistryMessage) => {
      setPackRegistry(msg.packs);
      AsyncStorage.multiGet(['onboarded', 'kdeck.tourSeen']).then(([[, onboarded], [, toured]]) => {
        if (releaseFeatures.ai && !onboarded && msg.packs.some(pack => pack.tools.some(tool => tool.kind === 'ai'))) {
          setShowOnboarding(true);
        }
        if (!toured) setShowTour(true);
      }).catch(() => { /* Keep the deck usable if local preferences are unavailable. */ });
    });
    const unsubscribeMedia = ws.onMediaState((msg) => {
      setMediaSessions(msg.sessions);
      setMediaPlatform(msg.platform);
    });
    const unsubscribePluginCatalog = ws.onPluginCatalog((p) => setPlugins(p));
    const unsubscribeInstalledPlugins = ws.onInstalledPlugins((ids) => setInstalledPluginIds(ids));
    const unsubscribeIntegrationState = ws.onIntegrationState((msg) => {
      setIntegrationStates((prev) => new Map(prev).set(msg.pluginId, msg.states));
    });
    const unsubscribeConsent = ws.onConsentRequest((msg) => {
      const deny = () => ws.sendConsentResponse(msg.requestId, false);
      const onceOnly = msg.scopeOptions.length === 1 && msg.scopeOptions[0] === 'once';
      const allow = (scope: 'once' | 'session' | 'permanent') =>
        ws.sendConsentResponse(msg.requestId, true, scope);
      Alert.alert(
        onceOnly ? msg.providerLabel : 'Read ' + msg.providerLabel + '?',
        msg.reason,
        [
          { text: 'Cancel', style: 'cancel', onPress: deny },
          { text: onceOnly ? 'Send once' : 'Read once', onPress: () => allow('once') },
          ...(!onceOnly ? [{
            text: 'Remember…',
            onPress: () => Alert.alert('Remember read access?', msg.reason, [
              { text: 'Cancel', style: 'cancel', onPress: deny },
              { text: 'Until disconnect', onPress: () => allow('session') },
              { text: 'Until revoked', onPress: () => allow('permanent') },
            ], { cancelable: false }),
          }] : []),
        ],
        { cancelable: false },
      );
    });

    return () => {
      unsubscribeLicense();
      background?.remove();
      unsubscribeConnectionError();
      unsubscribeQuota();
      unsubscribeContext();
      unsubscribePackRegistry();
      unsubscribeMedia();
      unsubscribePluginCatalog();
      unsubscribeInstalledPlugins();
      unsubscribeIntegrationState();
      unsubscribeConsent();
      setContextMsg(null);
      setMediaSessions([]);
      setMediaPlatform(null);
      setMediaFocus(null);
      setAiPro(false);
      setPlugins([]);
      setInstalledPluginIds([]);
      setIntegrationStates(new Map());
      connectionActive = false;
      setPairing(null);
      setTrackpad(null);
      ws.disconnect();
      wsRef.current = null;
      setWsService(null);
    };
  }, [agentUrl, local]);

  const handleRefresh = () => {
    setLoadingId(null);
    setViewerText(null);
    setTiles(null);
    setLicensed(null);
    setAiPro(false);
    setStatus('connecting');
    setDiscoveryError(null);
    setConnectionError(null);
    manualAgentUrls.current.clear();
    wsRef.current?.disconnect();
    setAgentUrl(null);
    setDiscoveryAttempt((attempt) => attempt + 1);
  };

  const handleChangeAgent = () => {
    retryCancelRef.current?.();
    retryCancelRef.current = null;
    setLoadingId(null);
    setViewerText(null);
    setTiles(null);
    setLicensed(null);
    setAiPro(false);
    setStatus('connecting');
    setDiscoveryError(null);
    setConnectionError(null);
    manualAgentUrls.current.clear();
    wsRef.current?.disconnect();
    setAgentUrl(null);
    void AsyncStorage.removeItem(agentStorageKey).finally(() => {
      setDiscoveryAttempt((attempt) => attempt + 1);
    });
  };

  const chooseAnotherDesktop = () => {
    if (agentUrl) rejectedUrls.current.add(agentUrl);
    handleChangeAgent();
  };

  const handleSwitchAccount = () => {
    rejectedUrls.current.clear();
    manualAgentUrls.current.clear();
    wsRef.current?.disconnect();
    setAgentUrl(null);
    setAuthenticated(false);
    setLicensed(null);
    setAiPro(false);
    setCreditsRemaining(0);
    setCreditQuota(0);
    setTiles(null);
    if (local) {
      reset();
      return;
    }
    setEntry('start');
    setAuthenticated(null);
    void signOut().then(reset).catch(() => {
      setAuthenticated(false);
      Alert.alert('Could not remove saved session.');
    });
    void AsyncStorage.removeItem(agentStorageKey);
  };

  const handleConnectDesktop = (remoteDesktop?: string) => {
    const url = remoteDesktop && !local ? 'remote:' + remoteDesktop : normalizeAgentWsUrl(manualIpInput.trim());
    if (!url) {
      Alert.alert('Invalid address', 'Enter the desktop IP or full agent address, e.g. 192.168.1.10:3001');
      return;
    }
    retryCancelRef.current?.();
    retryCancelRef.current = null;
    setDiscoveryError(null);
    setConnectionError(null);
    setStatus('connecting');
    if (remoteDesktop) {
      setTiles(null);
      setLicensed(null);
    }
    manualAgentUrls.current.add(url);
    if (agentUrl === url && wsService) wsService.reconnect();
    else setAgentUrl(url);
  };

  const showConnectionOptions = () => {
    const desktop = wsService?.pairedDesktop;
    if (!desktop || local || wsService?.remote) return handleRefresh();
    Alert.alert(wsService?.desktopName ?? 'Desktop connection', 'Enable remote access in the KDeck Agent tray first. Desktop ID ends in ' +
      desktop.slice(-8) + '.', [
      { text: 'Cancel', style: 'cancel' },
      showHome && !quickTab
        ? { text: 'Choose another desktop', onPress: chooseAnotherDesktop }
        : { text: 'Refresh Wi-Fi', onPress: handleRefresh },
      { text: 'Connect remotely', onPress: () => handleConnectDesktop(desktop) },
    ]);
  };

  const handleTap = (tile: TileConfig) => {
    if (status !== 'connected') return;
    if (tile.action.kind === 'AI_CLIPBOARD' && creditsRemaining <= 0) {
      showQuotaNotice();
      return;
    }
    const action = normalizeObsDeckTapAction(tile.action);
    const confirmationRequired = getConfirmationRequiredTools(action, plugins);
    if (confirmationRequired.length > 0) {
      const firstTool = confirmationRequired[0]?.tool.name ?? 'integration action';
      Alert.alert(
        action.kind === 'WORKFLOW' ? 'Confirm workflow' : `Confirm: ${firstTool}`,
        formatConfirmationMessage(action, confirmationRequired),
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Send',
            onPress: () => {
              setLoadingId(tile.id);
              wsRef.current?.tap(tile.id, markConfirmedIntegrationActions(action, plugins));
            },
          },
        ],
      );
      return;
    }
    setLoadingId(tile.id);
    wsRef.current?.tap(tile.id, action);
  };

  useEffect(() => {
    if (activeTab !== 'media' || status !== 'connected') return;
    wsService?.requestMediaState();
  }, [activeTab, status, wsService]);

  const handleAddTile = (tile: Omit<TileConfig, 'id'>) => {
    if (!wsRef.current?.isConnected()) {
      Alert.alert('Not Connected', 'Connect to the desktop agent before adding tiles.');
      return;
    }
    wsRef.current.addTile(tile);
    // DECK_CONFIG response from agent will update tiles via onDeckConfig callback
  };

  const handleOpenAddTile = (initialTab: AddTab) => {
    setAddTileInitialTab(initialTab);
    setShowAddTile(true);
  };

  const handleRemoveTile = (tileId: string) => {
    wsRef.current?.removeTile(tileId);
  };

  const handleRequestTileActions = (tile: TileConfig) => {
    setActionTile(tile);
  };

  const handleTogglePinned = () => {
    if (!actionTile || actionTile.id.startsWith('builtin-')) return;
    wsRef.current?.setTilePinned(actionTile.id, !actionTile.pinned);
    setActionTile(null);
  };

  const handleCustomizeIcon = () => {
    if (!actionTile || actionTile.id.startsWith('builtin-')) return;
    setIconEditingTile(actionTile);
    setActionTile(null);
  };

  const handleSaveTileIcon = (customIcon?: TileIconOverride) => {
    if (!iconEditingTile) return;
    if (!wsRef.current?.isConnected()) {
      Alert.alert('Not Connected', 'Connect to the desktop agent before updating tile icons.');
      return;
    }
    wsRef.current.setTileIcon(iconEditingTile.id, customIcon);
    setIconEditingTile(null);
  };

  const handleEnterRearrange = () => {
    setPendingVisibleOrder([...visibleTiles]);
    setRearrangeMode(true);
    setShowSettings(false);
  };

  const handlePendingReorder = (newOrder: TileConfig[]) => {
    setPendingVisibleOrder(newOrder);
  };

  const handleDoneRearrange = () => {
    if (!wsRef.current?.isConnected()) {
      Alert.alert('Not Connected', 'Connect to the agent before saving tile order.');
      return;
    }
    const visibleIds = new Set(visibleTiles.map((t) => t.id));
    if (pendingVisibleOrder.length !== visibleIds.size || pendingVisibleOrder.some(t => !visibleIds.has(t.id))) {
      Alert.alert('Deck changed', 'The desktop updated these keys. Open Settings to rearrange the new deck.');
      setRearrangeMode(false);
      return;
    }
    const merged = mergeReorderedTiles(tiles ?? [], pendingVisibleOrder, visibleIds);
    wsRef.current.reorderTiles(merged.map((t) => t.id));
    setRearrangeMode(false);
  };

  const handleCancelRearrange = () => {
    if (isDirty) {
      Alert.alert(
        'Discard changes?',
        '',
        [
          { text: 'Keep editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => {
              setPendingVisibleOrder([]);
              setRearrangeMode(false);
            },
          },
        ],
      );
    } else {
      setRearrangeMode(false);
    }
  };

  const handleContextShortcutTap = (shortcut: ContextShortcut) => {
    wsRef.current?.tap(`ctx-${shortcut.id}`, { kind: 'KEYSTROKE', keys: shortcut.keys });
  };

  const handleAddContextShortcut = (shortcut: Omit<ContextShortcut, 'id'>) => {
    if (!contextMsg) return;
    wsRef.current?.addContextShortcut(
      contextMsg.processName,
      contextMsg.appLabel,
      contextMsg.iconId,
      shortcut,
    );
  };

  const handleConfirmRemoveTile = () => {
    if (!actionTile || actionTile.id.startsWith('builtin-')) return;
    Alert.alert(`Remove “${actionTile.label}”?`, 'This deletes the tile and its configuration from your deck.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => {
        handleRemoveTile(actionTile.id);
        setActionTile(null);
      } },
    ]);
  };

  const handleConvertToWorkflow = () => {
    if (!actionTile || actionTile.action.kind === 'AI_CLIPBOARD' || actionTile.action.kind === 'WORKFLOW') return;
    setConvertingTile(actionTile);
    setActionTile(null);
  };

  const handleRequestActivation = () => {
    wsRef.current?.openActivationDialog();
  };

  const handleOnboardingComplete = (selectedTools: Omit<TileConfig, 'id'>[]) => {
    selectedTools.forEach((tile) => wsRef.current?.addTile(tile));
    void AsyncStorage.setItem('onboarded', 'true');
    setShowOnboarding(false);
  };

  const handleOnboardingSkip = () => {
    void AsyncStorage.setItem('onboarded', 'true');
    setShowOnboarding(false);
  };

  const handleTourDismiss = () => {
    void AsyncStorage.setItem('kdeck.tourSeen', 'true');
    setShowTour(false);
  };

  const statusColor =
    status === 'connected' ? ink.ready : status === 'connecting' ? ink.pending : ink.danger;
  const statusLabel = { connecting: 'Connecting…', connected: wsService?.remote ? 'Remote' : 'Connected', disconnected: 'Disconnected' }[status];
  const globalShortcutTiles = useMemo(
    () => (tiles ?? []).filter(t => t.kind === 'shortcut'),
    [tiles],
  );

  const visibleTiles = useMemo(() => {
    return (tiles ?? [])
      .filter((tile) => activeTab === 'ai' ? tile.kind === 'ai' : tile.kind !== 'ai' && tile.kind !== 'shortcut')
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
  }, [activeTab, tiles]);
  const isDirty =
    pendingVisibleOrder.map((t) => t.id).join(',') !==
    visibleTiles.map((t) => t.id).join(',');
  const tileRuntimeState = useMemo(() => {
    const runtime: {
      badges: Record<string, string | null>;
      active: Record<string, boolean>;
      labels: Record<string, string | null>;
    } = { badges: {}, active: {}, labels: {} };

    for (const tile of tiles ?? []) {
      const state = getTileRuntimeState(tile.action, integrationStates);
      runtime.badges[tile.id] = state.badge;
      runtime.active[tile.id] = state.active;
      runtime.labels[tile.id] = state.displayLabel;
    }
    return runtime;
  }, [integrationStates, tiles]);
  const deckTiles = rearrangeMode ? pendingVisibleOrder : visibleTiles;
  const headingHint = rearrangeMode
    ? activeTab === 'ai' ? 'Use the arrows to move tools.' : 'Hold a key and drag it to a new position.'
    : activeTab === 'ai'
      ? `Tap a tool to run it · ${creditsRemaining} ${creditsRemaining === 1 ? 'credit' : 'credits'} left`
      : 'Tap a key to run it on your desktop.';

  const withAccount = (screen: React.ReactNode) =>
    <ClearAccountContext.Provider value={clearAccount}>{screen}</ClearAccountContext.Provider>;

  if (authenticated === null || destination === null) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <View style={styles.centerFill}>
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!authenticated && !local) {
    if (entry === 'practice') return withAccount(<LocalDeck onExit={() => setEntry('start')} onPair={() => setEntry('local')} />);
    if (entry === 'signin') return withAccount(<AuthScreen onAuthenticated={() => setAuthenticated(true)}
      onBack={handleSwitchAccount} />);
    return withAccount(<StartScreen onSelect={setEntry} />);
  }

  if (pairing && wsService) {
    return withAccount(<PairPhoneScreen {...pairing} local={local}
      onPair={invite => {
        setPairing(null);
        wsService.reconnect(invite);
      }}
      onCancel={chooseAnotherDesktop}
    />);
  }

  if (!agentUrl || discoveryError || status === 'disconnected' ||
      (local && (!wsService || status !== 'connected'))) {
    const account = local ? null : currentUserId();
    let paired: string[] = [];
    try { if (account) paired = desktops(account); } catch { /* Secure storage may be locked. */ }
    return withAccount(
      <PairingScreen
        local={local}
        error={discoveryError || (status === 'disconnected' ? connectionError?.message || 'Connection lost. Check the agent and try again.' : null)}
        address={manualIpInput}
        onAddress={setManualIpInput}
        onConnect={() => handleConnectDesktop()}
        remoteDesktops={paired}
        onRemote={handleConnectDesktop}
        onSwitchAccount={handleSwitchAccount}
        onRetry={() => { rejectedUrls.current.clear(); handleRefresh(); }}
      />
    );
  }

  if (local && wsService) {
    return withAccount(<>
      {homeEnabled ? <SafeAreaView style={styles.container}>
        {!trackpad && <HomeScreen local ws={wsService} feedback={feedback} onExit={handleSwitchAccount}
          onExpand={() => setTrackpad('mouse')} onConnection={chooseAnotherDesktop} />}
      </SafeAreaView> : <LocalDeck socket={wsService} feedback={feedback} onExit={handleSwitchAccount}
        onTrackpad={() => setTrackpad('mouse')} onChange={chooseAnotherDesktop} />}
      {trackpad && <TrackpadScreen local fromHome={homeEnabled} ws={wsService} reducedMotion={reducedMotion} onDismiss={() => setTrackpad(null)} />}
    </>);
  }

  if (licensed === null && status === 'connected') {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <View style={styles.centerFill}>
          <Text style={styles.loadingText}>Checking license...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (licensed === false) {
    return withAccount(<LicenseGateScreen onRequestActivation={handleRequestActivation}
      onSwitchAccount={handleSwitchAccount} onChangeAgent={chooseAnotherDesktop} />);
  }

  const mainNavigation = homeEnabled && licensed === true && status === 'connected' && !!wsService;
  const homeSocket = showHome && !quickTab && mainNavigation ? wsService : null;
  const deckTabs = !rearrangeMode && <View ref={tabBarRef} collapsable={false}>
    <DeckNavigation active={activeTab} onSelect={selectTab} inline={mainNavigation} />
  </View>;
  const basicApps = quickTab === 'apps' && wsService?.canUseSystemControls && !rearrangeMode &&
    <ControlRow><BasicApps send={control => wsService.localControl(control)} /></ControlRow>;
  const inlineApps = basicApps && width >= 520 && height < 400;
  const headingTabs = inlineApps ? <ControlRow>
    <View style={styles.tileGridContainer}>{deckTabs}</View>
    <View style={styles.tileGridContainer}>{basicApps}</View>
  </ControlRow> : deckTabs;
  return withAccount(
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      {homeSocket ? !trackpad && <HomeScreen local={false} ws={homeSocket} feedback={feedback}
        onConnection={showConnectionOptions} onSettings={() => setShowSettings(true)}
        onExpand={() => setTrackpad('mouse')} onLive={() => setTrackpad('live')}
        onDeck={tab => {
          if (!tab) return openDestination('deck');
          setMediaFocus(null);
          setQuickTab(tab);
        }} /> : <>
      <View style={styles.header}>
        <View style={{ flex: 1, minWidth: 24 }}>
          <Brand size={20} markOnly={width < 160 + 150 * fontScale} />
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={statusLabel + (wsService?.remote ? '. Return to Wi-Fi' : '. Connection options')}
          style={styles.statusBadge} onPress={showConnectionOptions}>
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <Text accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit
            style={[styles.statusText, { color: statusColor }]}>{statusLabel}</Text>
        </TouchableOpacity>
        {!rearrangeMode && (
          <DeckSearch
            tiles={tiles}
            labels={tileRuntimeState.labels}
            sessions={mediaSessions}
            context={contextMsg}
            loadingId={loadingId}
            connected={status === 'connected'}
            onOpen={() => wsService?.requestMediaState()}
            onSelect={({ target }) => {
              if (status !== 'connected') return;
              if (target.kind === 'media') {
                selectTab('media');
                setMediaFocus({ processName: target.session.processName });
              } else if (target.kind === 'context') {
                handleContextShortcutTap(target.shortcut);
              } else {
                handleTap(target.tile);
              }
            }}
          />
        )}
        {!rearrangeMode && (
          <DeckMenu target={menuRef} connected={status === 'connected'}
            onSettings={() => setShowSettings(true)}
            onTrackpad={() => setTrackpad('mouse')}
            onPlugins={() => setShowPluginLibrary(true)} />
        )}
      </View>

      {viewerText !== null && (
        <View style={styles.viewer}>
          <ScrollView style={styles.viewerScroll} showsVerticalScrollIndicator={false}>
            <Text style={styles.viewerText} selectable>{viewerText}</Text>
          </ScrollView>
          <TouchableOpacity style={styles.viewerDismiss} onPress={() => setViewerText(null)}>
            <Text style={styles.viewerDismissText}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      )}

      {activeTab !== 'media' && (
        <DeckHeading tab={activeTab} hint={headingHint} target={addRef} navigation={mainNavigation && headingTabs}
          disabled={status !== 'connected'}
          onAdd={rearrangeMode ? undefined : () => handleOpenAddTile(activeTab)} />
      )}
      {basicApps && !inlineApps && <View style={styles.basicApps}>{basicApps}</View>}
      <View ref={tileGridRef} collapsable={false} style={styles.tileGridContainer}>
        {activeTab === 'media' ? (
          <MediaTab focus={mediaFocus} sessions={mediaSessions} platform={mediaPlatform} ws={wsService}
            addRef={addRef} navigation={mainNavigation && deckTabs} />
        ) : tiles === null ? (
          <View style={styles.centerFill}><Text style={styles.loadingText}>Loading deck…</Text></View>
        ) : activeTab === 'ai' ? (
          <AiActionList packs={packRegistry} tiles={deckTiles} loadingId={loadingId} onTap={handleTap}
            onLongPress={handleRequestTileActions} onReorder={rearrangeMode ? handlePendingReorder : undefined} />
        ) : (
          <TileGrid
            tiles={deckTiles}
            loadingId={rearrangeMode ? null : loadingId}
            onTap={rearrangeMode ? () => {} : handleTap}
            onLongPress={handleRequestTileActions}
            stateBadges={tileRuntimeState.badges}
            stateActive={tileRuntimeState.active}
            displayLabels={tileRuntimeState.labels}
            layoutPresetId={tileLayoutPresetId}
            rearrangeMode={rearrangeMode}
            onReorder={handlePendingReorder}
          />
        )}
      </View>

      {rearrangeMode && <Animated.View
        style={[
          styles.doneBar,
          {
            transform: [
              {
                translateY: doneBarAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [80, 0],
                }),
              },
            ],
            opacity: doneBarAnim,
          },
        ]}
      >
        <TouchableOpacity onPress={handleCancelRearrange} style={styles.doneBarCancel} activeOpacity={0.7}>
          <Text style={styles.doneBarCancelText}>Cancel</Text>
        </TouchableOpacity>
        <Text style={styles.doneBarLabel}>Rearrange</Text>
        <TouchableOpacity onPress={handleDoneRearrange} style={styles.doneBarDone} activeOpacity={0.8}>
          <Text style={styles.doneBarDoneText}>Done</Text>
        </TouchableOpacity>
      </Animated.View>}

      </>}

      {/* AddTile modal */}
      <Modal
        visible={showAddTile}
        animationType={reducedMotion ? 'none' : 'slide'}
        presentationStyle="pageSheet"
        onRequestClose={() => setShowAddTile(false)}
      >
        {wsService && (
          <AddTileScreen
            currentTiles={tiles ?? []}
            onAdd={handleAddTile}
            onRemove={handleRemoveTile}
            onDismiss={() => setShowAddTile(false)}
            ws={wsService}
            packRegistry={packRegistry}
            initialTab={addTileInitialTab}
          />
        )}
      </Modal>

      <PluginLibraryScreen
        visible={showPluginLibrary}
        wsService={wsService}
        onDismiss={() => setShowPluginLibrary(false)}
        onOpenDetail={(plugin) => {
          setSelectedPlugin(plugin);
          setShowPluginLibrary(false);
          setShowPluginDetail(true);
        }}
      />

      <PluginDetailScreen
        plugin={showPluginDetail ? selectedPlugin : null}
        installedIds={installedPluginIds}
        onDismiss={() => setShowPluginDetail(false)}
        onInstall={(pluginId) => wsService?.sendInstallPlugin(pluginId)}
        onUninstall={(pluginId) => wsService?.sendUninstallPlugin(pluginId)}
        onConnect={(plugin) => {
          setSelectedPlugin(plugin);
          setShowPluginDetail(false);
          setShowPluginConnection(true);
        }}
        onAddTools={(plugin) => {
          setSelectedPlugin(plugin);
          setShowPluginDetail(false);
          handleOpenAddTile('plugins');
        }}
      />

      <PluginConnectionScreen
        plugin={showPluginConnection ? selectedPlugin : null}
        wsService={wsService}
        onDismiss={() => setShowPluginConnection(false)}
      />

      <Modal
        visible={actionTile !== null}
        animationType="fade"
        transparent
        onRequestClose={() => setActionTile(null)}
      >
        <View style={styles.actionsBackdrop}>
          <ScrollView style={styles.actionsDialog} contentContainerStyle={{ padding: 18 }}>
            <Text style={styles.actionsTitle}>Tile Options</Text>
            <Text style={styles.actionsBody} numberOfLines={2}>
              {actionTile?.label}
            </Text>
            {actionTile?.id.startsWith('builtin-') && (
              <Text style={styles.actionsHint}>Built-in tiles stay fixed.</Text>
            )}
            <View style={styles.actionsList}>
              {!actionTile?.id.startsWith('builtin-') && (
                <TouchableOpacity
                  style={styles.optionButton}
                  onPress={handleTogglePinned}
                  activeOpacity={0.75}
                >
                  <Text style={styles.optionButtonText}>
                    {actionTile?.pinned ? 'Unpin from Top' : 'Pin to Top'}
                  </Text>
                </TouchableOpacity>
              )}
              {!actionTile?.id.startsWith('builtin-') && (
                <TouchableOpacity
                  style={styles.optionButton}
                  onPress={handleCustomizeIcon}
                  activeOpacity={0.75}
                >
                  <Text style={styles.optionButtonText}>Customize Icon</Text>
                </TouchableOpacity>
              )}
              {!actionTile?.id.startsWith('builtin-') &&
                actionTile?.kind !== 'workflow' &&
                actionTile?.action.kind !== 'AI_CLIPBOARD' && (
                <TouchableOpacity
                  style={styles.optionButton}
                  onPress={handleConvertToWorkflow}
                  activeOpacity={0.75}
                >
                  <Text style={styles.optionButtonText}>Convert to Workflow</Text>
                </TouchableOpacity>
              )}
              {!actionTile?.id.startsWith('builtin-') && (
                <TouchableOpacity
                  style={[styles.optionButton, styles.dangerOptionButton]}
                  onPress={handleConfirmRemoveTile}
                  activeOpacity={0.75}
                >
                  <Text style={styles.optionButtonText}>Remove Tile</Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={styles.actionsFooter}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setActionTile(null)}
                activeOpacity={0.75}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>

      <Modal
        visible={iconEditingTile !== null}
        animationType={reducedMotion ? 'none' : 'slide'}
        presentationStyle="pageSheet"
        onRequestClose={() => setIconEditingTile(null)}
      >
        {iconEditingTile ? (
          <TileIconPickerSheet
            tile={iconEditingTile}
            onSave={handleSaveTileIcon}
            onDismiss={() => setIconEditingTile(null)}
          />
        ) : null}
      </Modal>

      <SettingsSheet
        startup={homeEnabled ? startup : undefined}
        onStartupChange={changeStartup}
        visible={showSettings}
        onDismiss={() => setShowSettings(false)}
        connected={status === 'connected'}
        licensed={licensed}
        aiPro={aiPro}
        creditsRemaining={creditsRemaining}
        creditQuota={creditQuota}
        onRevalidateLicense={() => wsService?.revalidateLicense()}
        onOpenActivationDialog={() => wsService?.openActivationDialog()}
        onNavigateToShortcuts={() => {
          setShowSettings(false);
          setShowContextSettings(true);
        }}
        tileLayoutPresetId={tileLayoutPresetId}
        onTileLayoutChange={handleTileLayoutChange}
        rearrangeLabel={activeTab === 'ai' ? 'Rearrange AI tools' : 'Rearrange app keys'}
        onEnterRearrange={!homeSocket && activeTab !== 'media' && visibleTiles.length > 1 ? handleEnterRearrange : undefined}
      />

      <Modal
        visible={showContextSettings}
        animationType={reducedMotion ? 'none' : 'slide'}
        presentationStyle="pageSheet"
        onRequestClose={() => setShowContextSettings(false)}
      >
        {wsService && (
          <ContextShortcutsScreen
            ws={wsService}
            onDismiss={() => setShowContextSettings(false)}
          />
        )}
      </Modal>

      {wsService && trackpad && licensed === true && status === 'connected' && (
        <TrackpadScreen ws={wsService} fromHome={!!homeSocket} startLive={trackpad === 'live'}
          onNavigate={mainNavigation ? next => {
            if (next === 'deck' && !homeSocket) setTrackpad(null);
            else openDestination(next);
          } : undefined}
          reducedMotion={reducedMotion} onDismiss={() => setTrackpad(null)} />
      )}

      {!homeSocket && !rearrangeMode && (
        <>
          <View ref={contextStripRef} collapsable={false}>
            <ContextStrip
              mode={shortcutMode}
              onModeChange={changeShortcutMode}
              msg={contextMsg}
              globalTiles={globalShortcutTiles}
              onTapShortcut={handleContextShortcutTap}
              onTapGlobalTile={handleTap}
              onAddShortcut={handleAddContextShortcut}
              onAddGlobal={() => handleOpenAddTile('shortcut')}
            />
          </View>
          {mainNavigation ? <MainNavigation active="deck"
            onSelect={tab => tab === 'live' ? setTrackpad('live') : openDestination(tab)} /> : deckTabs}
        </>
      )}

      <GuidedTour
        visible={!showHome && showTour && !showOnboarding && !trackpad && status === 'connected'}
        onDismiss={handleTourDismiss}
        refs={guidedTourRefs}
      />

      <Modal visible={showOnboarding} onRequestClose={handleOnboardingSkip} animationType={reducedMotion ? 'none' : 'slide'}>
        <OnboardingScreen
          packs={packRegistry ?? []}
          onComplete={handleOnboardingComplete}
          onSkip={handleOnboardingSkip}
        />
      </Modal>

      <Modal
        visible={convertingTile !== null}
        animationType={reducedMotion ? 'none' : 'slide'}
        presentationStyle="pageSheet"
        onRequestClose={() => setConvertingTile(null)}
      >
          {convertingTile && (
            <WorkflowBuilderScreen
              ws={wsService}
              initialLabel={convertingTile.label}
              initialSteps={[{
                id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
                action: convertingTile.action as WorkflowStepAction,
                delayBefore: 0,
                label: convertingTile.label,
              }]}
              onSave={(tile) => {
                if (!wsRef.current?.isConnected()) {
                  Alert.alert('Not Connected', 'Connect to the desktop agent before saving.');
                  return;
                }
                handleRemoveTile(convertingTile.id);
                handleAddTile(tile);
                setConvertingTile(null);
              }}
              onDismiss={() => setConvertingTile(null)}
            />
          )}
      </Modal>

      <UserContextSheet
        visible={userContextPending !== null}
        title={userContextPending?.title ?? ''}
        prompt={userContextPending?.prompt ?? ''}
        captureMode={userContextPending?.captureMode ?? 'text'}
        onSubmit={submitUserContext}
        onCancel={cancelUserContext}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ink.canvas },
  centerFill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: ink.muted, fontSize: 14 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 6, paddingVertical: 4, gap: 4 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, flexShrink: 1 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
  tileGridContainer: { flex: 1 },
  basicApps: { paddingHorizontal: 16, paddingBottom: 8 },
  viewer: {
    margin: 12,
    maxHeight: 200,
    backgroundColor: ink.panel,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  viewerScroll: { padding: 14 },
  viewerText: { color: ink.text, fontSize: 14, lineHeight: 22 },
  viewerDismiss: {
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
  },
  viewerDismissText: { color: ink.muted, fontSize: 13, fontWeight: '600' },
  actionsBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  actionsDialog: {
    width: '100%',
    maxWidth: 340,
    flexGrow: 0,
    backgroundColor: ink.panel,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  actionsTitle: { color: ink.text, fontSize: 17, fontWeight: '700' },
  actionsBody: { color: ink.body, fontSize: 14, marginTop: 8 },
  actionsHint: { color: ink.muted, fontSize: 12, marginTop: 8 },
  actionsList: { gap: 10, marginTop: 18 },
  optionButton: {
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: ink.key,
  },
  dangerOptionButton: { backgroundColor: '#5A2731' },
  optionButtonText: { color: ink.text, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  actionsFooter: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 12 },
  cancelButton: {
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: ink.key,
  },
  cancelButtonText: { color: ink.text, fontSize: 13, fontWeight: '700' },
  doneBar: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 4,
    backgroundColor: ink.canvas,
    borderTopWidth: 1,
    borderTopColor: ink.line,
    zIndex: 100,
    elevation: 10,
  },
  doneBarCancel: { paddingVertical: 8, paddingHorizontal: 4 },
  doneBarCancelText: { color: ink.muted, fontSize: 16 },
  doneBarLabel: { color: ink.muted, fontSize: 14, fontWeight: '600' },
  doneBarDone: {
    backgroundColor: ink.violet,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 18,
  },
  doneBarDoneText: { color: ink.text, fontSize: 16, fontWeight: '600' },
});
