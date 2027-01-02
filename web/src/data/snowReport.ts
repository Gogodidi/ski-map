import { getActiveTimeZone } from '../core/timeZone.ts';

/** Snow as the resort's own website gives it. Null means that the website does not say. */
export interface SnowReport {
  url: string;
  /** When the website was read. */
  at: number | null;
  /** The update time that the website shows. The snow can have changed after it. */
  statedAt: number | null;
  /** European danger scale, 1 to 5. */
  avalanche: number | null;
  places: SnowPlace[];
  webcams: Array<{ name: string; url: string }>;
  /** Null when the resort has no page for them that we know of. */
  webcamsUrl: string | null;
}

export interface SnowPlace {
  name: string;
  altitude?: number;
  totalCm: number | null;
  freshCm: number | null;
  /** YYYY-MM-DD */
  lastSnow?: string;
}

const isUrl = (value: unknown): value is string => typeof value === 'string' && value.startsWith('https://');
const numberOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** The times stay as sent: they are shown as clock times, and a wrong clock on the phone must not move them. */
export function readSnow(raw: unknown): SnowReport | null {
  const s = raw as Partial<SnowReport> | null | undefined;
  if (!s || !isUrl(s.url) || !Array.isArray(s.places) || !Array.isArray(s.webcams)) return null;
  const avalanche = numberOrNull(s.avalanche);
  return {
    url: s.url,
    at: numberOrNull(s.at),
    statedAt: numberOrNull(s.statedAt),
    avalanche: avalanche !== null && [1, 2, 3, 4, 5].includes(avalanche) ? avalanche : null,
    places: s.places
      .filter((p) => p && typeof p.name === 'string')
      .map((p) => ({
        name: p.name,
        ...(typeof p.altitude === 'number' ? { altitude: p.altitude } : {}),
        totalCm: numberOrNull(p.totalCm),
        freshCm: numberOrNull(p.freshCm),
        ...(typeof p.lastSnow === 'string' ? { lastSnow: p.lastSnow } : {}),
      })),
    webcams: s.webcams.filter((cam) => cam && typeof cam.name === 'string' && isUrl(cam.url)),
    webcamsUrl: isUrl(s.webcamsUrl) ? s.webcamsUrl : null,
  };
}

/** The day at the resort, as YYYY-MM-DD. */
export const resortDay = (ms: number): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: getActiveTimeZone() }).format(ms);

/** Snow and avalanche risk change every day: yesterday's must not pass for today's. */
export const isFromToday = (report: SnowReport, now: number): boolean => {
  // A copy read long ago is old, and so is a page that nobody has updated today
  const times = [report.at, report.statedAt ?? report.at];
  return times.every((time) => time !== null && resortDay(time) === resortDay(now));
};

/** Grooming lasts a night, so only today's and yesterday's count. */
export const isFreshlyGroomed = (day: string | undefined, now: number): boolean =>
  day === resortDay(now) || day === resortDay(now - 24 * 3600_000);

/** "1/2 03:05" at the resort. */
export function resortTime(ms: number): string {
  const [, month, day] = resortDay(ms).split('-').map(Number);
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: getActiveTimeZone(), hour: '2-digit', minute: '2-digit' }).format(ms);
  return `${month}/${day} ${clock}`;
}
