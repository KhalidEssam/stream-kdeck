import React, { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { ink } from '../theme';

interface Props<T extends string> {
  items: readonly T[];
  active: T;
  label: (key: T) => string;
  onSelect: (key: T) => void;
}

export function PickerTabs<T extends string>({items, active, label, onSelect}: Props<T>) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const positions = useRef(new Map<T, number>());
  function reveal(key: T) {
    const left = positions.current.get(key);
    if (left !== undefined) scroll.current?.scrollTo({x: Math.max(0, left - 40), animated: false});
  }
  useEffect(() => { reveal(active); }, [active]);
  return (
    <ScrollView horizontal ref={scroll} style={styles.scroll} contentContainerStyle={styles.row}
      keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
      onContentSizeChange={() => reveal(active)}>
      {items.map(key => (
        <TouchableOpacity key={key} onLayout={event => positions.current.set(key, event.nativeEvent.layout.x)}
          accessibilityRole="tab" accessibilityState={{ selected: key === active }}
          style={[styles.tab, key === active && styles.selected]} onPress={() => onSelect(key)}>
          <Text style={[styles.label, key === active && styles.current]}>{label(key)}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 0, marginBottom: 8 },
  row: { gap: 6, paddingHorizontal: 12 },
  tab: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, backgroundColor: ink.panel, borderRadius: 8 },
  selected: { backgroundColor: ink.violet },
  label: { fontSize: 14, color: ink.body, fontWeight: '700' },
  current: { color: ink.text },
});
