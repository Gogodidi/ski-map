/**
 * Time zone of the resort being viewed. Everything that shows or computes a wall-clock time
 * (weather, sunlight, last lift, itinerary) goes through here, so a resort outside Japan
 * gets its own local time instead of JST.
 */
export const DEFAULT_TIME_ZONE = 'Asia/Tokyo';

const COUNTRY_TIME_ZONES: Record<string, string> = {
  JP: 'Asia/Tokyo',
  FR: 'Europe/Paris',
};

let activeTimeZone = DEFAULT_TIME_ZONE;

export function timeZoneForCountry(country: string | null | undefined): string {
  return (country && COUNTRY_TIME_ZONES[country]) || DEFAULT_TIME_ZONE;
}

export function setActiveTimeZone(timeZone: string): void {
  activeTimeZone = timeZone;
}

export function getActiveTimeZone(): string {
  return activeTimeZone;
}

/** Offset from UTC in ms at the given instant, daylight saving included. */
export function getTimeZoneOffsetMs(atMs: number, timeZone: string = activeTimeZone): number {
  if (timeZone === DEFAULT_TIME_ZONE) return 9 * 3_600_000;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(atMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - Math.floor(atMs / 1000) * 1000;
}

/** Offset in hours at local noon of a YYYY-MM-DD date. */
export function getTimeZoneOffsetHours(dateStr: string, timeZone: string = activeTimeZone): number {
  const noonUtc = Date.parse(`${dateStr}T12:00:00Z`);
  return getTimeZoneOffsetMs(Number.isFinite(noonUtc) ? noonUtc : Date.now(), timeZone) / 3_600_000;
}

/** Converts a wall-clock time expressed as if it were UTC into the real instant. */
export function zonedWallTimeToMs(wallAsUtcMs: number, timeZone: string = activeTimeZone): number {
  const guess = wallAsUtcMs - getTimeZoneOffsetMs(wallAsUtcMs, timeZone);
  return wallAsUtcMs - getTimeZoneOffsetMs(guess, timeZone);
}
