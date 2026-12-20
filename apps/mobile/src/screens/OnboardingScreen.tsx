import { ink } from '../theme';
import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Pack, PackTool, TileConfig } from '../types/schema';

interface Props {
  packs: Pack[];
  onComplete: (selectedTools: Omit<TileConfig, 'id'>[]) => void;
  onSkip: () => void;
}

export function OnboardingScreen({ packs, onComplete, onSkip }: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [chosenPackId, setChosenPackId] = useState<string | null>(null);
  const [deselected, setDeselected] = useState<Set<string>>(new Set());

  const chosenPack = packs.find((p) => p.id === chosenPackId) ?? null;

  const count = chosenPack?.tools.filter(tool => tool.kind === 'ai' && !deselected.has(tool.id)).length ?? 0;

  const handlePackSelect = (packId: string) => {
    setChosenPackId(packId);
    setDeselected(new Set());
  };

  const handleNext = () => {
    if (chosenPackId) setStep(2);
  };

  const toggleDeselect = (toolId: string) => {
    setDeselected((prev) => {
      const next = new Set(prev);
      if (next.has(toolId)) next.delete(toolId);
      else next.add(toolId);
      return next;
    });
  };

  const handleStart = () => {
    if (!chosenPack) return;
    const selectedTools: Omit<TileConfig, 'id'>[] = chosenPack.tools
      .filter((t): t is Extract<PackTool, { kind: 'ai' }> => !deselected.has(t.id) && t.kind === 'ai')
      .map((tool) => ({
        kind: 'ai' as const,
        label: tool.label,
        iconId: tool.icon ?? 'ai',
        color: tool.color,
        action: {
          kind: 'AI_CLIPBOARD' as const,
          toolId: tool.id,
          prompt: '',
          outputMode: tool.outputMode,
        },
      }));
    onComplete(selectedTools);
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      {step === 1 && (
        <>
          <View style={styles.header}>
            <Text style={styles.title}>Choose a starter pack</Text>
            <Text style={styles.subtitle}>Step 1 of 2 · Pick a set of AI tools to customize.</Text>
          </View>
          <ScrollView contentContainerStyle={styles.packGrid}>
            {packs.map((pack) => (
              <TouchableOpacity
                key={pack.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: chosenPackId === pack.id }}
                style={[styles.packCard, chosenPackId === pack.id && styles.packCardSelected]}
                onPress={() => handlePackSelect(pack.id)}
              >
                <Text style={styles.packCardIcon}>{pack.icon}</Text>
                <Text style={styles.packCardName}>{pack.name}</Text>
                <Text style={styles.packCardDesc} numberOfLines={2}>{pack.description}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={styles.footer}>
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.primaryBtn, !chosenPackId && styles.primaryBtnDisabled]}
              onPress={handleNext}
              disabled={!chosenPackId}
            >
              <Text style={styles.primaryBtnText}>Review tools →</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onSkip} style={styles.skipBtn}>
              <Text style={styles.skipText}>Skip for now</Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      {step === 2 && chosenPack && (
        <>
          <View style={styles.header}>
            <Text style={styles.title}>{chosenPack.name} tools</Text>
            <Text style={styles.subtitle}>Step 2 of 2 · {count} selected. Tap a tool to change it.</Text>
          </View>
          <ScrollView contentContainerStyle={styles.toolList}>
            {chosenPack.tools
              .filter((t) => t.kind === 'ai')
              .map((tool: PackTool) => {
              const selected = !deselected.has(tool.id);
              return (
                <TouchableOpacity
                  key={tool.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                  style={[styles.toolRow, selected && styles.toolRowSelected]}
                  onPress={() => toggleDeselect(tool.id)}
                >
                  <View style={styles.toolInfo}>
                    <Text style={styles.toolLabel}>{tool.label}</Text>
                    <Text style={styles.toolMode}>{tool.outputMode === 'clipboard' ? 'Copy to clipboard' : tool.outputMode === 'autopaste' ? 'Paste into active window' : 'Show on your phone'}</Text>
                  </View>
                  <View style={[styles.checkBox, selected && styles.checkBoxSelected]}>
                    {selected && <Text style={styles.checkMark}>✓</Text>}
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <View style={styles.footer}>
            <TouchableOpacity accessibilityRole="button" style={styles.primaryBtn} onPress={count ? handleStart : onSkip}>
              <Text style={styles.primaryBtnText}>{count ? 'Add selected tools' : 'Continue without tools'}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.skipBtn} onPress={() => setStep(1)}>
              <Text style={styles.skipText}>Back to packs</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ink.canvas },
  header: { paddingHorizontal: 24, paddingTop: 32, paddingBottom: 20 },
  title: { color: ink.text, fontSize: 26, fontWeight: '700', marginBottom: 6 },
  subtitle: { color: ink.body, fontSize: 14 },
  packGrid: {
    flexDirection: 'row', flexWrap: 'wrap',
    paddingHorizontal: 16, gap: 12, paddingBottom: 24,
  },
  packCard: {
    flexBasis: 140, flexGrow: 1, backgroundColor: ink.panel,
    borderRadius: 14, padding: 16, borderWidth: 1, borderColor: ink.line,
  },
  packCardSelected: { borderColor: ink.lavender, backgroundColor: ink.selected },
  packCardIcon: { fontSize: 28, marginBottom: 8 },
  packCardName: { color: ink.text, fontSize: 15, fontWeight: '600', marginBottom: 4 },
  packCardDesc: { color: ink.muted, fontSize: 12, lineHeight: 17 },
  footer: { padding: 24, gap: 12 },
  primaryBtn: {
    backgroundColor: ink.violet, borderRadius: 12,
    paddingVertical: 16, alignItems: 'center',
  },
  primaryBtnDisabled: { backgroundColor: ink.line },
  primaryBtnText: { color: ink.text, fontSize: 16, fontWeight: '600' },
  skipBtn: { alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  skipText: { color: ink.muted, fontSize: 14 },
  toolList: { paddingHorizontal: 16, paddingBottom: 24 },
  toolRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 14, paddingHorizontal: 16,
    backgroundColor: ink.panel, borderRadius: 10, marginBottom: 8,
    borderWidth: 1, borderColor: ink.line,
  },
  toolRowSelected: { borderColor: ink.lavender, backgroundColor: ink.selected },
  toolInfo: { flex: 1, gap: 3 },
  toolLabel: { color: ink.text, fontSize: 15, fontWeight: '500' },
  toolMode: { color: ink.muted, fontSize: 12 },
  checkBox: {
    width: 24, height: 24, borderRadius: 12,
    borderWidth: 2, borderColor: ink.line, alignItems: 'center', justifyContent: 'center',
  },
  checkBoxSelected: { backgroundColor: ink.violet, borderColor: ink.lavender },
  checkMark: { color: ink.text, fontSize: 13, fontWeight: '700' },
});
