import { AccountHelp } from './AccountHelp';
import type { StartupPreference } from '../lib/mainNavigation';
import { releaseFeatures } from '../../../../packages/shared/src/release-policy';
import { ink } from '../theme';
import React, { useState, useEffect, useRef } from 'react';
import {
  ScrollView,
  useWindowDimensions,
  Modal,
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { deckColumns, TILE_LAYOUT_PRESETS } from './tileLayout';
import type { TileLayoutPresetId } from './tileLayout';

interface SettingsSheetProps {
  startup?: StartupPreference;
  onStartupChange: (value: StartupPreference) => void;
  visible: boolean;
  onDismiss: () => void;
  connected: boolean;
  licensed: boolean | null;
  aiPro: boolean;
  creditsRemaining: number;
  creditQuota: number;
  onRevalidateLicense: () => void;
  onOpenActivationDialog: () => void;
  onNavigateToShortcuts: () => void;
  tileLayoutPresetId: TileLayoutPresetId;
  onTileLayoutChange: (presetId: TileLayoutPresetId) => void;
  rearrangeLabel: string;
  onEnterRearrange?: () => void;
}

export function SettingsSheet({
  startup,
  onStartupChange,
  visible,
  onDismiss,
  connected,
  licensed,
  aiPro,
  creditsRemaining,
  creditQuota,
  onRevalidateLicense,
  onOpenActivationDialog,
  onNavigateToShortcuts,
  tileLayoutPresetId,
  onTileLayoutChange,
  rearrangeLabel,
  onEnterRearrange,
}: SettingsSheetProps) {
  const { width, height } = useWindowDimensions();
  const [revalidating, setRevalidating] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activationSent, setActivationSent] = useState(false);
  const revalidatingRef = useRef(false);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revalidateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // When licensed prop changes while we were revalidating, the LICENSE_STATUS arrived.
  useEffect(() => {
    if (!revalidatingRef.current) return;
    revalidatingRef.current = false;
    setRevalidating(false);
    if (revalidateTimer.current) clearTimeout(revalidateTimer.current);
    showFeedback(licensed !== false ? 'License confirmed.' : 'License invalid — check your key.');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [licensed]);

  // Reset transient state when sheet closes.
  useEffect(() => {
    if (!visible) {
      setRevalidating(false);
      setFeedback(null);
      setActivationSent(false);
      revalidatingRef.current = false;
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      if (revalidateTimer.current) clearTimeout(revalidateTimer.current);
      if (activationTimer.current) clearTimeout(activationTimer.current);
    }
  }, [visible]);

  function showFeedback(msg: string) {
    setFeedback(msg);
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setFeedback(null), 3000);
  }

  function handleRevalidate() {
    setRevalidating(true);
    revalidatingRef.current = true;
    onRevalidateLicense();
    // Safety timeout — clear spinner if no LICENSE_STATUS arrives within 10s.
    revalidateTimer.current = setTimeout(() => {
      if (!revalidatingRef.current) return;
      revalidatingRef.current = false;
      setRevalidating(false);
      showFeedback('No response from agent.');
    }, 10000);
  }

  function handleOpenActivationDialog() {
    onOpenActivationDialog();
    setActivationSent(true);
    showFeedback('Opening activation dialog on desktop…');
    activationTimer.current = setTimeout(() => setActivationSent(false), 3000);
  }

  const notConnectedLabel = 'Not connected';

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onDismiss}
    >
      <SafeAreaView style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Settings</Text>
          <TouchableOpacity accessibilityLabel="Close settings" accessibilityRole="button" hitSlop={8} onPress={onDismiss} style={styles.closeButton} activeOpacity={0.7}>
            <Text style={styles.closeButtonText}>✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: 28 }}>
        {startup && licensed && <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">OPEN KDECK ON</Text>
          {(['home', 'deck', 'last'] as const).map(value => {
            const selected = startup === value;
            return <TouchableOpacity key={value} accessibilityRole="radio" accessibilityState={{ checked: selected }}
              style={styles.navRow} onPress={() => onStartupChange(value)}>
              <Text style={[styles.navRowText, selected && styles.chosen]}>
                {{ home: 'Home', deck: 'My Deck', last: 'Last used screen' }[value]}
              </Text>
              <View style={[styles.radio, selected && styles.checked]} />
            </TouchableOpacity>;
          })}
          <Text style={styles.startupHint}>Live only starts when you tap it.</Text>
        </View>}
        {/* License section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>LICENSE</Text>

          {/* Status badges */}
          <View style={styles.badgeRow}>
            <View style={[styles.badge, licensed ? styles.badgeGreen : styles.badgeGray]}>
              <Text style={styles.badgeText}>{licensed ? 'Licensed' : 'Unlicensed'}</Text>
            </View>
            {releaseFeatures.ai && aiPro && (
              <View style={[styles.badge, styles.badgePurple]}>
                <Text style={styles.badgeText}>AI Pro</Text>
              </View>
            )}
            {releaseFeatures.ai && creditQuota > 0 && (
              <Text style={styles.creditsText}>
                {creditsRemaining} / {creditQuota} credits
              </Text>
            )}
          </View>

          {/* Feedback message */}
          {feedback && <Text style={styles.feedbackText}>{feedback}</Text>}

          {/* Revalidate button */}
          <TouchableOpacity
            style={[styles.button, (!connected || revalidating) && styles.buttonDisabled]}
            onPress={handleRevalidate}
            activeOpacity={0.75}
            disabled={!connected || revalidating}
          >
            {revalidating ? (
              <ActivityIndicator size="small" color={ink.text} />
            ) : (
              <Text style={styles.buttonText}>
                {connected ? 'Check license status' : notConnectedLabel}
              </Text>
            )}
          </TouchableOpacity>

          {/* Enter new key button */}
          <TouchableOpacity
            style={[styles.button, styles.buttonSecondary, (!connected || activationSent) && styles.buttonDisabled]}
            onPress={handleOpenActivationDialog}
            activeOpacity={0.75}
            disabled={!connected || activationSent}
          >
            <Text style={[styles.buttonText, styles.buttonTextSecondary]}>
              {connected ? 'Enter a new key' : notConnectedLabel}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Deck layout section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>APPS LAYOUT</Text>
          <View style={styles.layoutGrid}>
            {TILE_LAYOUT_PRESETS.map((preset) => {
              const active = tileLayoutPresetId === preset.id;
              const landscape = width > height;
              const columns = deckColumns(preset.id, width, landscape);
              const rows = preset.id === 'comfortable' ? (landscape ? 2 : 3) : columns;
              return (
                <TouchableOpacity
                  key={preset.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  style={[styles.layoutOption, preset.id === 'comfortable' && styles.fullWidth, active && styles.layoutOptionActive]}
                  onPress={() => onTileLayoutChange(preset.id)}
                  activeOpacity={0.78}
                >
                  <View style={styles.layoutPreview}>
                    {Array.from({ length: rows }, (_, row) => (
                      <View key={row} style={styles.previewRow}>
                        {Array.from({ length: columns }, (_, column) => (
                          <View key={column} style={[styles.previewKey, { aspectRatio: preset.aspectRatio * 1.2 }, active && styles.previewActive]} />
                        ))}
                      </View>
                    ))}
                  </View>
                  <View style={styles.layoutOptionText}>
                    <Text style={[styles.layoutLabel, active && styles.layoutLabelActive]}>{preset.label}</Text>
                    <Text style={styles.layoutSummary}>{preset.id === 'comfortable' ? preset.summary : `${columns} across · ${preset.summary}`}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
          {onEnterRearrange && <TouchableOpacity
            style={styles.navRow}
            onPress={onEnterRearrange}
            activeOpacity={0.7}
          >
            <Text style={styles.navRowText}>{rearrangeLabel}</Text>
            <Text style={styles.navRowArrow}>→</Text>
          </TouchableOpacity>}
        </View>

        {/* Shortcuts section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>SHORTCUTS</Text>
          <TouchableOpacity
            style={styles.navRow}
            onPress={onNavigateToShortcuts}
            activeOpacity={0.7}
          >
            <Text style={styles.navRowText}>Context shortcuts</Text>
            <Text style={styles.navRowArrow}>→</Text>
          </TouchableOpacity>
        </View>
          <AccountHelp />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  chosen: { color: ink.lavender, fontWeight: '700' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: ink.muted },
  checked: { borderColor: ink.lavender, borderWidth: 6 },
  startupHint: { color: ink.muted, fontSize: 14, marginTop: 12 },
  container: {
    flex: 1,
    backgroundColor: ink.canvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: ink.line,
  },
  headerTitle: {
    color: ink.text,
    fontSize: 18,
    fontWeight: '600',
  },
  closeButton: {
    padding: 4,
  },
  closeButtonText: {
    color: ink.muted,
    fontSize: 18,
  },
  section: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 8,
  },
  sectionTitle: {
    color: ink.muted,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1,
    marginBottom: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeGreen: {
    backgroundColor: '#1A3A2A',
  },
  badgeGray: {
    backgroundColor: ink.key,
  },
  badgePurple: {
    backgroundColor: '#2A1A3A',
  },
  badgeText: {
    color: ink.text,
    fontSize: 13,
    fontWeight: '500',
  },
  creditsText: {
    color: ink.muted,
    fontSize: 13,
  },
  feedbackText: {
    color: ink.body,
    fontSize: 13,
    marginBottom: 12,
  },
  button: {
    backgroundColor: ink.line,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 10,
  },
  buttonSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: ink.line,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonText: {
    color: ink.text,
    fontSize: 15,
    fontWeight: '500',
  },
  buttonTextSecondary: {
    color: ink.body,
  },
  layoutGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  fullWidth: { flexBasis: '100%' },
  layoutOption: {
    flexBasis: '48%',
    flexGrow: 1,
    minHeight: 78,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: ink.panel,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  layoutOptionActive: {
    borderColor: ink.lavender,
    backgroundColor: ink.selected,
  },
  layoutPreview: { width: 36, justifyContent: 'center', gap: 2 },
  previewRow: { flexDirection: 'row', gap: 2 },
  previewKey: { flex: 1, borderRadius: 1.5, backgroundColor: ink.field },
  previewActive: { backgroundColor: ink.lavender },
  layoutOptionText: { flex: 1, minWidth: 0 },
  layoutLabel: {
    color: ink.text,
    fontSize: 13,
    fontWeight: '700',
  },
  layoutLabelActive: { color: ink.text },
  layoutSummary: {
    color: ink.muted,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 3,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: ink.line,
  },
  navRowText: {
    flexShrink: 1,
    color: ink.text,
    fontSize: 15,
  },
  navRowArrow: {
    color: ink.muted,
    fontSize: 16,
  },
});
