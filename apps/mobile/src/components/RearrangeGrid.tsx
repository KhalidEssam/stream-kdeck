import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  StyleSheet,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { TileConfig } from '../types/schema';
import { AppTile } from './AppTile';
import type { measureDeck } from './tileLayout';

const LONG_PRESS_MS = 400;
const EDGE_RATIO = 0.15;
const FLIP_DELAY_MS = 500;

interface Props {
  tiles: TileConfig[];
  onReorder: (newOrder: TileConfig[]) => void;
  loadingId: string | null;
  onLongPress: (tile: TileConfig) => void;
  rearrangeMode: boolean;
  layout: ReturnType<typeof measureDeck>;
  listRef: React.RefObject<FlatList<TileConfig[]> | null>;
  currentPage: number;
  setCurrentPage: (page: number) => void;
  onTap: (tile: TileConfig) => void;
  stateBadges?: Record<string, string | null | undefined>;
  stateActive?: Record<string, boolean | undefined>;
  displayLabels?: Record<string, string | null | undefined>;
}

export function RearrangeGrid({
  tiles,
  onReorder,
  loadingId,
  onLongPress,
  rearrangeMode,
  layout,
  listRef: flatListRef,
  currentPage,
  setCurrentPage,
  onTap,
  stateBadges,
  stateActive,
  displayLabels,
}: Props) {
  const { columns, rows, tileWidth, tileHeight, gridWidth, gridHeight, tilesPerPage, density } = layout;
  const [localTiles, setLocalTiles] = useState<TileConfig[]>(tiles);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const containerRef = useRef<React.ComponentRef<typeof View>>(null);

  // JS-thread refs accessed from gesture callbacks
  const localTilesRef = useRef<TileConfig[]>(tiles);
  const currentPageRef = useRef(currentPage);
  useEffect(() => { currentPageRef.current = currentPage; }, [currentPage]);
  useEffect(() => () => {
    if (edgeFlipTimerRef.current) clearTimeout(edgeFlipTimerRef.current);
  }, []);
  const gridPageXRef = useRef(0);
  const gridPageYRef = useRef(0);
  const draggingIndexRef = useRef(-1);
  const hoverSlotRef = useRef(-1);
  const inEdgeZoneRef = useRef<'left' | 'right' | null>(null);
  const edgeFlipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleEdgeFlipRef = useRef<(direction: 'left' | 'right') => void>(() => {});

  // Animated values for the floating tile — setValue() bypasses React re-renders during drag
  const floatX = useRef(new Animated.Value(0)).current;
  const floatY = useRef(new Animated.Value(0)).current;
  const floatScale = useRef(new Animated.Value(1)).current;

  const tileWidthRef = useRef(tileWidth);
  const tileHeightRef = useRef(tileHeight);
  useEffect(() => {
    tileWidthRef.current = tileWidth;
    tileHeightRef.current = tileHeight;
  }, [tileWidth, tileHeight]);

  // Reset local tiles when prop tiles change (e.g. WS update while not dragging)
  useEffect(() => {
    if (!rearrangeMode || draggingId !== null) return;
    localTilesRef.current = tiles;
    setLocalTiles(tiles);
  }, [tiles, draggingId, rearrangeMode]);
  const displayedTiles = rearrangeMode ? localTiles : tiles;

  const pages = useMemo((): TileConfig[][] => {
    if (tilesPerPage === 0) return [];
    const result: TileConfig[][] = [];
    for (let i = 0; i < displayedTiles.length; i += tilesPerPage) {
      result.push(displayedTiles.slice(i, i + tilesPerPage));
    }
    return result;
  }, [displayedTiles, tilesPerPage]);

  const measureContainer = useCallback(() => {
    containerRef.current?.measure((_x, _y, _w, _h, pageX, pageY) => {
      gridPageXRef.current = pageX;
      gridPageYRef.current = pageY;
    });
  }, []);

  const onDragStart = useCallback(
    (absX: number, absY: number) => {
      const relX = absX - gridPageXRef.current;
      const relY = absY - gridPageYRef.current;
      const col = Math.min(columns - 1, Math.max(0, Math.floor(relX / tileWidthRef.current)));
      const row = Math.min(rows - 1, Math.max(0, Math.floor(relY / tileHeightRef.current)));
      const slot = row * columns + col + currentPageRef.current * tilesPerPage;
      const tile = localTilesRef.current[slot];
      if (!tile) return;
      draggingIndexRef.current = slot;
      hoverSlotRef.current = slot;
      floatX.setValue(absX - gridPageXRef.current - tileWidthRef.current / 2);
      floatY.setValue(absY - gridPageYRef.current - tileHeightRef.current / 2);
      floatScale.setValue(1);
      setDraggingId(tile.id);
      setIsDragging(true);
      Animated.spring(floatScale, {
        toValue: 1.08,
        damping: 15,
        stiffness: 200,
        useNativeDriver: false,
      }).start();
    },
    [columns, rows, tilesPerPage, floatX, floatY, floatScale],
  );

  const scheduleEdgeFlip = useCallback(
    (direction: 'left' | 'right') => {
      edgeFlipTimerRef.current = setTimeout(() => {
        if (inEdgeZoneRef.current !== direction) return;
        const total = Math.ceil(localTilesRef.current.length / tilesPerPage);
        const next =
          direction === 'right'
            ? Math.min(currentPageRef.current + 1, total - 1)
            : Math.max(currentPageRef.current - 1, 0);
        if (next !== currentPageRef.current) {
          flatListRef.current?.scrollToIndex({ index: next, animated: true });
          currentPageRef.current = next;
          setCurrentPage(next);
        }
        scheduleEdgeFlipRef.current(direction);
      }, FLIP_DELAY_MS);
    },
    [tilesPerPage, flatListRef, setCurrentPage],
  );

  useEffect(() => {
    scheduleEdgeFlipRef.current = scheduleEdgeFlip;
  }, [scheduleEdgeFlip]);

  const onDragUpdate = useCallback(
    (absX: number, absY: number) => {
      if (draggingIndexRef.current < 0) return;
      floatX.setValue(absX - gridPageXRef.current - tileWidthRef.current / 2);
      floatY.setValue(absY - gridPageYRef.current - tileHeightRef.current / 2);

      const relX = absX - gridPageXRef.current;
      const relY = absY - gridPageYRef.current;
      const col = Math.min(columns - 1, Math.max(0, Math.floor(relX / tileWidthRef.current)));
      const row = Math.min(rows - 1, Math.max(0, Math.floor(relY / tileHeightRef.current)));
      const hover = row * columns + col + currentPageRef.current * tilesPerPage;

      if (
        hover !== hoverSlotRef.current &&
        hover >= 0 &&
        hover < localTilesRef.current.length
      ) {
        const next = [...localTilesRef.current];
        const [item] = next.splice(draggingIndexRef.current, 1);
        next.splice(hover, 0, item);
        draggingIndexRef.current = hover;
        hoverSlotRef.current = hover;
        localTilesRef.current = next;
        setLocalTiles(next);
      }

      const newZone: 'left' | 'right' | null =
        relX < gridWidth * EDGE_RATIO ? 'left' : relX > gridWidth * (1 - EDGE_RATIO) ? 'right' : null;
      if (newZone !== inEdgeZoneRef.current) {
        inEdgeZoneRef.current = newZone;
        if (edgeFlipTimerRef.current) {
          clearTimeout(edgeFlipTimerRef.current);
          edgeFlipTimerRef.current = null;
        }
        if (newZone) scheduleEdgeFlipRef.current(newZone);
      }
    },
    [columns, rows, tilesPerPage, floatX, floatY, gridWidth],
  );

  const onDragEnd = useCallback(() => {
    if (edgeFlipTimerRef.current) {
      clearTimeout(edgeFlipTimerRef.current);
      edgeFlipTimerRef.current = null;
    }
    inEdgeZoneRef.current = null;
    floatScale.stopAnimation();
    floatScale.setValue(1);
    setIsDragging(false);
    setDraggingId(null);
    draggingIndexRef.current = -1;
    hoverSlotRef.current = -1;
    onReorder(localTilesRef.current);
  }, [floatScale, onReorder]);

  // All callbacks run on JS thread — no Reanimated worklets needed
  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(rearrangeMode)
        .activateAfterLongPress(LONG_PRESS_MS)
        .runOnJS(true)
        .onStart((e) => { onDragStart(e.absoluteX, e.absoluteY); })
        .onUpdate((e) => { onDragUpdate(e.absoluteX, e.absoluteY); })
        .onFinalize(() => { if (draggingIndexRef.current >= 0) onDragEnd(); }),
    [onDragStart, onDragUpdate, onDragEnd, rearrangeMode],
  );

  const draggingTile = draggingId
    ? localTilesRef.current.find((t) => t.id === draggingId) ?? null
    : null;

  const renderPage = useCallback(
    ({ item: page }: { item: TileConfig[] }) => (
      <View style={{ width: gridWidth, height: gridHeight }}>
        {page.map((tile, index) => (
          <View
            key={tile.id}
            style={{
              position: 'absolute',
              left: (index % columns) * tileWidth,
              top: Math.floor(index / columns) * tileHeight,
              width: tileWidth,
              height: tileHeight,
              opacity: tile.id === draggingId ? 0.25 : 1,
            }}
          >
            <AppTile
              tile={tile}
              isLoading={tile.id === loadingId}
              stateBadge={stateBadges?.[tile.id] ?? null}
              stateActive={stateActive?.[tile.id] ?? false}
              displayLabel={displayLabels?.[tile.id] ?? null}
              density={density}
              isRearranging={rearrangeMode && tile.id !== draggingId}
              onTap={onTap}
              onLongPress={rearrangeMode ? undefined : onLongPress}
            />
          </View>
        ))}
      </View>
    ),
    [
      columns, gridWidth, gridHeight, tileWidth, tileHeight, draggingId,
      loadingId, stateBadges, stateActive, displayLabels,
      density, onTap, onLongPress, rearrangeMode,
    ],
  );

  return (
    <View
      style={styles.container}
      ref={containerRef}
      onLayout={measureContainer}
    >
      <GestureDetector gesture={panGesture}>
        <View style={styles.gestureArea}>
          {gridHeight > 0 && tilesPerPage > 0 && (
            <FlatList
              ref={flatListRef}
              data={pages}
              keyExtractor={(_, i) => String(i)}
              renderItem={renderPage}
              horizontal
              pagingEnabled
              scrollEnabled={!isDragging}
              initialScrollIndex={currentPage}
              onMomentumScrollEnd={({ nativeEvent }) => setCurrentPage(Math.round(nativeEvent.contentOffset.x / gridWidth))}
              showsHorizontalScrollIndicator={false}
              initialNumToRender={1}
              windowSize={3}
              getItemLayout={(_, index) => ({
                length: gridWidth,
                offset: gridWidth * index,
                index,
              })}
            />
          )}
        </View>
      </GestureDetector>

      {isDragging && draggingTile && (
        <Animated.View
          style={[
            styles.floatingTile,
            {
              left: floatX,
              top: floatY,
              width: tileWidth,
              height: tileHeight,
              transform: [{ scale: floatScale }],
            },
          ]}
          pointerEvents="none"
        >
          <AppTile
            tile={draggingTile}
            isLoading={false}
            stateBadge={null}
            stateActive={false}
            displayLabel={null}
            density={density}
            isRearranging={false}
            onTap={() => {}}
            onLongPress={() => {}}
          />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignSelf: 'stretch' },
  gestureArea: { flex: 1 },
  floatingTile: {
    position: 'absolute',
    zIndex: 1000,
    elevation: 10,
  },
});
