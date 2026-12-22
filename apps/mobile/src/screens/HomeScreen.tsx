import React, { useState } from 'react';
import {
  Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
  StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountHelp } from '../components/AccountHelp';
import { ControlIcon } from '../components/Brand';
import { MainNavigation } from '../components/MainNavigation';
import { BasicApps, ControlRow, MediaControls, RemoteKey } from '../components/RemoteControls';
import { useRemoteKeyboard } from '../hooks/useRemoteKeyboard';
import { useTrackpadGestures } from '../hooks/useTrackpadGestures';
import type { WebSocketService } from '../services/websocket.service';
import { ink } from '../theme';

type HomeProps = {
  ws: WebSocketService;
  feedback: string;
  onConnection: () => void;
  onExpand: () => void;
} & (
  | { local: true; onExit: () => void }
  | { local: false; onSettings: () => void; onLive: () => void; onDeck: (tab?: 'apps' | 'media') => void }
);

function MousePad({ ws, local, onExpand }: Pick<HomeProps, 'ws' | 'local' | 'onExpand'>) {
  const [padHeight, setPadHeight] = useState(0);
  const { fontScale } = useWindowDimensions();
  const { panHandlers, selectionOverlayAnim, orientation } = useTrackpadGestures(ws, { local });
  return <View style={styles.padGroup}>
    <View style={styles.pad} onLayout={event => setPadHeight(event.nativeEvent.layout.height)}>
      <View style={styles.gestures} {...panHandlers}>
        {padHeight >= 110 * fontScale && <View pointerEvents="none" style={styles.instructions}>
          <ControlIcon name="trackpad" size={30} color={ink.muted} />
          <Text style={styles.hint}>Tap to click · Hold to drag</Text>
          <Text style={styles.hint}>Two fingers to scroll</Text>
        </View>}
        <Animated.View pointerEvents="none" style={[styles.selecting, { opacity: selectionOverlayAnim }]} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Expand trackpad" onPress={onExpand}
        style={({ pressed }) => [styles.expand, pressed && styles.pressed]}>
        <ControlIcon name="expand" color={ink.lavender} />
      </Pressable>
      {orientation !== 'portrait' && <Text pointerEvents="none" style={styles.rotation}>
        {orientation === 'landscape' ? 'Landscape ↺' : 'Landscape ↻'}
      </Text>}
    </View>
    <ControlRow>
      <RemoteKey label="Left click" onPress={() => ws.clickMouse('left', 'click')} />
      <RemoteKey label="Right click" onPress={() => ws.clickMouse('right', 'click')} />
    </ControlRow>
  </View>;
}

export function HomeScreen(props: HomeProps) {
  const { ws, local, feedback, onExpand, onConnection } = props;
  const { width, height, fontScale } = useWindowDimensions();
  const wide = width >= 520 && width > height;
  const short = wide && height < 400;
  const [settings, setSettings] = useState(false);
  const { keyboardInput, showKeyboard, toggleKeyboard } = useRemoteKeyboard(ws);
  const openSettings = () => props.local ? setSettings(true) : props.onSettings();
  return <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <View style={[styles.home, short && styles.short]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityHint="Connection options" onPress={props.local ? openSettings : onConnection}
          style={({ pressed }) => [styles.computer, pressed && styles.pressed]}>
          <View style={styles.brandIcon}><ControlIcon name="monitor" color={ink.lavender} /></View>
          <View style={styles.identity}>
            <Text numberOfLines={1} style={styles.title}>{ws.desktopName}</Text>
            <Text style={styles.connection}>{showKeyboard ? 'Typing' : 'Connected'} · {ws.remote ? 'Remote' : 'Wi-Fi'}</Text>
          </View>
          <ControlIcon name="down" size={18} color={ink.muted} />
        </Pressable>
        {showKeyboard ? <Pressable accessibilityRole="button" style={styles.done} onPress={toggleKeyboard}>
          <Text style={styles.currentLabel}>Done</Text>
        </Pressable> : <Pressable accessibilityLabel="Settings" accessibilityRole="button" onPress={openSettings}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
          <ControlIcon name="settings" />
        </Pressable>}
      </View>
      {feedback !== '' && <Text accessibilityLiveRegion="polite" style={styles.feedback}>{feedback}</Text>}
      <View style={[styles.body, wide && styles.wide]}>
        <MousePad ws={ws} local={local} onExpand={onExpand} />
        {!showKeyboard && <ScrollView style={wide ? [styles.side, fontScale > 1.1 && styles.wideKeys] : styles.controls} contentContainerStyle={styles.group}
          keyboardShouldPersistTaps="always" showsVerticalScrollIndicator={false}>
          <ControlRow>
            {ws.canType && <RemoteKey label="Keyboard" icon="keyboard" onPress={toggleKeyboard} />}
            {props.local ? <BasicApps send={control => ws.localControl(control)} /> : <>
              <RemoteKey icon="apps" label="Apps" onPress={() => props.onDeck('apps')} />
              <RemoteKey icon="media" label="Mixer" onPress={() => props.onDeck('media')} />
            </>}
          </ControlRow>
          {ws.canUseSystemControls && <MediaControls send={control => ws.localControl(control)} />}
          {(!ws.canType || !ws.canUseSystemControls) && <Text style={styles.hint}>
            Update KDeck Agent for {ws.canType ? 'playback and volume controls' : 'phone typing'}.
          </Text>}
        </ScrollView>}
      </View>
    </View>
    {!props.local && !showKeyboard && <MainNavigation active="home"
      onSelect={tab => tab === 'live' ? props.onLive() : props.onDeck()} />}
    {keyboardInput}
    {props.local && settings && <Modal onRequestClose={() => setSettings(false)}>
      <SafeAreaView style={styles.home}>
        <ScrollView contentContainerStyle={styles.group}>
          <View style={styles.header}>
            <Text style={[styles.title, styles.identity]}>Free controls</Text>
            <Pressable accessibilityLabel="Close settings" accessibilityRole="button" style={styles.iconButton}
              onPress={() => setSettings(false)}><ControlIcon name="close" /></Pressable>
          </View>
          <Text style={styles.hint}>Expand the trackpad to adjust its speed and orientation.</Text>
          <RemoteKey label="Choose another desktop" onPress={onConnection} />
          <RemoteKey label="Disconnect and return to start" onPress={props.onExit} />
          <AccountHelp />
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </KeyboardAvoidingView>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ink.canvas },
  home: { flex: 1, backgroundColor: ink.canvas, paddingHorizontal: 16, paddingBottom: 12, gap: 12 },
  short: { paddingBottom: 4, gap: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 6 },
  computer: { flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: 12, flexShrink: 1 },
  brandIcon: { backgroundColor: ink.selected, padding: 10, borderRadius: 13 },
  identity: { flexShrink: 1, gap: 2 },
  title: { color: ink.text, fontWeight: '700', fontSize: 18 },
  connection: { color: ink.ready, fontWeight: '500', fontSize: 13 },
  done: { marginLeft: 'auto', justifyContent: 'center', minWidth: 48, minHeight: 48 },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginLeft: 'auto' },
  pressed: { opacity: 0.65 },
  feedback: { color: ink.pending, fontSize: 14 },
  body: { flex: 1, gap: 12 },
  wide: { flexDirection: 'row' },
  padGroup: { flex: 1, gap: 6, minHeight: 124 },
  pad: { flex: 1, borderRadius: 20, backgroundColor: ink.panel, borderColor: ink.line, borderWidth: 1, overflow: 'hidden' },
  gestures: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  instructions: { alignItems: 'center', gap: 5, paddingHorizontal: 28 },
  hint: { fontSize: 14, color: ink.muted, textAlign: 'center' },
  selecting: { ...StyleSheet.absoluteFill, borderRadius: 20, borderColor: ink.lavender, borderWidth: 2 },
  expand: { position: 'absolute', top: 0, right: 0, width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  rotation: { position: 'absolute', left: 16, top: 16, color: ink.lavender },
  controls: { flexGrow: 0, flexShrink: 1, maxHeight: '55%' },
  side: { width: '43%', flexGrow: 0, alignSelf: 'center', maxHeight: '100%' },
  wideKeys: { width: '54%' },
  group: { gap: 8 },
  currentLabel: { color: ink.lavender, fontWeight: '700', fontSize: 14 },
});
