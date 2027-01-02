import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { startDevServer } from '../dev-server.js';

const PORT = 10014;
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
  dev = await startDevServer(0, { clock: () => now, tablePort: PORT, table: 'meetups' });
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
const PLACE = { name: 'Transarc, top', lat: 45.5724, lon: 6.8275 };
const ID = (n) => String(n).padStart(16, '0');
const HOUR = 3600_000;

async function team(...names) {
  const [first, ...rest] = names;
  const a = (await call('POST', 'teams', null, { name: 'T', profile: { name: first } })).json;
  const people = [a];
  for (const name of rest) people.push((await call('POST', `teams/${a.team.code}/members`, null, { profile: { name } })).json);
  const path = `teams/${a.team.id}`;
  const sync = async (p) => (await call('POST', `${path}/sync`, p.token, {})).json;
  return { path, people, sync };
}
const plan = (invite, more = {}) => ({ at: now + 2 * HOUR, resort: 'paradiski', place: PLACE, invite: invite.map((p) => p.me), ...more });

test('only the people picked see it, and the one who asked sees each answer', async () => {
  const { path, people: [a, b, c, d], sync } = await team('A', 'B', 'C', 'D');
  const url = `${path}/meetups/${ID(1)}`;
  const made = await call('PUT', url, a.token, plan([b, c]));
  assert.equal(made.status, 200);
  assert.deepEqual(made.json.meetups, [{
    id: ID(1), by: a.me, at: now + 2 * HOUR, resort: 'paradiski', place: PLACE, rev: 1, cancelled: false,
    people: [{ id: b.me, answer: '', seen: 0 }, { id: c.me, answer: '', seen: 0 }],
  }]);
  assert.deepEqual((await sync(d)).meetups, []);
  assert.equal((await sync(b)).meetups.length, 1);
  await call('POST', `${url}/answer`, b.token, { rev: 1 });
  await call('POST', `${url}/answer`, c.token, { rev: 1, answer: 'no' });
  assert.deepEqual((await sync(a)).meetups[0].people, [{ id: b.me, answer: '', seen: 1 }, { id: c.me, answer: 'no', seen: 1 }]);
  assert.equal((await call('POST', `${url}/answer`, d.token, { rev: 1, answer: 'yes' })).status, 404);
  for (const person of [b, d]) {
    assert.equal((await call('PUT', url, person.token, plan([c]))).status, person === b ? 403 : 403);
    assert.equal((await call('DELETE', url, person.token)).status, 403);
  }
  assert.equal((await call('PUT', url, 'x'.repeat(43), plan([b]))).status, 401);
});

test('repeating a call changes nothing, and a new time keeps the answers', async () => {
  const { path, people: [a, b, c], sync } = await team('A', 'B', 'C');
  const url = `${path}/meetups/${ID(2)}`;
  const first = plan([b]);
  await call('PUT', url, a.token, first);
  assert.equal((await call('PUT', url, a.token, first)).json.meetups[0].rev, 1);
  await call('POST', `${url}/answer`, b.token, { rev: 1, answer: 'yes' });
  const moved = (await call('PUT', url, a.token, plan([b, c], { at: now + HOUR }))).json.meetups[0];
  assert.deepEqual([moved.rev, moved.people], [2, [{ id: b.me, answer: 'yes', seen: 1 }, { id: c.me, answer: '', seen: 0 }]]);
  // A late answer to the old version does not count as having seen the new one.
  await call('POST', `${url}/answer`, b.token, { rev: 1, answer: 'yes' });
  assert.equal((await sync(a)).meetups[0].people[0].seen, 1);
  const gone = (await call('DELETE', url, a.token)).json.meetups[0];
  assert.deepEqual([gone.cancelled, gone.rev], [true, 3]);
  assert.equal((await call('DELETE', url, a.token)).json.meetups[0].rev, 3);
  assert.equal((await sync(b)).meetups[0].cancelled, true, 'the others hear about it');
  assert.equal((await call('PUT', url, a.token, first)).status, 409);
});

test('answers that arrive together are all kept', async () => {
  const { path, people: [a, ...rest], sync } = await team('A', 'B', 'C', 'D', 'E', 'F');
  const url = `${path}/meetups/${ID(3)}`;
  await call('PUT', url, a.token, plan(rest));
  const all = await Promise.all(rest.map((p) => call('POST', `${url}/answer`, p.token, { rev: 1, answer: 'yes' })));
  assert.deepEqual(all.map((r) => r.status), [200, 200, 200, 200, 200]);
  assert.deepEqual((await sync(a)).meetups[0].people.map((p) => p.answer), ['yes', 'yes', 'yes', 'yes', 'yes']);
});

test('refuses what makes no sense', async () => {
  const { path, people: [a, b] } = await team('A', 'B');
  const url = `${path}/meetups/${ID(4)}`;
  for (const [more, error] of [
    [{ at: now - HOUR }, 'bad_time'], [{ at: now + 31 * DAY }, 'bad_time'], [{ at: 'soon' }, 'bad_time'],
    [{ place: { ...PLACE, lat: 99 } }, 'bad_place'], [{ place: null }, 'bad_place'], [{ place: { ...PLACE, name: ' ' } }, 'bad_place'],
    [{ invite: [] }, 'nobody_invited'], [{ invite: [a.me, 'nobody'] }, 'nobody_invited'], [{ resort: '../x' }, 'bad_resort'],
  ]) {
    const res = await call('PUT', url, a.token, plan([b], more));
    assert.deepEqual([res.status, res.json.error], [400, error]);
  }
  assert.equal((await call('PUT', `${path}/meetups/nope`, a.token, plan([b]))).status, 404);
  assert.equal((await call('DELETE', url, a.token)).status, 404);
});

test('ends with the one who asked, with the team, and three hours after the time', async () => {
  const { path, people: [a, b, c], sync } = await team('A', 'B', 'C');
  await call('PUT', `${path}/meetups/${ID(5)}`, b.token, plan([a, c]));
  await call('PUT', `${path}/meetups/${ID(6)}`, a.token, plan([b, c]));
  await call('DELETE', `${path}/me`, b.token);
  const left = (await sync(c)).meetups;
  assert.deepEqual(left.map((m) => [m.id, m.cancelled]), [[ID(5), true], [ID(6), false]]);
  assert.deepEqual(left[1].people.map((p) => p.id), [c.me]);
  await dev.api.cleanUp();
  assert.equal((await sync(c)).meetups.length, 2, 'the clean-up leaves open ones alone');
  now += 5 * HOUR + 1;
  assert.equal((await sync(c)).meetups.length, 0);
  await dev.api.cleanUp();
  assert.equal(await dev.store.get(a.team.id, `c_${ID(6)}`), null);
});
