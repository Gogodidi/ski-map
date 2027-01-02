import type { ResortPoi } from '../ui/resort/view/resortViewTypes.ts';

export const MEAL_TYPES = [
  'local', 'french', 'pizza', 'italian', 'burger', 'crepe', 'grill', 'seafood', 'japanese', 'ramen', 'soba', 'sushi',
  'yakiniku', 'izakaya', 'curry', 'chinese', 'korean', 'asian', 'western', 'mexican', 'spanish', 'vegetarian',
  'fast_food', 'food_court', 'bakery', 'dessert', 'cafe', 'bar',
] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export type DiningExtra = 'vegetarian' | 'terrace' | 'reserve' | 'takeaway';

export interface DiningInfo {
  /** Most telling first. Empty when no source says what the place serves. */
  types: MealType[];
  /** In the opening_hours format of OpenStreetMap. */
  hours?: string;
  tel?: string;
  extras: DiningExtra[];
  /** Metres to the nearest downhill piste, only where someone on skis can get to the place. */
  ski?: number;
  source: 'osm' | 'overture' | 'both';
}

/** One entry of dining.json, built by scripts/build_dining.py from OpenStreetMap and Overture Maps. */
interface DiningRow {
  id: string;
  t?: MealType[];
  lat: number;
  lon: number;
  name: string;
  ja?: string;
  en?: string;
  zh?: string;
  ko?: string;
  hours?: string;
  tel?: string;
  web?: string;
  x?: string;
  mixed?: 1;
  ski?: number;
}

const EXTRAS: Record<string, DiningExtra> = { v: 'vegetarian', t: 'terrace', r: 'reserve', a: 'takeaway' };

/** Places to eat and drink. They ship with the app, so they work offline and need no new resort pack. */
export async function loadDining(resortId: string): Promise<ResortPoi[]> {
  try {
    const all = (await import('./dining.json')).default as unknown as Record<string, DiningRow[]>;
    return (all[resortId] ?? []).map((row) => ({
      id: row.id,
      kind: 'dining' as const,
      type: '',
      lat: row.lat,
      lon: row.lon,
      name: { ja: row.ja ?? row.name, en: row.en, zh: row.zh, ko: row.ko },
      website: row.web,
      dining: {
        types: row.t ?? [],
        hours: row.hours,
        tel: row.tel,
        extras: [...(row.x ?? '')].flatMap((letter) => EXTRAS[letter] ?? []),
        ski: row.ski,
        source: row.mixed ? ('both' as const) : row.id.startsWith('ov-') ? ('overture' as const) : ('osm' as const),
      },
    }));
  } catch {
    return [];
  }
}

export const servesMeal = (dining: DiningInfo | undefined, type: MealType | null): boolean =>
  type === null || Boolean(dining?.types.includes(type));

/** A plain bar, bakery or ice cream shop says nothing about serving a meal at noon. */
const NO_LUNCH = new Set<MealType>(['bar', 'izakaya', 'bakery', 'dessert']);
const NOON = 12 * 60;

/**
 * Whether the hours cover lunch from half past twelve to one on some day. Null when there are no
 * hours, or none with both ends, because then nobody knows.
 */
export function opensAtNoon(hours: string | undefined): boolean | null {
  if (hours?.trim() === '24/7') return true;
  const ranges = [...(hours ?? '').matchAll(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/g)].map(([, ...part]) => {
    const [fromH, fromM, toH, toM] = part.map(Number);
    const from = fromH * 60 + fromM;
    const to = toH * 60 + toM;
    return { from, to: to > from ? to : to + 24 * 60 };
  });
  if (ranges.length === 0 || /\d{1,2}:\d{2}\+/.test(hours ?? '')) return null;
  return ranges.some(({ from, to }) => from <= NOON + 30 && to >= NOON + 60);
}

/** Open at noon on every day, all year, as far as the hours say. */
export const alwaysOpensAtNoon = (hours: string | undefined): boolean =>
  opensAtNoon(hours) === true && !/[a-z"]/i.test((hours ?? '').replace(/Mo-Su|PH/g, ''));

/** Somewhere to stop for lunch without taking the skis off for long. */
export const isSkiLunch = (dining: DiningInfo | undefined): boolean =>
  dining?.ski !== undefined &&
  (dining.types.length === 0 || dining.types.some((type) => !NO_LUNCH.has(type))) &&
  opensAtNoon(dining.hours) !== false;

export type DiningScope = 'ski' | 'all';

export const inScope = (dining: DiningInfo | undefined, scope: DiningScope): boolean =>
  scope === 'all' || isSkiLunch(dining);

const DRINKS = new Set<MealType>(['cafe', 'bar']);

/** The meal types found here, most common first, and plain cafés and bars last, for the filter. */
export function mealCounts(places: readonly ResortPoi[]): Array<{ type: MealType; count: number }> {
  const counts = new Map<MealType, number>();
  for (const place of places) {
    for (const type of place.dining?.types ?? []) counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return MEAL_TYPES.flatMap((type) => (counts.has(type) ? [{ type, count: counts.get(type)! }] : [])).sort(
    (a, b) => Number(DRINKS.has(a.type)) - Number(DRINKS.has(b.type)) || b.count - a.count,
  );
}

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Opening hours as lines to read, or null when they hold anything this does not know for certain.
 * A wrong hour is worse than none.
 */
export function openingHoursLines(
  hours: string | undefined,
  words: { closed: string; holidays: string; always: string; daily: string },
  locale: string,
): string[] | null {
  const text = hours?.trim();
  if (!text) return null;
  if (text === '24/7') return [words.always];
  const month = (key: string) =>
    new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(2026, MONTHS.indexOf(key), 1));
  // 5 January 2026 was a Monday
  const day = (key: string) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(new Date(2026, 0, 5 + DAYS.indexOf(key)));
  const lines: string[] = [];
  for (const rule of text.split(/\s*;\s*/).filter(Boolean)) {
    const match =
      /^(?:((?:[A-Z][a-z]{2}(?:-[A-Z][a-z]{2})?)(?:,\s*[A-Z][a-z]{2}(?:-[A-Z][a-z]{2})?)*)(?::\s*|\s+|$))?(?:((?:[A-Z][a-z]|PH)(?:-[A-Z][a-z])?(?:,\s*(?:[A-Z][a-z]|PH)(?:-[A-Z][a-z])?)*)(?:\s+|$))?((?:\d{1,2}:\d{2}-\d{1,2}:\d{2}\+?)(?:,\s*\d{1,2}:\d{2}-\d{1,2}:\d{2}\+?)*|off|closed)?$/.exec(
        rule,
      );
    if (!match) return null;
    const [, months, days, times] = match;
    if (!times) return null;
    const monthKeys = months?.match(/[A-Z][a-z]{2}/g) ?? [];
    const dayKeys = days?.match(/PH|[A-Z][a-z]/g) ?? [];
    if (!monthKeys.every((key) => MONTHS.includes(key))) return null;
    if (!dayKeys.every((key) => key === 'PH' || DAYS.includes(key))) return null;
    const when = [
      months?.replace(/[A-Z][a-z]{2}/g, month).replace(/-/g, '–').replace(/,\s*/g, ', '),
      days === 'Mo-Su'
        ? words.daily
        : days
            ?.replace(/PH|[A-Z][a-z]/g, (key) => (key === 'PH' ? words.holidays : day(key)))
            .replace(/-/g, '–')
            .replace(/,\s*/g, ', '),
    ].filter(Boolean);
    const open = /^(off|closed)$/.test(times) ? words.closed : times.replace(/-/g, '–').replace(/,\s*/g, ', ');
    lines.push([...(when.length ? when : [words.daily]), open].join(' '));
  }
  return lines.length > 0 && lines.length <= 7 ? lines : null;
}
