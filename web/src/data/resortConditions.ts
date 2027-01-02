import { DEFAULT_TIME_ZONE } from '../core/timeZone.ts';
import { sourceIdAt } from './officialStatus.ts';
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
  /** When the first of its parts shuts today, in minutes after midnight there. Stays when the status is too old. */
  closesAt?: number;
  source: Pick<ConditionSource, 'id' | 'name' | 'url' | 'at'>;
}

const API = 'https://func-skimap-team.azurewebsites.net/api/conditions';
/** Older than this, a lift may well have closed since: show it as unknown. */
export const MAX_AGE_MS = 45 * 60 * 1000;
export const REFRESH_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 15_000;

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

const KANJI_NUMBERS = '一二三四五六七八九';
/** Words that one side writes and the other leaves out. A name that is nothing but such a word keeps it. */
const JAPANESE_EXTRAS = /リフト|コース|ゲレンデ|第|\((?:[ab]線|\d+人乗リ|非圧雪)\)|[ab]線$|[\s・･,.&「」()（）\-‐–—ー〜~_]/g;

/** "第１ペアリフトA線", "第一ペアリフト" and "第1ペア" are the same. */
function japaneseKey(name: string): string {
  const text = name
    .normalize('NFKC')
    .toLowerCase()
    // The map writes some lifts with their number in front: 5 温泉第１ペア
    .replace(/^\d+ (?=\D)/, '')
    // Hiragana and katakana are the same sounds: からまつ, カラマツ
    .replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/第([一二三四五六七八九])/g, (_, c: string) => `第${KANJI_NUMBERS.indexOf(c) + 1}`)
    .replace(/i{2,3}$/, (c) => String(c.length))
    .replace(/クワット|クアッド/g, 'クワッド')
    .replace(/日陰/g, '日影')
    .replace(/[ヶケ]/g, 'ヶ')
    .replace(/[ノ之]/g, 'ノ');
  return text.replace(JAPANESE_EXTRAS, '') || text;
}

/** "L'Arpette II" and "ARPETTE 2" are the same: the map and the websites spell names their own way. */
export function nameKey(name: string): string {
  if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(name)) return japaneseKey(name);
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
const baseKey = (key: string): string => key.replace(/ (\d|haut|bas)$|[上中下]部$/, '');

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

/** "16:20" at the resort now. The websites give their hours in local time. */
export const clockAt = (now: number, timeZone: string): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);

export const minutesOf = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

/** Nothing when one of the parts has no hours: that part may shut first. */
function closesAt(items: ConditionItem[]): number | undefined {
  const times = items.map(({ from, to }) => {
    if (!from || !to || !/^\d\d:\d\d$/.test(to)) return NaN;
    // Some village lifts run past midnight
    return minutesOf(to) + (to < from ? 1440 : 0);
  });
  const first = Math.min(...times);
  return Number.isFinite(first) ? first : undefined;
}

const dayAt = (at: number, timeZone: string): string => new Intl.DateTimeFormat('sv-SE', { timeZone }).format(at);

/** Past its last ride today. */
const isOver = ({ from, to }: ConditionItem, clock: string): boolean => Boolean(from && to && from < to && to <= clock);

/** The websites can leave "opens later" standing after the day has ended (Cachette at Les Arcs did, past 16:30). */
export const statusAt = (item: ConditionItem, clock: string): RunStatus =>
  item.status === 'soon' && isOver(item, clock) ? 'closed' : item.status;

/** The clock that this map's websites go by. */
export const conditionsTimeZone = (resortId: string): string =>
  resortId === 'paradiski' ? 'Europe/Paris' : DEFAULT_TIME_ZONE;

function combine(items: ConditionItem[], clock: string): Pick<RunCondition, 'status' | 'from' | 'to' | 'over'> {
  const states = items.map((i) => statusAt(i, clock));
  const has = (s: RunStatus) => states.includes(s);
  const every = (s: RunStatus) => states.every((state) => state === s);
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
  const over = status === 'closed' && items.every((i) => isOver(i, clock));
  return { status, ...(sameHours ? { from, to } : {}), ...(over ? { over } : {}) };
}

/** The status of every named run and lift on the map, by the id of each of its pieces. */
export function matchConditions(
  labels: ReadonlyArray<Pick<RunLabel, 'ids' | 'kind' | 'name' | 'level'> & { lat: number; lon: number }>,
  sources: readonly ConditionSource[],
  now: number,
  resortId = 'paradiski',
): Record<string, RunCondition> {
  // Two websites that reuse names share this map; in Japan the map's own resort goes before its neighbours
  const french = resortId === 'paradiski';
  const keyed = labels.map((label) => ({
    label,
    kind: label.kind === 'lift' ? ('lift' as const) : ('run' as const),
    key: nameKey(label.name),
    side: french ? sourceIdAt(label.lat, label.lon) : sources[0]?.id,
    color: label.kind === 'lift' ? null : (LEVEL_COLOR[label.level] ?? null),
  }));
  const items = sources.flatMap((source) => source.items.map((item) => ({ item, source, key: nameKey(item.name) })));

  const timeZone = conditionsTimeZone(resortId);
  const clock = clockAt(now, timeZone);
  const result: Record<string, RunCondition> = {};
  for (const { label, kind, key, side, color } of keyed) {
    const alias = french ? ALIASES[kind][key] : undefined;
    const own = items.filter((i) => i.item.kind === kind && (alias || !french || i.source.id === side));
    let found = own.filter((i) => (alias ? alias.includes(i.key) : i.key === key));
    if (found.length === 0) found = own.filter((i) => baseKey(i.key) === key);
    if (color && found.some((i) => i.item.color === color)) {
      found = found.filter((i) => i.item.color === color);
    } else if (color && found.length > 0) {
      // Another colour: fine when the map is merely out of date, wrong when it is the run next to it
      const theirs = new Set(found.map((i) => i.item.color));
      if (keyed.some((k) => k.kind === 'run' && k.key === key && k.side === side && k.color && theirs.has(k.color))) found = [];
    }
    if (!french) found = found.filter((i) => i.source === found[0].source);
    const source = found[0]?.source ?? sources.find((s) => s.id === side);
    if (!source) continue;
    const { id, name, url, at } = source;
    const fresh = at !== null && now - at <= MAX_AGE_MS;
    // The hours are for the day, so they outlast the status
    const closes =
      found.length > 0 && at !== null && dayAt(at, timeZone) === dayAt(now, timeZone) ? closesAt(found.map((i) => i.item)) : undefined;
    const condition: RunCondition = {
      ...(closes === undefined ? {} : { closesAt: closes }),
      ...(found.length > 0 && fresh ? combine(found.map((i) => i.item), clock) : { status: 'unknown' as const }),
      source: { id, name, url, at },
    };
    for (const pieceId of label.ids) result[pieceId] = condition;
  }
  return result;
}
