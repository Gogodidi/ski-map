import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { startDevServer } from '../dev-server.js';
import { describe, pickMap, readWatch, unpack } from '../family/status.js';
import { all } from '../family/text.js';

const PORT = 10012;
const HOUR = 3_600_000;
let azurite;
let dev;
let now = 1_800_000_000_000;

before(async () => {
  azurite = spawn('npx', ['azurite-table', '--inMemoryPersistence', '--silent', '--skipApiVersionCheck', '--tablePort', String(PORT)], {
    stdio: 'ignore',
    detached: true,
  });
  for (let i = 0; i < 50; i += 1) {
    try {
      await fetch(`http://127.0.0.1:${PORT}/`);
      break;
    } catch {
      await sleep(200);
    }
  }
  dev = await startDevServer(0, { clock: () => now, tablePort: PORT });
});
after(() => {
  dev?.server.close();
  process.kill(-azurite.pid);
});

const hash = (s) => createHash('sha256').update(s).digest('hex');
const phone = () => {
  const key = randomBytes(16).toString('base64url');
  return { key, id: hash(key), token: randomBytes(32).toString('base64url') };
};
async function call(method, path, token, body) {
  const res = await fetch(`${dev.url}/${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, json: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null };
}
const SPOT = { lat: 45.5724, lon: 6.8275, ele: 2100, accuracy: 8, ageMs: 2000 };
const state = (more) => ({ name: 'Eric', note: 'Arc 2000', tz: 'Europe/Paris', dueInMs: 4 * HOUR, graceMin: 30, battery: 71, ...more });
const put = (p, more) => call('PUT', `watch/${p.id}`, p.token, state(more));
const end = (p, safe) => call('POST', `watch/${p.id}/end`, p.token, { safe });
const view = (p) => call('GET', 'watch', p.key);
const row = (p) => dev.store.get(`w_${p.id}`, 'a_watch');

test('family sees the real position, its age, the planned return and nothing that could change the watch', async () => {
  const p = phone();
  assert.equal((await put(p, { location: SPOT })).status, 200);
  const seen = (await view(p)).json;
  assert.deepEqual(seen, {
    now, status: 'active', name: 'Eric', note: 'Arc 2000', tz: 'Europe/Paris', dueAt: now + 4 * HOUR, graceMin: 30, seenAt: now, battery: 71,
    location: { lat: 45.5724, lon: 6.8275, ele: 2100, accuracy: 8, at: now - 2000 },
  });
  const stored = JSON.stringify(await row(p));
  assert.equal(stored.includes(p.key) || stored.includes(p.token), false);
});

test('the link only reads; guesses and other phones get nothing', async () => {
  const p = phone();
  const other = phone();
  await put(p, { location: SPOT });
  for (const token of [undefined, p.key, other.token, 'x'.repeat(43)]) {
    assert.equal((await call('PUT', `watch/${p.id}`, token, state())).status, 401);
    assert.equal((await call('POST', `watch/${p.id}/end`, token, {})).status, 401);
  }
  for (const token of [undefined, p.token, p.id, other.key, 'x'.repeat(22)]) assert.equal((await call('GET', 'watch', token)).status, 404);
  assert.equal((await call('GET', `watch/${p.id}`, p.key)).status, 404);
  assert.equal((await call('PUT', "watch/' or '1", p.token, state())).status, 404);
  assert.equal((await view(p)).json.location.lat, 45.5724);
});

test('only the last position is kept, and an older one never replaces it', async () => {
  const p = phone();
  await put(p, { location: SPOT });
  now += 60_000;
  await put(p, { location: { ...SPOT, lat: 45.58, ele: undefined } });
  await put(p, { location: { ...SPOT, lat: 45.1, ageMs: 50_000 } });
  await put(p);
  const { location } = (await view(p)).json;
  assert.deepEqual([location.lat, location.ele, location.at], [45.58, null, now - 2000]);
  assert.equal(JSON.stringify(await row(p)).includes('45.57'), false);
});

test('back safely: family is told, and the position is gone', async () => {
  const p = phone();
  await put(p, { location: SPOT });
  assert.equal((await end(p, true)).status, 204);
  assert.deepEqual((await view(p)).json, { now, status: 'safe', name: 'Eric', tz: 'Europe/Paris', endedAt: now });
  const stored = await row(p);
  for (const field of ['lat', 'lon', 'at', 'ele', 'note', 'battery']) assert.equal(stored[field], undefined);
  // An upload that was still on its way does not bring it back.
  assert.deepEqual((await put(p, { location: SPOT })).json, { error: 'watch_ended' });
  assert.equal((await view(p)).json.status, 'safe');
});

test('turning the link off wipes everything at once, also before or after the first upload', async () => {
  const p = phone();
  await put(p, { location: SPOT });
  assert.equal((await end(p, false)).status, 204);
  assert.equal((await end(p, true)).status, 204);
  assert.deepEqual((await view(p)).json, { now, status: 'ended' });
  const stored = await row(p);
  for (const field of ['lat', 'name', 'note', 'tz']) assert.equal(stored[field], undefined);

  const late = phone();
  assert.equal((await end(late, false)).status, 204);
  assert.equal((await put(late, { location: SPOT })).status, 410);

  const both = phone();
  await put(both);
  await Promise.all([...Array(6)].map(() => put(both, { location: SPOT })).concat(end(both, false)));
  assert.deepEqual((await view(both)).json, { now, status: 'ended' });
});

test('the link runs out 24 hours after the planned return, and the clean-up deletes it', async () => {
  const p = phone();
  const longer = phone();
  await put(p, { location: SPOT, dueInMs: HOUR });
  await put(longer, { location: SPOT, dueInMs: 3 * HOUR });
  now += 24.9 * HOUR;
  // Overdue: the last position is exactly what a search needs.
  assert.equal((await view(p)).json.location.lat, 45.5724);
  now += 0.2 * HOUR;
  assert.equal((await view(p)).status, 404);
  await dev.api.cleanUp();
  assert.equal(await row(p), null);
  assert.equal((await view(longer)).status, 200);
  assert.equal((await put(p, { dueInMs: -24.1 * HOUR })).status, 400);
  assert.equal((await put(p, { dueInMs: 25 * HOUR })).status, 400);
});

test('the planned return moves when it is extended but does not wobble', async () => {
  const p = phone();
  await put(p, { dueInMs: HOUR });
  const { dueAt } = (await view(p)).json;
  now += 10_000;
  await put(p, { dueInMs: HOUR - 10_000 + 900 });
  assert.equal((await view(p)).json.dueAt, dueAt);
  await put(p, { dueInMs: 2 * HOUR, sos: true });
  const seen = (await view(p)).json;
  assert.deepEqual([seen.dueAt, seen.status], [now + 2 * HOUR, 'sos']);
});

test('bad input is refused or cleaned', async () => {
  const p = phone();
  for (const more of [{ name: ' ' }, { dueInMs: 'soon' }, { location: { lat: 91, lon: 0, ageMs: 0 } }, { location: { ...SPOT, ageMs: -1 } }]) {
    assert.equal((await put(p, more)).status, 400);
  }
  assert.equal((await put(p, { name: 'x'.repeat(99), note: 'n'.repeat(999), tz: 'Mars/Olympus', battery: 500 })).status, 200);
  const seen = (await view(p)).json;
  assert.deepEqual([seen.name.length, seen.note.length, seen.tz, seen.battery], [24, 200, '', null]);
});

test('the page comes from this service alone and is kept out of search engines', async () => {
  const page = await call('GET', 'family');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'.*connect-src 'self'/);
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.match(page.headers.get('x-robots-tag'), /noindex/);
  for (const path of ['family/app.js', 'family/status.js', 'family/text.js', 'family/map.js', 'family/style.css']) {
    const file = await call('GET', path);
    assert.equal(file.status, 200);
    // Links to Google, Apple and OpenStreetMap are for people to click; nothing is loaded from elsewhere.
    assert.doesNotMatch(file.text, /(?:src|fetch\(|import[^;]*from|url\()\s*=?\s*['"`(]?https?:/);
  }
  for (const path of ['family/../src/api.js', 'family/%2e%2e/src/api.js', 'family/index.json', 'family/maps/../app.js']) {
    assert.equal((await call('GET', path)).status === 200 && path.includes('src'), false);
  }
});

test('the page says when a position is not live and when someone is overdue', () => {
  const at = (minutesOld, more = {}) => ({ status: 'active', dueAt: now + HOUR, graceMin: 30, seenAt: now, location: { at: now - minutesOld * 60_000 }, ...more });
  assert.deepEqual([0, 2, 4, 11].map((m) => readWatch(at(m), now).fix), ['fresh', 'fresh', 'aging', 'stale']);
  assert.equal(readWatch({ ...at(0), location: null }, now).fix, 'none');
  assert.deepEqual([-1, 0, 29, 30].map((m) => readWatch(at(0, { dueAt: now - m * 60_000 }), now).kind), ['active', 'late', 'late', 'overdue']);
  assert.equal(readWatch(at(0, { status: 'sos' }), now).kind, 'sos');
  assert.equal(readWatch(null, now).kind, 'none');
  // Overdue only on the service's word, not because this page has been offline since.
  const due = at(0, { dueAt: now - 31 * 60_000 });
  assert.deepEqual([0, 60, 600, 3600].map((s) => readWatch(due, now, now - s * 1000).kind), ['overdue', 'overdue', 'unsure', 'unsure']);
  assert.equal(readWatch(at(0, { dueAt: now - 120 * 60_000 }), now, now - 600_000).kind, 'overdue');
  const keys = Object.keys(all.en).sort();
  for (const text of Object.values(all)) assert.deepEqual(Object.keys(text).sort(), keys);
});

test('it picks the right map and names what is close', () => {
  const maps = [{ id: 'a', bbox: [6, 45, 7, 46] }, { id: 'b', bbox: [6.7, 45.5, 6.9, 45.6] }];
  assert.equal(pickMap(maps, { lat: 45.56, lon: 6.81 }).id, 'b');
  assert.equal(pickMap(maps, { lat: 25, lon: 121 }), null);
  const map = { runs: [{ n: 'Near', points: unpack([683000, 4557000, 100, 0]) }, { n: 'Far', points: unpack([684000, 4557000, 100, 0]) }], lifts: [], places: [{ kind: 'village', name: 'Arc 2000', lat: 45.572, lon: 6.832 }] };
  const found = describe(map, { lat: 45.5702, lon: 6.8305 });
  assert.deepEqual([found.place.name, found.line.n], ['Arc 2000', 'Near']);
  assert.equal(describe(map, { lat: 45.58, lon: 6.8305 }).line, null);
});

test('deploying makes the maps first', () => {
  assert.match(readFileSync(new URL('../deploy.sh', import.meta.url), 'utf8'), /node build-maps\.mjs\ncp -R src family join /);
});
