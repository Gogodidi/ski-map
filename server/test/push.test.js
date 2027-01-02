import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { generateKeyPairSync, verify } from 'node:crypto';
import { createServer } from 'node:http2';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { startDevServer } from '../dev-server.js';
import { sendersFromEnv, wording } from '../src/push.js';

const PORT = 10015;
const HOUR = 3600_000;
const now = Date.parse('2027-02-10T08:00:00Z');
const ID = (n) => String(n).padStart(16, '0');
const PLACE = { name: 'Transarc, top', lat: 45.5724, lon: 6.8275 };
const PHONE = (n) => String(n).repeat(64);
const google = generateKeyPairSync('rsa', { modulusLength: 2048 });
const apple = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = (pair) => pair.privateKey.export({ type: 'pkcs8', format: 'pem' });

let azurite;
let apns;
let dev;
let fcm = [];
let ios = [];
let logs = [];
let fcmAnswer;
let apnsAnswer;

/** Stands in for Google. */
async function fetcher(url, init) {
  if (String(url).includes('oauth2')) {
    const [head, claims, signature] = init.body.get('assertion').split('.');
    assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), google.publicKey, Buffer.from(signature, 'base64url')));
    return Response.json({ access_token: 'google-access' });
  }
  assert.equal(url, 'https://fcm.googleapis.com/v1/projects/ski/messages:send');
  assert.equal(init.headers.Authorization, 'Bearer google-access');
  fcm.push(JSON.parse(init.body).message);
  return fcmAnswer();
}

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
  // Stands in for Apple.
  apns = createServer();
  apns.on('stream', (stream, headers) => {
    let text = '';
    stream.on('data', (c) => (text += c));
    stream.on('end', () => {
      const [head, claims, signature] = headers.authorization.replace('bearer ', '').split('.');
      assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: apple.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
      ios.push({ headers, body: JSON.parse(text) });
      const [status, body] = apnsAnswer();
      stream.respond({ ':status': status });
      stream.end(body && JSON.stringify(body));
    });
  });
  await new Promise((resolve) => apns.listen(0, '127.0.0.1', resolve));
  const options = { clock: () => now, fetcher, log: (m) => logs.push(m) };
  const senders = sendersFromEnv({
    PUSH_FCM_KEY: Buffer.from(JSON.stringify({ project_id: 'ski', client_email: 'x@ski', private_key: pem(google) })).toString('base64'),
    PUSH_APNS_KEY: pem(apple), PUSH_APNS_KEY_ID: 'KEY1234567', PUSH_APNS_TEAM_ID: 'TEAM123456', PUSH_APNS_TOPIC: 'app.test',
    PUSH_APNS_HOST: `http://127.0.0.1:${apns.address().port}`,
  }, options);
  assert.deepEqual(Object.keys(senders), ['fcm', 'apns']);
  dev = await startDevServer(0, { ...options, senders, tablePort: PORT, table: 'push' });
});
after(() => {
  dev?.server.close();
  apns?.close();
  process.kill(-azurite.pid);
});
beforeEach(() => {
  [fcm, ios, logs] = [[], [], []];
  fcmAnswer = () => Response.json({ name: 'x' });
  apnsAnswer = () => [200];
});

async function call(method, path, token, body) {
  const res = await fetch(`${dev.url}/${path}`, { method, headers: { Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, text, json: text ? JSON.parse(text) : null };
}

/** A has an iPhone in Chinese, B an iPhone in English, C an Android phone, D no push. */
async function team() {
  const a = (await call('POST', 'teams', '', { name: 'T', profile: { name: '小安' } })).json;
  const path = `teams/${a.team.id}`;
  const join = async (name) => (await call('POST', `${path}/members`, '', { profile: { name } })).json;
  const people = [a, await join('Bea'), await join('Cho'), await join('Dan')];
  const [, b, c] = people;
  const register = (p, body) => call('PUT', `${path}/me/push`, p.token, body);
  assert.deepEqual((await register(a, { kind: 'apns', token: PHONE('a'), lang: 'zh', tz: 'Europe/Paris' })).json, { push: true });
  await register(b, { kind: 'apns', token: PHONE('b'), lang: 'en', tz: 'Europe/Paris' });
  await register(c, { kind: 'fcm', token: `android:${'c'.repeat(40)}`, lang: 'ja', tz: 'Asia/Tokyo' });
  return { path, people, register };
}
const plan = (invite, more = {}) => ({ at: now + 2 * HOUR, resort: 'paradiski', place: PLACE, invite: invite.map((p) => p.me), ...more });
const heard = () => ios.map((m) => [m.headers[':path'].at(-1), m.body.aps.alert.title]).sort();

test('an invitation reaches closed apps, without saying where', async () => {
  const { path, people: [a, b, c, d] } = await team();
  const url = `${path}/meetups/${ID(1)}`;
  const made = await call('PUT', url, a.token, plan([b, c, d]));
  assert.equal(made.status, 200);
  assert.deepEqual(ios.map((m) => m.body.aps.alert), [
    { title: '小安 wants to meet', body: '10/02, 11:00. Open the app to see where, and say if you will come.' },
  ]);
  assert.equal(ios[0].body.aps.category, 'meetup_invite', 'the app puts the answer buttons on it');
  const { headers } = ios[0];
  assert.deepEqual([headers['apns-topic'], headers['apns-push-type'], headers['apns-priority'], headers['apns-collapse-id']], ['app.test', 'alert', '10', ID(1)]);
  assert.equal(Number(headers['apns-expiration']), now / 1000 + 3 * 3600);
  assert.deepEqual(fcm, [{ token: `android:${'c'.repeat(40)}`, data: { type: 'team_sync' }, android: { priority: 'HIGH', ttl: '10800s' } }]);
  assert.ok(!JSON.stringify([fcm, ios]).includes('Transarc'));
  assert.ok(!made.text.includes(PHONE('b')), 'a phone\'s address is never shown to others');

  // The same call again, as after a lost answer: nobody is told twice.
  await call('PUT', url, a.token, plan([b, c, d]));
  assert.equal(ios.length + fcm.length, 2);
});

test('answers, changes and cancelling reach those they concern', async () => {
  const { path, people: [a, b, c] } = await team();
  const url = `${path}/meetups/${ID(2)}`;
  await call('PUT', url, a.token, plan([b]));
  ios = [];
  await call('POST', `${url}/answer`, b.token, { rev: 1 });
  assert.deepEqual(ios, [], 'having received it is no news');
  await call('POST', `${url}/answer`, b.token, { rev: 1, answer: 'yes' });
  await call('POST', `${url}/answer`, b.token, { rev: 1, answer: 'yes' });
  assert.deepEqual(heard(), [['a', 'Bea 會來集合']]);
  ios = [];
  await call('PUT', url, a.token, plan([b, c], { at: now + HOUR }));
  assert.deepEqual([heard(), fcm.length], [[['b', '小安 changed a meeting point']], 1]);
  ios = [];
  await call('PUT', url, a.token, plan([c], { at: now + HOUR }));
  assert.deepEqual([heard(), fcm.length], [[['b', '小安 cancelled a meeting point']], 1]);
  await call('POST', `${url}/answer`, c.token, { rev: 2, answer: 'no' });
  await call('DELETE', url, a.token);
  assert.equal(fcm.length, 1, 'who said no is left alone');
});

test('a call for help reaches closed apps, once when it begins and once when it ends', async () => {
  const { path, people: [a, b, , d] } = await team();
  const sync = (p, body) => call('POST', `${path}/sync`, p.token, { share: 0, ...body });
  await sync(a, { sos: false });
  await sync(a, {});
  assert.equal(ios.length + fcm.length, 0);
  const first = await sync(a, { sos: true });
  const { sosAt } = first.json.members.find((m) => m.id === a.me);
  assert.equal(sosAt, now);
  assert.deepEqual(ios.map((m) => m.body), [{
    aps: {
      alert: { title: 'SOS from 小安', body: '10/02, 09:00. Open Ski Map to see where. Call or go to them, and call rescue if needed.' },
      sound: 'default',
      'content-available': 1,
    },
    type: 'team_sync', sos: a.me, call: String(now),
  }], 'the caller hears nothing');
  assert.deepEqual([ios[0].headers['apns-collapse-id'], Number(ios[0].headers['apns-expiration'])], [`sos-${a.me}`, now / 1000 + 24 * 3600]);
  assert.deepEqual(fcm.map((m) => m.data), [{ type: 'team_sync', sos: a.me, call: String(now) }]);
  assert.ok(!JSON.stringify(fcm).includes('小安'));
  // Repeated with every sync, with or without a position.
  await sync(a, { sos: true, location: { lat: 45.5, lon: 6.8, ageMs: 0 } });
  await Promise.all([sync(a, { sos: true }), sync(a, { sos: true })]);
  assert.equal(ios.length + fcm.length, 2);
  assert.equal((await sync(d, {})).json.members.find((m) => m.id === a.me).sosAt, now, 'it is still the same call');

  // Ended by switching sharing off, as the apps do, and said only once.
  await call('DELETE', `${path}/me/location`, a.token);
  await call('DELETE', `${path}/me/location`, a.token);
  assert.deepEqual([ios.length, fcm.length, ios[1].body.aps.alert.title, fcm[1].data.call], [2, 2, '小安 ended the SOS', `${now}-end`]);
  // A call while the recording goes on ends with a sync.
  await call('POST', `${path}/sync`, b.token, { share: 0, sos: true });
  await call('POST', `${path}/sync`, b.token, { share: 0, sos: false });
  assert.deepEqual(ios.slice(2).map((m) => m.body.aps.alert.title), ['Bea 發出 SOS', 'Bea 取消了 SOS']);
});

test('a call for help that does not get through is tried once more', async () => {
  const { path, people: [a] } = await team();
  let tries = 0;
  apnsAnswer = () => ((tries += 1) === 1 ? [503, { reason: 'ServiceUnavailable' }] : [200]);
  fcmAnswer = () => Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 });
  assert.equal((await call('POST', `${path}/sync`, a.token, { share: 0, sos: true })).status, 200);
  assert.deepEqual([tries, fcm.length], [2, 2]);
});

test('a phone that is gone is forgotten; other failures change nothing', async () => {
  const { path, people: [a, b, c] } = await team();
  const row = (p) => dev.store.get(a.team.id, `y_${p.me}`);
  fcmAnswer = () => Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 });
  apnsAnswer = () => [429, { reason: 'TooManyRequests' }];
  assert.equal((await call('PUT', `${path}/meetups/${ID(3)}`, a.token, plan([b, c]))).status, 200);
  assert.ok((await row(b)) && (await row(c)));
  assert.deepEqual(logs.sort(), ['push: apns 429 TooManyRequests', 'push: fcm 503 UNAVAILABLE']);
  fcmAnswer = () => Response.json({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 404 });
  apnsAnswer = () => [410, { reason: 'Unregistered' }];
  await call('PUT', `${path}/meetups/${ID(4)}`, a.token, plan([b, c]));
  assert.deepEqual([await row(b), await row(c)], [null, null]);
});

test('the address goes with its member, and only makes sense when it looks like one', async () => {
  const { path, people: [a, b, c], register } = await team();
  const row = (p) => dev.store.get(a.team.id, `y_${p.me}`);
  for (const body of [{}, { kind: 'apns', token: '../x' }, { kind: 'toString', token: PHONE('a') }, { kind: 'fcm', token: 'short' }]) {
    assert.equal((await register(a, body)).status, 400);
  }
  assert.equal((await call('PUT', `${path}/me/push`, 'x'.repeat(43), { kind: 'apns', token: PHONE('a') })).status, 401);
  assert.equal((await call('DELETE', `${path}/me/push`, a.token)).status, 204);
  assert.equal(await row(a), null);
  await call('DELETE', `${path}/me`, b.token);
  await dev.api.cleanUp();
  assert.ok(await row(c), 'the clean-up keeps those still in use');
  await call('DELETE', `${path}/members/${c.me}`, a.token);
  assert.deepEqual([await row(b), await row(c)], [null, null]);
});

test('works without keys, and with a broken one', () => {
  assert.deepEqual(sendersFromEnv({}, {}), {});
  const said = [];
  assert.deepEqual(sendersFromEnv({ PUSH_APNS_KEY: 'secret', PUSH_FCM_KEY: 'secret' }, { log: (m) => said.push(m) }), {});
  assert.equal(said.length, 2);
  assert.ok(!said.join().includes('secret'));
  assert.equal(wording('no', { who: 'A', at: now, lang: 'ja', tz: 'Asia/Tokyo' }).title, 'Aさんは集合に来ません');
  assert.equal(wording('no', { who: 'A', at: now, lang: 'fr', tz: 'Europe/Paris' }).title, 'A ne vient pas au rendez-vous');
});
