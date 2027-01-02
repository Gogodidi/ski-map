import { cleanText, fail, inRange } from './common.js';

/**
 * A ski trip is a team with a resort and dates, so inviting, joining, leaving and removing work as for
 * any team. Being in a trip never shares a position by itself.
 *   a_team        tripResort, tripStart, tripEnd
 *   b_<memberId>  lodging: where this member stays (JSON)
 *   e_<date>      what the group plans for one day
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 60;
const MAX_AHEAD_MS = 3 * 366 * DAY_MS;
const KEEP_AFTER_MS = 90 * DAY_MS;
const MAX_ROUTE_BYTES = 8 * 1024;
const MAX_STOPS = 60;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Midnight UTC of a real calendar date, or NaN. */
function dayTime(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return NaN;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value ? NaN : time;
}

export function parseTrip(value, now) {
  const resort = value?.resort;
  if (typeof resort !== 'string' || !/^[a-z0-9_-]{1,64}$/.test(resort)) fail(400, 'bad_resort');
  const start = dayTime(value.start);
  const end = dayTime(value.end);
  if (!(end >= start) || end - start >= MAX_DAYS * DAY_MS || end > now + MAX_AHEAD_MS) fail(400, 'bad_dates');
  return { tripResort: resort, tripStart: value.start, tripEnd: value.end };
}

export const tripOf = (team) =>
  team.tripResort ? { resort: team.tripResort, start: team.tripStart, end: team.tripEnd } : null;

/** Until when members of a trip stay, even if they do not open the app: trips are planned months ahead. */
export const keepUntil = (team) => (team?.tripEnd ? dayTime(team.tripEnd) + KEEP_AFTER_MS : 0);

function parsePlace(value) {
  if (value === null || value === undefined) return null;
  const name = cleanText(value.name, 60);
  if (!name || !inRange(value.lat, -90, 90) || !inRange(value.lon, -180, 180)) fail(400, 'bad_place');
  const id = typeof value.id === 'string' && /^[\w:./-]{1,80}$/.test(value.id) ? { id: value.id } : {};
  return { ...id, name, lat: value.lat, lon: value.lon };
}

function parseLodging(body) {
  const days = {};
  const entries = Object.entries(body?.days ?? {});
  if (entries.length > MAX_DAYS) fail(400, 'bad_place');
  for (const [date, place] of entries) {
    if (Number.isNaN(dayTime(date))) fail(400, 'bad_dates');
    const parsed = parsePlace(place);
    if (parsed) days[date] = parsed;
  }
  return { stay: parsePlace(body?.stay), days };
}

/** Only what other phones need to rebuild the route from their own map. Start and end are someone's lodging, so they stay out. */
function parseRoute(value) {
  if (value === null || value === undefined) return null;
  const stops = value.stops;
  if (typeof value.resortId !== 'string' || !/^[a-z0-9_-]{1,64}$/.test(value.resortId)) fail(400, 'bad_route');
  if (!Array.isArray(stops) || !stops.length || stops.length > MAX_STOPS) fail(400, 'bad_route');
  const mapId = (id) => typeof id === 'string' && /^[\w:./-]{1,80}$/.test(id);
  const route = {
    id: mapId(value.id) ? value.id : 'route',
    name: cleanText(value.name, 60),
    resortId: value.resortId,
    stops: stops.map((stop) => {
      if (!['piste', 'lift', 'place'].includes(stop?.kind) || !Array.isArray(stop.ids) || stop.ids.length > 4 || !stop.ids.every(mapId)) fail(400, 'bad_route');
      // A restaurant is not on the map's network, so it brings its own position.
      const at = stop.kind === 'place' ? stop.place : null;
      if (stop.kind === 'place' && (!inRange(at?.lat, -90, 90) || !inRange(at?.lon, -180, 180))) fail(400, 'bad_route');
      return {
        kind: stop.kind,
        name: cleanText(stop.name, 80),
        // Blue lies between green and red: 1.5
        level: Number.isFinite(stop.level) && stop.level >= 0 && stop.level <= 9 ? stop.level : 0,
        ids: stop.ids,
        ...(mapId(stop.at) ? { at: stop.at } : {}),
        ...(at ? { place: { lat: at.lat, lon: at.lon } } : {}),
      };
    }),
    start: null,
    end: null,
  };
  for (const key of ['createdAt', 'updatedAt']) route[key] = inRange(value[key], 0, 1e14) ? Math.round(value[key]) : 0;
  if (Buffer.byteLength(JSON.stringify(route)) > MAX_ROUTE_BYTES) fail(413, 'too_large');
  return route;
}

const parsed = (text) => (text ? JSON.parse(text) : null);
const dayView = (row) => ({ note: row.note || '', route: parsed(row.route), by: row.by, rev: row.rev });

/** `team` holds what api.js already does for teams. */
export function createTrips(store, team) {
  const DAY = /^(?:GET|PUT) trip\/days\/(\d{4}-\d{2}-\d{2})$/;

  async function view(ctx, now) {
    const trip = tripOf(ctx.state.team);
    if (!trip) fail(404, 'not_a_trip');
    const days = {};
    for (const row of await store.readDays(ctx.state.team.partitionKey)) {
      const date = row.rowKey.slice(2);
      // Days outside the dates are kept, in case the dates change back.
      if (date >= trip.start && date <= trip.end) days[date] = dayView(row);
    }
    const out = team.view(ctx.state, ctx.id, now);
    const lodging = new Map(ctx.state.members.map((m) => [m.rowKey.slice(2), parsed(m.lodging)]));
    return {
      ...out,
      trip: { ...trip, days },
      members: out.members.map(({ location, ...member }) => ({
        ...member,
        stay: lodging.get(member.id)?.stay ?? null,
        stays: lodging.get(member.id)?.days ?? {},
      })),
    };
  }

  async function saveDay(ctx, date, body, now) {
    const trip = tripOf(ctx.state.team);
    if (!trip || Number.isNaN(dayTime(date)) || date < trip.start || date > trip.end) fail(400, 'bad_dates');
    const code = ctx.state.team.partitionKey;
    const route = parseRoute(body?.route);
    const old = await store.get(code, `e_${date}`);
    // Two people can edit the same day: the second one sees the first one's plan before replacing it.
    if ((old?.rev ?? 0) !== (body?.rev ?? 0)) fail(409, 'changed');
    const row = {
      partitionKey: code,
      rowKey: `e_${date}`,
      note: cleanText(body?.note, 200),
      route: route ? JSON.stringify(route) : '',
      by: ctx.id,
      rev: (old?.rev ?? 0) + 1,
    };
    if (!(old ? await store.replace(row, old.etag) : await store.insert(row))) fail(409, 'changed');
    return { status: 200, json: await view(ctx, now) };
  }

  return {
    async route(what, req, body, code, now) {
      const date = DAY.exec(what)?.[1];
      if (!date && !['GET trip', 'PUT trip', 'PUT me/lodging'].includes(what)) return null;
      const ctx = await team.auth(req, code);
      if (!ctx.state.team.tripResort) fail(404, 'not_a_trip');
      if (date) return what.startsWith('PUT') ? saveDay(ctx, date, body, now) : fail(404, 'not_found');
      if (what === 'GET trip') {
        if (now - (ctx.me.seenAt ?? 0) > DAY_MS) await store.merge({ partitionKey: code, rowKey: ctx.me.rowKey, seenAt: now });
        return { status: 200, json: await view(ctx, now) };
      }
      if (what === 'PUT trip') {
        team.requireCaptain(ctx);
        const change = { ...parseTrip(body, now), name: cleanText(body?.name, 32) || ctx.state.team.name };
        await store.merge({ partitionKey: code, rowKey: 'a_team', ...change });
        Object.assign(ctx.state.team, change);
      } else {
        const lodging = JSON.stringify(parseLodging(body));
        if (!(await store.merge({ partitionKey: code, rowKey: ctx.me.rowKey, lodging }))) fail(401, 'not_member');
        ctx.me.lodging = lodging;
      }
      return { status: 200, json: await view(ctx, now) };
    },
  };
}
