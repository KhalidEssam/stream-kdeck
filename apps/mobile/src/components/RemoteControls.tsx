import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { ControlIcon } from './Brand';
import { ink } from '../theme';
import type { LocalControl } from '../../../../packages/shared/src/schema';

type KeyProps = {
  label: string;
  icon?: React.ComponentProps<typeof ControlIcon>['name'];
  onPress: () => void;
  primary?: boolean;
  active?: boolean;
  iconOnly?: boolean;
};

export function RemoteKey({ label, icon, onPress, primary, active, iconOnly }: KeyProps) {
  const { height, width } = useWindowDimensions();
  const compact = width > height && height < 400;
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={active === undefined ? undefined : { selected: active }} onPress={onPress}
    style={({ pressed }) => [styles.key, compact && styles.compact, primary && styles.primary, active && styles.active, pressed && styles.pressed]}>
    {icon && (iconOnly || !compact) && <ControlIcon name={icon} size={iconOnly ? 25 : 21} color={primary ? ink.text : ink.lavender} />}
    {!iconOnly && <Text style={styles.label} numberOfLines={compact ? 1 : undefined} adjustsFontSizeToFit={compact}>{label}</Text>}
  </Pressable>;
}

export function ControlRow({ children }: React.PropsWithChildren) {
  return <View style={styles.row}>{children}</View>;
}

export function BasicApps({ send, selected }: { send: (control: LocalControl) => void; selected?: string | null }) {
  return <>
    <RemoteKey icon="folder" label="Files" onPress={() => send('files')}
      active={selected === undefined ? undefined : selected === 'Files'} />
    <RemoteKey icon="calculator" label="Calculator" onPress={() => send('calculator')}
      active={selected === undefined ? undefined : selected === 'Calculator'} />
  </>;
}

export function MediaControls({ send, playing, muted }: {
  send: (control: LocalControl) => void;
  playing?: boolean;
  muted?: boolean;
}) {
  return <>
    <ControlRow>
      <RemoteKey iconOnly label="Previous" icon="previous" onPress={() => send('audio_prev')} />
      <RemoteKey iconOnly primary label="Play / pause" icon="playback" onPress={() => send('audio_play')} active={playing} />
      <RemoteKey iconOnly label="Next" icon="next" onPress={() => send('audio_next')} />
    </ControlRow>
    <ControlRow>
      <RemoteKey iconOnly label="Quieter" icon="quieter" onPress={() => send('audio_vol_down')} />
      <RemoteKey iconOnly label="Mute" icon="mute" onPress={() => send('audio_mute')} active={muted} />
      <RemoteKey iconOnly label="Louder" icon="louder" onPress={() => send('audio_vol_up')} />
    </ControlRow>
  </>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  compact: { minHeight: 44, paddingVertical: 4 },
  key: {
    flex: 1, minWidth: 48, minHeight: 52, paddingVertical: 9, paddingHorizontal: 3,
    alignItems: 'center', justifyContent: 'center', gap: 5,
    backgroundColor: ink.key, borderRadius: 14, borderWidth: 1, borderColor: ink.line,
    borderBottomWidth: 3,
  },
  primary: { backgroundColor: ink.violet, borderColor: ink.violet },
  active: { backgroundColor: ink.selected, borderColor: ink.lavender },
  pressed: { transform: [{ translateY: 1 }], opacity: 0.72 },
  label: { fontSize: 14, color: ink.text, fontWeight: '600', textAlign: 'center' },
});
