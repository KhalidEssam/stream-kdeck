export type TileDensity = 'large' | 'short' | 'regular' | 'compact' | 'dense';

export type TileLayoutPresetId = 'comfortable' | 'standard' | 'compact' | 'wide' | 'dense';

export interface TileLayoutPreset {
  id: TileLayoutPresetId;
  label: string;
  summary: string;
  idealTileWidth: number;
  aspectRatio: number;
  density: TileDensity;
}

export const TILE_LAYOUT_PRESETS: TileLayoutPreset[] = [
  {
    id: 'comfortable',
    label: 'Comfortable',
    summary: '6 keys per page · Default',
    idealTileWidth: 180,
    aspectRatio: 1,
    density: 'large',
  },
  {
    id: 'standard',
    label: 'Standard',
    summary: 'Square keys',
    idealTileWidth: 120,
    aspectRatio: 1,
    density: 'regular',
  },
  {
    id: 'compact',
    label: 'Compact',
    summary: 'Square keys',
    idealTileWidth: 94,
    aspectRatio: 1,
    density: 'compact',
  },
  {
    id: 'wide',
    label: 'Wide',
    summary: 'Short keys',
    idealTileWidth: 92,
    aspectRatio: 1.28,
    density: 'compact',
  },
  {
    id: 'dense',
    label: 'Dense',
    summary: 'Short keys',
    idealTileWidth: 74,
    aspectRatio: 1.18,
    density: 'dense',
  },
];

const PRESET_BY_ID = new Map(TILE_LAYOUT_PRESETS.map((preset) => [preset.id, preset]));

export function getTileLayoutPreset(id: TileLayoutPresetId): TileLayoutPreset {
  return PRESET_BY_ID.get(id) ?? TILE_LAYOUT_PRESETS[0];
}

export function normalizeTileLayoutPresetId(value: unknown): TileLayoutPresetId {
  return TILE_LAYOUT_PRESETS.some((preset) => preset.id === value)
    ? (value as TileLayoutPresetId)
    : 'comfortable';
}

export const PAGER_SIZE = 44;

export function deckColumns(id: TileLayoutPresetId, width: number, landscape: boolean) {
  if (id === 'comfortable') return landscape ? 3 : 2;
  return Math.min(10, Math.max(2, Math.round(width / getTileLayoutPreset(id).idealTileWidth)));
}

// Measure the available deck, excluding the navigation and shortcut drawer.
// Reserve the pager only if the keys would overflow without it.
export function measureDeck(id: TileLayoutPresetId, width: number, height: number, count: number, landscape: boolean) {
  const preset = getTileLayoutPreset(id);
  const six = id === 'comfortable';
  const columnsFor = (available: number) => six && landscape && height < 128 && available >= 390
    ? 6 : deckColumns(id, available, landscape);
  const minHeight = (available: number, columns: number) => six
    ? 64 : Math.max(60, available / columns / preset.aspectRatio);
  const rowsFor = (space: number, columns: number, ideal: number) => Math.min(
    six ? 6 / columns : Infinity,
    Math.max(1, Math.floor(space / ideal)),
  );

  let columns = columnsFor(width);
  let idealHeight = minHeight(width, columns);
  const pager = count > columns * rowsFor(height, columns, idealHeight);
  const sidePager = pager && (landscape || height < PAGER_SIZE + 3 * 64);
  const gridWidth = Math.max(0, width - (sidePager ? PAGER_SIZE * 2 : 0));
  const gridHeight = Math.max(0, height - (pager && !sidePager ? PAGER_SIZE : 0));
  if (sidePager) {
    columns = columnsFor(gridWidth);
    idealHeight = minHeight(gridWidth, columns);
  }
  const rows = rowsFor(gridHeight, columns, idealHeight);
  const tileWidth = gridWidth / columns;
  const tileHeight = six ? gridHeight / rows : Math.min(idealHeight, gridHeight / rows);
  let density = preset.density;
  if (tileHeight < 140 && density === 'large') density = 'regular';
  if (tileHeight < 112 && density === 'regular') density = 'compact';
  if (tileHeight < 88) density = six && tileWidth >= 90 ? 'short' : 'dense';
  return { columns, rows, tileWidth, tileHeight, gridWidth, gridHeight, density, tilesPerPage: rows * columns, pager, sidePager };
}
