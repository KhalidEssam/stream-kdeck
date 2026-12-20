import { measureDeck, normalizeTileLayoutPresetId, PAGER_SIZE, TILE_LAYOUT_PRESETS } from '../tileLayout';

describe('Apps layout', () => {
  it.each([undefined, null, '', 'unknown'])('defaults %p to the six-key layout', value => {
    expect(normalizeTileLayoutPresetId(value)).toBe('comfortable');
  });

  it.each(['standard', 'compact', 'wide', 'dense', 'comfortable'])('preserves saved %s layouts', id => {
    expect(normalizeTileLayoutPresetId(id)).toBe(id);
  });

  it('does not add a page for an add button when the deck is full', () => {
    const full = measureDeck('comfortable', 368, 496, 6, false);
    expect(full).toMatchObject({ columns: 2, rows: 3, tilesPerPage: 6, pager: false, gridHeight: 496 });
    expect(measureDeck('comfortable', 368, 496, 7, false))
      .toMatchObject({ tilesPerPage: 6, pager: true, sidePager: false, gridHeight: 496 - PAGER_SIZE });
  });

  it.each([520, 448, 265, 212])('retains six portrait positions with %i points available', height => {
    const layout = measureDeck('comfortable', 338, height, 12, false);
    expect(layout).toMatchObject({ columns: 2, rows: 3, tilesPerPage: 6 });
    expect(layout.tileHeight).toBeGreaterThanOrEqual(64);
  });

  it.each([[146, 3, 2], [74, 6, 1]])('moves paging beside the keys in %i points of landscape height', (height, columns, rows) => {
    expect(measureDeck('comfortable', 859, height, 9, true))
      .toMatchObject({ columns, rows, tilesPerPage: 6, sidePager: true, gridWidth: 859 - 2 * PAGER_SIZE });
  });

  it('keeps the existing adaptive dense column count', () => {
    expect(measureDeck('dense', 375, 490, 50, false)).toMatchObject({ columns: 5, density: 'dense' });
    expect(measureDeck('dense', 411, 490, 50, false).columns).toBe(6);
  });

  it.each(TILE_LAYOUT_PRESETS)('fits the measured bounds with $id', ({ id }) => {
    for (const [width, height] of [[0, 0], [321.3, 177], [373, 558], [721, 154], [1024, 740]]) {
      const layout = measureDeck(id, width, height, 98, width > 600);
      expect(layout.tileWidth * layout.columns).toBeCloseTo(layout.gridWidth);
      expect(layout.tileHeight * layout.rows).toBeLessThanOrEqual(layout.gridHeight + 0.001);
      expect(layout.tilesPerPage).toBeGreaterThan(0);
    }
  });
});
