import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, PanResponder, Platform, type GestureResponderEvent } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { WebSocketService } from '../services/websocket.service';
import type { LiveVideo } from '../components/LiveScreenView';
import { DirectTouchGesture } from '../lib/directTouch';
import { classifyPair, orientDelta, samplePair, type FingerPair, type OrientationMode } from '../lib/liveGestures';

const SENSITIVITY_KEY = 'trackpad_sensitivity';
const ORIENTATION_KEY = 'trackpad_orientation';
const SENSITIVITY_MIN = 0.3;
const SENSITIVITY_MAX = 10.0;
export const SENSITIVITY_STEP = 0.1;
const SENSITIVITY_DEFAULT = 2.0;
const THROTTLE_MS = 16;
const TAP_MOVEMENT_THRESHOLD = 5;
const LONG_PRESS_DELAY_MS = 500;
const DOUBLE_TAP_WINDOW_MS = 300;

type PairGesture = {
  start: FingerPair;
  last: FingerPair;
  intent: ReturnType<typeof classifyPair>;
};

function localPoint(touch: { locationX: number; locationY: number }) {
  return { x: touch.locationX, y: touch.locationY };
}

interface Options {
  local: boolean;
  direct?: boolean;
  touchSession?: string;
  displayId?: string;
  fullscreen?: boolean;
  landscape?: boolean;
  liveEnabled?: boolean;
}

export function useTrackpadGestures(ws: WebSocketService, {
  local, direct = false, touchSession, displayId, fullscreen = false, landscape = false, liveEnabled = false,
}: Options) {
  const sensitivityKey = local ? 'local.' + SENSITIVITY_KEY : SENSITIVITY_KEY;
  const orientationKey = local ? 'local.' + ORIENTATION_KEY : ORIENTATION_KEY;
  const video = useRef<LiveVideo>(null);
  const directSession = useRef<{ session: string; displayId?: string } | undefined>(undefined);
  directSession.current = direct && touchSession ? { session: touchSession, displayId } : undefined;
  useEffect(() => { video.current?.reset(); }, [displayId]);
  const directGesture = useRef<DirectTouchGesture | null>(null);
  // wsRef keeps PanResponder closures from going stale when ws prop changes
  const wsRef = useRef(ws);
  wsRef.current = ws;

  const [sensitivity, setSensitivity] = useState(SENSITIVITY_DEFAULT);
  // Gesture state refs (not state — no re-render on each frame)
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const totalMovementRef = useRef(0);
  const lastSentRef = useRef(0);
  const isDraggingRef = useRef(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ref so PanResponder always calls the current cancelLongPress
  const cancelLongPressRef = useRef<() => void>(() => {});
  const pairRef = useRef<PairGesture | null>(null);
  const sensitivityRef = useRef(SENSITIVITY_DEFAULT);
  const [orientation, setOrientation] = useState<OrientationMode>('portrait');
  // Android RTCView uses a SurfaceView. Rotating it with a JS transform
  // stretches the pixels without rotating the picture. Rotate the window instead.
  const nativeVideo = liveEnabled && Platform.OS === 'android';
  const mode: OrientationMode = nativeVideo ? 'portrait' : !fullscreen ? orientation : landscape ? 'portrait' :
    orientation === 'landscape-flip' ? 'landscape-flip' : 'landscape';
  const orientationRef = useRef<OrientationMode>(mode);
  orientationRef.current = mode;
  const fingerCountRef = useRef(0);
  // double-tap-drag refs
  const lastTapTimeRef = useRef<number | null>(null);
  const isDoubleTapHeldRef = useRef(false);
  const isDoubleClickDraggingRef = useRef(false);
  const selectionOverlayAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    lastTapTimeRef.current = null;
    return () => directGesture.current?.cancel();
  }, [direct, touchSession, displayId, mode, fullscreen]);

  useEffect(() => {
    AsyncStorage.getItem(sensitivityKey)
      .then((val) => {
        if (val !== null) {
          const parsed = parseFloat(val);
          if (!isNaN(parsed)) {
            setSensitivity(parsed);
            sensitivityRef.current = parsed;
          }
        }
      })
      .catch(console.warn);
    AsyncStorage.getItem(orientationKey)
      .then((val) => {
        if (val === 'landscape' || val === 'landscape-flip') {
          setOrientation(val);
        }
      })
      .catch(console.warn);
    const cancelGesture = () => {
      directGesture.current?.cancel();
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      if (isDraggingRef.current || isDoubleClickDraggingRef.current) wsRef.current.clickMouse('left', 'up');
      isDraggingRef.current = isDoubleClickDraggingRef.current = isDoubleTapHeldRef.current = false;
      lastPosRef.current = pairRef.current = lastTapTimeRef.current = null;
      // A late finger-up after backgrounding must not become a click.
      totalMovementRef.current = TAP_MOVEMENT_THRESHOLD;
      selectionOverlayAnim.setValue(0);
    };
    const activity = AppState.addEventListener('change', state => {
      if (state !== 'active') cancelGesture();
    });
    return () => {
      activity.remove();
      cancelGesture();
    };
  }, []);

  // updateSensitivity reads from ref to avoid stale state on rapid presses
  const updateSensitivity = useCallback((delta: number) => {
    const next = sensitivityRef.current + delta;
    const clamped = Math.round(Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, next)) * 10) / 10;
    setSensitivity(clamped);
    sensitivityRef.current = clamped;
    AsyncStorage.setItem(sensitivityKey, String(clamped)).catch(console.warn);
  }, []);

  const cycleOrientation = useCallback(() => {
    const next: OrientationMode =
      orientationRef.current === 'portrait' ? 'landscape' :
      orientationRef.current === 'landscape' ? 'landscape-flip' : 'portrait';
    orientationRef.current = next;
    setOrientation(next);
    AsyncStorage.setItem(orientationKey, next).catch(console.warn);
  }, []);

  // cancelLongPress wrapped in useCallback; ref kept in sync below
  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);
  cancelLongPressRef.current = cancelLongPress;

  function beginPair({ nativeEvent: { touches } }: GestureResponderEvent) {
    if (touches.length < 2) return;
    directGesture.current?.addFinger();
    cancelLongPressRef.current();
    fingerCountRef.current = Math.max(fingerCountRef.current, touches.length);
    lastPosRef.current = null;
    lastTapTimeRef.current = null;
    if (isDraggingRef.current || isDoubleClickDraggingRef.current) {
      wsRef.current.clickMouse('left', 'up');
      totalMovementRef.current = TAP_MOVEMENT_THRESHOLD;
      selectionOverlayAnim.setValue(0);
    }
    isDraggingRef.current = isDoubleClickDraggingRef.current = isDoubleTapHeldRef.current = false;
    if (touches.length === 2 && !pairRef.current) {
      const start = samplePair(touches[0], touches[1]);
      pairRef.current = { start, last: start, intent: 'pending' };
    }
  }

  const [panResponder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Keep the same responder when another finger lands on the video.
      onPanResponderTerminationRequest: () => false,

      onPanResponderGrant: (evt: GestureResponderEvent) => {
        const touches = evt.nativeEvent.touches;
        totalMovementRef.current = 0;
        pairRef.current = null;
        fingerCountRef.current = touches.length;
        const target = directSession.current;
        directGesture.current = target ? new DirectTouchGesture(
          target.session, point => video.current?.point(point) ?? null,
          msg => wsRef.current.sendLive({ ...msg, displayId: target.displayId }),
        ) : null;
        beginPair(evt);

        if (touches.length === 1) {
          if (directGesture.current) {
            directGesture.current.start(localPoint(touches[0]));
            return;
          }
          lastPosRef.current = { x: touches[0].pageX, y: touches[0].pageY };

          const now = Date.now();
          if (lastTapTimeRef.current !== null && now - lastTapTimeRef.current <= DOUBLE_TAP_WINDOW_MS) {
            // Second tap within double-tap window — enter held state, skip long-press timer
            isDoubleTapHeldRef.current = true;
          } else {
            longPressTimerRef.current = setTimeout(() => {
              if (totalMovementRef.current < TAP_MOVEMENT_THRESHOLD) {
                isDraggingRef.current = true;
                wsRef.current.clickMouse('left', 'down');
              }
              longPressTimerRef.current = null;
            }, LONG_PRESS_DELAY_MS);
          }
        }
      },

      onPanResponderStart: beginPair,

      onPanResponderMove: (evt: GestureResponderEvent) => {
        const touches = evt.nativeEvent.touches;
        const now = Date.now();

        if (touches.length > fingerCountRef.current) beginPair(evt);
        if (fingerCountRef.current >= 2) {
          // Ignore the remaining finger on staggered lifts, including after a pinch.
          const pair = pairRef.current;
          if (fingerCountRef.current !== 2 || touches.length !== 2 || !pair) return;
          const next = samplePair(touches[0], touches[1]);
          if (pair.intent === 'pending') {
            pair.intent = classifyPair(pair.start, next, !!video.current);
          }
          if (pair.intent === 'pinch') {
            video.current?.pinch(pair.last, next);
            pair.last = next;
          } else if (pair.intent === 'scroll' && now - lastSentRef.current >= THROTTLE_MS) {
            if (directGesture.current && !directGesture.current.focusScroll(pair.start)) return;
            const scale = sensitivityRef.current * 2;
            const delta = orientDelta(orientationRef.current, next.x - pair.last.x, next.y - pair.last.y);
            const dx = Math.round(delta.x * scale);
            const dy = Math.round(delta.y * scale);
            if (dx || dy) {
              wsRef.current.scrollMouse(-dx, -dy);
              lastSentRef.current = now;
              pair.last = next;
            }
          }
          return;
        }

        if (touches.length === 1 && directGesture.current) {
          directGesture.current.move(localPoint(touches[0]));
          return;
        }
        if (touches.length === 1 && lastPosRef.current) {
          const rawDx = touches[0].pageX - lastPosRef.current.x;
          const rawDy = touches[0].pageY - lastPosRef.current.y;

          totalMovementRef.current += Math.abs(rawDx) + Math.abs(rawDy);

          if (totalMovementRef.current > TAP_MOVEMENT_THRESHOLD) {
            cancelLongPressRef.current();
            if (isDoubleTapHeldRef.current) {
              isDoubleTapHeldRef.current = false;
              isDoubleClickDraggingRef.current = true;
              wsRef.current.clickMouse('left', 'down');
              Animated.timing(selectionOverlayAnim, {
                toValue: 1,
                duration: 150,
                useNativeDriver: true,
              }).start();
            }
          }

          if (now - lastSentRef.current >= THROTTLE_MS) {
            const scale = sensitivityRef.current * 2;
            const delta = orientDelta(orientationRef.current, rawDx, rawDy);
            const dx = Math.round(delta.x * scale);
            const dy = Math.round(delta.y * scale);
            if (dx !== 0 || dy !== 0) {
              wsRef.current.moveMouse(dx, dy);
              lastSentRef.current = now;
            }
          }

          lastPosRef.current = { x: touches[0].pageX, y: touches[0].pageY };
        }
      },

      onPanResponderRelease: (evt: GestureResponderEvent) => {
        cancelLongPressRef.current();
        const changed = evt.nativeEvent.changedTouches;
        const gesture = directGesture.current;
        directGesture.current = null;
        if (gesture) {
          if (fingerCountRef.current === 2 && pairRef.current?.intent === 'pending') {
            gesture.rightClick(pairRef.current.start);
          }
          gesture.finish(fingerCountRef.current === 1 && changed[0] ? localPoint(changed[0]) : undefined);
          pairRef.current = null;
          return;
        }
        if (fingerCountRef.current >= 2) {
          if (fingerCountRef.current === 2 && pairRef.current?.intent === 'pending' &&
              totalMovementRef.current < TAP_MOVEMENT_THRESHOLD) {
            wsRef.current.clickMouse('right', 'click');
          }
          pairRef.current = null;
          lastPosRef.current = null;
          totalMovementRef.current = 0;
          return;
        }

        // Active double-click-drag released → send mouse up, clear overlay
        if (isDoubleClickDraggingRef.current) {
          wsRef.current.clickMouse('left', 'up');
          isDoubleClickDraggingRef.current = false;
          isDraggingRef.current = false;
          Animated.timing(selectionOverlayAnim, {
            toValue: 0,
            duration: 150,
            useNativeDriver: true,
          }).start();
          lastPosRef.current = null;
          totalMovementRef.current = 0;
          return;
        }

        // Second tap held but finger lifted without dragging → completes double-click
        if (isDoubleTapHeldRef.current) {
          isDoubleTapHeldRef.current = false;
          wsRef.current.clickMouse('left', 'click');
          lastTapTimeRef.current = Date.now();
          lastPosRef.current = null;
          totalMovementRef.current = 0;
          return;
        }

        if (isDraggingRef.current) {
          wsRef.current.clickMouse('left', 'up');
          isDraggingRef.current = false;
        } else if (totalMovementRef.current < TAP_MOVEMENT_THRESHOLD && changed.length === 1) {
          wsRef.current.clickMouse('left', 'click');
          lastTapTimeRef.current = Date.now();
        }

        isDoubleTapHeldRef.current = false;
        lastPosRef.current = null;
        totalMovementRef.current = 0;
      },

      onPanResponderTerminate: () => {
        directGesture.current?.cancel();
        directGesture.current = null;
        cancelLongPressRef.current();
        if (isDraggingRef.current) {
          wsRef.current.clickMouse('left', 'up');
          isDraggingRef.current = false;
        } else if (isDoubleClickDraggingRef.current) {
          wsRef.current.clickMouse('left', 'up');
          isDoubleClickDraggingRef.current = false;
          isDraggingRef.current = false;
          Animated.timing(selectionOverlayAnim, {
            toValue: 0,
            duration: 150,
            useNativeDriver: true,
          }).start();
        }
        isDoubleTapHeldRef.current = false;
        lastPosRef.current = null;
        totalMovementRef.current = 0;
        pairRef.current = null;
      },
    }),
  );

  return { panHandlers: panResponder.panHandlers, selectionOverlayAnim, video, mode,
    orientation, sensitivity, updateSensitivity, cycleOrientation };
}
