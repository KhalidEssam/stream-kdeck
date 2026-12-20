import React, { useReducer } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Brand, ControlIcon, SignalArt } from '../components/Brand';
import { AccountHelp } from '../components/AccountHelp';
import { practice, initialPractice } from '../lib/practice';
import { ink } from '../theme';
import type { WebSocketService } from '../services/websocket.service';
import type { LocalControl } from '../../../../packages/shared/src/schema';

type Icon = React.ComponentProps<typeof ControlIcon>['name'];
type Key = { label: string; icon?: Icon; onPress: () => void; primary?: boolean; active?: boolean };
function Key({ label, icon, onPress, primary, active }: Key) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [styles.key, !primary && icon && { flexBasis: 0 }, primary && styles.primary, active && styles.active, pressed && styles.pressed]}>
    {icon && <ControlIcon name={icon} color={primary ? ink.text : ink.lavender} size={26} />}
    <Text style={styles.label}>{label}</Text>
  </Pressable>;
}

function Surface({ children }: React.PropsWithChildren) {
  return <SafeAreaView style={styles.page}>
    <ScrollView contentContainerStyle={styles.inner}>
      <Brand size={28} />
      {children}
      <AccountHelp />
    </ScrollView>
  </SafeAreaView>;
}

export function StartScreen({ onSelect }: { onSelect: (mode: 'local' | 'practice' | 'signin') => void }) {
  return <Surface>
    <SignalArt />
    <Text accessibilityRole="header" style={styles.title}>Control your desktop</Text>
    <Text style={styles.body}>Open apps, control playback and use your phone as a trackpad. Pair with KDeck Agent on the same Wi-Fi. No account needed.</Text>
    <Key label="Free controls" primary onPress={() => onSelect('local')} />
    <Key label="Try a practice deck" onPress={() => onSelect('practice')} />
    <Pressable accessibilityRole="button" onPress={() => onSelect('signin')} style={styles.link}>
      <Text style={styles.linkText}>Sign in with an existing account</Text>
    </Pressable>
  </Surface>;
}

const keys: [LocalControl, string, Icon][] = [
  ['files', 'Files', 'apps'], ['calculator', 'Calculator', 'keyboard'],
  ['audio_prev', 'Previous', 'left'], ['audio_play', 'Play / pause', 'play'], ['audio_next', 'Next', 'right'],
  ['audio_vol_down', 'Quieter', 'down'], ['audio_mute', 'Mute', 'media'], ['audio_vol_up', 'Louder', 'up'],
];

type Props = { onExit: () => void } & (
  { socket: WebSocketService; onChange: () => void; onTrackpad: () => void; feedback: string } |
  { socket?: undefined; onPair: () => void }
);

export function LocalDeck(props: Props) {
  const [demo, simulate] = useReducer(practice, initialPractice);
  const press = (control: LocalControl) => props.socket ? props.socket.localControl(control) : simulate(control);
  const row = (start: number, end: number) => <View style={styles.row}>
    {keys.slice(start, end).map(([control, label, icon]) =>
      <Key key={control} label={label} icon={icon} onPress={() => press(control)}
        active={!props.socket && (demo.app === label || (control === 'audio_play' && demo.playing)
          || (control === 'audio_mute' && demo.muted))} />)}
  </View>;
  return <Surface>
    <Text style={styles.title} accessibilityRole="header">{props.socket ? 'Free controls' : 'Practice deck'}</Text>
    {props.socket ? <Text accessibilityLiveRegion="polite" style={styles.body}>
      {props.feedback || 'Connected to your desktop. Open a media player to use playback controls.'}
    </Text> : <>
      <Text style={styles.body}>Try the keys below. This simulation stays on your phone.</Text>
      <View style={styles.readout}>
        <Text style={styles.label} accessibilityLiveRegion="polite">
          {demo.app || 'Desktop'} · Track {demo.track} · {demo.playing ? 'Playing' : 'Paused'} · {demo.muted ? 'Muted' : demo.volume + '%'}
        </Text>
        <View style={styles.meter}>
          {Array.from({ length: 10 }, (_, i) => <View key={i} style={[styles.segment, !demo.muted && i * 10 < demo.volume && styles.lit]} />)}
        </View>
      </View>
    </>}
    {row(0, 2)}
    {row(2, 5)}
    {row(5, 8)}
    {props.socket ? <>
      <Key primary icon="trackpad" label="Open trackpad" onPress={props.onTrackpad} />
      <Key label="Choose another desktop" onPress={props.onChange} />
    </> : <Key primary label="Pair a desktop" onPress={props.onPair} />}
    <Pressable accessibilityRole="button" onPress={props.onExit} style={styles.link}>
      <Text style={styles.linkText}>{props.socket ? 'Disconnect and return to start' : 'Back to start'}</Text>
    </Pressable>
  </Surface>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: ink.canvas },
  inner: { flexGrow: 1, justifyContent: 'center', gap: 12, padding: 20, alignSelf: 'center', width: '100%', maxWidth: 480 },
  title: { color: ink.text, fontWeight: '800', fontSize: 30, letterSpacing: -0.6, marginTop: 12 },
  body: { color: ink.body, fontSize: 16, lineHeight: 23, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 8 },
  key: { flexGrow: 1, flexShrink: 1, backgroundColor: ink.key, borderRadius: 12, paddingHorizontal: 5,
    paddingVertical: 14, gap: 8, minHeight: 54, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: ink.line },
  primary: { backgroundColor: ink.violet, borderColor: ink.violet },
  active: { backgroundColor: ink.selected, borderColor: ink.lavender },
  pressed: { opacity: 0.7, transform: [{ scale: 0.98 }] },
  label: { textAlign: 'center', color: ink.text, fontWeight: '700', fontSize: 15 },
  link: { minHeight: 48, justifyContent: 'center' },
  linkText: { textAlign: 'center', color: ink.lavender, fontWeight: '600', fontSize: 16 },
  readout: { gap: 14, paddingVertical: 18, backgroundColor: ink.panel, borderRadius: 12, paddingHorizontal: 12 },
  meter: { flexDirection: 'row', gap: 4 },
  segment: { height: 6, flex: 1, backgroundColor: ink.line, borderRadius: 1 },
  lit: { backgroundColor: ink.ready },
});
