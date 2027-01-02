import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { startDevServer } from '../dev-server.js';

let azurite;
let dev;
let now = 1_800_000_000_000;
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(9000, 7)]).toString('base64');
const SPOT = { lat: 45.5724, lon: 6.8275, ele: 2100, heading: 90, ageMs: 2000 };

before(async () => {
  azurite = spawn('npx', ['azurite-table', '--inMemoryPersistence', '--silent', '--skipApiVersionCheck'], {
    stdio: 'inherit',
    detached: true,
  });
  for (let i = 0; i < 50; i += 1) {
    try {
      await fetch('http://127.0.0.1:10002/');
      break;
    } catch {
      await sleep(200);
    }
  }
  dev = await startDevServer(0, { clock: () => now });
});
after(() => {
  dev?.server.close();
  process.kill(-azurite.pid);
});

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${dev.url}/${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const type = res.headers.get('content-type') ?? '';
  const raw = Buffer.from(await res.arrayBuffer());
  return { status: res.status, raw, type, json: type.includes('json') && raw.length ? JSON.parse(raw) : null };
}
const create = async (name = 'Eric') => (await call('POST', 'teams', { body: { name: 'Les Arcs', profile: { name } } })).json;
const join = (code, profile) => call('POST', `teams/${code}/members`, { body: { profile } });

test('teammates see each other, with name, avatar and real position', async () => {
  const a = await create();
  assert.match(a.team.code, /^[A-HJ-NP-Z2-9]{6}$/);
  const joined = await join(a.team.code, { name: '小美 🎿', emoji: '🦊', photo: JPEG });
  assert.equal(joined.status, 201);
  const b = joined.json;
  assert.notEqual(a.members[0].color, b.members[1].color);

  await call('POST', `teams/${a.team.code}/sync`, { token: a.token, body: { location: SPOT } });
  const seen = (await call('POST', `teams/${a.team.code}/sync`, { token: b.token, body: {} })).json;
  const eric = seen.members.find((m) => m.id === a.me);
  assert.deepEqual([eric.name, eric.location.lat, eric.location.at], ['Eric', 45.5724, now - 2000]);
  assert.equal(JSON.stringify(seen).includes('okenHash'), false);

  const mei = seen.members.find((m) => m.id === b.me);
  assert.deepEqual([mei.name, mei.emoji, mei.photo.length], ['小美 🎿', '🦊', 16]);
  const photo = await call('GET', `teams/${a.team.code}/members/${b.me}/photo`, { token: a.token });
  assert.deepEqual([photo.type, photo.raw.toString('base64')], ['image/jpeg', JPEG]);
});

test('outsiders and members of other teams get nothing', async () => {
  const a = await create();
  const other = await create('Mallory');
  for (const token of [undefined, 'x'.repeat(43), other.token]) {
    for (const [method, path] of [
      ['POST', 'sync'], ['PUT', 'me'], ['DELETE', 'me'], ['DELETE', 'me/location'], ['POST', 'captain'],
      ['GET', `members/${a.me}/photo`], ['DELETE', `members/${a.me}`], ['DELETE', ''],
    ]) {
      const res = await call(method, `teams/${a.team.code}/${path}`, {
        token, body: method === 'POST' || method === 'PUT' ? { profile: { name: 'x' }, memberId: a.me } : undefined,
      });
      assert.deepEqual([method, path, res.status], [method, path, 401]);
    }
  }
  assert.equal((await call('GET', `teams/${a.team.code}`, { token: a.token })).status, 404);
  assert.equal((await call('POST', "teams/A' or '1/sync", { token: a.token, body: {} })).status, 404);
});

test('stopping deletes the position, leaving deletes the member, the last one out deletes the team', async () => {
  const a = await create();
  const b = (await join(a.team.code, { name: 'B' })).json;
  const path = `teams/${a.team.code}`;
  await call('POST', `${path}/sync`, { token: a.token, body: { location: SPOT } });
  assert.equal((await call('DELETE', `${path}/me/location`, { token: a.token })).status, 204);
  let seen = (await call('POST', `${path}/sync`, { token: b.token, body: {} })).json;
  assert.equal(seen.members[0].location, null);

  assert.equal((await call('DELETE', `${path}/me`, { token: a.token })).status, 204);
  seen = (await call('POST', `${path}/sync`, { token: b.token, body: {} })).json;
  assert.deepEqual([seen.members.length, seen.team.captainId], [1, b.me]);
  assert.equal((await call('POST', `${path}/sync`, { token: a.token, body: { location: SPOT } })).status, 401);

  await call('DELETE', `${path}/me`, { token: b.token });
  assert.equal((await join(a.team.code, { name: 'C' })).status, 404);
});

test('profile: rename, swap and remove the photo', async () => {
  const a = await create();
  const path = `teams/${a.team.code}/me`;
  let me = (await call('PUT', path, { token: a.token, body: { profile: { name: '  New\u202e  name ', emoji: '👨‍👩‍👧x', photo: JPEG } } })).json.members[0];
  assert.deepEqual([me.name, me.emoji, me.photo.length], ['New name', '👨‍👩‍👧', 16]);
  me = (await call('PUT', path, { token: a.token, body: { profile: { name: 'Keep' } } })).json.members[0];
  assert.equal(me.photo.length, 16);
  me = (await call('PUT', path, { token: a.token, body: { profile: { name: 'Keep', photo: null } } })).json.members[0];
  assert.equal(me.photo, '');
  assert.equal((await call('GET', `teams/${a.team.code}/members/${a.me}/photo`, { token: a.token })).status, 404);
  const bad = async (profile) => (await call('PUT', path, { token: a.token, body: { profile } })).status;
  assert.equal(await bad({ name: ' ' }), 400);
  assert.equal(await bad({ name: 'x', photo: Buffer.from('<svg onload=1>').toString('base64') }), 400);
  assert.equal(await bad({ name: 'x', photo: Buffer.concat([Buffer.from([255, 216, 255]), Buffer.alloc(50_000)]).toString('base64') }), 413);
  assert.equal((await call('PUT', path, { token: a.token, body: '{' })).status, 400);
});

test('only the captain can remove members, hand over or disband', async () => {
  const a = await create();
  const b = (await join(a.team.code, { name: 'B' })).json;
  const path = `teams/${a.team.code}`;
  assert.equal((await call('DELETE', `${path}/members/${a.me}`, { token: b.token })).status, 403);
  assert.equal((await call('DELETE', path, { token: b.token })).status, 403);
  assert.equal((await call('POST', `${path}/captain`, { token: a.token, body: { memberId: b.me } })).json.team.captainId, b.me);
  assert.equal((await call('DELETE', `${path}/members/${a.me}`, { token: b.token })).json.members.length, 1);
  assert.equal((await call('POST', `${path}/sync`, { token: a.token, body: {} })).status, 401);
  assert.equal((await call('DELETE', path, { token: b.token })).status, 204);
  assert.equal((await join(a.team.code, { name: 'C' })).status, 404);
});

test('bad positions are refused and an older fix never replaces a newer one', async () => {
  const a = await create();
  const sync = (location) => call('POST', `teams/${a.team.code}/sync`, { token: a.token, body: { location } });
  for (const bad of [{ lat: 91, lon: 0 }, { lat: '1', lon: 0 }, { lat: 1 }]) assert.equal((await sync(bad)).status, 400);
  await sync({ ...SPOT, ageMs: 0 });
  assert.equal((await sync({ lat: 1, lon: 1, ageMs: 60_000 })).json.members[0].location.lat, SPOT.lat);
});

test('positions disappear after 24 hours and idle teams after 90 days', async () => {
  const a = await create();
  const sync = (body) => call('POST', `teams/${a.team.code}/sync`, { token: a.token, body });
  await sync({ location: SPOT });
  now += 25 * 3600_000;
  assert.equal((await sync({})).json.members[0].location, null);
  await dev.api.cleanUp();
  now -= 25 * 3600_000;
  assert.equal((await sync({})).json.members[0].location, null, 'the row itself is gone');
  now += 92 * 24 * 3600_000;
  await dev.api.cleanUp();
  assert.equal((await sync({})).status, 401);
});

test('a team holds 20 people, also when they join at once, and guessing codes is slowed down', async () => {
  const a = await create();
  const results = await Promise.all(Array.from({ length: 24 }, (_, i) => join(a.team.code, { name: `P${i}` })));
  const ok = results.filter((r) => r.status === 201).length;
  const size = (await call('POST', `teams/${a.team.code}/sync`, { token: a.token, body: {} })).json.members.length;
  assert.equal(size, ok + 1);
  assert.ok(size <= 20 && size >= 2, `size ${size}`);
  for (let i = size; i < 20; i += 1) assert.equal((await join(a.team.code, { name: 'more' })).status, 201);
  assert.equal((await join(a.team.code, { name: 'late' })).status, 409);
  let last;
  for (let i = 0; i < 25; i += 1) last = await join('ZZZZZ2', { name: 'x' });
  assert.equal(last.status, 429);
});
