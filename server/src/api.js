import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { ApiError, RateLimiter, cleanText, fail, inRange, sha256 } from './common.js';
import { createConditions } from './conditions.js';
import { createMeetups, isMeetup, meetupsFor } from './meetups.js';
import { loadPages } from './pages.js';
import { createPush, isPush } from './push.js';
import { createTrips, keepUntil, parseTrip, tripOf } from './trips.js';
import { createWatches, isWatch } from './watch.js';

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
const MAX_PHOTO_SIDE = 512;
const LOCATION_FIELDS = ['lat', 'lon', 'ele', 'heading', 'speed', 'accuracy', 'at', 'sos', 'sosAt'];
const CALL_FIELDS = ['sos', 'sosAt'];
const SAME_FIX_MS = 5000;
/** The Bluetooth packet has room for this many different members. */
const SLOTS = 32;

const newId = () => randomBytes(8).toString('hex');
/**
 * What teammates' phones recognise each other by over Bluetooth. Not the invite code: a phone sends a
 * short hash of this to everyone around it, and six characters could be worked out from that.
 */
const newRope = () => randomBytes(16).toString('hex');
const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

function parseProfile(body) {
  const name = cleanText(body?.name, 24);
  if (!name) fail(400, 'name_required');
  const emoji = cleanText(body?.emoji, 1);
  return { name, emoji };
}

/** Width and height from a JPEG's header, or null when it isn't a plain JPEG. */
function jpegSize(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let size = null;
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];
    const length = bytes.readUInt16BE(at + 2);
    if (marker === 0xda) return size;
    if (length < 2) return null;
    const frame = marker === 0xc0 || marker === 0xc2;
    // Only what phone cameras and encoders write. Anything else could make a decoder read it differently.
    if (!frame && !(marker >= 0xe0 && marker <= 0xef) && ![0xc4, 0xdb, 0xdd, 0xfe].includes(marker)) return null;
    if (frame) {
      if (size || at + 9 > bytes.length) return null;
      size = { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    }
    at += 2 + length;
  }
  return null;
}

function parsePhoto(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) fail(400, 'bad_photo');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length > MAX_PHOTO_BYTES) fail(413, 'photo_too_large');
  // Every teammate's phone draws it: JPEG only, and small once unpacked.
  const size = jpegSize(bytes);
  if (!size || !size.width || !size.height || Math.max(size.width, size.height) > MAX_PHOTO_SIDE) fail(400, 'bad_photo');
  return bytes;
}

function parseLocation(value, now) {
  if (!inRange(value?.lat, -90, 90) || !inRange(value?.lon, -180, 180)) fail(400, 'bad_location');
  const row = { lat: value.lat, lon: value.lon };
  if (inRange(value.ele, -500, 9000)) row.ele = value.ele;
  if (inRange(value.heading, 0, 360)) row.heading = value.heading;
  if (inRange(value.speed, 0, 150)) row.speed = value.speed;
  if (inRange(value.accuracy, 0, 100000)) row.accuracy = value.accuracy;
  // Phones send the age of the fix, not a clock time, so a wrong phone clock does no harm.
  if (!inRange(value.ageMs, 0, LOCATION_TTL_MS)) fail(400, 'bad_location');
  row.at = now - Math.round(value.ageMs);
  return row;
}

/** An address's own limit: an IPv6 user can pick any address in their /64, so that counts as one. */
export function clientKey(forwardedFor) {
  // Azure appends the real client address last, so earlier entries cannot be used to dodge limits.
  const last = (forwardedFor ?? '').split(',').pop().trim();
  const v4 = /^(?:\[?::ffff:)?(\d+\.\d+\.\d+\.\d+)\]?(?::\d+)?$/i.exec(last);
  if (v4) return v4[1];
  const v6 = /^\[?([0-9a-f:]+)\]?(?::\d+)?$/i.exec(last.startsWith('[') ? last.replace(/\]:\d+$/, ']') : last)?.[1];
  if (!v6?.includes(':')) return 'unknown';
  const [head, tail] = v6.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return groups.slice(0, 4).map((g) => parseInt(g || '0', 16).toString(16)).join(':');
}

function splitRows(rows) {
  const out = { team: null, members: [], meetups: [] };
  for (const row of rows) {
    if (row.rowKey === 'a_team') out.team = row;
    else if (row.rowKey.startsWith('b_')) out.members.push(row);
    else if (isMeetup(row)) out.meetups.push(row);
  }
  out.members.sort((a, b) => a.joinedAt - b.joinedAt || (a.rowKey < b.rowKey ? -1 : 1));
  return out;
}

function withoutPosition(row) {
  const out = { ...row };
  for (const field of Object.keys(out)) {
    if (LOCATION_FIELDS.includes(field) || ['etag', 'timestamp'].includes(field) || field.startsWith('odata.')) delete out[field];
  }
  return out;
}

const positionOf = (row) => Object.fromEntries(LOCATION_FIELDS.filter((f) => !CALL_FIELDS.includes(f) && row[f] !== undefined).map((f) => [f, row[f]]));

const memberId = (row) => row.rowKey.slice(2);

const callsForHelp = (row, now) => row.sos === true && now - (row.saidAt ?? 0) < LOCATION_TTL_MS;

/** A free number. They go round, so that the number of someone who just left is not soon someone else's. */
function freeSlot({ team, members }) {
  const used = new Set(members.map((m) => m.slot));
  for (let i = 0; i < SLOTS; i += 1) {
    const slot = ((team.nextSlot ?? 0) + i) % SLOTS;
    if (!used.has(slot)) return slot;
  }
  return 0; // Never: a team is smaller than that.
}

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
    // Sent back with each position. It changes when sharing stops, which makes later arrivals invalid.
    share: state.members.find((m) => memberId(m) === meId)?.stops ?? 0,
    // id is the team's address and never changes; code is the current invite code.
    team: { id: state.team.partitionKey, code: state.team.code, name: state.team.name, captainId: captain, rope: state.team.rope ?? '' },
    trip: tripOf(state.team),
    members: state.members.map((m) => {
      const id = memberId(m);
      const fresh = m.at && now - m.at < LOCATION_TTL_MS;
      return {
        id,
        name: m.name,
        color: m.color,
        emoji: m.emoji || '',
        photo: m.photo || '',
        slot: m.slot ?? null,
        // The member calls the team for help, maybe without knowing where they are.
        sos: callsForHelp(m, now),
        // When this call began. It tells one call from the next.
        sosAt: callsForHelp(m, now) ? m.sosAt ?? 0 : 0,
        // When the member last shared, stopped or called. What Bluetooth heard before that is out of date.
        saidAt: m.saidAt ?? 0,
        location: fresh
          ? {
              lat: m.lat,
              lon: m.lon,
              ele: m.ele ?? null,
              heading: m.heading ?? null,
              speed: m.speed ?? null,
              accuracy: m.accuracy ?? null,
              at: m.at,
            }
          : null,
      };
    }),
    meetups: meetupsFor(state, meId, now),
  };
}

export function createApi(store, { clock = Date.now, fetcher, log, senders } = {}) {
  const badCodes = new RateLimiter(20, 10 * 60 * 1000);
  const creates = new RateLimiter(20, 60 * 60 * 1000);
  const watches = createWatches(store);
  const page = loadPages();
  const trips = createTrips(store, { auth, view, requireCaptain: (ctx) => requireCaptain(ctx) });
  const push = createPush(store, { auth, clock, senders, log });
  const meetups = createMeetups(store, { auth, view, push });
  const conditions = createConditions({ clock, fetcher, log });

  async function load(code) {
    const state = splitRows(await store.readTeam(code));
    return state.team && !state.team.alias ? state : null;
  }

  /** The team a person can join with this invite code right now. */
  async function loadByInvite(code) {
    const row = await store.get(code, 'a_team');
    const state = row && (await load(row.alias || code));
    return state?.team.code === code ? state : null;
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

  async function tookSlot(team, slot) {
    team.nextSlot = (slot + 1) % SLOTS;
    await store.merge({ partitionKey: team.partitionKey, rowKey: 'a_team', nextSlot: team.nextSlot });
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
      seenAt: 0, // Set by the first sync. Without one, the phone never got our answer.
      stops: 0,
      slot: freeSlot(state),
    };
    if (photo) await putPhoto(code, id, photo, now);
    await store.insert(row);
    await tookSlot(state.team, row.slot);
    state.members.push(row);
    return { id, token };
  }

  const putPhoto = (code, id, photo, now) =>
    store.put({ partitionKey: code, rowKey: `z_${id}`, at: now, data: new Uint8Array(photo) });

  const requireCaptain = ({ state, id }) => {
    if (captainId(state) !== id) fail(403, 'captain_only');
  };

  async function removeMember(code, id) {
    // The member row, which holds the position, goes first: from then on nothing can be added to it.
    await store.remove(code, `b_${id}`);
    await store.remove(code, `z_${id}`);
    await push.remove(code, id);
  }

  async function removeTeam(team) {
    await store.removeTeam(team.partitionKey);
    if (team.code !== team.partitionKey) await store.removeTeam(team.code);
  }

  /** A new invite code for the same team; the old one stops working. */
  async function changeCode(team, now) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = newCode();
      if (!(await store.insert({ partitionKey: code, rowKey: 'a_team', alias: team.partitionKey, activeAt: now }))) continue;
      const old = team.code;
      // Whoever was removed must not recognise the others over Bluetooth either. The caller has locked them out.
      const rope = newRope();
      await store.merge({ partitionKey: team.partitionKey, rowKey: 'a_team', code, rope });
      Object.assign(team, { code, rope });
      if (old !== team.partitionKey) await store.removeTeam(old);
      return;
    }
    fail(503, 'try_again');
  }

  async function createTeam(req, body, now) {
    const profile = parseProfile(body?.profile);
    const photo = body.profile.photo ? parsePhoto(body.profile.photo) : null;
    const name = cleanText(body?.name, 32) || 'Ski Team';
    const trip = body?.trip ? parseTrip(body.trip, now) : {};
    if (!creates.take(req.ip, now)) fail(429, 'slow_down');
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = newCode();
      const team = { partitionKey: code, rowKey: 'a_team', code, name, captainId: '', activeAt: now, rope: newRope(), ...trip };
      if (!(await store.insert(team))) continue;
      const state = { team, members: [], meetups: [] };
      const { id, token } = await addMember(code, state, profile, photo, now);
      team.captainId = id;
      await store.merge({ partitionKey: code, rowKey: 'a_team', captainId: id });
      return { status: 201, json: { ...view(state, id, now), token } };
    }
    return fail(503, 'try_again');
  }

  /** What an invite link leads to, for someone who is not in yet: no names and no positions of members. */
  async function invite(req, code, now) {
    if (!badCodes.take(req.ip, now)) fail(429, 'slow_down');
    const state = CODE_RE.test(code ?? '') ? await loadByInvite(code) : null;
    if (!state) fail(404, 'team_not_found');
    badCodes.giveBack(req.ip, now);
    const trip = tripOf(state.team);
    // A plain team is usually named after the person who made it.
    return { status: 200, json: { trip, name: trip ? state.team.name : '', members: state.members.length } };
  }

  async function joinTeam(req, body, code, now) {
    const profile = parseProfile(body?.profile);
    const photo = body.profile.photo ? parsePhoto(body.profile.photo) : null;
    if (!badCodes.take(req.ip, now)) fail(429, 'slow_down');
    const state = await loadByInvite(code);
    if (!state) fail(404, 'team_not_found');
    badCodes.giveBack(req.ip, now);
    // Apps from before trips would join as a plain team, share positions there, and never show the trip.
    if (tripOf(state.team) && body.trip !== true) fail(409, 'update_app');
    if (state.members.length >= MAX_MEMBERS) fail(409, 'team_full');
    const teamId = state.team.partitionKey;
    const { id, token } = await addMember(teamId, state, profile, photo, now);
    // Several people can join in the same moment, so count again with everyone in.
    const after = await load(teamId);
    // The code may also have changed meanwhile, to keep someone out.
    const valid = after?.team.code === code;
    if (!valid || after.members.length > MAX_MEMBERS) {
      await removeMember(teamId, id);
      fail(valid ? 409 : 404, valid ? 'team_full' : 'team_not_found');
    }
    return { status: 201, json: { ...view(after, id, now), token } };
  }

  /** Wakes the others' phones, once when a call for help begins and once when it ends. */
  const tellSos = (code, ctx, event, sosAt, now) =>
    push.send(code, {
      from: ctx.id,
      who: ctx.me.name,
      to: ctx.state.members.map(memberId).filter((id) => id !== ctx.id),
      event,
      id: `sos-${ctx.id}`,
      at: now,
      until: now + LOCATION_TTL_MS,
      data: { sos: ctx.id, call: event === 'sos' ? String(sosAt) : `${sosAt}-end` },
    });

  /**
   * Writes a position and the call for help into the member's own row, but only if that row is still as it
   * was when the request was let in. So neither outlives a stop, a leave or a removal that came meanwhile.
   */
  async function saveShared(code, ctx, position, sos, now) {
    let { me } = ctx;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const isNewer = position && !(me.at && position.at < me.at - SAME_FIX_MS);
      const called = callsForHelp(me, now);
      const calls = sos ?? called;
      // Phones repeat the call with every sync, so that it gets through without a new position.
      if (!isNewer && calls === (me.sos === true) && calls === called) return;
      const next = { ...withoutPosition(me), ...(isNewer ? position : positionOf(me)), seenAt: now, saidAt: now };
      if (calls) Object.assign(next, { sos: true, sosAt: called ? me.sosAt ?? 0 : now });
      if (await store.replace(next, me.etag)) {
        ctx.state.members[ctx.state.members.indexOf(ctx.me)] = next;
        if (calls !== called) await tellSos(code, ctx, calls ? 'sos' : 'sosEnd', calls ? now : me.sosAt ?? 0, now);
        return;
      }
      const latest = await store.get(code, me.rowKey);
      if (!latest) fail(401, 'not_member');
      if (latest.stops !== ctx.me.stops) {
        ctx.state.members[ctx.state.members.indexOf(ctx.me)] = latest;
        return;
      }
      me = latest;
    }
    fail(503, 'try_again');
  }

  /** Turning sharing off: clears the position and turns away any that is still on its way in. */
  async function stopSharing(code, ctx, now) {
    let { me } = ctx;
    for (let attempt = 0; attempt < 8 && me; attempt += 1) {
      if (await store.replace({ ...withoutPosition(me), stops: (me.stops ?? 0) + 1, saidAt: now }, me.etag)) {
        if (callsForHelp(me, now)) await tellSos(code, ctx, 'sosEnd', me.sosAt ?? 0, now);
        return;
      }
      me = await store.get(code, me.rowKey);
    }
    if (me) fail(503, 'try_again');
  }

  /** Teams from before Bluetooth pairing get their key, and two people who joined at once different numbers. */
  async function prepareRope(code, ctx) {
    const { team, members } = ctx.state;
    if (!team.rope) {
      const rope = newRope();
      if (await store.replace({ ...withoutPosition(team), rope }, team.etag)) team.rope = rope;
      // Another phone was first. This one gets it with its next sync.
    }
    const mine = ctx.me.slot;
    const taken = members.slice(0, members.indexOf(ctx.me)).some((m) => m.slot === mine);
    if (mine !== undefined && !taken) return;
    const slot = freeSlot(ctx.state);
    if (await store.merge({ partitionKey: code, rowKey: ctx.me.rowKey, slot })) {
      await tookSlot(team, slot);
      // Read again, because a position is only written over the version it was based on.
      const fresh = await store.get(code, ctx.me.rowKey);
      if (!fresh) fail(401, 'not_member');
      members[members.indexOf(ctx.me)] = fresh;
      ctx.me = fresh;
    }
  }

  async function sync(req, body, code, now) {
    const ctx = await auth(req, code);
    await prepareRope(code, ctx);
    // Without the number the position counts as current; the apps always send it.
    const current = body?.share === undefined || body.share === (ctx.me.stops ?? 0);
    const position = body?.location ? parseLocation(body.location, now) : null;
    // Apps before 1.5 send no `sos`, and cannot call.
    const sos = typeof body?.sos === 'boolean' ? body.sos : null;
    if (current && (position || sos !== null)) await saveShared(code, ctx, position, sos, now);
    if (!position && now - (ctx.me.seenAt ?? 0) > DAY_MS) {
      await store.merge({ partitionKey: code, rowKey: ctx.me.rowKey, seenAt: now });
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
    } else if (body.profile.photo !== undefined) {
      const photo = parsePhoto(body.profile.photo);
      change.photo = sha256(photo).slice(0, 16);
      await putPhoto(code, ctx.id, photo, now);
    }
    const stillMember = await store.merge({ partitionKey: code, rowKey: `b_${ctx.id}`, ...change });
    if (!stillMember || change.photo === '') await store.remove(code, `z_${ctx.id}`);
    if (!stillMember) fail(401, 'not_member');
    Object.assign(ctx.me, change);
    return { status: 200, json: view(ctx.state, ctx.id, now) };
  }

  async function leave(req, code) {
    const ctx = await auth(req, code);
    // If this is the captain, the longest-standing member takes over (see captainId).
    await removeMember(code, ctx.id);
    // Look again: two people can leave in the same moment.
    const after = await load(code);
    if (after && after.members.length === 0) await removeTeam(after.team);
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
    if (!ctx.state.members.some((m) => memberId(m) === id)) fail(404, 'no_member');
    // First their phone is locked out, so that it can't read the new code and key. Then the code they
    // know stops working. If a step fails, the captain can simply try again.
    await store.merge({ partitionKey: code, rowKey: `b_${id}`, tokenHash: sha256(randomBytes(32)) });
    await changeCode(ctx.state.team, now);
    await removeMember(code, id);
    ctx.state.members = ctx.state.members.filter((m) => memberId(m) !== id);
    return { status: 200, json: view(ctx.state, ctx.id, now) };
  }

  async function route(req) {
    const now = clock();
    const parts = req.path.split('/').filter(Boolean);
    const method = req.method.toUpperCase();
    if (parts[0] === 'health' && method === 'GET') return { status: 200, json: { ok: true } };
    if (parts[0] === 'invite' && parts.length === 2 && method === 'GET') return invite(req, parts[1], now);
    if (['family', 'join'].includes(parts[0]) && method === 'GET') return page(parts.join('/')) ?? fail(404, 'not_found');
    if (parts[0] === 'conditions' && parts.length === 2 && method === 'GET') {
      const answer = (await conditions(parts[1])) ?? fail(404, 'not_found');
      return {
        status: 200,
        bytes: Buffer.from(JSON.stringify(answer)),
        type: 'application/json',
        // Public, and read by the map inside the apps, which runs on an address of its own
        headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=60' },
      };
    }
    if (parts[0] === 'watch' && parts.length === 1 && method === 'GET') return watches.view(req, now);
    if (parts[0] !== 'teams' && parts[0] !== 'watch') fail(404, 'not_found');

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

    if (parts[0] === 'watch') return watches.route(req, method, parts.slice(1), body, now);
    if (parts.length === 1 && method === 'POST') return createTeam(req, body, now);
    const code = parts[1];
    if (!CODE_RE.test(code ?? '')) fail(404, 'team_not_found');
    const what = `${method} ${parts.slice(2).map((p) => (ID_RE.test(p) ? ':id' : p)).join('/')}`;
    const trip = await trips.route(what, req, body, code, now);
    if (trip) return trip;
    const pushed = await push.route(what, req, body, code, now);
    if (pushed) return pushed;
    const meetup = await meetups.route(method, parts.slice(2), req, body, code, now);
    if (meetup) return meetup;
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
        await stopSharing(code, await auth(req, code), now);
        return { status: 204 };
      }
      case 'POST captain':
        return makeCaptain(req, body, code, now);
      case 'GET members/:id/photo':
        return photo(req, code, parts[3]);
      case 'DELETE members/:id':
        return kick(req, code, parts[3], now);
      case 'DELETE ': {
        const ctx = await auth(req, code);
        requireCaptain(ctx);
        await removeTeam(ctx.state.team);
        return { status: 204 };
      }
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

    /**
     * Deletes safety watches that have run out, positions after 24 hours, members whose phone has not been in touch for 90 days, teams
     * without members, and anything left behind by a request that was cut off. One failure does not
     * stop the rest: everything is tried, then the run is reported as failed.
     */
    async cleanUp() {
      const now = clock();
      const teams = new Map();
      const aliases = [];
      const members = new Map();
      /** Photos and push addresses: gone with their member. */
      const photos = [];
      const jobs = [];
      /** Planned days and meeting points: gone with their team. */
      const days = [];
      // The team's row comes before its members' rows.
      const gone = (row) =>
        row.seenAt
          ? now - row.seenAt >= TEAM_TTL_MS && now >= keepUntil(teams.get(row.partitionKey))
          : now - row.joinedAt >= 7 * DAY_MS;
      for await (const row of store.all()) {
        const code = row.partitionKey;
        if (isWatch(row)) {
          if (watches.expired(row, now)) jobs.push(() => watches.removeExpired(row, now));
        } else if (row.rowKey === 'a_team') {
          if (row.alias) aliases.push(row);
          else teams.set(code, row);
        } else if (row.rowKey.startsWith('b_')) {
          // Also when they are about to go: someone who has just been in touch keeps their photo.
          members.set(code, (members.get(code) ?? new Set()).add(memberId(row)));
          if (gone(row)) {
            // Checked again and deleted by etag: someone who has just been in touch stays.
            jobs.push(async () => {
              const latest = await store.get(code, row.rowKey);
              if (!latest || !gone(latest)) return;
              if (!(await store.remove(code, row.rowKey, latest.etag))) return;
              await store.remove(code, `z_${memberId(row)}`);
              await push.remove(code, memberId(row));
            });
          } else if (row.at && now - row.at >= LOCATION_TTL_MS) {
            // Skipped when the phone has just sent a new one.
            jobs.push(async () => {
              const latest = await store.get(code, row.rowKey);
              if (latest?.at && now - latest.at >= LOCATION_TTL_MS) await store.replace(withoutPosition(latest), latest.etag);
            });
          }
        } else if (row.rowKey.startsWith('z_') || isPush(row)) photos.push(row);
        else if (row.rowKey.startsWith('e_')) days.push(row);
        else if (isMeetup(row)) {
          if (now >= row.expiresAt) jobs.push(() => store.remove(code, row.rowKey));
          else days.push(row);
        }
        else jobs.push(() => store.remove(code, row.rowKey));
      }
      for (const row of days) {
        if (!teams.has(row.partitionKey)) jobs.push(() => store.remove(row.partitionKey, row.rowKey));
      }
      // A day's grace, because a team, a photo or a new code is written just before what it belongs to.
      const old = (row) => now - (row.at ?? row.activeAt ?? 0) >= DAY_MS;
      for (const row of photos) {
        if (old(row) && !members.get(row.partitionKey)?.has(memberId(row))) {
          jobs.push(() => store.remove(row.partitionKey, row.rowKey));
        }
      }
      for (const [code, team] of teams) {
        if (old(team)) {
          jobs.push(async () => {
            const latest = await load(code);
            if (latest?.members.length === 0) await removeTeam(latest.team);
          });
        }
      }
      for (const row of aliases) {
        if (old(row) && teams.get(row.alias)?.code !== row.partitionKey) jobs.push(() => store.removeTeam(row.partitionKey));
      }
      let failed = 0;
      for (const job of jobs) {
        try {
          await job();
        } catch {
          failed += 1;
        }
      }
      if (failed) throw new Error(`cleanUp: ${failed} of ${jobs.length} steps failed`);
    },
  };
}
