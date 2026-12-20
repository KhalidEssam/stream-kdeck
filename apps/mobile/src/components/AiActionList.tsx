import React from 'react';
import { ActivityIndicator, FlatList, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ink } from '../theme';
import type { Pack, PackTool, TileConfig } from '../types/schema';
import { ControlIcon } from './Brand';

function describeAction(tile: TileConfig, tools: Map<string, PackTool>) {
  if (tile.action.kind !== 'AI_CLIPBOARD') return 'Runs on your desktop';
  const tool = tile.action.toolId ? tools.get(tile.action.toolId) : undefined;
  const action = tool?.kind === 'ai' ? tool : tile.action;
  const requirements = tool?.contextRequirements;
  const viewer = action.outputMode === 'viewer';
  // The desktop agent writes both clipboard and autopaste results to the clipboard.
  if (!requirements?.length) return viewer ? 'Reads your clipboard and shows the result here' : 'Replaces the text on your clipboard';
  const prompt = requirements.some(r => r.provider === 'user_input' && r.required);
  const output = viewer ? 'Shows the result here' : 'Copies the result to your clipboard';
  return prompt ? `Asks for input · ${output}` : output;
}

interface Props {
  packs: Pack[] | null;
  tiles: TileConfig[];
  loadingId: string | null;
  onTap: (tile: TileConfig) => void;
  onLongPress: (tile: TileConfig) => void;
  onReorder?: (tiles: TileConfig[]) => void;
}

export function AiActionList({ packs, tiles, loadingId, onTap, onLongPress, onReorder }: Props) {
  const tools = React.useMemo(() => new Map((packs ?? []).flatMap(pack =>
    pack.tools.map(tool => [tool.id, tool] as const)
  )), [packs]);

  function move(index: number, offset: number) {
    const next = tiles.slice();
    const [item] = next.splice(index, 1);
    next.splice(index + offset, 0, item);
    onReorder?.(next);
  }
  return (
    <FlatList
      data={tiles}
      keyExtractor={item => item.id}
      contentContainerStyle={styles.list}
      ListEmptyComponent={<Text style={styles.empty}>Use Add tool to choose your first AI action.</Text>}
      renderItem={({ item, index }) => {
        const icon = item.customIcon;
        const busy = item.id === loadingId;
        const description = describeAction(item, tools);
        return (
          <View style={styles.row}>
            <TouchableOpacity style={styles.run} accessibilityRole="button"
              accessibilityState={{ busy, disabled: busy || !!onReorder }}
              accessibilityHint="Hold for tool options"
              disabled={busy || !!onReorder} onPress={() => onTap(item)} onLongPress={() => onLongPress(item)}>
              <View style={[styles.icon, item.color ? { backgroundColor: item.color } : null]}>
                {icon?.kind === 'image' ? <Image source={{ uri: icon.uri }} style={styles.image} />
                  : icon ? <Text style={styles.glyph}>{icon.value}</Text>
                  : <ControlIcon name="ai" />}
              </View>
              <View style={styles.copy}>
                <Text style={styles.label}>{item.label}</Text>
                <Text style={styles.hint}>{item.pinned ? 'Pinned · ' : ''}{description}</Text>
              </View>
              {!onReorder && (busy ? <ActivityIndicator color={ink.lavender} /> : <ControlIcon name="play" size={18} color={ink.lavender} />)}
            </TouchableOpacity>
            {onReorder && ([-1, 1] as const).map(offset => {
              const neighbor = tiles[index + offset];
              const disabled = !neighbor || !!neighbor.pinned !== !!item.pinned;
              return (
                <TouchableOpacity key={offset} style={styles.move} accessibilityRole="button"
                  accessibilityState={{ disabled }} disabled={disabled}
                  accessibilityLabel={`Move ${item.label} ${offset < 0 ? 'up' : 'down'}`} onPress={() => move(index, offset)}>
                  <ControlIcon name={offset < 0 ? 'up' : 'down'} color={disabled ? ink.field : ink.lavender} />
                </TouchableOpacity>
              );
            })}
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16, paddingBottom: 12, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: ink.line },
  run: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 80, paddingVertical: 14 },
  icon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: ink.selected },
  image: { width: 32, height: 32, resizeMode: 'contain' },
  glyph: { fontSize: 21, color: ink.text },
  copy: { flex: 1, gap: 4 },
  label: { fontSize: 16, fontWeight: '700', color: ink.text },
  hint: { color: ink.muted, fontSize: 13, lineHeight: 18 },
  move: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  empty: { marginVertical: 'auto', color: ink.body, fontSize: 15, textAlign: 'center' },
});
