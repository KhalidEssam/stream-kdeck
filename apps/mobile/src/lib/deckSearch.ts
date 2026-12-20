import type { ContextShortcut, ContextShortcutsMessage, MediaSession, TileConfig } from '../types/schema';

export function isVisibleMediaSession(session: MediaSession) {
  return session.pinned || session.active !== false;
}

type SearchTarget =
  | { kind: 'tile'; tile: TileConfig }
  | { kind: 'media'; session: MediaSession }
  | { kind: 'context'; shortcut: ContextShortcut };

export interface DeckResult {
  key: string;
  label: string;
  source: 'Apps' | 'AI Tools' | 'Media' | 'Shortcuts';
  detail: string;
  target: SearchTarget;
  pinned: boolean;
}

interface SearchEntry {
  result: DeckResult;
  name: string;
  words: string[];
  category: string[];
}

function normalize(value: string) {
  return value.toLowerCase().normalize('NFKD')
    .replace(/[\u0300-\u036f\u064b-\u065f]/g, '')
    .replace(/[\s.,_+:/\\()[\]–—-]+/g, ' ').trim();
}

function entry(result: DeckResult, aliases: string[]): SearchEntry {
  const name = normalize(result.label);
  const words = new Set<string>();
  for (const field of [name, ...aliases.map(normalize)]) {
    if (!field) continue;
    const parts = field.split(' ');
    parts.forEach(part => words.add(part));
    if (parts.length > 1) words.add(parts.join(''));
  }
  return { result, name, words: Array.from(words), category: normalize(result.source).split(' ') };
}

interface DeckContents {
  tiles: TileConfig[] | null;
  labels: Record<string, string | null | undefined>;
  sessions: MediaSession[];
  context: ContextShortcutsMessage | null;
}

export function indexDeck({ tiles, labels, sessions, context }: DeckContents): SearchEntry[] {
  const entries: SearchEntry[] = [];
  for (const tile of tiles ?? []) {
    const { action } = tile;
    const source = tile.kind === 'ai' ? 'AI Tools' : tile.kind === 'shortcut' ? 'Shortcuts' : 'Apps';
    const aliases = [tile.label];
    let detail = 'Run action';
    switch (action.kind) {
      case 'AI_CLIPBOARD': detail = 'Run tool'; break;
      case 'EXEC': detail = 'Open app'; break;
      case 'APP_LAUNCH':
        detail = 'Open app';
        aliases.push(action.appId);
        break;
      case 'KEYSTROKE':
        detail = action.keys.join(' + ');
        aliases.push(detail);
        break;
      case 'WORKFLOW':
        detail = 'Run workflow';
        aliases.push('workflow');
        break;
      case 'URL_OPEN': detail = 'Open link'; break;
      case 'INTEGRATION_ACTION':
        aliases.push(action.actionId.split('.')[0]);
        break;
    }
    entries.push(entry({
      key: 'tile:' + tile.id, label: labels[tile.id] || tile.label, source, detail,
      pinned: !!tile.pinned, target: { kind: 'tile', tile },
    }, aliases));
  }
  for (const session of sessions.filter(isVisibleMediaSession)) {
    const detail = !session.active ? 'Waiting for audio' : session.muted
      ? 'Muted' : Math.round(session.volume * 100) + '% volume';
    entries.push(entry({
      key: 'media:' + session.processName, label: session.label, source: 'Media', detail,
      pinned: session.pinned, target: { kind: 'media', session },
    }, [session.processName.replace(/\.exe$/i, ''), 'volume', 'audio']));
  }
  if (context) {
    for (const shortcut of context.shortcuts) {
      const keys = shortcut.keys.join(' + ');
      entries.push(entry({
        key: 'context:' + context.processName + ':' + shortcut.id, label: shortcut.label,
        source: 'Shortcuts', detail: context.appLabel + ' · ' + keys,
        pinned: false, target: { kind: 'context', shortcut },
      }, [context.appLabel, keys]));
    }
  }
  return entries;
}

// Bounded edit distance against a word prefix. Adjacent swapped letters cost
// one edit. Ignore the untyped suffix so results update while typing.
function typoCost(term: string, word: string): number {
  const n = term.length;
  const budget = n >= 8 ? 2 : 1;
  // Three-letter queries only correct full words, avoiding noisy partial matches.
  if (n < 3 || n > 48 || (n === 3 && word.length !== 3) || word.length < n - budget) return Infinity;
  const width = Math.min(word.length, n + budget);
  const rows = Array.from({ length: 3 }, () => new Array<number>(width + 1));
  for (let j = 0; j <= width; j++) rows[0][j] = j;
  for (let i = 1; i <= n; i++) {
    const row = rows[i % 3];
    const prev = rows[(i + 2) % 3];
    row[0] = i;
    let best = i;
    for (let j = 1; j <= width; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (term[i - 1] === word[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && term[i - 1] === word[j - 2] && term[i - 2] === word[j - 1]) {
        row[j] = Math.min(row[j], rows[(i + 1) % 3][j - 2] + 1);
      }
      best = Math.min(best, row[j]);
    }
    if (best > budget) return Infinity;
  }
  const cost = Math.min(...rows[n % 3].slice(n === 3 ? n : n - budget));
  return cost <= budget ? cost : Infinity;
}

function scoreTerm(term: string, item: SearchEntry) {
  if (item.name.startsWith(term + ' ')) return 1;
  if (item.words.includes(term) || item.name.startsWith(term)) return 2;
  if (item.words.some(word => word.startsWith(term))) return 3;
  if (item.words.some(word => word.includes(term))) return 4;
  if (item.category.includes(term)) return 5;
  let distance = Infinity;
  for (const word of item.words) {
    distance = Math.min(distance, typoCost(term, word));
    if (distance === 1) break;
  }
  return 10 * distance;
}

export function searchDeck(index: SearchEntry[], query: string): DeckResult[] {
  const text = normalize(query);
  const terms = text ? text.split(' ') : [];
  const ranked: { result: DeckResult; score: number }[] = [];
  for (const item of index) {
    let score = 0;
    if (text !== item.name) {
      for (const term of terms) {
        score += scoreTerm(term, item);
        if (!Number.isFinite(score)) break;
      }
    }
    if (Number.isFinite(score)) ranked.push({ result: item.result, score });
  }
  return ranked.sort((a, b) => a.score - b.score || Number(b.result.pinned) - Number(a.result.pinned))
    .map(match => match.result);
}
