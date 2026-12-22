import { releaseFeatures } from '../../../../packages/shared/src/release-policy';
import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ink } from '../theme';
import { ControlIcon } from './Brand';

const tabs = { ai: 'AI Tools', apps: 'Apps', media: 'Media' };
export type DeckTab = keyof typeof tabs;
type Target = React.RefObject<React.ComponentRef<typeof View> | null>;

export function DeckNavigation({ active, onSelect, inline = false }: {
  active: DeckTab; onSelect: (tab: DeckTab) => void; inline?: boolean;
}) {
  const compact = useWindowDimensions().height < 520;
  return (
    <View style={inline ? styles.inline : styles.navigation} accessibilityRole="tablist">
      {(Object.keys(tabs) as DeckTab[]).filter(tab => tab !== 'ai' || releaseFeatures.ai).map(tab => {
        const selected = active === tab;
        return (
          <TouchableOpacity key={tab} accessibilityRole="tab" accessibilityState={{ selected }}
            style={[styles.tab, (inline || compact) && styles.shortTab, selected && styles.selected,
              inline && selected && styles.underline]}
            onPress={() => onSelect(tab)}>
            {!inline && <ControlIcon name={tab} color={selected ? ink.lavender : ink.muted} />}
            <Text style={[styles.tabLabel, inline && styles.inlineLabel, selected && styles.activeLabel]}>{tabs[tab]}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

interface HeadingProps {
  navigation?: React.ReactNode;
  tab: DeckTab;
  hint: string;
  onAdd?: () => void;
  disabled?: boolean;
  target?: Target;
}

export function DeckHeading({ tab, hint, onAdd, disabled, target, navigation }: HeadingProps) {
  const { width, height, fontScale } = useWindowDimensions();
  const compact = height < 520;
  const stack = !!navigation && width < 64 + (releaseFeatures.ai ? 310 : 230) * fontScale;
  const action = { apps: 'Add app', ai: 'Add tool', media: 'Pin app' }[tab];
  return (
    <View style={[styles.heading, compact && styles.shortHeading]}>
      <View style={[styles.titleRow, stack && styles.stacked]}>
        {navigation ? <View style={!stack && styles.tabSlot}>{navigation}</View>
          : <Text accessibilityRole="header" style={styles.title}>{tabs[tab]}</Text>}
        {onAdd && (
          <TouchableOpacity ref={target} accessibilityRole="button" disabled={disabled}
            accessibilityState={{ disabled }} accessibilityLabel={action} onPress={onAdd}
            style={[styles.add, disabled && styles.disabled]}>
            <Text style={styles.action}>＋ {action}</Text>
          </TouchableOpacity>
        )}
      </View>
      {(!compact || !onAdd || tab === 'ai') && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );
}

interface MenuProps {
  target: Target;
  connected: boolean;
  onSettings: () => void;
  onPlugins: () => void;
  onTrackpad: () => void;
}

export function DeckMenu({ target, connected, onSettings, onPlugins, onTrackpad }: MenuProps) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const actions = [
    { icon: 'settings', label: 'Settings', run: onSettings },
    { icon: 'plugins', label: 'Plugins', run: onPlugins },
    { icon: 'trackpad', label: 'Trackpad', run: onTrackpad },
  ] as const;
  return (
    <>
      <TouchableOpacity ref={target} accessibilityRole="button" accessibilityLabel="More options"
        accessibilityHint="Settings, plugins and trackpad" accessibilityState={{ expanded: open }}
        style={styles.more} onPress={() => setOpen(true)}>
        <ControlIcon name="more" />
      </TouchableOpacity>
      <Modal transparent visible={open} animationType="none" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Close menu" accessibilityRole="button"
          style={styles.backdrop} onPress={() => setOpen(false)} />
        <View style={[styles.menu, { top: insets.top + 50, right: insets.right + 12 }]}>
          {actions.filter(item => connected || item.icon === 'settings').map(({ icon, label, run }) => (
            <TouchableOpacity key={icon} accessibilityRole="button" style={styles.option}
              onPress={() => { setOpen(false); run(); }}>
              <ControlIcon name={icon} color={ink.lavender} size={20} />
              <Text style={styles.menuText}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  inline: { flexDirection: 'row', gap: 4 },
  tabSlot: { flex: 1 },
  inlineLabel: { fontSize: 16, textAlign: 'center', flexShrink: 1 },
  underline: { borderBottomWidth: 2, borderColor: ink.lavender },
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: 4 },
  navigation: { flexDirection: 'row', gap: 6, padding: 8, borderTopWidth: 1, borderColor: ink.line },
  tab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 12, gap: 4 },
  shortTab: { minHeight: 44, flexDirection: 'row', gap: 8 },
  selected: { backgroundColor: ink.selected },
  tabLabel: { color: ink.muted, fontSize: 12, fontWeight: '600' },
  activeLabel: { color: ink.lavender, fontWeight: '800' },
  heading: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12, gap: 4 },
  shortHeading: { paddingVertical: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44 },
  title: { color: ink.text, fontSize: 27, fontWeight: '800', letterSpacing: -0.7, flexShrink: 1 },
  hint: { fontSize: 14, color: ink.body },
  add: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', alignItems: 'center', backgroundColor: ink.selected, borderRadius: 12 },
  disabled: { opacity: 0.5 },
  action: { fontSize: 14, fontWeight: '700', color: ink.lavender },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.54)' },
  menu: { position: 'absolute', minWidth: 192, backgroundColor: ink.key, borderWidth: 1, borderColor: ink.line, padding: 5, borderRadius: 16 },
  option: { minHeight: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 14 },
  menuText: { color: ink.text, fontSize: 16, fontWeight: '600' },
});
