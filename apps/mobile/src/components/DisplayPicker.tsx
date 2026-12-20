import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LiveScreens } from '../services/live-session';
import { ControlIcon } from './Brand';
import { ink } from '../theme';

type Props = LiveScreens & { onSelect: (id: string) => void; onClose: () => void };

export function DisplayPicker({ displays, displayId, onSelect, onClose }: Props) {
  return (
    <Modal transparent supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}
      onRequestClose={onClose}>
      <View style={styles.center}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.panel} accessibilityViewIsModal>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>Choose display</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close display picker"
              style={styles.close} onPress={onClose}><ControlIcon name="close" /></Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            {displays.map((display, index) => {
              const active = display.id === displayId;
              return (
                <Pressable key={display.id} accessibilityRole="radio" accessibilityState={{ checked: active }}
                  onPress={() => { onClose(); onSelect(display.id); }}
                  style={({ pressed }) => [styles.row, active && styles.selected, pressed && styles.pressed]}>
                  <Text style={styles.number}>{index + 1}</Text>
                  <View style={styles.info}>
                    <Text style={styles.name}>{display.label || 'Display ' + (index + 1)}</Text>
                    <Text style={styles.details}>{display.primary ? 'Primary · ' : ''}{display.width} × {display.height}</Text>
                  </View>
                  {active && <Text style={styles.live}>Live</Text>}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  panel: { width: '100%', maxWidth: 380, maxHeight: '90%', backgroundColor: ink.panel, borderRadius: 16, padding: 10 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 12, marginBottom: 6 },
  title: { flex: 1, color: ink.text, fontSize: 18, fontWeight: '600' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12, borderRadius: 10 },
  selected: { backgroundColor: ink.selected },
  pressed: { opacity: 0.7 },
  number: { color: ink.lavender, fontSize: 18, fontWeight: '700', minWidth: 18, textAlign: 'center' },
  info: { flex: 1 },
  name: { color: ink.text, fontSize: 16, fontWeight: '600' },
  details: { color: ink.body, fontSize: 13, marginTop: 3 },
  live: { color: ink.ready, fontWeight: '600' },
});
