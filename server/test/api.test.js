import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { startDevServer } from '../dev-server.js';
import { clientKey, createApi } from '../src/api.js';

let azurite;
let dev;
let now = 1_800_000_000_000;
/** A JPEG header that claims this size, and some bytes. */
const jpeg = (width, height, bytes = 9000) => Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 17, 0]),
  Buffer.from([0xff, 0xda, 0, 2]), Buffer.alloc(bytes, 7),
]).toString('base64');
const JPEG = jpeg(192, 192);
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
  assert.equal(await bad({ name: 'x', photo: jpeg(192, 192, 50_000) }), 413);
  assert.equal(await bad({ name: 'x', photo: jpeg(10_000, 10_000) }), 400, 'small file, huge picture');
  const good = Buffer.from(JPEG, 'base64');
  for (const marker of [0x01, 0xd0, 0xff]) {
    // Decoders skip these without a length, so they would read on at a different place.
    const sneaky = Buffer.concat([good.subarray(0, 2), Buffer.from([0xff, marker, 0, 4, 0, 0]), good.subarray(2)]);
    assert.equal(await bad({ name: 'x', photo: sneaky.toString('base64') }), 400);
  }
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
  for (const bad of [{ lat: 91, lon: 0 }, { lat: '1', lon: 0 }, { lat: 1 }, { ...SPOT, ageMs: 25 * 3600_000 }, { lat: 1, lon: 1 }]) assert.equal((await sync(bad)).status, 400);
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

/** An API whose store waits at one step, so that another request can get in between. */
function paused(step) {
  const { store } = dev;
  const wrapped = Object.create(store);
  let release;
  let reached;
  const arrived = new Promise((r) => { reached = r; });
  const go = new Promise((r) => { release = r; });
  let first = true;
  wrapped[step] = async (...args) => {
    if (first) {
      first = false;
      reached();
      await go;
    }
    return store[step](...args);
  };
  const api = createApi(wrapped, { clock: () => now });
  const handle = (method, path, token, body) => api.handle({
    method, path, ip: 'x', header: () => `Bearer ${token}`, text: async () => JSON.stringify(body),
  });
  return { handle, arrived, release };
}

test('a position on its way in never survives turning sharing off, leaving or being removed', async () => {
  for (const end of ['me/location', 'me', 'kick']) {
    const a = await create();
    const b = (await join(a.team.code, { name: 'B' })).json;
    const path = `teams/${a.team.id}`;
    await call('POST', `${path}/sync`, { token: b.token, body: { location: SPOT } });
    now += 1000;
    const slow = paused('replace');
    const late = slow.handle('POST', `${path}/sync`, b.token, { location: SPOT });
    await slow.arrived;
    const ended = end === 'kick'
      ? await call('DELETE', `${path}/members/${b.me}`, { token: a.token })
      : await call('DELETE', `${path}/${end}`, { token: b.token });
    assert.ok(ended.status < 300);
    slow.release();
    assert.equal((await late).status, end === 'me/location' ? 200 : 401);
    const rows = await dev.store.readTeam(a.team.id);
    assert.equal(rows.some((r) => r.lat !== undefined), false, end);
  }
});

test('a new name while a position is on its way in keeps both', async () => {
  const a = await create();
  const path = `teams/${a.team.id}`;
  const slow = paused('replace');
  const sync = slow.handle('POST', `${path}/sync`, a.token, { location: SPOT });
  await slow.arrived;
  await call('PUT', `${path}/me`, { token: a.token, body: { profile: { name: 'Renamed' } } });
  slow.release();
  assert.equal((await sync).status, 200);
  const me = (await call('POST', `${path}/sync`, { token: a.token, body: {} })).json.members[0];
  assert.deepEqual([me.name, me.location.lat], ['Renamed', SPOT.lat]);
});

test('removing someone changes the invite code, and everyone else stays', async () => {
  const a = await create();
  const b = (await join(a.team.code, { name: 'B' })).json;
  const c = (await join(a.team.code, { name: 'C' })).json;
  const path = `teams/${a.team.id}`;
  const codes = [a.team.code];
  for (const gone of [b, c]) {
    const after = (await call('DELETE', `${path}/members/${gone.me}`, { token: a.token })).json;
    codes.push(after.team.code);
    for (const old of codes.slice(0, -1)) assert.equal((await join(old, { name: 'again' })).status, 404);
  }
  assert.equal(new Set(codes).size, 3);
  const d = await join(codes[2], { name: 'D' });
  assert.deepEqual([d.status, d.json.team.id, d.json.members.length], [201, a.team.id, 2]);
  now += 26 * 3600_000;
  await call('POST', `${path}/sync`, { token: a.token, body: {} });
  await dev.api.cleanUp();
  assert.equal((await join(codes[2], { name: 'E' })).status, 201, 'cleaning up keeps the code in use');
  assert.equal((await call('DELETE', path, { token: a.token })).status, 204);
  for (const code of codes) assert.equal((await join(code, { name: 'F' })).status, 404);
});

test('cleaning up removes what cut-off requests and uninstalled phones leave behind', async () => {
  const a = await create();
  const b = (await join(a.team.code, { name: 'B', photo: JPEG })).json;
  const lost = (await join(a.team.code, { name: 'Never got the answer' })).json;
  const path = `teams/${a.team.id}`;
  const sync = (who) => call('POST', `${path}/sync`, { token: who.token, body: {} });
  await sync(a);
  await sync(b);
  await dev.store.put({ partitionKey: a.team.id, rowKey: 'z_0000000000000000', at: now, data: new Uint8Array(3) });
  now += 2 * 24 * 3600_000;
  await dev.api.cleanUp();
  assert.ok(await dev.store.get(a.team.id, `b_${lost.me}`), 'no signal for two days is not gone');
  assert.equal(await dev.store.get(a.team.id, 'z_0000000000000000'), null);
  now += 6 * 24 * 3600_000;
  await dev.api.cleanUp();
  assert.equal((await sync(lost)).status, 401);
  assert.equal(await dev.store.get(a.team.id, 'z_0000000000000000'), null);
  assert.ok(await dev.store.get(a.team.id, `z_${b.me}`));
  now += 60 * 24 * 3600_000;
  await sync(a);
  now += 40 * 24 * 3600_000;
  await dev.api.cleanUp();
  assert.equal((await sync(a)).json.members.length, 1, 'B has not been in touch for 100 days');
  assert.equal(await dev.store.get(a.team.id, `z_${b.me}`), null);
});

test('someone who is back in touch during the clean-up stays', async () => {
  const a = await create();
  await call('POST', `teams/${a.team.id}/sync`, { token: a.token, body: {} });
  await call('PUT', `teams/${a.team.id}/me`, { token: a.token, body: { profile: { name: 'A', photo: JPEG } } });
  now += 91 * 24 * 3600_000;
  const { store } = dev;
  const wrapped = Object.create(store);
  wrapped.all = async function* all() {
    for await (const row of store.all()) yield row;
    await call('POST', `teams/${a.team.id}/sync`, { token: a.token, body: { location: SPOT } });
  };
  await createApi(wrapped, { clock: () => now }).cleanUp();
  assert.equal((await call('POST', `teams/${a.team.id}/sync`, { token: a.token, body: {} })).status, 200);
  assert.ok(await dev.store.get(a.team.id, `z_${a.me}`), 'and keeps the photo');
});

test('a position that arrives after sharing stopped is turned away, and sharing again works', async () => {
  const a = await create();
  const path = `teams/${a.team.id}`;
  const sync = (share) => call('POST', `${path}/sync`, { token: a.token, body: { location: SPOT, share } });
  assert.equal((await sync(a.share)).json.members[0].location.lat, SPOT.lat);
  await call('DELETE', `${path}/me/location`, { token: a.token });
  const late = (await sync(a.share)).json;
  assert.equal(late.members[0].location, null);
  assert.equal((await sync(late.share)).json.members[0].location.lat, SPOT.lat);
});

test('if removing someone fails halfway, the old code is dead and trying again works', async () => {
  const a = await create();
  const b = (await join(a.team.code, { name: 'B' })).json;
  const broken = Object.create(dev.store);
  broken.remove = async () => { throw new Error('storage down'); };
  const req = { method: 'DELETE', path: `teams/${a.team.id}/members/${b.me}`, ip: 'x', header: () => `Bearer ${a.token}` };
  await assert.rejects(createApi(broken, { clock: () => now }).handle(req));
  assert.equal((await join(a.team.code, { name: 'B again' })).status, 404);
  const retry = await call('DELETE', `teams/${a.team.id}/members/${b.me}`, { token: a.token });
  assert.equal(retry.json.members.length, 1);
  assert.equal((await join(retry.json.team.code, { name: 'C' })).status, 201);
});

test('two people leaving at once leave nothing behind', async () => {
  const a = await create();
  const b = (await join(a.team.code, { name: 'B', photo: JPEG })).json;
  await Promise.all([a, b].map((m) => call('DELETE', `teams/${a.team.id}/me`, { token: m.token })));
  assert.deepEqual(await dev.store.readTeam(a.team.id), []);
});

test('half an emoji in a name never reaches the others', async () => {
  const a = await create();
  const res = await call('PUT', `teams/${a.team.id}/me`, { token: a.token, body: '{"profile":{"name":"A\\ud83d"}}' });
  assert.ok(res.json.members[0].name.isWellFormed());
});

test('one person is one address, also on IPv6', () => {
  assert.equal(clientKey('9.9.9.9, 1.2.3.4:5678'), '1.2.3.4');
  assert.equal(clientKey('[::ffff:1.2.3.4]:80'), '1.2.3.4');
  const home = clientKey('[2001:db8:1:2:aaaa::1]:4000');
  assert.equal(home, '2001:db8:1:2');
  assert.equal(clientKey('2001:0db8:0001:0002:ffff:1:2:3'), home);
  assert.notEqual(clientKey('2001:db8:1:3::1'), home);
  assert.equal(clientKey(null), 'unknown');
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
  now += 11 * 60_000;
  // 100, because macOS turns away more than 128 connections opened in the same moment.
  const guesses = await Promise.all(Array.from({ length: 100 }, () => join('ZZZZZ2', { name: 'x' })));
  assert.equal(guesses.filter((r) => r.status === 404).length, 20, 'also when they are sent all at once');
});

test('everyone in a team gets the same Bluetooth key and a number of their own', async () => {
  now += 11 * 60 * 1000; // The test before used up the tries.
  const a = await create();
  const id = a.team.id;
  const sync = async (who, body = {}) => (await call('POST', `teams/${id}/sync`, { token: who.token, body })).json;
  const people = [a, ...(await Promise.all(['B', 'C', 'D', 'E'].map(async (name) => (await join(a.team.code, { name })).json)))];
  for (const p of people) await sync(p);
  const seen = await sync(a);
  assert.equal(seen.members.length, 5);
  assert.match(seen.team.rope, /^[0-9a-f]{32}$/);
  assert.equal(new Set(seen.members.map((m) => m.slot)).size, 5);

  const kicked = (await call('DELETE', `teams/${id}/members/${people[1].me}`, { token: a.token })).json;
  assert.notEqual(kicked.team.rope, seen.team.rope);
  // The number of someone who just left is not given to the next person.
  const free = seen.members.find((m) => m.id === people[1].me).slot;
  const next = (await join(kicked.team.code, { name: 'F' })).json;
  assert.notEqual(next.members.find((m) => m.id === next.me).slot, free);
});

test('a team from before Bluetooth pairing is prepared by the next sync, which keeps the position', async () => {
  const a = await create();
  const id = a.team.id;
  for (const rowKey of ['a_team', `b_${a.me}`]) {
    const { rope, slot, etag, timestamp, ...row } = await dev.store.get(id, rowKey);
    await dev.store.put(Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith('odata.'))));
  }
  const seen = (await call('POST', `teams/${id}/sync`, { token: a.token, body: { location: SPOT, share: 0 } })).json;
  assert.match(seen.team.rope, /^[0-9a-f]{32}$/);
  assert.ok(Number.isInteger(seen.members[0].slot));
  assert.equal(seen.members[0].location.lat, SPOT.lat);
});

test('a call for help gets through without a position and ends with the stop', async () => {
  const a = await create();
  const sync = async (body) => (await call('POST', `teams/${a.team.id}/sync`, { token: a.token, body })).json.members[0];
  now += 1000;
  const called = await sync({ share: 0, sos: true });
  assert.deepEqual([called.sos, called.location, called.saidAt], [true, null, now]);
  const at = now;
  now += 10_000;
  assert.equal((await sync({ share: 0, sos: true })).saidAt, at, 'saying it again changes nothing');
  assert.equal((await sync({ share: 0, sos: true, location: { ...SPOT, ageMs: 0 } })).location.lat, SPOT.lat);
  // An older fix is not taken, but taking the call back is.
  const ended = await sync({ share: 0, sos: false, location: { ...SPOT, lat: 1, ageMs: 60_000 } });
  assert.deepEqual([ended.sos, ended.location.lat], [false, SPOT.lat]);
  await sync({ share: 0, sos: true });
  now += 1000;
  await call('DELETE', `teams/${a.team.id}/me/location`, { token: a.token });
  const late = await sync({ share: 0, sos: true });
  assert.deepEqual([late.sos, late.location, late.saidAt], [false, null, now], 'was under way when it stopped');
});
