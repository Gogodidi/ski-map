import { readStops, type RouteStop } from './dayRoute.ts';

/** What the app asks the map to show: where someone skied, and what they filled in themselves. */
export interface SkiedView {
  title: string;
  /** The day the added runs belong to. Without it nothing can be added, as for a whole trip. */
  date: string | null;
  /** Recorded positions, one list of `[lat, lon]` for each unbroken stretch. */
  tracks: Array<Array<[number, number]>>;
  added: RouteStop[];
}

/** Sent back to the app after each change. Kept apart from what the phone recorded. */
export interface SkiedAdded {
  date: string;
  stops: RouteStop[];
  runs: number;
  lifts: number;
  /** Of the runs alone, as in the recorded numbers. */
  distanceM: number;
  dropM: number;
}

/** Further apart than this, the phone lost its position in between: that part stays open. */
const BREAK_M = 250;

const isPoint = (p: unknown): p is [number, number] =>
  Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
  Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;

const metresBetween = (a: [number, number], b: [number, number]): number =>
  Math.hypot(
    (b[0] - a[0]) * 110950,
    (b[1] - a[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180),
  );

export function splitAtGaps(track: unknown): Array<Array<[number, number]>> {
  if (!Array.isArray(track)) return [];
  const out: Array<Array<[number, number]>> = [];
  let line: Array<[number, number]> = [];
  for (const raw of track) {
    if (!isPoint(raw)) continue;
    const point: [number, number] = [raw[0], raw[1]];
    const last = line[line.length - 1];
    if (last && metresBetween(last, point) > BREAK_M) {
      out.push(line);
      line = [];
    }
    line.push(point);
  }
  out.push(line);
  return out.filter((part) => part.length > 1);
}

export function parseSkied(json: string): SkiedView | null {
  let raw: Partial<Record<keyof SkiedView, unknown>> | null;
  try {
    raw = JSON.parse(json) as typeof raw;
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  return {
    title: typeof raw.title === 'string' ? raw.title : '',
    date: typeof raw.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(raw.date) ? raw.date : null,
    tracks: Array.isArray(raw.tracks) ? raw.tracks.flatMap(splitAtGaps) : [],
    added: readStops(raw.added),
  };
}

export function sumAdded(
  date: string,
  stops: RouteStop[],
  ride: (stop: RouteStop) => { distanceM: number; dropM: number },
): SkiedAdded {
  const runs = stops.filter((stop) => stop.kind === 'piste');
  const rides = runs.map(ride);
  return {
    date,
    stops,
    runs: runs.length,
    lifts: stops.length - runs.length,
    distanceM: Math.round(rides.reduce((sum, r) => sum + r.distanceM, 0)),
    dropM: Math.round(rides.reduce((sum, r) => sum + r.dropM, 0)),
  };
}
