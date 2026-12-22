import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { startLiveSession, type LiveScreens } from '../services/live-session';
import { MissingNativeFeature } from '../services/native-features';
import type { WebSocketService } from '../services/websocket.service';

export function useLiveStream(ws: WebSocketService, startRequested = false) {
  const [enabled, setEnabled] = useState(startRequested);
  const [screens, setScreens] = useState<LiveScreens>();
  const [requested, setRequested] = useState<{ id: string; followCursor?: boolean }>();
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!enabled) return;
    const stop = (reason?: string) => {
      setEnabled(false);
      setUrl(undefined);
      setError(reason);
    };
    if (AppState.currentState !== 'active') return stop();
    try {
      const close = startLiveSession(ws, setUrl, stop, {
        displayId: requested?.id, followCursor: requested?.followCursor, onScreens: setScreens,
      });
      const subscription = AppState.addEventListener('change', state => {
        if (state !== 'active') {
          close();
          stop();
        }
      });
      return () => { subscription.remove(); close(); };
    } catch (error) {
      stop(error instanceof MissingNativeFeature ? error.message : 'Live unavailable. Check your desktop connection.');
    }
  }, [ws, enabled, requested]);

  function selectDisplay(id: string) {
    if (!url || !screens || id === screens.displayId || !screens.displays.some(d => d.id === id)) return;
    // Effect cleanup closes the old peer and sends LIVE_STOP before the next LIVE_START.
    setUrl(undefined);
    setRequested({ id, followCursor: screens.follow?.enabled });
  }

  function followCursor(value: boolean) {
    if (!url || !screens?.follow) return;
    ws.sendLive({ type: 'LIVE_FOLLOW', session: screens.follow.session, enabled: value });
  }

  function toggle() {
    setRequested(undefined);
    setScreens(undefined);
    setUrl(undefined);
    setError(undefined);
    setEnabled(active => !active);
  }

  const switching = enabled && requested !== undefined && !url;
  return { enabled, url, error, switching, screens: enabled ? screens : undefined, toggle, selectDisplay, followCursor };
}
