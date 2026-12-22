import { restoreNavigation } from './mainNavigation';

describe('licensed startup', () => {
  it('opens Home for a new user and keeps the Deck for an existing installation', () => {
    expect(restoreNavigation(null, null, false)).toEqual({ startup: 'last', destination: 'home' });
    expect(restoreNavigation(null, null, true)).toEqual({ startup: 'last', destination: 'deck' });
  });

  it('keeps the last destination from Phase 1, including after the saved PC changes', () => {
    expect(restoreNavigation(null, 'home', true).destination).toBe('home');
    expect(restoreNavigation(null, 'deck', false).destination).toBe('deck');
  });

  it('honors a fixed preference over the last destination', () => {
    expect(restoreNavigation('home', 'deck', true).destination).toBe('home');
    expect(restoreNavigation('deck', 'home', false).destination).toBe('deck');
    expect(restoreNavigation('last', 'home', true).destination).toBe('home');
  });

  it('never restores Live, an overlay or an unknown screen', () => {
    for (const saved of ['live', 'mouse', 'media', '', 'unknown']) {
      expect(restoreNavigation(saved, saved, false)).toEqual({ startup: 'last', destination: 'home' });
      expect(restoreNavigation('last', saved, true).destination).toBe('deck');
    }
  });
});
