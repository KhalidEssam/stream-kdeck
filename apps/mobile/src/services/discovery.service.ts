import { NativeModules } from 'react-native';
import Zeroconf from 'react-native-zeroconf';

const SERVICE_TYPE   = 'controlsurface';
const SERVICE_PROTO  = 'tcp';
const SERVICE_DOMAIN = 'local.';
const DEFAULT_PORT   = 3001;
// Keep this on DNSSD. The f8f83d7 preview build proved this path works in the
// shipped native shell; switching Android to NSD in an OTA broke discovery.
const IMPL_TYPE      = 'DNSSD';
const MAX_ATTEMPTS   = 2;
const ATTEMPT_MS     = 5_000;

const MANUAL_AGENT_WS_URL = typeof __DEV__ !== 'undefined' && __DEV__
  ? normalizeAgentWsUrl(process.env.EXPO_PUBLIC_AGENT_WS_URL) : null;

interface ResolvedService {
  host?: string;
  port?: number;
  addresses?: string[];
}

const IPV4_PATTERN = /^(?:\d{1,3}\.){3}\d{1,3}$/;

// Local agent endpoints only. Internet relay connections go through remoteConnection.
function lanHost(host: string): boolean {
  const name = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (/^(?:[a-z0-9_-]+\.)+local$/.test(name)) return true;
  if (/^(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):[0-9a-f:]+$/.test(name)) return true;
  if (!IPV4_PATTERN.test(name)) return false;
  const parts = name.split('.').map(Number);
  if (parts.some(part => part > 255)) return false;
  const [a, b] = parts;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 169 && b === 254);
}

export function normalizeAgentWsUrl(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;

  const withProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `ws://${raw}`;

  try {
    const url = new URL(withProtocol);
    if (url.protocol === 'http:') url.protocol = 'ws:';
    if (url.protocol === 'https:') url.protocol = 'wss:';
    if (url.protocol !== 'ws:' && url.protocol !== 'wss:') return null;
    if (url.username || url.password || url.search || url.hash || url.pathname !== '/' || url.port === '0') return null;
    const devLoopback = typeof __DEV__ !== 'undefined' && __DEV__ &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (!devLoopback && !lanHost(url.hostname)) return null;
    if (!url.port) url.port = String(DEFAULT_PORT);
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

export function getAgentUrlFromService(service: ResolvedService): string | null {
  const ipv4 = service.addresses?.find(address => IPV4_PATTERN.test(address) && lanHost(address));
  const rawHost = ipv4 ?? service.host;
  if (!rawHost) return null;

  const host = rawHost.trim().replace(/\.$/, '');
  const formattedHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  const port = service.port ?? DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !lanHost(host)) return null;
  const candidate = `ws://${formattedHost}:${port}`;
  return normalizeAgentWsUrl(candidate) ? candidate : null;
}

function cleanupZeroconf(zc: Zeroconf): void {
  try {
    zc.stop(IMPL_TYPE);
  } catch {
    // Native module may be missing or already torn down.
  }
  zc.removeDeviceListeners();
}

export function discoverAgent(
  onFound:   (url: string) => void,
  onTimeout: (msg: string) => void,
  skipUrls?: ReadonlySet<string>,
): () => void {
  // Dev shortcut: if EXPO_PUBLIC_AGENT_WS_URL is explicitly set, use it immediately
  // and skip all discovery. Do NOT set this in production/preview builds.
  if (MANUAL_AGENT_WS_URL) {
    const timer = setTimeout(() => onFound(MANUAL_AGENT_WS_URL), 0);
    return () => clearTimeout(timer);
  }

  // Native module not linked (Expo Go / dev client without rebuild).
  // Surface a clear error so the user can type the IP manually.
  if (!NativeModules.RNZeroconf) {
    const timer = setTimeout(() => onTimeout(
      'Automatic search is unavailable. Enter the address shown in KDeck Agent.',
    ), 0);
    return () => clearTimeout(timer);
  }

  // Native module is present — do real mDNS discovery.
  // On failure we always call onTimeout so the UI can show the manual IP field.
  // EXPO_PUBLIC_AGENT_WS_URL is intentionally NOT used as a silent fallback here;
  // it only applies to the no-native-module path above (Expo Go dev mode).
  let cancelled  = false;
  let attempt    = 0;
  let zc: Zeroconf | null = null;
  let attemptTimer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (attemptTimer !== null) { clearTimeout(attemptTimer); attemptTimer = null; }
    if (zc) { cleanupZeroconf(zc); zc = null; }
  };

  const tryNextOrFail = () => {
    if (cancelled) return;
    if (attempt < MAX_ATTEMPTS) {
      attemptTimer = setTimeout(startAttempt, 500);
    } else {
      cancelled = true;
      onTimeout('No KDeck agent found on this network.');
    }
  };

  const startAttempt = () => {
    if (cancelled) return;
    attempt++;

    zc = new Zeroconf();

    zc.on('resolved', (service: ResolvedService) => {
      const url = getAgentUrlFromService(service);
      if (!url || skipUrls?.has(url)) return;
      cleanup();
      if (!cancelled) { cancelled = true; onFound(url); }
    });

    zc.on('error', () => {
      cleanup();
      if (!cancelled) tryNextOrFail();
    });

    try {
      zc.scan({
        type: SERVICE_TYPE,
        protocol: SERVICE_PROTO,
        domain: SERVICE_DOMAIN,
        implType: IMPL_TYPE,
      });
    } catch {
      cleanup();
      if (!cancelled) tryNextOrFail();
      return;
    }

    attemptTimer = setTimeout(() => {
      cleanup();
      if (!cancelled) tryNextOrFail();
    }, ATTEMPT_MS);
  };

  startAttempt();

  return () => {
    cancelled = true;
    cleanup();
  };
}
