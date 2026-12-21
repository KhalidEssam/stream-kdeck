import { ink } from '../theme';
import { ControlIcon } from '../components/Brand';
import { LiveScreenView, type LiveVideo } from '../components/LiveScreenView';
import { DisplayPicker } from '../components/DisplayPicker';
import { ImmersiveBars } from '../components/ImmersiveBars';
import { DirectTouchGesture } from '../lib/directTouch';
import { classifyPair, liveRotation, orientDelta, samplePair, type FingerPair, type OrientationMode } from '../lib/liveGestures';
import { useLiveStream } from '../hooks/useLiveStream';
import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  AccessibilityInfo,
  View,
  Text,
  StyleSheet,
  Dimensions,
  Modal,
  PanResponder,
  Animated,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Keyboard,
  AppState,
  Platform,
  GestureResponderEvent,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { WebSocketService } from '../services/websocket.service';

const SENSITIVITY_KEY = 'trackpad_sensitivity';
const ORIENTATION_KEY = 'trackpad_orientation';
const KEYBOARD_SENTINEL = ' '; // one space kept in input so backspace shrinks it
const SENSITIVITY_MIN = 0.3;
const SENSITIVITY_MAX = 10.0;
const SENSITIVITY_STEP = 0.1;
const SENSITIVITY_DEFAULT = 2.0;
const THROTTLE_MS = 16;
const TAP_MOVEMENT_THRESHOLD = 5;
const LONG_PRESS_DELAY_MS = 500;
const DOUBLE_TAP_WINDOW_MS = 300;

interface Props {
  ws: WebSocketService;
  onDismiss: () => void;
  reducedMotion: boolean;
  local?: boolean;
}

type PairGesture = {
  start: FingerPair;
  last: FingerPair;
  intent: ReturnType<typeof classifyPair>;
};

function localPoint(touch: { locationX: number; locationY: number }) {
  return { x: touch.locationX, y: touch.locationY };
}

export function TrackpadScreen({ ws, onDismiss, reducedMotion, local = false }: Props) {
  const sensitivityKey = local ? 'local.' + SENSITIVITY_KEY : SENSITIVITY_KEY;
  const orientationKey = local ? 'local.' + ORIENTATION_KEY : ORIENTATION_KEY;
  const insets = useSafeAreaInsets();
  const live = useLiveStream(ws);
  const video = useRef<LiveVideo>(null);
  const [direct, setDirect] = useState(false);
  const touchSession = live.url ? live.screens?.touchSession : undefined;
  const displayId = live.screens?.displayId;
  const directSession = useRef<{ session: string; displayId?: string } | undefined>(undefined);
  directSession.current = direct && touchSession ? { session: touchSession, displayId } : undefined;
  useEffect(() => { video.current?.reset(); }, [displayId]);
  const directGesture = useRef<DirectTouchGesture | null>(null);
  useEffect(() => {
    if (!live.enabled) setDirect(false);
  }, [live.enabled]);
  const [zoomed, setZoomed] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  // Screen dimensions stay stable when the Android keyboard resizes the window.
  const [landscape, setLandscape] = useState(() => {
    const screen = Dimensions.get('screen');
    return screen.width > screen.height;
  });
  const [expanded, setExpanded] = useState<boolean>();
  const fullscreen = live.enabled && (expanded ?? landscape);
  const displays = live.screens?.displays ?? [];
  const selectedIndex = displays.findIndex(d => d.id === live.screens?.displayId);
  const selected = displays[selectedIndex];

  useEffect(() => {
    const subscription = Dimensions.addEventListener('change', ({ screen }: { screen: { width: number; height: number } }) => {
      setLandscape(screen.width > screen.height);
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    // An explicit Android expansion requests landscape. Keep that request
    // active across the resulting configuration change until the user exits.
    setExpanded(current => live.enabled && Platform.OS === 'android' && current ? true : undefined);
  }, [landscape, live.enabled]);
  useEffect(() => { if (!fullscreen) setCollapsed(false); }, [fullscreen]);
  useEffect(() => {
    if (!live.url) {
      setPickerOpen(false);
      setZoomed(false);
    }
  }, [live.url]);

  // Fix 1: wsRef keeps PanResponder closures from going stale when ws prop changes
  const wsRef = useRef(ws);
  wsRef.current = ws;

  const [sensitivity, setSensitivity] = useState(SENSITIVITY_DEFAULT);
  const [showKeyboard, setShowKeyboard] = useState(false);
  useEffect(() => {
    if (!fullscreen || !live.url || collapsed || showKeyboard || pickerOpen) return;
    // Don't move controls out from under a screen reader or while choosing a display.
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void AccessibilityInfo.isScreenReaderEnabled().then(enabled => {
      if (!disposed && !enabled) timer = setTimeout(() => setCollapsed(true), 5000);
    }).catch(() => {});
    return () => { disposed = true; clearTimeout(timer); };
  }, [fullscreen, live.url, collapsed, showKeyboard, pickerOpen, direct, zoomed]);
  // Fix 3: controlled input value
  const [keyboardText, setKeyboardText] = useState(KEYBOARD_SENTINEL);
  const keyboardInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Gesture state refs (not state — no re-render on each frame)
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const totalMovementRef = useRef(0);
  const lastSentRef = useRef(0);
  const isDraggingRef = useRef(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Fix 2: ref so PanResponder always calls the current cancelLongPress
  const cancelLongPressRef = useRef<() => void>(() => {});
  const pairRef = useRef<PairGesture | null>(null);
  const sensitivityRef = useRef(SENSITIVITY_DEFAULT);
  const [orientation, setOrientation] = useState<OrientationMode>('portrait');
  // Android RTCView uses a SurfaceView. Rotating it with a JS transform
  // stretches the pixels without rotating the picture. Rotate the window instead.
  const nativeVideo = live.enabled && Platform.OS === 'android';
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
    const hidden = Keyboard.addListener('keyboardDidHide', () => keyboardInputRef.current?.blur());
    const cancelGesture = () => {
      directGesture.current?.cancel();
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      if (isDraggingRef.current || isDoubleClickDraggingRef.current) wsRef.current.clickMouse('left', 'up');
      isDraggingRef.current = isDoubleClickDraggingRef.current = isDoubleTapHeldRef.current = false;
      lastPosRef.current = pairRef.current = null;
      selectionOverlayAnim.setValue(0);
    };
    const activity = AppState.addEventListener('change', state => {
      if (state !== 'active') cancelGesture();
    });
    return () => {
      activity.remove();
      hidden.remove();
      cancelGesture();
    };
  }, []);

  // Fix 7: updateSensitivity reads from ref to avoid stale state on rapid presses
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

  // Fix 2: cancelLongPress wrapped in useCallback; ref kept in sync below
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

  const panResponder = useRef(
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
  ).current;

  const toggleKeyboard = () => {
    if (showKeyboard) keyboardInputRef.current?.blur();
    else keyboardInputRef.current?.focus();
  };

  // Fix 3: controlled input — clear by resetting state; no setNativeProps needed
  const handleKeyboardChange = useCallback((text: string) => {
    if (text.length < KEYBOARD_SENTINEL.length) {
      wsRef.current.tap('keyboard-key', { kind: 'KEYSTROKE', keys: ['Backspace'] });
    } else {
      const newChars = text.slice(KEYBOARD_SENTINEL.length);
      for (const char of newChars) {
        wsRef.current.tap('keyboard-key', { kind: 'KEYSTROKE', keys: [char] });
      }
    }
    setKeyboardText(KEYBOARD_SENTINEL);
  }, []);

  const close = () => {
    if (fullscreen) setExpanded(false);
    else onDismiss();
  };
  const sideways = fullscreen && mode !== 'portrait';
  const controlsVisible = !fullscreen || !collapsed;
  const toggleDirect = () => setDirect(value => !value);
  const buttonRotation = { transform: liveRotation(sideways ? mode : 'portrait') };
  const control = (
    name: React.ComponentProps<typeof ControlIcon>['name'], label: string, action: () => void,
    active?: boolean, badge?: number,
  ) => (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ selected: active }} onPress={action} activeOpacity={0.7}
      style={[styles.keyboardButton, active && styles.keyboardButtonActive, buttonRotation]}>
      <ControlIcon name={name} />
      {badge !== undefined && <Text style={styles.badge}>{badge}</Text>}
    </TouchableOpacity>
  );

  return (
    <Modal animationType={reducedMotion ? 'none' : 'slide'} presentationStyle="fullScreen"
      supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}
      statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <StatusBar style="light" hidden={fullscreen} />
        {fullscreen && <ImmersiveBars forceLandscape={expanded === true} />}

        <View style={fullscreen ? [
          styles.floating, { top: insets.top + 8, right: insets.right + 8 },
          sideways && styles.vertical,
        ] : [styles.header, {
          paddingTop: 8 + insets.top, paddingLeft: 12 + insets.left, paddingRight: 8 + insets.right,
        }]}>
          {!fullscreen && (
            <>
              <TouchableOpacity onPress={onDismiss} style={styles.backButton} activeOpacity={0.7}
                accessibilityRole="button" accessibilityLabel="Back to deck">
                <Text style={styles.backText} numberOfLines={1} adjustsFontSizeToFit>←  Deck</Text>
              </TouchableOpacity>
              <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>{!live.enabled && 'Trackpad'}</Text>
              {!local && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Live screen"
                accessibilityState={{ selected: live.enabled, busy: live.enabled && !live.url }}
                onPress={live.toggle} style={[styles.liveButton, live.enabled && styles.keyboardButtonActive]}>
                <Text style={styles.liveText}>{live.url ? '● Live' : 'Live'}</Text>
              </TouchableOpacity>}
              {!nativeVideo && !(showKeyboard && touchSession) &&
                control('rotate', 'Rotate trackpad, currently ' + orientation, cycleOrientation, orientation !== 'portrait')}
            </>
          )}
          {controlsVisible && (
            <>
              {touchSession && (fullscreen || showKeyboard) && control('touch', 'Direct touch', toggleDirect, direct)}
              {live.url && displays.length > 1 && control('monitor',
                'Choose display, viewing ' + (selectedIndex + 1) + ' of ' + displays.length,
                () => setPickerOpen(true), undefined, selectedIndex + 1)}
              {live.enabled && control(fullscreen ? 'shrink' : 'expand',
                fullscreen ? 'Exit fullscreen' : 'Landscape fullscreen', () => setExpanded(!fullscreen))}
              {!local && control('keyboard', 'Keyboard', toggleKeyboard, showKeyboard)}
            </>
          )}
          {fullscreen && control(collapsed ? 'more' : 'right', collapsed ? 'Show controls' : 'Hide controls',
            () => setCollapsed(!collapsed))}
        </View>

        {/* Gesture surface */}
        <View style={[styles.surface, live.url && styles.videoSurface, fullscreen && styles.edgeToEdge]}
          pointerEvents={live.switching ? 'none' : 'auto'} {...panResponder.panHandlers}>
          {live.url ? <LiveScreenView ref={video} url={live.url} orientation={mode}
            subscribeCursor={direct ? undefined : live.screens?.subscribeCursor}
            aspect={selected ? selected.width / selected.height : undefined} onZoom={setZoomed} /> :
            live.enabled ? <Text accessibilityLiveRegion="polite" style={styles.hint}>
              {live.switching ? 'Switching display…' : 'Connecting to screen…'}
            </Text> :
            <Text accessibilityLiveRegion="polite" style={styles.hint}>
            {live.error ? live.error + '\n' : ''}
            {orientation === 'portrait' ? 'Portrait' : orientation === 'landscape' ? 'Landscape ↺' : 'Landscape ↻'}{'  ·  '}Drag to move  ·  Tap to click
          </Text>}
          <Animated.View
            style={[styles.selectionOverlay, { opacity: selectionOverlayAnim }]}
            pointerEvents="none"
          >
            <Text style={styles.selectionLabel}>Selecting...</Text>
          </Animated.View>
        </View>

        {live.url && zoomed && controlsVisible && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Reset zoom"
            onPress={() => video.current?.reset()}
            style={[styles.fit, { left: insets.left + 16, bottom: insets.bottom + (fullscreen ? 12 : 90) }, buttonRotation]}>
            <Text style={styles.liveText}>Fit</Text>
          </TouchableOpacity>
        )}
        {pickerOpen && live.url && live.screens && (
          <DisplayPicker {...live.screens} onSelect={live.selectDisplay} onFollow={live.followCursor}
            onClose={() => setPickerOpen(false)} />
        )}

        {/* Sensitivity control */}
        {!fullscreen && !showKeyboard && <View style={[styles.sensitivityRow, { paddingBottom: 12 + insets.bottom }]}>
          {touchSession ? (
            <TouchableOpacity accessibilityRole="switch" accessibilityLabel="Direct touch"
              accessibilityState={{ checked: direct }} onPress={toggleDirect}
              style={[styles.touchButton, direct && styles.keyboardButtonActive]}>
              <ControlIcon name="touch" size={19} />
              <Text style={[styles.liveText, { flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit>Direct touch</Text>
            </TouchableOpacity>
          ) : <Text style={styles.sensitivityLabel}>Sensitivity</Text>}
          {touchSession && direct ? (
            <Text style={styles.touchHint}>Tap to click · Hold to drag</Text>
          ) : <>
            <TouchableOpacity
              accessibilityRole="button" accessibilityLabel="Decrease sensitivity"
              onPress={() => updateSensitivity(-SENSITIVITY_STEP)}
              style={styles.stepButton}
              activeOpacity={0.7}
            >
              <Text style={styles.stepButtonText}>−</Text>
            </TouchableOpacity>
            <View>
              {touchSession && <Text style={styles.speed}>Speed</Text>}
              <Text style={styles.sensitivityValue}>{sensitivity.toFixed(1)}×</Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button" accessibilityLabel="Increase sensitivity"
              onPress={() => updateSensitivity(SENSITIVITY_STEP)}
              style={styles.stepButton}
              activeOpacity={0.7}
            >
              <Text style={styles.stepButtonText}>+</Text>
            </TouchableOpacity>
          </>}
        </View>}

        {/* Hidden keyboard capture input */}
        {/* Fix 3: controlled input — value driven by state so no setNativeProps needed */}
        {!local && <TextInput
          ref={keyboardInputRef}
          onFocus={() => setShowKeyboard(true)}
          style={styles.hiddenInput}
          value={keyboardText}
          onChangeText={handleKeyboardChange}
          disableFullscreenUI
          autoCorrect={false}
          autoCapitalize="none"
          spellCheck={false}
          submitBehavior="submit"
          onSubmitEditing={() => {
            wsRef.current.tap('keyboard-key', { kind: 'KEYSTROKE', keys: ['Enter'] });
            keyboardInputRef.current?.blur();
          }}
          onBlur={() => setShowKeyboard(false)}
        />}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ink.canvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: ink.line,
  },
  backButton: {
    flexShrink: 1, minHeight: 44, justifyContent: 'center', paddingRight: 12,
  },
  backText: {
    color: ink.lavender,
    fontSize: 16,
  },
  title: {
    flex: 1,
    color: ink.text,
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  keyboardButton: {
    width: 44, height: 44, justifyContent: 'center', alignItems: 'center',
    borderRadius: 6,
  },
  keyboardButtonActive: {
    backgroundColor: ink.violet,
  },
  touchButton: {
    minHeight: 44, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderRadius: 8, backgroundColor: ink.key, gap: 6, paddingHorizontal: 6,
  },
  touchHint: { flex: 1, fontSize: 13, color: ink.body, textAlign: 'center' },
  speed: { color: ink.muted, textAlign: 'center', fontSize: 11 },
  liveButton: { minWidth: 60, minHeight: 44, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  liveText: { color: ink.text, fontWeight: '700', fontSize: 14 },

  floating: {
    position: 'absolute', zIndex: 2, flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(22,22,31,0.91)', borderRadius: 12, padding: 2,
  },
  vertical: { flexDirection: 'column' },
  badge: {
    position: 'absolute', right: 3, bottom: 3, minWidth: 16, paddingHorizontal: 3,
    textAlign: 'center', borderRadius: 5, color: ink.text, backgroundColor: ink.violet,
    fontSize: 11, fontWeight: '700',
  },
  fit: {
    position: 'absolute', zIndex: 1, height: 44, minWidth: 48,
    backgroundColor: ink.key, alignItems: 'center', justifyContent: 'center', borderRadius: 10,
  },
  edgeToEdge: { margin: 0, borderRadius: 0, borderWidth: 0 },
  videoSurface: { borderWidth: 0 },
  surface: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: ink.canvas,
    margin: 12,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: ink.line,
  },
  hint: {
    color: ink.body,
    fontSize: 13,
    textAlign: 'center',
  },
  selectionOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(59, 130, 246, 0.4)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 16,
  },
  selectionLabel: {
    color: 'rgba(59, 130, 246, 0.8)',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  sensitivityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: ink.line,
    gap: 12,
  },
  sensitivityLabel: {
    flex: 1,
    color: ink.muted,
    fontSize: 14,
  },
  stepButton: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: ink.key,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepButtonText: {
    color: ink.text,
    fontSize: 20,
    lineHeight: 24,
  },
  sensitivityValue: {
    color: ink.text,
    fontSize: 15,
    minWidth: 40,
    textAlign: 'center',
  },
  hiddenInput: {
    position: 'absolute',
    opacity: 0,
    width: 1,
    height: 1,
    bottom: 0,
    left: 0,
  },
});
