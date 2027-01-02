import { cleanText, fail, inRange } from './common.js';

/**
 * A meeting point: a place and a time, for the teammates that one member picked. Only they see it.
 *   c_<id>  by, at, resort, place (JSON), rev, cancelled, people (JSON), expiresAt
 * `people` maps a member's id to their answer and the newest `rev` that reached their phone, so the
 * person who asked can tell "no answer yet" from "has not arrived".
 * The phone picks the id. That makes every call safe to repeat after a lost answer.
 */
const HOUR_MS = 60 * 60 * 1000;
/** How long it stays after the meeting time, for those who are late. */
export const MEETUP_KEEP_MS = 3 * HOUR_MS;
const MAX_AHEAD_MS = 30 * 24 * HOUR_MS;
const MAX_LATE_MS = 10 * 60 * 1000;
const MAX_PER_TEAM = 40;
const ID_RE = /^[a-f0-9]{16}$/;
const FIELDS = ['partitionKey', 'rowKey', 'by', 'at', 'resort', 'place', 'rev', 'cancelled', 'people', 'expiresAt'];

const memberId = (row) => row.rowKey.slice(2);
const plain = (row) => Object.fromEntries(FIELDS.filter((f) => row[f] !== undefined).map((f) => [f, row[f]]));

export const isMeetup = (row) => row.rowKey.startsWith('c_');

function parse(body, ctx, now) {
  const { place, resort } = body;
  const name = cleanText(place?.name, 60);
  if (!name || !inRange(place.lat, -90, 90) || !inRange(place.lon, -180, 180)) fail(400, 'bad_place');
  if (typeof resort !== 'string' || !/^[a-z0-9_-]{1,64}$/.test(resort)) fail(400, 'bad_resort');
  if (!inRange(body.at, now - MAX_LATE_MS, now + MAX_AHEAD_MS)) fail(400, 'bad_time');
  const members = new Set(ctx.state.members.map(memberId));
  // Someone may have left the team while the request waited for a signal: the others still get it.
  const invite = Array.isArray(body.invite) ? [...new Set(body.invite)].filter((id) => members.has(id) && id !== ctx.id) : [];
  if (!invite.length) fail(400, 'nobody_invited');
  return { at: Math.round(body.at), resort, place: JSON.stringify({ name, lat: place.lat, lon: place.lon }), invite };
}

export function meetupsFor(state, meId, now) {
  const members = new Set(state.members.map(memberId));
  return state.meetups
    .filter((row) => row.expiresAt > now)
    .map((row) => ({ row, people: JSON.parse(row.people) }))
    .filter(({ row, people }) => row.by === meId || Object.hasOwn(people, meId))
    .map(({ row, people }) => ({
      id: memberId(row),
      by: row.by,
      at: row.at,
      resort: row.resort,
      place: JSON.parse(row.place),
      rev: row.rev,
      // Nobody can change or cancel it any more once the person who asked has left.
      cancelled: row.cancelled || !members.has(row.by),
      people: Object.entries(people)
        .filter(([id]) => members.has(id))
        .map(([id, p]) => ({ id, answer: p.answer, seen: p.seen })),
    }))
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}

/** `team` holds what api.js already does for teams. */
export function createMeetups(store, team) {
  /** Reads, changes and writes one row, again when two answers arrive in the same moment. */
  async function change(code, id, edit) {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const row = await store.get(code, `c_${id}`);
      if (!row) fail(404, 'no_meetup');
      const next = edit(row, JSON.parse(row.people));
      if (!next || (await store.replace({ ...plain(row), ...next }, row.etag))) return;
    }
    fail(503, 'try_again');
  }

  /** Tells the phones of `to`, leaving out anyone who has said no to what it is about. */
  const tell = (ctx, code, id, event, row, to) =>
    team.push.send(code, { from: ctx.id, who: ctx.me.name, to, event, id, at: row.at, until: row.at + MEETUP_KEEP_MS });
  const notDeclined = (people) => Object.keys(people).filter((p) => people[p].answer !== 'no');

  async function answerWith(req, code, now) {
    const ctx = await team.auth(req, code);
    return { status: 200, json: team.view(ctx.state, ctx.id, now) };
  }

  async function save(req, body, code, id, now) {
    const ctx = await team.auth(req, code);
    const { invite, ...wanted } = parse(body, ctx, now);
    const rowKey = `c_${id}`;
    const fresh = () => ({ answer: '', seen: 0 });
    if (!ctx.state.meetups.some((row) => row.rowKey === rowKey)) {
      if (ctx.state.meetups.filter((row) => row.expiresAt > now).length >= MAX_PER_TEAM) fail(409, 'too_many_meetups');
      const people = JSON.stringify(Object.fromEntries(invite.map((p) => [p, fresh()])));
      const row = { partitionKey: code, rowKey, by: ctx.id, ...wanted, rev: 1, cancelled: false, people, expiresAt: wanted.at + MEETUP_KEEP_MS };
      if (await store.insert(row)) {
        await tell(ctx, code, id, 'invite', row, invite);
        return answerWith(req, code, now);
      }
    }
    let news = null;
    await change(code, id, (row, people) => {
      if (row.by !== ctx.id) fail(403, 'not_yours');
      if (row.cancelled) fail(409, 'meetup_cancelled');
      news = null;
      const moved = Object.keys(wanted).some((key) => row[key] !== wanted[key]);
      const sameInvite = invite.length === Object.keys(people).length && invite.every((p) => Object.hasOwn(people, p));
      if (!moved && sameInvite) return null;
      const next = Object.fromEntries(invite.map((p) => [p, Object.hasOwn(people, p) ? people[p] : fresh()]));
      news = {
        at: row.at,
        added: invite.filter((p) => !Object.hasOwn(people, p)),
        kept: moved ? notDeclined(people).filter((p) => invite.includes(p)) : [],
        dropped: notDeclined(people).filter((p) => !invite.includes(p)),
      };
      return { ...wanted, rev: row.rev + (moved ? 1 : 0), people: JSON.stringify(next), expiresAt: wanted.at + MEETUP_KEEP_MS };
    });
    if (news) {
      await Promise.all([
        tell(ctx, code, id, 'invite', wanted, news.added),
        tell(ctx, code, id, 'change', wanted, news.kept),
        // For them it no longer takes place.
        tell(ctx, code, id, 'cancel', { at: news.at }, news.dropped),
      ]);
    }
    return answerWith(req, code, now);
  }

  async function cancel(req, code, id, now) {
    const ctx = await team.auth(req, code);
    let news = null;
    await change(code, id, (row, people) => {
      if (row.by !== ctx.id) fail(403, 'not_yours');
      // Kept, so that phones without a signal now still hear about it.
      news = row.cancelled ? null : { at: row.at, to: notDeclined(people) };
      return news && { cancelled: true, rev: row.rev + 1 };
    });
    if (news) await tell(ctx, code, id, 'cancel', news, news.to);
    return answerWith(req, code, now);
  }

  /** `answer` is yes or no. Without one, the phone only says which version has arrived. */
  async function answer(req, body, code, id, now) {
    const ctx = await team.auth(req, code);
    if (!Number.isInteger(body.rev) || body.rev < 1) fail(400, 'bad_rev');
    if (body.answer !== undefined && !['yes', 'no'].includes(body.answer)) fail(400, 'bad_answer');
    let news = null;
    await change(code, id, (row, people) => {
      news = null;
      if (!Object.hasOwn(people, ctx.id)) fail(404, 'no_meetup');
      const old = people[ctx.id];
      const mine = { answer: body.answer ?? old.answer, seen: Math.max(old.seen, Math.min(body.rev, row.rev)) };
      if (mine.answer === old.answer && mine.seen === old.seen) return null;
      if (mine.answer !== old.answer && !row.cancelled) news = row;
      return { people: JSON.stringify({ ...people, [ctx.id]: mine }) };
    });
    if (news) await tell(ctx, code, id, body.answer, news, [news.by]);
    return answerWith(req, code, now);
  }

  return {
    /** Null when the call is not about meeting points. */
    async route(method, parts, req, body, code, now) {
      if (parts[0] !== 'meetups') return null;
      const [, id, what] = parts;
      if (ID_RE.test(id ?? '')) {
        if (parts.length === 2 && method === 'PUT') return save(req, body, code, id, now);
        if (parts.length === 2 && method === 'DELETE') return cancel(req, code, id, now);
        if (parts.length === 3 && what === 'answer' && method === 'POST') return answer(req, body, code, id, now);
      }
      return fail(404, 'not_found');
    },
  };
}
