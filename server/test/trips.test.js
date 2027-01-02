import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { startDevServer } from '../dev-server.js';
import { TEXT, appLink, device, codeFrom, dates, length } from '../join/text.js';

const PORT = 10013;
const DAY = 24 * 3600_000;
let azurite;
let dev;
let now = Date.parse('2027-01-02T08:00:00Z');

before(async () => {
  azurite = spawn('npx', ['azurite-table', '--inMemoryPersistence', '--silent', '--skipApiVersionCheck', '--tablePort', String(PORT)], {
    stdio: 'inherit',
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
  dev = await startDevServer(0, { clock: () => now, tablePort: PORT, table: 'trips' });
});
after(() => {
  dev?.server.close();
  process.kill(-azurite.pid);
});

async function call(method, path, token, body) {
  const res = await fetch(`${dev.url}/${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, text, json: text && res.headers.get('content-type').includes('json') ? JSON.parse(text) : null };
}
const TRIP = { resort: 'paradiski', start: '2027-02-13', end: '2027-02-20' };
const create = async (trip = TRIP) => (await call('POST', 'teams', null, { name: 'Les Arcs 2027', trip, profile: { name: 'Eric' } })).json;
const join = async (code, name) => (await call('POST', `teams/${code}/members`, null, { profile: { name }, trip: true })).json;
const HOTEL = { id: 'way/12', name: 'Hôtel Aiguille Rouge', lat: 45.5724, lon: 6.8275 };
const ROUTE = {
  id: 'r1', name: 'Morning', resortId: 'paradiski', createdAt: 1, updatedAt: 2,
  stops: [{ kind: 'lift', name: 'Transarc', level: 0, ids: ['way/1'] }, { kind: 'piste', name: 'Aigle', level: 1.5, ids: ['way/2', 'way/3'] }],
  start: HOTEL, end: HOTEL,
};

test('friends join a trip and everyone keeps their own lodging', async () => {
  const a = await create();
  assert.deepEqual(a.trip, TRIP);
  const b = await join(a.team.code, 'Mei');
  const path = `teams/${a.team.id}`;
  await call('PUT', `${path}/me/lodging`, a.token, { stay: HOTEL, days: {} });
  const chalet = { name: 'Chalet', lat: 45.6, lon: 6.8 };
  const saved = await call('PUT', `${path}/me/lodging`, b.token, { stay: chalet, days: { '2027-02-15': HOTEL } });
  assert.equal(saved.status, 200);
  const seen = (await call('GET', `${path}/trip`, a.token)).json;
  const byId = Object.fromEntries(seen.members.map((m) => [m.id, m]));
  assert.deepEqual(byId[a.me].stay, HOTEL);
  assert.deepEqual([byId[b.me].stay, byId[b.me].stays], [chalet, { '2027-02-15': HOTEL }]);
  // A new name or a position keeps the lodging, and the trip shows no positions.
  await call('PUT', `${path}/me`, b.token, { profile: { name: 'Mei 2' } });
  await call('POST', `${path}/sync`, b.token, { location: { lat: 45, lon: 6, ageMs: 0 } });
  const again = (await call('GET', `${path}/trip`, a.token)).json.members.find((m) => m.id === b.me);
  assert.deepEqual([again.name, again.stay.name, 'location' in again], ['Mei 2', 'Chalet', false]);
});

test('the group plans each day, and nobody overwrites what they have not seen', async () => {
  const a = await create();
  const b = await join(a.team.code, 'Mei');
  const day = `teams/${a.team.id}/trip/days/2027-02-14`;
  const first = await call('PUT', day, a.token, { note: 'Easy start', route: ROUTE, rev: 0 });
  assert.equal(first.status, 200);
  const plan = first.json.trip.days['2027-02-14'];
  assert.deepEqual([plan.note, plan.rev, plan.by, plan.route.stops[1].ids], ['Easy start', 1, a.me, ['way/2', 'way/3']]);
  assert.deepEqual([plan.route.start, plan.route.end], [null, null], "a route never carries its author's lodging");
  assert.equal((await call('PUT', day, b.token, { note: 'Mine', rev: 0 })).status, 409);
  assert.equal((await call('PUT', day, b.token, { note: 'Mine', route: null, rev: 1 })).json.trip.days['2027-02-14'].route, null);
  const both = await Promise.all([a, b].map((m) => call('PUT', day, m.token, { note: 'x', rev: 2 })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  for (const date of ['2027-02-12', '2027-02-30', '2027-02-21']) {
    assert.equal((await call('PUT', `teams/${a.team.id}/trip/days/${date}`, a.token, { rev: 0 })).status, 400, date);
  }
});

test('the leaderboard shows the totals of those who share them, until they stop', async () => {
  const a = await create();
  const b = await join(a.team.code, 'Mei');
  const path = `teams/${a.team.id}`;
  const member = async (who) => (await call('GET', `${path}/trip`, a.token)).json.members.find((m) => m.id === who.me);
  const scoresOf = async (who) => (await member(who)).scores;
  const day = { runs: 12, drop: 5400, distance: 31200, time: 18000, speed: 62.8, addedRuns: 2, addedDrop: 600 };
  const season = { days: 9, runs: 90, drop: 48000, distance: 260000, time: 150000, speed: 71.5, bestDrop: 7000, bestDistance: 38000 };
  const days = { '2027-02-14': day };
  const seasons = { 2026: season };
  // An update alone never makes anyone share.
  assert.equal((await call('PUT', `${path}/me/scores`, b.token, { days })).status, 200);
  assert.equal(await scoresOf(b), null);
  // Anything besides the totals is dropped, and days outside the trip are not shown.
  await call('PUT', `${path}/me/scores`, b.token, {
    join: true,
    days: { '2027-02-14': { ...day, drop: 5400.4, speed: 62.83, lat: 45, startedAt: 5 }, '2027-03-01': day },
    seasons: { 2026: { ...season, lat: 45 } },
  });
  assert.deepEqual(await scoresOf(b), days);
  assert.deepEqual((await member(b)).seasons, seasons);
  assert.deepEqual([await scoresOf(a), (await member(a)).seasons], [null, {}]);
  const more = { '2027-02-14': day, '2027-02-15': { ...day, runs: 3 } };
  assert.deepEqual((await call('PUT', `${path}/me/scores`, b.token, { days: more, seasons })).json.members[1].scores, more);
  // Positions, a stop and a new name leave them alone, and a sync does not carry them.
  const synced = await call('POST', `${path}/sync`, b.token, { location: { lat: 45, lon: 6, ageMs: 0 } });
  assert.equal(synced.text.includes('5400'), false);
  await call('DELETE', `${path}/me/location`, b.token);
  await call('PUT', `${path}/me`, b.token, { profile: { name: 'Mei 2' } });
  assert.deepEqual(await scoresOf(b), more);
  // Stopping wins over an update that arrives late.
  assert.equal((await call('DELETE', `${path}/me/scores`, b.token)).status, 200);
  await call('PUT', `${path}/me/scores`, b.token, { days: more, seasons });
  assert.deepEqual([await scoresOf(b), (await member(b)).seasons], [null, {}]);
  // Someone without a day yet shares too.
  await call('PUT', `${path}/me/scores`, a.token, { join: true, days: {} });
  assert.deepEqual(await scoresOf(a), {});
  const refused = async (body) => assert.equal((await call('PUT', `${path}/me/scores`, a.token, { join: true, ...body })).status, 400, JSON.stringify(body));
  for (const bad of [{ ...day, runs: -1 }, { ...day, drop: '5' }, { ...day, speed: 900 }, { runs: 1 }, null]) await refused({ days: { '2027-02-14': bad } });
  for (const bad of [{ ...season, days: 400 }, { ...season, bestDrop: 60_000 }, { ...season, speed: 900 }, null]) await refused({ seasons: { 2026: bad } });
  await refused({ seasons: { winter: season } });
  await refused({ days: { '2027-02-30': day } });
  const plain = (await call('POST', 'teams', null, { name: 'x', profile: { name: 'E' } })).json;
  assert.equal((await call('PUT', `teams/${plain.team.id}/me/scores`, plain.token, { join: true, days })).status, 404);
});

test('only the captain changes resort and dates; days outside come back when the dates do', async () => {
  const a = await create();
  const b = await join(a.team.code, 'Mei');
  const path = `teams/${a.team.id}/trip`;
  await call('PUT', `${path}/days/2027-02-20`, a.token, { note: 'Last day', rev: 0 });
  assert.equal((await call('PUT', path, b.token, TRIP)).status, 403);
  const shorter = (await call('PUT', path, a.token, { ...TRIP, end: '2027-02-18', name: 'Short' })).json;
  assert.deepEqual([shorter.team.name, shorter.trip.end, shorter.trip.days], ['Short', '2027-02-18', {}]);
  assert.equal((await call('PUT', path, a.token, TRIP)).json.trip.days['2027-02-20'].note, 'Last day');
});

test('a route can stop at a restaurant, which keeps its position', async () => {
  const a = await create();
  const lunch = { kind: 'place', name: 'Le Forperet', level: 0, ids: ['way/1'], place: { lat: 45.526, lon: 6.633 } };
  const sent = { ...lunch, place: { ...lunch.place, name: 'x'.repeat(500) } };
  const day = `teams/${a.team.id}/trip/days/2027-02-14`;
  const saved = await call('PUT', day, a.token, { route: { ...ROUTE, stops: [...ROUTE.stops, sent] }, rev: 0 });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.json.trip.days['2027-02-14'].route.stops.at(-1), lunch);
});

test('bad resorts, dates, places and routes are refused', async () => {
  const bad = (trip) => call('POST', 'teams', null, { trip, profile: { name: 'E' } });
  for (const trip of [
    { ...TRIP, resort: '../x' }, { ...TRIP, end: '2027-02-12' }, { ...TRIP, end: '2027-06-20' },
    { ...TRIP, start: '2027-02-30' }, { ...TRIP, start: 5 }, { resort: 'paradiski', start: '2040-01-01', end: '2040-01-02' },
  ]) assert.equal((await bad(trip)).status, 400, JSON.stringify(trip));
  const a = await create();
  const path = `teams/${a.team.id}`;
  for (const stay of [{ ...HOTEL, lat: 91 }, { ...HOTEL, name: '' }, 'x']) {
    assert.equal((await call('PUT', `${path}/me/lodging`, a.token, { stay })).status, 400);
  }
  for (const route of [{ ...ROUTE, stops: [] }, { ...ROUTE, stops: [{ kind: 'bar', ids: [] }] }, { ...ROUTE, stops: [{ kind: 'place', ids: ['way/1'], place: { lat: 95, lon: 6 } }] }, { ...ROUTE, stops: [{ kind: 'place', ids: ['way/1'] }] }, { ...ROUTE, resortId: null }]) {
    assert.equal((await call('PUT', `${path}/trip/days/2027-02-14`, a.token, { route, rev: 0 })).status, 400);
  }
});

test('an invite shows the trip but no people, and outsiders see nothing else', async () => {
  const a = await create();
  await call('PUT', `teams/${a.team.id}/me/lodging`, a.token, { stay: HOTEL });
  const seen = await call('GET', `invite/${a.team.code}`);
  assert.deepEqual(seen.json, { trip: TRIP, name: 'Les Arcs 2027', members: 1 });
  const plain = (await call('POST', 'teams', null, { name: "Eric's team", profile: { name: 'Eric' } })).json;
  assert.equal(plain.trip, null);
  assert.deepEqual((await call('GET', `invite/${plain.team.code}`)).json, { trip: null, name: '', members: 1 });
  assert.equal((await call('GET', 'invite/ZZZZZ2')).status, 404);
  for (const token of [null, plain.token]) assert.equal((await call('GET', `teams/${a.team.id}/trip`, token)).status, 401);
  assert.equal((await call('GET', `teams/${plain.team.id}/trip`, plain.token)).status, 404);
});

test('a trip planned long ahead survives months of silence, and goes some time after it ends', async () => {
  const a = await create({ resort: 'paradiski', start: '2027-12-20', end: '2027-12-27' });
  const path = `teams/${a.team.id}/trip`;
  await call('GET', path, a.token);
  await call('PUT', `${path}/days/2027-12-21`, a.token, { note: 'x', rev: 0 });
  now += 200 * DAY;
  await dev.api.cleanUp();
  assert.equal((await call('GET', path, a.token)).json.trip.days['2027-12-21'].note, 'x');
  now = Date.parse('2028-06-01T00:00:00Z');
  await dev.api.cleanUp();
  now += 2 * DAY;
  await dev.api.cleanUp();
  await dev.api.cleanUp();
  assert.equal((await call('GET', path, a.token)).status, 401);
  assert.deepEqual(await dev.store.readDays(a.team.id), []);
});

test('deleting a trip deletes its days', async () => {
  const a = await create({ resort: 'paradiski', start: '2028-07-01', end: '2028-07-02' });
  await call('PUT', `teams/${a.team.id}/trip/days/2028-07-01`, a.token, { note: 'x', rev: 0 });
  assert.equal((await call('DELETE', `teams/${a.team.id}`, a.token)).status, 204);
  assert.deepEqual(await dev.store.readDays(a.team.id), []);
});

test('an app from before trips is turned away instead of joining a trip as a plain team', async () => {
  const a = await create();
  const old = await call('POST', `teams/${a.team.code}/members`, null, { profile: { name: 'Old' } });
  assert.deepEqual([old.status, old.json.error], [409, 'update_app']);
  assert.equal((await call('GET', `invite/${a.team.code}`)).json.members, 1);
});

test('the invite page reads the code after #, and works without the app', async () => {
  const page = await fetch(`${dev.url}/join`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
  for (const file of ['app.js', 'text.js', 'style.css']) assert.equal((await fetch(`${dev.url}/join/${file}`)).status, 200);
  assert.deepEqual(['#abc234', '#ABC234 ', '#ABC10', '', '#../x'].map(codeFrom), ['ABC234', 'ABC234', null, null, null]);
  const here = 'https://example.org/api/join';
  assert.equal(appLink('ABC234', 'iPhone', here), 'skiresort3d://join/ABC234');
  const android = appLink('ABC234', 'Linux; Android 15', here);
  assert.match(android, /^intent:\/\/join\/ABC234#Intent;scheme=skiresort3d;package=com\.ericlin\.skimap;/);
  // Without the app, Android comes back to this page, so that the invitation is still there after installing.
  assert.equal(decodeURIComponent(/fallback_url=([^;]*);/.exec(android)[1]), `${here}?get#ABC234`);
  const on = (ua, touch = 0) => device({ userAgent: ua, maxTouchPoints: touch });
  assert.deepEqual([on('iPhone', 5), on('Linux; Android 15', 5), on('Macintosh', 5), on('Macintosh'), on('Windows NT')], ['iphone', 'android', 'iphone', 'computer', 'computer']);
  assert.equal(length(TRIP), 8);
  assert.match(dates(TRIP, 'en'), /February 13\s–\s20, 2027/);
  const keys = Object.keys(TEXT.zh).sort();
  for (const lang of ['ja', 'en', 'fr']) assert.deepEqual(Object.keys(TEXT[lang]).sort(), keys);
});
