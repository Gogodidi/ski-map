// What the page says, worked out from the service's answer alone. No DOM here, so tests can use it.

const MIN = 60_000;
/** Phones send about once a minute. After this long without a new one, the position is not live. */
export const FRESH_MS = 3 * MIN;
export const STALE_MS = 10 * MIN;
/** The page asks every half minute. An answer older than this says nothing about now. */
export const RECENT_MS = 1.5 * MIN;

/**
 * @param now the service's clock, which also dated everything in `watch`.
 * @param readAt when the service gave that answer.
 */
export function readWatch(watch, now, readAt = now) {
  if (!watch) return { kind: 'none' };
  if (watch.status === 'ended' || watch.status === 'safe') return { kind: watch.status };
  const late = now - watch.dueAt;
  const kindAt = (ms) => (watch.status === 'sos' ? 'sos' : ms >= watch.graceMin * MIN ? 'overdue' : ms >= 0 ? 'late' : 'active');
  const current = now - readAt < RECENT_MS;
  // Since the last answer they may have checked in or moved the return: no alarm on a guess.
  const kind = current || kindAt(late) === kindAt(readAt - watch.dueAt) ? kindAt(late) : 'unsure';
  const age = watch.location ? Math.max(0, now - watch.location.at) : null;
  const fix = age === null ? 'none' : age < FRESH_MS ? 'fresh' : age < STALE_MS ? 'aging' : 'stale';
  return {
    kind,
    late,
    age,
    fix,
    current,
    /** The phone still gets through, so a missing position means no GPS rather than no signal. */
    inTouch: now - watch.seenAt < FRESH_MS,
  };
}

const METRES_PER_LAT = 110574;
const metresPerLon = (lat) => 111320 * Math.cos((lat * Math.PI) / 180);

export const distance = (a, b) =>
  Math.hypot((a.lat - b.lat) * METRES_PER_LAT, (a.lon - b.lon) * metresPerLon(a.lat));

/** The map that has the position well inside it, or null. */
export function pickMap(maps, position) {
  const centre = ({ bbox: [w, s, e, n] }) => ({ lon: (w + e) / 2, lat: (s + n) / 2 });
  return (
    maps
      .filter(({ bbox: [w, s, e, n] }) => position.lon > w && position.lon < e && position.lat > s && position.lat < n)
      .sort((a, b) => distance(position, centre(a)) - distance(position, centre(b)))[0] ?? null
  );
}

/** Undoes build-maps.mjs: [lon, lat] pairs in degrees. */
export function unpack(flat) {
  const out = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < flat.length; i += 2) {
    x += flat[i];
    y += flat[i + 1];
    out.push([x / 1e5, y / 1e5]);
  }
  return out;
}

function distanceToLine(position, points) {
  const kx = metresPerLon(position.lat);
  const at = ([lon, lat]) => [(lon - position.lon) * kx, (lat - position.lat) * METRES_PER_LAT];
  let best = Infinity;
  let a = at(points[0]);
  for (const point of points.slice(1)) {
    const b = at(point);
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / length)) : 0;
    best = Math.min(best, Math.hypot(a[0] + t * dx, a[1] + t * dy));
    a = b;
  }
  return best;
}

/** Names to say where that is: the closest village, and the closest named run or lift if it is really close. */
export function describe(map, position) {
  const near = (items, max, measure) => {
    let best = null;
    let closest = max;
    for (const item of items) {
      const d = measure(item);
      if (d < closest) [best, closest] = [item, d];
    }
    return best;
  };
  return {
    place: near(map.places.filter((p) => p.kind === 'village'), 3000, (p) => distance(position, p)),
    line: near([...map.runs, ...map.lifts].filter((l) => l.n), 60, (l) => distanceToLine(position, l.points)),
  };
}
