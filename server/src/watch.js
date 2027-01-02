import { timingSafeEqual } from 'node:crypto';
import { RateLimiter, cleanText, fail, inRange, sha256 } from './common.js';

/**
 * A safety watch: someone skiing lets family follow their last position on a web page.
 *
 * The phone makes two random secrets itself. The view key is in the link for family and only reads.
 * The owner token never leaves the phone except to this service, and is the only thing that can write
 * or end the watch. The row's address is the view key's hash, and only the owner token's hash is kept,
 * so nobody can open or change a watch with what is stored here.
 *
 * One row, one position: each new one replaces the last. Ending a watch wipes the row but leaves an
 * empty marker for a day, so that an upload still on its way cannot bring the watch back.
 */
const ROW_KEY = 'a_watch';
const ID_RE = /^[a-f0-9]{64}$/;
const HOUR_MS = 60 * 60 * 1000;
/** How long after the planned return the last position stays visible: someone may need it to search. */
export const KEEP_MS = 24 * HOUR_MS;
const MAX_AHEAD_MS = 24 * HOUR_MS;

export const isWatch = (row) => row.rowKey === ROW_KEY;

const hashMatches = (secret, hash) => timingSafeEqual(Buffer.from(sha256(secret), 'hex'), Buffer.from(hash, 'hex'));

function timeZone(value) {
  if (typeof value !== 'string' || value.length > 40) return '';
  try {
    return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return '';
  }
}

function parsePosition(value, now) {
  if (!inRange(value?.lat, -90, 90) || !inRange(value?.lon, -180, 180) || !inRange(value.ageMs, 0, KEEP_MS)) {
    fail(400, 'bad_location');
  }
  const out = { lat: value.lat, lon: value.lon, at: now - Math.round(value.ageMs) };
  if (inRange(value.ele, -500, 9000)) out.ele = value.ele;
  if (inRange(value.accuracy, 0, 100000)) out.accuracy = value.accuracy;
  return out;
}

const POSITION_FIELDS = ['lat', 'lon', 'at', 'ele', 'accuracy'];
const pick = (row, fields) => Object.fromEntries(fields.filter((f) => row[f] !== undefined).map((f) => [f, row[f]]));

export function createWatches(store) {
  // Everyone on a hotel's or a mobile network's address shares this.
  const creates = new RateLimiter(200, HOUR_MS);

  function parse(body, now) {
    const name = cleanText(body?.name, 24);
    if (!name) fail(400, 'name_required');
    // Time left instead of a clock time, so a wrong phone clock does no harm.
    const sos = body.sos === true;
    // Someone who asked for help stays visible for as long as their phone gets through.
    if (!inRange(body.dueInMs, sos ? -30 * KEEP_MS : -KEEP_MS, MAX_AHEAD_MS)) fail(400, 'bad_time');
    const row = {
      status: sos ? 'sos' : 'active',
      name,
      note: cleanText(body.note, 200),
      tz: timeZone(body.tz),
      dueAt: now + Math.round(body.dueInMs),
      graceMin: inRange(body.graceMin, 0, 180) ? Math.round(body.graceMin) : 30,
      seenAt: now,
    };
    if (inRange(body.battery, 0, 100)) row.battery = Math.round(body.battery);
    return { row, position: body.location ? parsePosition(body.location, now) : null };
  }

  /** The owner's row. Null when there is none yet. */
  async function own(req, id) {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.header('authorization') ?? '')?.[1];
    if (!token) fail(401, 'not_owner');
    const row = await store.get(`w_${id}`, ROW_KEY);
    if (row && !hashMatches(token, row.ownerHash)) fail(401, 'not_owner');
    return { row, ownerHash: sha256(token) };
  }

  const create = (req, row, now) => {
    if (!creates.take(req.ip, now)) fail(429, 'slow_down');
    return store.insert(row);
  };

  /** Starts the watch or brings it up to date. Always the whole state, so it can simply be sent again. */
  async function put(req, id, body, now) {
    const { row: fresh, position } = parse(body, now);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const { row: old, ownerHash } = await own(req, id);
      const next = { partitionKey: `w_${id}`, rowKey: ROW_KEY, ownerHash, ...fresh };
      if (old?.endedAt) fail(410, 'watch_ended');
      // The time an upload takes must not make the planned return wobble by a minute.
      if (old && Math.abs(old.dueAt - next.dueAt) < 60_000) next.dueAt = old.dueAt;
      next.expiresAt = (next.status === 'sos' ? Math.max(next.dueAt, now) : next.dueAt) + KEEP_MS;
      // Without a newer position the last one stays, with its own time.
      Object.assign(next, position && !(old?.at > position.at) ? position : pick(old ?? {}, POSITION_FIELDS));
      if (old ? await store.replace(next, old.etag) : await create(req, next, now)) return { status: 200, json: { ok: true } };
    }
    return fail(503, 'try_again');
  }

  /** safe: family sees "back safely". Otherwise the link just stops working. Either way the position goes. */
  async function end(req, id, body, now) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const { row: old, ownerHash } = await own(req, id);
      if (old?.status === 'ended') return { status: 204 };
      // The name comes along, for when nothing got through before.
      const name = old?.name ?? cleanText(body?.name, 24);
      const safe = body?.safe === true && !!name;
      const next = {
        partitionKey: `w_${id}`, rowKey: ROW_KEY, ownerHash,
        status: safe ? 'safe' : 'ended',
        endedAt: safe && old?.endedAt ? old.endedAt : now,
        expiresAt: now + KEEP_MS,
        ...(safe ? { name, tz: old?.tz ?? '' } : {}),
      };
      // Also when the watch never got here: its first upload may still be on the way.
      if (old ? await store.replace(next, old.etag) : await create(req, next, now)) return { status: 204 };
    }
    return fail(503, 'try_again');
  }

  const expired = (row, now) => !(row.expiresAt > now);

  return {
    expired,

    async route(req, method, parts, body, now) {
      const id = parts[0] ?? '';
      if (ID_RE.test(id)) {
        if (method === 'PUT' && parts.length === 1) return put(req, id, body, now);
        if (method === 'POST' && parts.length === 2 && parts[1] === 'end') return end(req, id, body, now);
      }
      return fail(404, 'not_found');
    },

    /** What family sees. The key comes in a header, so that it is in no address, log or referrer. */
    async view(req, now) {
      const key = /^Bearer ([A-Za-z0-9_-]{22})$/.exec(req.header('authorization') ?? '')?.[1];
      const row = key && (await store.get(`w_${sha256(key)}`, ROW_KEY));
      if (!row || expired(row, now)) fail(404, 'no_watch');
      if (row.status === 'ended') return { status: 200, json: { now, status: 'ended' } };
      if (row.status === 'safe') {
        return { status: 200, json: { now, status: 'safe', name: row.name, tz: row.tz, endedAt: row.endedAt } };
      }
      return {
        status: 200,
        json: {
          now,
          status: row.status,
          name: row.name,
          note: row.note,
          tz: row.tz,
          dueAt: row.dueAt,
          graceMin: row.graceMin,
          seenAt: row.seenAt,
          battery: row.battery ?? null,
          location: row.at
            ? { lat: row.lat, lon: row.lon, ele: row.ele ?? null, accuracy: row.accuracy ?? null, at: row.at }
            : null,
        },
      };
    },

    /** Looked at again first: the phone may just have moved the planned return. */
    async removeExpired(row, now) {
      const latest = await store.get(row.partitionKey, ROW_KEY);
      if (latest && expired(latest, now)) await store.remove(row.partitionKey, ROW_KEY, latest.etag);
    },
  };
}
