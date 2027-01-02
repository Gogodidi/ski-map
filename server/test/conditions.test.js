import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConditions, parseLaPlagne, parseLesArcs } from '../src/conditions.js';

const paris = (time) => Date.parse(`2027-01-02T${time}:00+01:00`);
const row = (type, name, { open = true, state = 'open', color = '', from = '9:05', to = '16:30', message = '', trail = 'DOWNHILL_SKIING' } = {}) =>
  `<li
    class="LiveSkiLiftItem" data-item-type="${type}" ${type === 'trail' ? `data-trail-type="${trail}" data-trail-color="${color}"` : ''} data-is-open="${open}">
    <span class="LiveSkiLiftItem-name">${name}</span><p class="LiveSkiLiftItem-openings">
    <time datetime="${from}">${from}</time> – <time datetime="${to}">${to}</time></p>
    <span class="LiveSkiLiftItem-waiting tag_waiting" data-status="" data-visible="false"></span>
    <p class="LiveSkiLiftItem-message">${message}</p>
    <span class="LiveSkiLiftItem-status" data-status="${state}"></span></li>`;

test('Les Arcs: tells open, later today and closed apart', () => {
  const html = [
    row('lift', 'Transarc 1'),
    row('lift', 'Varet', { state: 'forecast' }),
    row('trail', 'L&#039;ours', { state: 'closed', color: 'red' }),
    row('trail', 'Golf', { state: 'closed', color: 'red', open: false }),
    row('trail', 'Lac', { color: 'blue', message: 'Partially open' }),
    row('trail', 'Luge', { trail: 'SLEDDING_HILL' }),
    row('trail', 'Odd', { state: 'something-new' }),
  ].join('\n');
  assert.deepEqual(
    parseLesArcs(html, paris('08:30')).map((x) => [x.kind, x.name, x.color, x.status, x.from, x.to]),
    [
      ['lift', 'Transarc 1', undefined, 'open', '09:05', '16:30'],
      ['lift', 'Varet', undefined, 'soon', '09:05', '16:30'],
      ['run', "L'ours", 'red', 'soon', '09:05', '16:30'],
      ['run', 'Golf', 'red', 'closed', '09:05', '16:30'],
      ['run', 'Lac', 'blue', 'part', '09:05', '16:30'],
      ['run', 'Odd', undefined, 'unknown', '09:05', '16:30'],
    ],
  );
  assert.equal(parseLesArcs(html, paris('10:00'))[2].status, 'closed');
});

const plagne = (states, count = states.length) => {
  const list = Array.from({ length: count }, (_, i) => ({ id: String(i), state: states[i % states.length] }));
  return [
    { poi: [{ lifts: [{ id: 'L', type: 'SKI_LIFT', name: 'COCHES.' }], trails: list.map((x) => ({ id: x.id, type: 'TRAIL', trailType: 'DOWNHILL_SKIING', trailLevel: 'BLUE', name: `RUN ${x.id}` })) }] },
    { poi: [{ lifts: [{ id: 'L', openingStatus: 'OPEN', openings: [] }], trails: list.map((x) => ({ id: x.id, openingStatus: x.state, openings: ['09:05 - 16:40'] })) }] },
  ];
};

test('La Plagne: closed before the first hour is not known yet', () => {
  const [statics, dynamics] = plagne(['OPEN', 'CLOSED', 'FORECAST', 'OUT_OF_PERIOD', 'NEW_WORD']);
  const at = (time) => parseLaPlagne(statics, dynamics, paris(time)).map((x) => x.status);
  assert.deepEqual(at('08:50'), ['open', 'open', 'unknown', 'soon', 'closed', 'unknown']);
  assert.deepEqual(at('11:00'), ['open', 'open', 'closed', 'soon', 'closed', 'unknown']);
  assert.deepEqual(parseLaPlagne(statics, dynamics, paris('11:00'))[0], { kind: 'lift', name: 'COCHES', status: 'open' });
});

test('asks each website once, keeps the last good answer and its time when one fails', async () => {
  let now = paris('10:00');
  let broken = false;
  let calls = 0;
  const [statics, dynamics] = plagne(['OPEN'], 30);
  const html = Array.from({ length: 30 }, (_, i) => row('lift', `Lift ${i}`)).join('');
  const get = createConditions({
    clock: () => now,
    fetcher: async (url) => {
      calls += 1;
      if (url.includes('lesarcs')) return new Response(broken ? '<html>new design</html>' : html);
      return Response.json(url.includes('static') ? statics : dynamics, { headers: { 'last-modified': new Date(now - 60_000).toUTCString() } });
    },
  });
  const [first] = await Promise.all([get(), get(), get()]);
  assert.equal(calls, 3);
  assert.deepEqual(first.sources.map((s) => [s.id, s.items.length, now - s.at]), [['les-arcs', 30, 0], ['la-plagne', 31, 60_000]]);

  broken = true;
  const read = now;
  now += 6 * 60_000;
  const later = await get();
  assert.equal(calls, 6);
  assert.equal(later.sources[0].items.length, 30);
  assert.equal(later.sources[0].at, read);
  assert.ok(later.sources[1].at > read);
});

test('answers without entries while a website has never been reached', async () => {
  const get = createConditions({ fetcher: async () => { throw new TypeError('fetch failed'); } });
  assert.deepEqual((await get()).sources.map((s) => [s.at, s.items]), [[null, []], [null, []]]);
});
