import { readSnow, type SnowReport } from './snowReport.ts';
import type { RunLabel } from '../scene/runLabels.ts';
import { BLUE_LEVEL } from '../ui/resort/view/resortViewTypes.ts';

/** Whether a run or lift can be used now. 'unknown' also covers data that is missing or too old. */
export type RunStatus = 'open' | 'part' | 'soon' | 'closed' | 'unknown';

export interface ConditionItem {
  kind: 'lift' | 'run';
  name: string;
  color?: string;
  status: RunStatus;
  from?: string;
  to?: string;
  /** YYYY-MM-DD, only for the few runs whose resort says when it was groomed. */
  groomedOn?: string;
}

export interface ConditionSource {
  id: string;
  name: string;
  /** The resort's own page, so people can check. */
  url: string;
  /** When the website was read, in ms. */
  at: number | null;
  items: ConditionItem[];
  snow?: SnowReport | null;
}

export interface RunCondition {
  status: RunStatus;
  from?: string;
  to?: string;
  /** Closed because its hours are over, which says nothing about tomorrow. */
  over?: boolean;
  source: Pick<ConditionSource, 'id' | 'name' | 'url' | 'at'>;
}

const API = 'https://func-skimap-team.azurewebsites.net/api/conditions';
/** Older than this, a lift may well have closed since: show it as unknown. */
export const MAX_AGE_MS = 45 * 60 * 1000;
export const REFRESH_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 15_000;

export const hasConditions = (resortId: string | undefined): boolean => resortId === 'paradiski';

const STATUSES: readonly string[] = ['open', 'part', 'soon', 'closed', 'unknown'];

function readSource(raw: unknown, skewMs: number): ConditionSource | null {
  const s = raw as Partial<ConditionSource> | null;
  if (!s || typeof s.id !== 'string' || typeof s.name !== 'string' || !Array.isArray(s.items)) return null;
  if (typeof s.url !== 'string' || !s.url.startsWith('https://')) return null;
  const items = s.items.filter(
    (i) => i && typeof i.name === 'string' && (i.kind === 'lift' || i.kind === 'run') && STATUSES.includes(i.status),
  );
  return {
    id: s.id,
    name: s.name,
    url: s.url,
    at: typeof s.at === 'number' ? s.at + skewMs : null,
    items,
    snow: readSnow(s.snow),
  };
}

export async function fetchConditions(resortId: string, signal?: AbortSignal): Promise<ConditionSource[]> {
  const timeout = new AbortController();
  const stop = () => timeout.abort();
  const timer = setTimeout(stop, TIMEOUT_MS);
  signal?.addEventListener('abort', stop);
  try {
    const res = await fetch(`${API}/${encodeURIComponent(resortId)}`, { signal: timeout.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { now?: unknown; sources?: unknown };
    if (!Array.isArray(body.sources)) throw new Error('unexpected answer');
    // Ages count from the server's clock: the phone's own may be wrong
    const skew = typeof body.now === 'number' ? Date.now() - body.now : 0;
    return body.sources.map((s) => readSource(s, skew)).filter((s): s is ConditionSource => s !== null);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

const SMALL_WORDS = new Set(['le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'tk', 'tke', 'ts']);
const SAME_WORDS: Record<string, string> = {
  saint: 'st',
  i: '1',
  ii: '2',
  iii: '3',
  '1er': 'premier',
  '1ers': 'premier',
  '1ere': 'premier',
  premiers: 'premier',
  premieres: 'premier',
};

/** "L'Arpette II" and "ARPETTE 2" are the same: the map and the websites spell names their own way. */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !SMALL_WORDS.has(word))
    .map((word) => SAME_WORDS[word] ?? (word.length > 3 ? word.replace(/s$/, '') : word))
    .join(' ');
}

/** "Arpette 1" to "Arpette 3", or "Levasset haut" and "bas", are parts of one run on the map. */
const baseKey = (key: string): string => key.replace(/ (\d|haut|bas)$/, '');

/** Names that no rule links: the map's name, then the website's. */
const ALIASES = {
  lift: aliases([
    ['1800', 'Plagne 1800'],
    ['Glaciers 1', 'Glaciers 1 - Retour Roche de Mio', 'Glaciers 1 - Vers Live3000'],
    ['Vanoise Express 1', 'Vanoise Express Montchavin', 'Vanoise Express Peisey'],
    ['Vanoise Express 2', 'Vanoise Express Montchavin', 'Vanoise Express Peisey'],
  ]),
  run: aliases([
    ['Bois Crozelin', 'Bois Croizelin'],
    ['Piste à Steph', 'Piste à Stef'],
    ['Rossa haut', 'Rossa'],
    ['Bas KL', '1ers Virages (Bas KL)'],
  ]),
};

function aliases(rows: string[][]): Record<string, string[]> {
  return Object.fromEntries(rows.map(([mine, ...theirs]) => [nameKey(mine), theirs.map(nameKey)]));
}

const LEVEL_COLOR: Record<string, string> = { 1: 'green', [BLUE_LEVEL]: 'blue', 2: 'red', 3: 'black' };

/** Which website speaks for this place. The Ponturin valley lies between the two ski areas. */
export function sourceIdAt(lat: number, lon: number): string {
  return lat > 45.53 && lon > 6.75 ? 'les-arcs' : 'la-plagne';
}

/** "16:20" in France now. Both websites give their hours in local time. */
export const clockInFrance = (now: number): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);

function combine(items: ConditionItem[], clock: string): Pick<RunCondition, 'status' | 'from' | 'to' | 'over'> {
  const has = (s: RunStatus) => items.some((i) => i.status === s);
  const every = (s: RunStatus) => items.every((i) => i.status === s);
  const status: RunStatus = every('open')
    ? 'open'
    : has('open') || has('part')
      ? 'part'
      : has('soon')
        ? 'soon'
        : has('unknown')
          ? 'unknown'
          : 'closed';
  const [{ from, to }] = items;
  const sameHours = Boolean(from && to) && items.every((i) => i.from === from && i.to === to);
  const over = status === 'closed' && items.every((i) => i.from && i.to && i.from < i.to && i.to <= clock);
  return { status, ...(sameHours ? { from, to } : {}), ...(over ? { over } : {}) };
}

/** The status of every named run and lift on the map, by the id of each of its pieces. */
export function matchConditions(
  labels: ReadonlyArray<Pick<RunLabel, 'ids' | 'kind' | 'name' | 'level'> & { lat: number; lon: number }>,
  sources: readonly ConditionSource[],
  now: number,
): Record<string, RunCondition> {
  const keyed = labels.map((label) => ({
    label,
    kind: label.kind === 'lift' ? ('lift' as const) : ('run' as const),
    key: nameKey(label.name),
    side: sourceIdAt(label.lat, label.lon),
    color: label.kind === 'lift' ? null : (LEVEL_COLOR[label.level] ?? null),
  }));
  const items = sources.flatMap((source) => source.items.map((item) => ({ item, source, key: nameKey(item.name) })));

  const clock = clockInFrance(now);
  const result: Record<string, RunCondition> = {};
  for (const { label, kind, key, side, color } of keyed) {
    const alias = ALIASES[kind][key];
    const own = items.filter((i) => i.item.kind === kind && (alias || i.source.id === side));
    let found = own.filter((i) => (alias ? alias.includes(i.key) : i.key === key));
    if (found.length === 0) found = own.filter((i) => baseKey(i.key) === key);
    if (color && found.some((i) => i.item.color === color)) {
      found = found.filter((i) => i.item.color === color);
    } else if (color && found.length > 0) {
      // Another colour: fine when the map is merely out of date, wrong when it is the run next to it
      const theirs = new Set(found.map((i) => i.item.color));
      if (keyed.some((k) => k.kind === 'run' && k.key === key && k.side === side && k.color && theirs.has(k.color))) found = [];
    }
    const source = found[0]?.source ?? sources.find((s) => s.id === side);
    if (!source) continue;
    const { id, name, url, at } = source;
    const fresh = at !== null && now - at <= MAX_AGE_MS;
    const condition: RunCondition = {
      ...(found.length > 0 && fresh ? combine(found.map((i) => i.item), clock) : { status: 'unknown' as const }),
      source: { id, name, url, at },
    };
    for (const pieceId of label.ids) result[pieceId] = condition;
  }
  return result;
}
