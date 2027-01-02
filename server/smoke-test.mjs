// End-to-end check of a running service: node smoke-test.mjs https://<host>/api
// Uses made-up people and deletes the team when done.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';

const base = process.argv[2].replace(/\/$/, '');
const call = async (method, path, token, body) => {
  const started = Date.now();
  const res = await fetch(`${base}/${path}`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: body && JSON.stringify(body),
  });
  const buf = Buffer.from(await res.arrayBuffer());
  const json = res.headers.get('content-type')?.includes('json') && buf.length ? JSON.parse(buf) : null;
  console.log(`${res.status} ${method} ${path.replace(/(teams|invite)\/\w{6}/, '$1/······').replace(/watch\/\w+/, 'watch/…')} ${Date.now() - started} ms`);
  return { status: res.status, json, buf };
};
// 192 x 192 according to its header.
const jpeg = Buffer.concat([
  Buffer.from([255, 216, 255, 192, 0, 11, 8, 0, 192, 0, 192, 1, 1, 17, 0, 255, 218, 0, 2]), Buffer.alloc(12_000, 1),
]);

assert.equal((await call('GET', 'health')).status, 200);
for (const source of (await call('GET', 'conditions/paradiski')).json.sources) {
  const count = (status) => source.items.filter((x) => x.status === status).length;
  console.log(`  ${source.name}: ${source.items.length} entries, ${count('open')} open, ${count('unknown')} unknown`);
  assert.ok(source.items.length > 100 && Date.now() - source.at < 30 * 60_000, source.name);
}
const a = (await call('POST', 'teams', null, { name: 'Smoke', profile: { name: 'A' } })).json;
const team = `teams/${a.team.id}`;
try {
  const b = (await call('POST', `${team}/members`, null, { profile: { name: 'B 🦊', photo: jpeg.toString('base64') } })).json;
  assert.equal((await call('POST', `${team}/sync`, a.token, { location: { lat: 45.57, lon: 6.83, ageMs: 0 } })).status, 200);
  const seen = (await call('POST', `${team}/sync`, b.token, {})).json;
  assert.equal(seen.members.find((m) => m.id === a.me).location.lat, 45.57);
  assert.deepEqual((await call('GET', `${team}/members/${b.me}/photo`, a.token)).buf, jpeg);
  for (const token of [null, 'x'.repeat(43)]) {
    assert.equal((await call('POST', `${team}/sync`, token, {})).status, 401);
    assert.equal((await call('GET', `${team}/members/${b.me}/photo`, token)).status, 401);
  }
  assert.equal((await call('DELETE', `${team}/me/location`, a.token)).status, 204);
  assert.equal((await call('POST', `${team}/sync`, b.token, {})).json.members.find((m) => m.id === a.me).location, null);
  const meetup = `${team}/meetups/${randomBytes(8).toString('hex')}`;
  const plan = { at: Date.now() + 3_600_000, resort: 'paradiski', place: { name: 'Transarc', lat: 45.57, lon: 6.83 }, invite: [b.me] };
  assert.equal((await call('PUT', meetup, a.token, plan)).json.meetups[0].people[0].seen, 0);
  assert.equal((await call('POST', `${meetup}/answer`, b.token, { rev: 1, answer: 'yes' })).status, 200);
  assert.deepEqual((await call('POST', `${team}/sync`, a.token, {})).json.meetups[0].people, [{ id: b.me, answer: 'yes', seen: 1 }]);
  assert.equal((await call('DELETE', meetup, b.token)).status, 403);
  assert.equal((await call('DELETE', meetup, a.token)).json.meetups[0].cancelled, true);
  const after = (await call('DELETE', `${team}/members/${b.me}`, a.token)).json;
  assert.notEqual(after.team.code, a.team.code);
  assert.equal((await call('POST', `teams/${a.team.code}/members`, null, { profile: { name: 'B' } })).status, 404);
} finally {
  assert.equal((await call('DELETE', team, a.token)).status, 204);
}
assert.equal((await call('POST', `${team}/sync`, a.token, {})).status, 401);

// A ski trip with its invite.
const trip = { resort: 'paradiski', start: new Date().toISOString().slice(0, 10), end: new Date().toISOString().slice(0, 10) };
const host = (await call('POST', 'teams', null, { name: 'Smoke trip', trip, profile: { name: 'A' } })).json;
const tripPath = `teams/${host.team.id}`;
try {
  assert.deepEqual((await call('GET', `invite/${host.team.code}`)).json, { trip, name: 'Smoke trip', members: 1 });
  const stay = { name: 'Hotel', lat: 45.57, lon: 6.83 };
  assert.deepEqual((await call('PUT', `${tripPath}/me/lodging`, host.token, { stay })).json.members[0].stay, stay);
  assert.equal((await call('PUT', `${tripPath}/trip/days/${trip.start}`, host.token, { note: 'x', rev: 0 })).json.trip.days[trip.start].note, 'x');
  assert.equal((await call('GET', `${tripPath}/trip`, null)).status, 401);
} finally {
  assert.equal((await call('DELETE', tripPath, host.token)).status, 204);
}
assert.equal((await fetch(`${base}/join`)).status, 200);
assert.ok((await (await fetch(`${base}/join/resorts.json`)).json()).paradiski);

// The page for family.
const page = await fetch(`${base}/family`);
assert.equal(page.status, 200);
assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
const viewKey = randomBytes(16).toString('base64url');
const owner = randomBytes(32).toString('base64url');
const watch = `watch/${createHash('sha256').update(viewKey).digest('hex')}`;
const state = { name: 'Smoke', note: '', tz: 'Europe/Paris', dueInMs: 3_600_000, graceMin: 30, sos: false };
try {
  assert.equal((await call('PUT', watch, owner, { ...state, location: { lat: 45.57, lon: 6.83, ageMs: 0 } })).status, 200);
  assert.equal((await call('GET', 'watch', viewKey)).json.location.lat, 45.57);
  for (const token of [null, owner, 'x'.repeat(22)]) assert.notEqual((await call('GET', 'watch', token)).status, 200);
  assert.equal((await call('PUT', watch, viewKey, state)).status, 401);
} finally {
  assert.equal((await call('POST', `${watch}/end`, owner, { safe: false })).status, 204);
}
assert.ok(!(await call('GET', 'watch', viewKey)).buf.includes('45.57'));
console.log('OK');
