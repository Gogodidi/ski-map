import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
const ID_RE = /^[a-f0-9]{16}$/;
const COLORS = ['#0284c7', '#7c3aed', '#e11d48', '#d97706', '#059669', '#0891b2', '#4f46e5', '#c026d3'];

export const MAX_MEMBERS = 20;
export const LOCATION_TTL_MS = 24 * 60 * 60 * 1000;
export const TEAM_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_BODY_BYTES = 80 * 1024;
const MAX_PHOTO_BYTES = 48 * 1024;

class ApiError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const fail = (status, code) => {
  throw new ApiError(status, code);
};
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const newId = () => randomBytes(8).toString('hex');
const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

/** Trims, drops control and bidi-override characters, and cuts on a whole visible character. */
function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim();
  return [...new Intl.Segmenter().segment(text)].slice(0, max).map((s) => s.segment).join('').slice(0, max * 8);
}

function parseProfile(body) {
  const name = cleanText(body?.name, 24);
  if (!name) fail(400, 'name_required');
  const emoji = cleanText(body?.emoji, 1);
  return { name, emoji };
}

function parsePhoto(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) fail(400, 'bad_photo');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length > MAX_PHOTO_BYTES) fail(413, 'photo_too_large');
  // JPEG only: it is served back as image/jpeg and drawn by every teammate's phone.
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) fail(400, 'bad_photo');
  return bytes;
}

const inRange = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

function parseLocation(value, now) {
  if (!inRange(value?.lat, -90, 90) || !inRange(value?.lon, -180, 180)) fail(400, 'bad_location');
  const row = { lat: value.lat, lon: value.lon };
  if (inRange(value.ele, -500, 9000)) row.ele = value.ele;
  if (inRange(value.heading, 0, 360)) row.heading = value.heading;
  if (inRange(value.speed, 0, 150)) row.speed = value.speed;
  if (inRange(value.accuracy, 0, 100000)) row.accuracy = value.accuracy;
  // Phones send the age of the fix, not a clock time, so a wrong phone clock does no harm.
  const age = inRange(value.ageMs, 0, LOCATION_TTL_MS) ? value.ageMs : 0;
  row.at = now - Math.round(age);
  return row;
}

/** Counts per address in this instance's memory. Keeps guessing invite codes impractical. */
class RateLimiter {
  constructor(max, windowMs) {
    this.max = max;
    this.windowMs = windowMs;
    this.hits = new Map();
  }
  entry(key, now) {
    const e = this.hits.get(key);
    return e && now - e.start < this.windowMs ? e : null;
  }
  blocked(key, now) {
    return (this.entry(key, now)?.count ?? 0) >= this.max;
  }
  add(key, now) {
    const e = this.entry(key, now);
    if (e) e.count += 1;
    else {
      if (this.hits.size > 5000) {
        for (const [k, v] of this.hits) if (now - v.start >= this.windowMs) this.hits.delete(k);
        if (this.hits.size > 5000) this.hits.clear();
      }
      this.hits.set(key, { start: now, count: 1 });
    }
  }
}

function splitRows(rows) {
  const out = { team: null, members: [], locations: new Map() };
  for (const row of rows) {
    if (row.rowKey === 'a_team') out.team = row;
    else if (row.rowKey.startsWith('b_')) out.members.push(row);
    else if (row.rowKey.startsWith('c_')) out.locations.set(row.rowKey.slice(2), row);
  }
  out.members.sort((a, b) => a.joinedAt - b.joinedAt || (a.rowKey < b.rowKey ? -1 : 1));
  return out;
}

const memberId = (row) => row.rowKey.slice(2);

/** The captain, or the longest-standing member if the captain's row is gone. */
function captainId(state) {
  const ids = state.members.map(memberId);
  return ids.includes(state.team.captainId) ? state.team.captainId : ids[0];
}

function view(state, meId, now) {
  const captain = captainId(state);
  return {
    now,
    me: meId,
    team: { code: state.team.partitionKey, name: state.team.name, captainId: captain },
    members: state.members.map((m) => {
      const id = memberId(m);
      const loc = state.locations.get(id);
      const fresh = loc && now - loc.at < LOCATION_TTL_MS;
      return {
        id,
        name: m.name,
        color: m.color,
        emoji: m.emoji || '',
        photo: m.photo || '',
        location: fresh
          ? {
              lat: loc.lat,
              lon: loc.lon,
              ele: loc.ele ?? null,
              heading: loc.heading ?? null,
              speed: loc.speed ?? null,
              accuracy: loc.accuracy ?? null,
              at: loc.at,
            }
          : null,
      };
    }),
  };
}

export function createApi(store, { clock = Date.now } = {}) {
  const badCodes = new RateLimiter(20, 10 * 60 * 1000);
  const creates = new RateLimiter(20, 60 * 60 * 1000);

  async function load(code) {
    const state = splitRows(await store.readTeam(code));
    return state.team ? state : null;
  }

  async function auth(req, code) {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.header('authorization') ?? '')?.[1];
    if (!token) fail(401, 'not_member');
    const state = await load(code);
    const hash = Buffer.from(sha256(token), 'hex');
    const me = state?.members.find((m) => timingSafeEqual(Buffer.from(m.tokenHash, 'hex'), hash));
    // A deleted team and a removed member look the same from outside.
    if (!me) fail(401, 'not_member');
    return { state, me, id: memberId(me) };
  }

  async function addMember(code, state, profile, photo, now) {
    const id = newId();
    const token = randomBytes(32).toString('base64url');
    const used = new Set(state.members.map((m) => m.color));
    const row = {
      partitionKey: code,
      rowKey: `b_${id}`,
      name: profile.name,
      emoji: profile.emoji,
      color: COLORS.find((c) => !used.has(c)) ?? COLORS[state.members.length % COLORS.length],
      photo: photo ? sha256(photo).slice(0, 16) : '',
      tokenHash: sha256(token),
      joinedAt: Math.max(now, ...state.members.map((m) => m.joinedAt + 1)),
    };
    if (photo) await store.put({ partitionKey: code, rowKey: `z_${id}`, data: new Uint8Array(photo) });
    await store.insert(row);
    state.members.push(row);
    return { id, token };
  }

  const requireCaptain = ({ state, id }) => {
    if (captainId(state) !== id) fail(403, 'captain_only');
  };

  async function removeMember(code, id) {
    await store.remove(code, `c_${id}`);
    await store.remove(code, `z_${id}`);
    await store.remove(code, `b_${id}`);
  }

  async function createTeam(req, body, now) {
    if (creates.blocked(req.ip, now)) fail(429, 'slow_down');
    const profile = parseProfile(body?.profile);
    const photo = body.profile.photo ? parsePhoto(body.profile.photo) : null;
    const name = cleanText(body?.name, 32) || 'Ski Team';
    creates.add(req.ip, now);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = newCode();
      const team = { partitionKey: code, rowKey: 'a_team', name, captainId: '', activeAt: now };
      if (!(await store.insert(team))) continue;
      const state = { team, members: [], locations: new Map() };
      const { id, token } = await addMember(code, state, profile, photo, now);
      team.captainId = id;
      await store.merge({ partitionKey: code, rowKey: 'a_team', captainId: id });
      return { status: 201, json: { ...view(state, id, now), token } };
    }
    return fail(503, 'try_again');
  }

  async function joinTeam(req, body, code, now) {
    if (badCodes.blocked(req.ip, now)) fail(429, 'slow_down');
    const profile = parseProfile(body?.profile);
    const photo = body.profile.photo ? parsePhoto(body.profile.photo) : null;
    const state = await load(code);
    if (!state) {
      badCodes.add(req.ip, now);
      fail(404, 'team_not_found');
    }
    if (state.members.length >= MAX_MEMBERS) fail(409, 'team_full');
    const { id, token } = await addMember(code, state, profile, photo, now);
    // Several people can join in the same moment, so count again with everyone in.
    const after = await load(code);
    if (!after || after.members.length > MAX_MEMBERS) {
      await removeMember(code, id);
      fail(after ? 409 : 404, after ? 'team_full' : 'team_not_found');
    }
    return { status: 201, json: { ...view(after, id, now), token } };
  }

  async function sync(req, body, code, now) {
    const ctx = await auth(req, code);
    if (body?.location) {
      const row = { partitionKey: code, rowKey: `c_${ctx.id}`, ...parseLocation(body.location, now) };
      const previous = ctx.state.locations.get(ctx.id);
      if (!previous || row.at >= previous.at) {
        await store.put(row);
        ctx.state.locations.set(ctx.id, row);
      }
    }
    if (now - ctx.state.team.activeAt > DAY_MS) {
      await store.merge({ partitionKey: code, rowKey: 'a_team', activeAt: now });
    }
    return { status: 200, json: view(ctx.state, ctx.id, now) };
  }

  async function updateMe(req, body, code, now) {
    const ctx = await auth(req, code);
    const profile = parseProfile(body?.profile);
    const change = { name: profile.name, emoji: profile.emoji };
    // photo: a JPEG replaces it, null removes it, missing keeps it.
    if (body.profile.photo === null) {
      change.photo = '';
      await store.remove(code, `z_${ctx.id}`);
    } else if (body.profile.photo !== undefined) {
      const photo = parsePhoto(body.profile.photo);
      change.photo = sha256(photo).slice(0, 16);
      await store.put({ partitionKey: code, rowKey: `z_${ctx.id}`, data: new Uint8Array(photo) });
    }
    if (!(await store.merge({ partitionKey: code, rowKey: `b_${ctx.id}`, ...change }))) fail(401, 'not_member');
    Object.assign(ctx.me, change);
    return { status: 200, json: view(ctx.state, ctx.id, now) };
  }

  async function leave(req, code) {
    const ctx = await auth(req, code);
    const rest = ctx.state.members.filter((m) => m !== ctx.me);
    if (rest.length === 0) {
      await store.removeTeam(code);
    } else {
      if (captainId(ctx.state) === ctx.id) {
        await store.merge({ partitionKey: code, rowKey: 'a_team', captainId: memberId(rest[0]) });
      }
      await removeMember(code, ctx.id);
    }
    return { status: 204 };
  }

  async function photo(req, code, id) {
    const ctx = await auth(req, code);
    if (!ctx.state.members.some((m) => memberId(m) === id)) fail(404, 'no_photo');
    const row = await store.get(code, `z_${id}`);
    if (!row) fail(404, 'no_photo');
    return { status: 200, bytes: Buffer.from(row.data), type: 'image/jpeg' };
  }

  async function makeCaptain(req, body, code, now) {
    const ctx = await auth(req, code);
    requireCaptain(ctx);
    if (!ctx.state.members.some((m) => memberId(m) === body?.memberId)) fail(404, 'no_member');
    await store.merge({ partitionKey: code, rowKey: 'a_team', captainId: body.memberId });
    ctx.state.team.captainId = body.memberId;
    return { status: 200, json: view(ctx.state, ctx.id, now) };
  }

  async function kick(req, code, id, now) {
    const ctx = await auth(req, code);
    requireCaptain(ctx);
    if (id === ctx.id) fail(400, 'cannot_remove_self');
    await removeMember(code, id);
    ctx.state.members = ctx.state.members.filter((m) => memberId(m) !== id);
    return { status: 200, json: view(ctx.state, ctx.id, now) };
  }

  async function route(req) {
    const now = clock();
    const parts = req.path.split('/').filter(Boolean);
    const method = req.method.toUpperCase();
    if (parts[0] === 'health' && method === 'GET') return { status: 200, json: { ok: true } };
    if (parts[0] !== 'teams') fail(404, 'not_found');

    let body = null;
    if (method === 'POST' || method === 'PUT') {
      const text = await req.text(MAX_BODY_BYTES);
      if (text === null || Buffer.byteLength(text) > MAX_BODY_BYTES) fail(413, 'too_large');
      try {
        body = JSON.parse(text || '{}');
      } catch {
        fail(400, 'bad_json');
      }
      if (body === null || typeof body !== 'object') fail(400, 'bad_json');
    }

    if (parts.length === 1 && method === 'POST') return createTeam(req, body, now);
    const code = parts[1];
    if (!CODE_RE.test(code ?? '')) fail(404, 'team_not_found');
    const what = `${method} ${parts.slice(2).map((p) => (ID_RE.test(p) ? ':id' : p)).join('/')}`;
    switch (what) {
      case 'POST members':
        return joinTeam(req, body, code, now);
      case 'POST sync':
        return sync(req, body, code, now);
      case 'PUT me':
        return updateMe(req, body, code, now);
      case 'DELETE me':
        return leave(req, code);
      case 'DELETE me/location': {
        const ctx = await auth(req, code);
        await store.remove(code, `c_${ctx.id}`);
        return { status: 204 };
      }
      case 'POST captain':
        return makeCaptain(req, body, code, now);
      case 'GET members/:id/photo':
        return photo(req, code, parts[3]);
      case 'DELETE members/:id':
        return kick(req, code, parts[3], now);
      case 'DELETE ':
        requireCaptain(await auth(req, code));
        await store.removeTeam(code);
        return { status: 204 };
      default:
        return fail(404, 'not_found');
    }
  }

  return {
    async handle(req) {
      try {
        return await route(req);
      } catch (e) {
        if (e instanceof ApiError) return { status: e.status, json: { error: e.code } };
        throw e;
      }
    },

    /** Deletes locations after 24 hours and teams nobody has opened for 90 days. */
    async cleanUp() {
      const now = clock();
      const stale = [];
      const active = new Set();
      const seen = new Set();
      for await (const row of store.all()) {
        seen.add(row.partitionKey);
        if (row.rowKey === 'a_team' && now - row.activeAt < TEAM_TTL_MS) active.add(row.partitionKey);
        if (row.rowKey.startsWith('c_') && now - row.at >= LOCATION_TTL_MS) stale.push(row);
      }
      for (const row of stale) await store.remove(row.partitionKey, row.rowKey);
      for (const code of seen) if (!active.has(code)) await store.removeTeam(code);
    },
  };
}
