import { indexDeck, searchDeck } from './deckSearch';
import type { MediaSession, TileConfig } from '../types/schema';

function app(id: string, label: string, pinned = false): TileConfig {
  return { id, label, pinned, iconId: id, kind: 'app', action: { kind: 'APP_LAUNCH', appId: id } };
}

function media(label: string, active: boolean, pinned = false): MediaSession {
  return { label, processName: label + '.exe', active, pinned, volume: 0, muted: true };
}

const tiles: TileConfig[] = [
  { id: 'summary', kind: 'ai', iconId: 'ai', label: 'Summarize Spotify playlist',
    action: { kind: 'AI_CLIPBOARD', prompt: 'private instructions', outputMode: 'viewer' } },
  app('spotify', 'Spotify'),
  app('vscode', 'VS Code'),
  app('obs', 'OBS Studio'),
  app('cafe', 'Café Notes'),
  { id: 'save', kind: 'shortcut', label: 'Quick save', iconId: 'keyboard',
    action: { kind: 'KEYSTROKE', keys: ['Ctrl', 'S'] } },
  { id: 'stream', kind: 'integration', label: 'Broadcast', iconId: 'obs',
    action: { kind: 'INTEGRATION_ACTION', actionId: 'obs.stream.toggle', toolId: 'tool', pluginId: 'plugin', params: {} } },
  app('notes', 'مُلاحظات'),
];
const index = indexDeck({
  tiles, labels: { stream: 'Stop Stream' },
  sessions: [media('Spotify', true), media('Discord', false, true), media('Inactive', false)],
  context: { type: 'CONTEXT_SHORTCUTS', appLabel: 'VS Code', processName: 'Code.exe', iconId: 'code',
    shortcuts: [{ id: 'save', label: 'Save all', keys: ['Ctrl', 'Shift', 'S'], description: '' }] },
});
const keys = (query: string) => searchDeck(index, query).map(r => r.key);

describe('global deck search', () => {
  it.each(['spotify', '  SPOTify  ', 'spotfy', 'spotiffy', 'spodify', 'spotfiy', 'spotfi'])(
    'finds every source for %s, preserving separate actions with the same name', query => {
      expect(keys(query).sort()).toEqual(['media:Spotify.exe', 'tile:spotify', 'tile:summary']);
    },
  );

  it('ranks full labels over partial matches and prefers pins only on a tie', () => {
    const items = indexDeck({ tiles: [
      app('desk', 'Desktop notes', true), app('note', 'Note', true), app('a', 'Notes'), app('b', 'Notes', true),
    ], labels: {}, sessions: [], context: null });
    expect(searchDeck(items, 'notes').map(r => r.key)).toEqual(['tile:b', 'tile:a', 'tile:desk', 'tile:note']);
  });

  it('handles partial terms, joined names, reversed order and accent marks', () => {
    expect(keys('otify')).toHaveLength(3);
    expect(keys('playlist sumarize')).toEqual(['tile:summary']);
    expect(keys('sumarise')).toEqual(['tile:summary']);
    expect(keys('vscode')).toEqual(['tile:vscode', 'context:Code.exe:save']);
    expect(keys('cafe-notes')).toEqual(['tile:cafe']);
    expect(keys('ملاحظات')).toEqual(['tile:notes']);
  });

  it('includes live labels and original names without duplicating a tile', () => {
    expect(keys('obs')).toEqual(['tile:obs', 'tile:stream']);
    expect(keys('stop stram')).toEqual(['tile:stream']);
    expect(searchDeck(index, 'broadcast')[0].label).toBe('Stop Stream');
  });

  it('finds both types of shortcuts and their key combinations', () => {
    expect(keys('save')).toEqual(['context:Code.exe:save', 'tile:save']);
    expect(keys('ctrl+shift+s')).toEqual(['context:Code.exe:save']);
  });

  it('includes silent sources and offline pins and excludes invisible sessions', () => {
    expect(keys('media')).toEqual(['media:Discord.exe', 'media:Spotify.exe']);
    expect(keys('media spotfy')).toEqual(['media:Spotify.exe']);
    expect(keys('inactive')).toEqual([]);
  });

  it('returns the whole deck on clear, handles loading and skips unrelated input', () => {
    expect(keys('  ')).toHaveLength(11);
    expect(searchDeck(indexDeck({ tiles: null, labels: {}, sessions: [], context: null }), 'abc')).toEqual([]);
    expect(keys('private instructions')).toEqual([]);
    expect(keys('zq')).toEqual([]);
    expect(keys('z'.repeat(120))).toEqual([]);
  });
});
