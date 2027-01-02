// End-to-end check of a running service: node smoke-test.mjs https://<host>/api
// Uses made-up people and deletes the team when done.
import assert from 'node:assert/strict';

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
  console.log(`${res.status} ${method} ${path.replace(/teams\/\w{6}/, 'teams/······')} ${Date.now() - started} ms`);
  return { status: res.status, json, buf };
};
// 192 x 192 according to its header.
const jpeg = Buffer.concat([
  Buffer.from([255, 216, 255, 192, 0, 11, 8, 0, 192, 0, 192, 1, 1, 17, 0, 255, 218, 0, 2]), Buffer.alloc(12_000, 1),
]);

assert.equal((await call('GET', 'health')).status, 200);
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
  const after = (await call('DELETE', `${team}/members/${b.me}`, a.token)).json;
  assert.notEqual(after.team.code, a.team.code);
  assert.equal((await call('POST', `teams/${a.team.code}/members`, null, { profile: { name: 'B' } })).status, 404);
} finally {
  assert.equal((await call('DELETE', team, a.token)).status, 204);
}
assert.equal((await call('POST', `${team}/sync`, a.token, {})).status, 401);
console.log('OK');
