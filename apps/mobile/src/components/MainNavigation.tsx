import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Destination } from '../lib/mainNavigation';
import { ink } from '../theme';
import { ControlIcon } from './Brand';

const tabs = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'live', label: 'Live', icon: 'monitor' },
  { id: 'deck', label: 'Deck', icon: 'apps' },
] as const;

interface Props {
  active: Destination | 'live';
  onSelect: (tab: Destination | 'live') => void;
}

export function MainNavigation({ active, onSelect }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const inline = (width - 48) / 3 >= 36 + 46 * fontScale;
  return <View style={styles.bar} accessibilityRole="tablist">
    {tabs.map(({ id, label, icon }) => {
      const selected = id === active;
      return <Pressable key={id} accessibilityRole="tab" accessibilityLabel={label}
        accessibilityState={{ selected }} onPress={() => { if (!selected) onSelect(id); }}
        style={({ pressed }) => [styles.tab, inline && styles.inline, selected && styles.selected,
          pressed && !selected && styles.pressed]}>
        <ControlIcon name={icon} size={21} color={selected ? ink.lavender : ink.muted} />
        <Text style={[styles.label, selected && styles.activeLabel]}>{label}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 8, paddingVertical: 8, paddingHorizontal: 16,
    borderTopWidth: 1, borderColor: ink.line },
  tab: { flex: 1, minHeight: 48, paddingVertical: 4, alignItems: 'center', justifyContent: 'center',
    gap: 4, borderRadius: 12, borderWidth: 1, borderColor: 'transparent' },
  inline: { flexDirection: 'row', gap: 8 },
  selected: { backgroundColor: ink.selected, borderColor: ink.lavender },
  pressed: { backgroundColor: ink.key },
  label: { fontSize: 14, fontWeight: '600', color: ink.muted, textAlign: 'center' },
  activeLabel: { color: ink.lavender, fontWeight: '800' },
});
