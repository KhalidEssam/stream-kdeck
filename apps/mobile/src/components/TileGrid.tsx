import React, { useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { ink } from '../theme';
import type { TileConfig } from '../types/schema';
import { ControlIcon } from './Brand';
import { measureDeck, PAGER_SIZE, TileLayoutPresetId } from './tileLayout';
import { RearrangeGrid } from './RearrangeGrid';

interface Props {
  tiles: TileConfig[];
  loadingId: string | null;
  onTap: (tile: TileConfig) => void;
  onLongPress: (tile: TileConfig) => void;
  stateBadges?: Record<string, string | null | undefined>;
  stateActive?: Record<string, boolean | undefined>;
  displayLabels?: Record<string, string | null | undefined>;
  layoutPresetId: TileLayoutPresetId;
  rearrangeMode: boolean;
  onReorder: (newOrder: TileConfig[]) => void;
}

export function TileGrid({ layoutPresetId, ...props }: Props) {
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [page, setPage] = useState(0);
  const list = useRef<FlatList<TileConfig[]>>(null);
  const count = props.tiles.length;
  const layout = measureDeck(layoutPresetId, size.width, size.height, count, window.width > window.height);
  const pages = Math.ceil(count / layout.tilesPerPage);
  const current = Math.max(0, Math.min(page, pages - 1));

  React.useEffect(() => {
    if (page !== current) setPage(current);
  }, [page, current]);

  const jump = (index: number) => {
    list.current?.scrollToOffset({ offset: layout.gridWidth * index, animated: false });
    setPage(index);
  };

  const arrow = (direction: 'left' | 'right') => {
    const previous = direction === 'left';
    const disabled = previous ? current === 0 : current === pages - 1;
    return (
      <TouchableOpacity accessibilityRole="button"
        accessibilityLabel={`${previous ? 'Previous' : 'Next'} page, ${current + 1} of ${pages}`}
        disabled={disabled} accessibilityState={{ disabled }} style={styles.arrow}
        onPress={() => jump(current + (previous ? -1 : 1))}>
        <ControlIcon name={direction} color={disabled ? ink.field : ink.lavender} />
      </TouchableOpacity>
    );
  };

  if (!count) {
    return (
      <ScrollView contentContainerStyle={styles.empty}>
        {window.height >= 420 && <>
          <ControlIcon name="apps" size={36} color={ink.lavender} />
          <Text style={styles.title}>No apps yet</Text>
        </>}
        <Text style={styles.hint}>Use Add app to choose your first desktop key.</Text>
      </ScrollView>
    );
  }

  return (
    <View style={[styles.container, layout.sidePager && styles.horizontal, layoutPresetId === 'comfortable' && styles.inset]}
      onLayout={({ nativeEvent: { layout: { width, height } } }) => setSize({ width, height })}>
      {layout.sidePager && arrow('left')}
      {layout.gridWidth > 0 && layout.gridHeight > 0 && (
        <RearrangeGrid
          key={layout.gridWidth + '-' + layout.tilesPerPage}
          {...props}
          layout={layout}
          listRef={list}
          currentPage={current}
          setCurrentPage={setPage}
        />
      )}
      {layout.sidePager ? arrow('right') : layout.pager && (
        <View style={styles.pager}>
          {arrow('left')}
          <Text accessibilityLiveRegion="polite" style={styles.index}>{current + 1} of {pages}</Text>
          {arrow('right')}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  horizontal: { flexDirection: 'row', alignItems: 'center' },
  inset: { marginHorizontal: 11 },
  pager: { height: PAGER_SIZE, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  arrow: { width: PAGER_SIZE, height: PAGER_SIZE, alignItems: 'center', justifyContent: 'center' },
  index: { color: ink.body, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  empty: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, gap: 8 },
  title: { color: ink.text, fontSize: 17, fontWeight: '700' },
  hint: { color: ink.muted, fontSize: 14, textAlign: 'center' },
});
