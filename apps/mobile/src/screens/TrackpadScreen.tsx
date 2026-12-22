import { ink } from '../theme';
import { ControlIcon } from '../components/Brand';
import { LiveScreenView } from '../components/LiveScreenView';
import { DisplayPicker } from '../components/DisplayPicker';
import { MainNavigation } from '../components/MainNavigation';
import type { Destination } from '../lib/mainNavigation';
import { ImmersiveBars } from '../components/ImmersiveBars';
import { useTrackpadGestures, SENSITIVITY_STEP } from '../hooks/useTrackpadGestures';
import { useRemoteKeyboard } from '../hooks/useRemoteKeyboard';
import { liveRotation } from '../lib/liveGestures';
import { useLiveStream } from '../hooks/useLiveStream';
import React, { useState, useEffect } from 'react';
import {
  AccessibilityInfo,
  View,
  Text,
  StyleSheet,
  Dimensions,
  Modal,
  Animated,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebSocketService } from '../services/websocket.service';

interface Props {
  ws: WebSocketService;
  onDismiss: () => void;
  reducedMotion: boolean;
  local?: boolean;
  fromHome?: boolean;
  startLive?: boolean;
  onNavigate?: (destination: Destination) => void;
}

export function TrackpadScreen({
  ws, onDismiss, reducedMotion, local = false, fromHome = false, startLive = false, onNavigate,
}: Props) {
  const insets = useSafeAreaInsets();
  const live = useLiveStream(ws, startLive && !local);
  const [direct, setDirect] = useState(false);
  const touchSession = live.url ? live.screens?.touchSession : undefined;
  const displayId = live.screens?.displayId;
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

  const { showKeyboard, toggleKeyboard, keyboardInput } = useRemoteKeyboard(ws);
  const { panHandlers, selectionOverlayAnim, video, mode, orientation, sensitivity, updateSensitivity, cycleOrientation } =
    useTrackpadGestures(ws, { local, direct, touchSession, displayId, fullscreen, landscape, liveEnabled: live.enabled });
  const nativeVideo = live.enabled && Platform.OS === 'android';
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
  const close = () => {
    if (pickerOpen) setPickerOpen(false);
    else if (showKeyboard) toggleKeyboard();
    else if (fullscreen) setExpanded(false);
    else onDismiss();
  };
  const showNavigation = !local && live.enabled && !fullscreen && !showKeyboard && !!onNavigate;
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
                accessibilityRole="button" accessibilityLabel={fromHome ? 'Back to Home' : 'Back to deck'}>
                <Text style={styles.backText} numberOfLines={1} adjustsFontSizeToFit>←  {fromHome ? 'Home' : 'Deck'}</Text>
              </TouchableOpacity>
              <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>{!live.enabled && 'Trackpad'}</Text>
              {!local && <TouchableOpacity accessibilityRole="button" accessibilityLabel={live.enabled ? 'Stop Live' : 'Live screen'}
                accessibilityState={{ selected: live.enabled, busy: live.enabled && !live.url }}
                onPress={live.enabled && startLive ? onDismiss : live.toggle}
                style={[styles.liveButton, live.enabled && styles.keyboardButtonActive]}>
                <Text style={styles.liveText}>{live.enabled ? 'Stop' : 'Live'}</Text>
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
              {ws.canType && control('keyboard', 'Keyboard', toggleKeyboard, showKeyboard)}
            </>
          )}
          {fullscreen && control(collapsed ? 'more' : 'right', collapsed ? 'Show controls' : 'Hide controls',
            () => setCollapsed(!collapsed))}
        </View>

        {/* Gesture surface */}
        <View style={styles.preview}>
          <View style={[styles.surface, live.url && styles.videoSurface, fullscreen && styles.edgeToEdge]}
            pointerEvents={live.switching ? 'none' : 'auto'} {...panHandlers}>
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
              style={[styles.fit, { left: insets.left + 16, bottom: fullscreen ? insets.bottom + 12 : 16 }, buttonRotation]}>
              <Text style={styles.liveText}>Fit</Text>
            </TouchableOpacity>
          )}
        </View>
        {pickerOpen && live.url && live.screens && (
          <DisplayPicker {...live.screens} onSelect={live.selectDisplay} onFollow={live.followCursor}
            onClose={() => setPickerOpen(false)} />
        )}

        {/* Sensitivity control */}
        {!fullscreen && !showKeyboard && <View style={[styles.sensitivityRow, { paddingBottom: showNavigation ? 12 : 12 + insets.bottom }]}>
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

        {showNavigation && <View style={{ paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }}>
          <MainNavigation active="live" onSelect={tab => { if (tab !== 'live') onNavigate(tab); }} />
        </View>}
        {keyboardInput}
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
  preview: { flex: 1 },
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
});
