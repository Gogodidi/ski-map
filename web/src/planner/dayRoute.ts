import type { RouteChain } from '../scene/routeChain.ts';
import type { RouteStep } from '../ui/resort/view/resortViewTypes.ts';

/** One chosen lift, run or place to eat. A run keeps all its pieces, so it survives small changes to the map. */
export interface RouteStop {
  kind: 'piste' | 'lift' | 'place';
  name: string;
  level: number;
  ids: string[];
  /** The piece that was tapped: where on the run the rider wants to be. */
  at?: string;
  /** Where a place is. Its id is the only one in `ids`. */
  place?: { lat: number; lon: number };
}

/** Where a day begins or ends, such as the place someone stays. */
export interface RoutePlace {
  id?: string;
  name: string;
  lat: number;
  lon: number;
}

export interface DayRoute {
  id: string;
  name: string;
  resortId: string;
  stops: RouteStop[];
  start: RoutePlace | null;
  end: RoutePlace | null;
  createdAt: number;
  updatedAt: number;
}

/** The route being skied now. Changes here leave the saved route as it was. */
export interface LiveRoute {
  routeId: string | null;
  title: string;
  resortId: string;
  stops: RouteStop[];
  start: RoutePlace | null;
  end: RoutePlace | null;
  /** Index of the stop the rider is on or heading to. */
  at: number;
  /** Where the route was last joined from the rider's own position. */
  from: { lat: number; lon: number; at: number } | null;
  startedAt: number;
  /** After this moment the day is over, and the apps stop offering the route. */
  until: number;
  /** Shown by the apps outside the map. */
  now: string;
  next: string;
}

export interface DayRouteStore {
  v: 1;
  savedAt: number;
  routes: DayRoute[];
  live: LiveRoute | null;
}

const STORE_KEY = 'skiresort:day-routes';
const LIVE_HOURS = 14;
export const MAX_STOPS = 60;

const EMPTY: DayRouteStore = { v: 1, savedAt: 0, routes: [], live: null };

const isText = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function readStop(raw: unknown): RouteStop | null {
  const s = raw as Partial<RouteStop> | null;
  if (!s || !Array.isArray(s.ids)) return null;
  const ids = s.ids.filter(isText);
  if (ids.length === 0) return null;
  if (s.kind === 'place') {
    const place = readPlace(s.place);
    return place && placeStop({ id: ids[0], name: isText(s.name) ? s.name : '', lat: place.lat, lon: place.lon });
  }
  if (s.kind !== 'piste' && s.kind !== 'lift') return null;
  return {
    kind: s.kind,
    name: isText(s.name) ? s.name : '',
    level: isNumber(s.level) ? s.level : 0,
    ids,
    ...(isText(s.at) ? { at: s.at } : {}),
  };
}

export const readStops = (raw: unknown): RouteStop[] =>
  Array.isArray(raw)
    ? raw.map(readStop).filter((stop): stop is RouteStop => stop !== null).slice(0, MAX_STOPS)
    : [];

function readPlace(raw: unknown): RoutePlace | null {
  const p = raw as Partial<RoutePlace> | null | undefined;
  if (!p || !isNumber(p.lat) || !isNumber(p.lon)) return null;
  return {
    ...(isText(p.id) ? { id: p.id } : {}),
    name: isText(p.name) ? p.name : '',
    lat: p.lat,
    lon: p.lon,
  };
}

function readRoute(raw: unknown): DayRoute | null {
  const r = raw as Partial<DayRoute> | null | undefined;
  const stops = readStops(r?.stops);
  if (!r || !isText(r.id) || !isText(r.resortId) || stops.length === 0) return null;
  return {
    id: r.id,
    name: isText(r.name) ? r.name : '',
    resortId: r.resortId,
    stops,
    start: readPlace(r.start),
    end: readPlace(r.end),
    createdAt: isNumber(r.createdAt) ? r.createdAt : 0,
    updatedAt: isNumber(r.updatedAt) ? r.updatedAt : 0,
  };
}

/** One route, as sent by the app or by a friend. */
export function parseRoute(json: string): DayRoute | null {
  try {
    return readRoute(JSON.parse(json));
  } catch {
    return null;
  }
}

/** Reads stored text. Anything broken is left out instead of taking the rest with it. */
export function parseStore(json: string | null | undefined): DayRouteStore | null {
  if (!json) return null;
  let raw: Partial<DayRouteStore> | null;
  try {
    raw = JSON.parse(json) as Partial<DayRouteStore> | null;
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
  const routes = (Array.isArray(raw.routes) ? raw.routes : [])
    .map(readRoute)
    .filter((route): route is DayRoute => route !== null);
  const l = raw.live;
  const liveStops = readStops(l?.stops);
  const from = l?.from;
  const live: LiveRoute | null =
    l && isText(l.resortId) && liveStops.length > 0 && isNumber(l.until)
      ? {
          routeId: isText(l.routeId) ? l.routeId : null,
          title: isText(l.title) ? l.title : '',
          resortId: l.resortId,
          stops: liveStops,
          start: readPlace(l.start),
          end: readPlace(l.end),
          at: Math.max(0, Math.min(liveStops.length - 1, isNumber(l.at) ? Math.floor(l.at) : 0)),
          from:
            from && isNumber(from.lat) && isNumber(from.lon) && isNumber(from.at)
              ? { lat: from.lat, lon: from.lon, at: from.at }
              : null,
          startedAt: isNumber(l.startedAt) ? l.startedAt : 0,
          until: l.until,
          now: isText(l.now) ? l.now : '',
          next: isText(l.next) ? l.next : '',
        }
      : null;
  return { v: 1, savedAt: isNumber(raw.savedAt) ? raw.savedAt : 0, routes, live };
}

let current: DayRouteStore | null = null;
const listeners = new Set<() => void>();

export function readDayRoutes(): DayRouteStore {
  if (!current) {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(STORE_KEY);
    } catch {
      // Without storage the routes last until the page closes, unless the app keeps them
    }
    current = parseStore(stored) ?? EMPTY;
  }
  return current;
}

export function subscribeDayRoutes(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function keep(next: DayRouteStore): string {
  current = next;
  const json = JSON.stringify(next);
  try {
    window.localStorage.setItem(STORE_KEY, json);
  } catch {
    // Same as above
  }
  for (const fn of listeners) fn();
  return json;
}

export function updateDayRoutes(change: (store: DayRouteStore) => Partial<DayRouteStore>): void {
  const before = readDayRoutes();
  const json = keep({
    ...before,
    ...change(before),
    v: 1,
    savedAt: Math.max(Date.now(), before.savedAt + 1),
  });
  try {
    window.AndroidHost?.onDayRoutesChanged?.(json);
  } catch {
    // The app side of the bridge can be gone while the page is closing
  }
}

/**
 * Takes over the copy the app kept, if it is the newer one. Browsers inside apps can lose their
 * storage, and a route planned at home has to be there on the mountain.
 */
export function adoptDayRoutes(json: string): void {
  const theirs = parseStore(json);
  if (theirs && theirs.savedAt > readDayRoutes().savedAt) keep(theirs);
}

export interface RouteDraft {
  /** The saved route being changed, or null for a new one. */
  routeId: string | null;
  name: string;
  stops: RouteStop[];
  start: RoutePlace | null;
  end: RoutePlace | null;
  /** Where the next stop goes. */
  cursor: number;
}

const DRAFT_KEY = 'skiresort:day-route-draft';

/** The route someone was putting together when they left the map. */
export function readDraft(resortId: string): RouteDraft | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? 'null') as
      | (Partial<RouteDraft> & { resortId?: string })
      | null;
    const stops = readStops(raw?.stops);
    if (!raw || raw.resortId !== resortId || stops.length === 0) return null;
    return {
      routeId: isText(raw.routeId) ? raw.routeId : null,
      name: isText(raw.name) ? raw.name : '',
      stops,
      start: readPlace(raw.start),
      end: readPlace(raw.end),
      cursor: stops.length,
    };
  } catch {
    return null;
  }
}

export function keepDraft(resortId: string, draft: RouteDraft | null): void {
  try {
    if (draft && draft.stops.length > 0) {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, resortId }));
    } else {
      window.localStorage.removeItem(DRAFT_KEY);
    }
  } catch {
    // Without storage the draft lasts until the map closes
  }
}

/** For tests. */
export function forgetDayRoutes(): void {
  current = null;
}

export function liveUntil(startedAt: number): number {
  return startedAt + LIVE_HOURS * 3600_000;
}

export function activeLive(store: DayRouteStore, now: number): LiveRoute | null {
  return store.live && store.live.until > now ? store.live : null;
}

export function newRouteId(): string {
  return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** What a stop needs to know about the map it is matched against. */
export interface StopCatalog {
  /** The pieces of the run or lift that this piece belongs to. */
  groupOf: ReadonlyMap<string, readonly string[]>;
  info: (id: string) => { kind: 'piste' | 'lift'; name: string; level: number; length: number } | undefined;
}

export function stopFromId(id: string, catalog: StopCatalog): RouteStop | null {
  const ids = catalog.groupOf.get(id);
  const info = catalog.info(id);
  if (!ids || !info) return null;
  return {
    kind: info.kind,
    name: info.name,
    // Some runs are red at the top and black further down: show what the rider has to be up to
    level: Math.max(...ids.map((piece) => catalog.info(piece)?.level ?? 0)),
    ids: [...ids],
    ...(info.kind === 'piste' && ids.length > 1 ? { at: id } : {}),
  };
}

export const placeStop = ({ id, name, lat, lon }: RoutePlace & { id: string }): RouteStop => ({
  kind: 'place',
  name,
  level: 0,
  ids: [id],
  place: { lat, lon },
});

/** A few pieces are enough to find a run again, and keep a route small enough to send. */
export function slimStop(stop: RouteStop): RouteStop {
  return stop.ids.length > 4
    ? { ...stop, ids: [0, 1, 2, 3].map((i) => stop.ids[Math.floor((i * (stop.ids.length - 1)) / 3)]) }
    : stop;
}

const plainName = (name: string) => name.normalize('NFKC').toLowerCase().trim();

/**
 * Finds a saved stop on today's map. Map updates can rename the pieces of a run, so when none of
 * them is left, the longest run or lift with the same name takes its place.
 */
export function matchStop(stop: RouteStop, catalog: StopCatalog): RouteStop | null {
  if (stop.kind === 'place') return stop;
  const known = (stop.at && catalog.groupOf.has(stop.at) ? stop.at : null) ??
    stop.ids.find((id) => catalog.groupOf.has(id));
  if (known) {
    const found = stopFromId(known, catalog)!;
    return { ...found, at: stop.at && found.ids.includes(stop.at) ? stop.at : undefined };
  }
  const name = plainName(stop.name);
  if (!name) return null;
  let best: { id: string; length: number } | null = null;
  const seen = new Set<readonly string[]>();
  for (const [id, group] of catalog.groupOf) {
    if (seen.has(group)) continue;
    seen.add(group);
    const info = catalog.info(id);
    if (!info || info.kind !== stop.kind || plainName(info.name) !== name) continue;
    const length = group.reduce((sum, piece) => sum + (catalog.info(piece)?.length ?? 0), 0);
    if (!best || length > best.length) best = { id, length };
  }
  const found = best && stopFromId(best.id, catalog);
  return found ? { ...found, at: undefined } : null;
}

export const sameStop = (a: RouteStop | undefined, b: RouteStop | undefined): boolean =>
  Boolean(a && b && a.kind === b.kind && a.ids.some((id) => b.ids.includes(id)));

/** A tap adds the run after `cursor`; tapping the one just added takes it away again. */
export function tapStop(
  stops: readonly RouteStop[],
  cursor: number,
  stop: RouteStop,
): { stops: RouteStop[]; cursor: number; added: boolean } {
  if (sameStop(stops[cursor - 1], stop)) {
    return {
      stops: [...stops.slice(0, cursor - 1), ...stops.slice(cursor)],
      cursor: cursor - 1,
      added: false,
    };
  }
  return {
    stops: [...stops.slice(0, cursor), stop, ...stops.slice(cursor)],
    cursor: cursor + 1,
    added: true,
  };
}

// ---------- Following the rider ----------

export interface Fix {
  lat: number;
  lon: number;
  accuracy?: number;
}

export interface LegLine {
  /** Metres east and north of the route's first point. */
  pts: Array<[number, number]>;
  /** Metres from the start of the leg to each point. */
  cum: number[];
  total: number;
  /** Where each step of the leg begins, in metres. */
  stepAt: number[];
  steps: RouteStep[];
}

export interface RouteLines {
  origin: { lat: number; lon: number };
  legs: LegLine[];
}

export interface Progress {
  leg: number;
  /** Metres into the leg. */
  along: number;
  /** Metres from the route, once the rider has clearly left it. */
  off: number | null;
  strays: number;
  jump: { leg: number; count: number } | null;
  /** The last stop has been ridden to its end. */
  finished: boolean;
}

export const startProgress = (leg: number): Progress => ({
  leg,
  along: 0,
  off: null,
  strays: 0,
  jump: null,
  finished: false,
});

export function buildRouteLines(
  chain: RouteChain,
  stepPaths: (steps: RouteStep[]) => Array<Array<[number, number]>>,
): RouteLines {
  const perLeg = chain.legs.map((leg) => [...leg.connect, ...leg.ride]);
  const paths = stepPaths(perLeg.flat());
  const first = paths.find((path) => path.length > 0)?.[0] ?? [0, 0];
  const origin = { lat: first[0], lon: first[1] };
  let index = 0;
  const legs = perLeg.map((steps): LegLine => {
    const line: LegLine = { pts: [], cum: [], total: 0, stepAt: [], steps };
    for (const _ of steps) {
      line.stepAt.push(line.total);
      for (const [lat, lon] of paths[index] ?? []) {
        const p = toMetres(origin, { lat, lon });
        const last = line.pts.at(-1);
        if (last) line.total += Math.hypot(p[0] - last[0], p[1] - last[1]);
        line.pts.push(p);
        line.cum.push(line.total);
      }
      index += 1;
    }
    return line;
  });
  return { origin, legs };
}

function toMetres(origin: { lat: number; lon: number }, p: { lat: number; lon: number }): [number, number] {
  return [
    (p.lon - origin.lon) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
    (p.lat - origin.lat) * 110950,
  ];
}

function nearest(
  line: LegLine,
  [x, y]: [number, number],
  from = -Infinity,
  to = Infinity,
): { distance: number; along: number } | null {
  let best: { distance: number; along: number } | null = null;
  for (let i = 1; i < line.pts.length; i += 1) {
    if (line.cum[i] < from || line.cum[i - 1] > to) continue;
    const [ax, ay] = line.pts[i - 1];
    const dx = line.pts[i][0] - ax;
    const dy = line.pts[i][1] - ay;
    const length = Math.hypot(dx, dy);
    const t = length > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length ** 2)) : 0;
    const distance = Math.hypot(ax + dx * t - x, ay + dy * t - y);
    if (!best || distance < best.distance) {
      best = { distance, along: line.cum[i - 1] + length * t };
    }
  }
  return best;
}

const ON_LINE_M = 45;
const DONE_M = 60;
const OFF_M = 150;
/** How far ahead on the leg the rider can be between two fixes before we look at all of it. */
const WINDOW_M = 600;
const POOR_FIX_M = 80;

/** Moves the rider along the route with each new position. */
export function trackProgress(lines: RouteLines, prev: Progress, fix: Fix): Progress {
  const leg = lines.legs[prev.leg];
  if (!leg || prev.finished || (fix.accuracy ?? 0) > POOR_FIX_M) return prev;
  const here = toMetres(lines.origin, fix);
  const last = lines.legs.length - 1;

  // A lap starts and ends at the same place, so first look near where the rider was
  let spot = nearest(leg, here, prev.along - 150, prev.along + WINDOW_M);
  if (!spot || spot.distance > ON_LINE_M) {
    const wider = nearest(leg, here, prev.along - 150);
    if (wider && (!spot || wider.distance < spot.distance)) spot = wider;
  }
  const away = spot?.distance ?? Infinity;

  const moveTo = (index: number): Progress => {
    if (index > last) return { ...prev, along: leg.total, off: null, strays: 0, jump: null, finished: true };
    const there = nearest(lines.legs[index], here, -Infinity, WINDOW_M);
    return {
      ...startProgress(index),
      along: there && there.distance <= OFF_M ? there.along : 0,
    };
  };

  if (leg.total === 0) return prev.leg < last ? moveTo(prev.leg + 1) : prev;
  if (spot && away <= ON_LINE_M * 1.5 && spot.along >= leg.total - DONE_M) return moveTo(prev.leg + 1);

  const ahead = prev.leg < last ? nearest(lines.legs[prev.leg + 1], here) : null;
  if (ahead && ahead.distance <= 35 && away > ahead.distance + ON_LINE_M) return moveTo(prev.leg + 1);

  // Skipped ahead: believe it after a few fixes, as runs cross each other
  let jump: Progress['jump'] = null;
  if (away > 80) {
    for (let i = prev.leg + 2; i <= last; i += 1) {
      const far = nearest(lines.legs[i], here);
      if (!far || far.distance > 35) continue;
      jump = { leg: i, count: prev.jump?.leg === i ? prev.jump.count + 1 : 1 };
      if (jump.count >= 3) return moveTo(i);
      break;
    }
  }

  const gone = Math.min(away, ahead?.distance ?? Infinity);
  const strays = gone > OFF_M ? prev.strays + 1 : 0;
  return {
    ...prev,
    along: spot && away <= OFF_M ? spot.along : prev.along,
    strays,
    off: strays >= 2 ? Math.round(gone) : null,
    jump,
  };
}

/** The step of the leg the rider is on. */
export function stepAtProgress(line: LegLine | undefined, along: number): RouteStep | null {
  if (!line) return null;
  let found = 0;
  line.stepAt.forEach((at, i) => {
    if (at <= along + 1) found = i;
  });
  return line.steps[found] ?? null;
}
