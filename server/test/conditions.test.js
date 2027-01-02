import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConditions, parseLaPlagne, parseLaPlagneSnow, parseLaPlagneWeather, parseLesArcs, parseLesArcsSnow } from '../src/conditions.js';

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
  // The page still said "forecast" after the last ride
  assert.deepEqual(['16:29', '16:41'].map((time) => parseLesArcs(html, paris(time))[1].status), ['soon', 'closed']);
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
  assert.deepEqual(at('16:40'), ['open', 'open', 'closed', 'closed', 'closed', 'unknown']);
  assert.deepEqual(parseLaPlagne(statics, dynamics, paris('11:00'))[0], { kind: 'lift', name: 'COCHES', status: 'open' });
});

const live = ({ depth = '168 cm', risk = '4/5', fresh = '55 cm', updated = 'Updated on 02/01/27 à 3h05' } = {}) => `
  <strong>Saturday 2 January</strong> <span>${updated}</span>
  <a href="/en/webcams/varet" class="slider--webcams-link">Varet</a> <a href="/en/webcams/varet" class="slider--webcams-link">Varet</a>
  <a href="/en/livecams/livecam-vagere" class="slider--webcams-link"><span lang="en">Livecam</span> Vagère</a>
  <div class="live_tile live_tile--snow" data-x="snow"><span class="title--xs">Snow cover in Arc 2000</span><ul>
  ${Object.entries({ 'Total depth': depth, 'Last snowfall': '02/01/27', Quality: '-', 'Avalanche risk': risk, 'Fresh snow depth': fresh })
    .map(([k, v]) => `<li><span class="live_tile-grid_column-label">${k}</span>\n <svg class="icon"><use href="/sprite.svg#x"></use></svg>\n <strong class="live_tile-grid_column-value">${v}</strong></li>`)
    .join('')}</ul></div>`;

test('Les Arcs: snow with the time the page gives, and nothing for what it leaves out', () => {
  const snow = parseLesArcsSnow(live(), 7);
  assert.deepEqual([snow.at, snow.statedAt], [7, paris('03:05')]);
  assert.equal(snow.avalanche, 4);
  assert.deepEqual(snow.places, [{ name: 'Arc 2000', totalCm: 168, freshCm: 55, lastSnow: '2027-01-02' }]);
  assert.deepEqual(snow.webcams, [
    { name: 'Varet', url: 'https://www.lesarcs.com/en/webcams/varet' },
    { name: 'Livecam Vagère', url: 'https://www.lesarcs.com/en/livecams/livecam-vagere' },
  ]);

  const gaps = parseLesArcsSnow(live({ risk: '-', fresh: '-', updated: '' }));
  assert.deepEqual([gaps.avalanche, gaps.places[0].freshCm, gaps.statedAt], [null, null, null]);
  assert.equal(parseLesArcsSnow(live({ updated: 'Updated on 02/04/27 à 9h00' })).statedAt, Date.parse('2027-04-02T09:00:00+02:00'));
  assert.throws(() => parseLesArcsSnow(live({ depth: '-', risk: '-' })));
  assert.throws(() => parseLesArcsSnow('<html>new design</html>'));
});

const weatherPage = (blocks) => `<script>var x = 'Fresh snow : 1 cm'</script><ul><li>Village<b>1250m</b></li> <li>LIVE 3000<b>3000m</b></li></ul>
  ${blocks.map(([height, fresh, total, risk, updated]) => `<div><p>Fresh snow :</p> <b>${fresh}</b><p>Depth of snow :</p><b>${total}</b><p>Last snowfall :</p><b>02/01/2027</b>
  <p>Wind speed :</p><b>7&nbsp;km/h</b><p>Avalanche risk at ${height}m :</p><b>${risk}</b> <i>Last updated: ${updated}</i><p>Wind speed :</p><b>11 km/h</b><i>Last updated: 03/01/2027 09:00</i></div>`).join('')}`;

test('La Plagne: the weather page has fresh snow and its own update time', () => {
  const snow = parseLaPlagneWeather(
    weatherPage([
      [1250, '35 cm', '50 cm', 'Considerable risk (3/5)', '02/01/2027 08:10'],
      [3000, '-', '194 cm', 'High risk (4/5)', '02/01/2027 08:10'],
    ]),
    9,
  );
  assert.deepEqual([snow.at, snow.statedAt, snow.avalanche], [9, paris('08:10'), 4]);
  assert.deepEqual(snow.places, [
    { name: 'LIVE 3000', altitude: 3000, totalCm: 194, freshCm: null, lastSnow: '2027-01-02' },
    { name: 'Village', altitude: 1250, totalCm: 50, freshCm: 35, lastSnow: '2027-01-02' },
  ]);
  assert.throws(() => parseLaPlagneWeather('<html>new design</html>', 9));
});

test('La Plagne: without the weather page the data file still gives depth and risk', async () => {
  const [statics, dynamics] = plagne(['OPEN'], 30);
  Object.assign(dynamics, { snow: [{ id: '1', avalanche: 'HIGH', snowTotal: 50 }], weather: [{ id: '1', name: 'Village', altitude: 1250 }] });
  const get = createConditions({
    fetcher: async (url) =>
      url.includes('weather') ? new Response('', { status: 503 }) : Response.json(url.includes('static') ? statics : dynamics),
  });
  const { snow } = (await get('paradiski')).sources[1];
  assert.deepEqual([snow.avalanche, snow.places[0].totalCm, snow.places[0].freshCm], [4, 50, null]);
});

test('La Plagne: snow by height, the highest avalanche level, and the day a run was groomed', () => {
  const snow = parseLaPlagneSnow(
    {
      snow: [{ id: '1', avalanche: 'CONSIDERABLE', snowTotal: 50 }, { id: '2', avalanche: 'HIGH', snowTotal: 194 }, { id: '3', avalanche: 'NEW_WORD' }],
      weather: [{ id: '1', name: 'Village', altitude: 1250 }, { id: '2', name: 'LIVE 3000', altitude: 3000 }, { id: '3', name: 'Station', altitude: 2000 }],
    },
    5,
  );
  assert.deepEqual([snow.at, snow.statedAt, snow.avalanche], [5, null, 4]);
  assert.deepEqual(snow.places.map((p) => [p.name, p.altitude, p.totalCm, p.freshCm]), [['LIVE 3000', 3000, 194, null], ['Village', 1250, 50, null]]);
  assert.equal(parseLaPlagneSnow({ snow: [{ id: '1', avalanche: 'NEW_WORD', snowTotal: 50 }], weather: [{ id: '1', name: 'Village' }] }, 5).avalanche, null);

  const [statics, dynamics] = plagne(['OPEN', 'OPEN']);
  dynamics.poi[0].trails[0].message = { en_US: 'GROOMED SKI TRAIL ON THE 12/31/26' };
  // Without a day it can be weeks old
  dynamics.poi[0].trails[1].groomingStatus = 'GROOMED';
  assert.deepEqual(parseLaPlagne(statics, dynamics, paris('11:00')).map((x) => x.groomedOn), [undefined, '2026-12-31', undefined]);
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
      if (url.includes('live-les-arcs')) return new Response(live());
      if (url.includes('lesarcs')) return new Response(broken ? '<html>new design</html>' : html);
      return Response.json(url.includes('static') ? statics : dynamics, { headers: { 'last-modified': new Date(now - 60_000).toUTCString() } });
    },
  });
  const [first] = await Promise.all([get('paradiski'), get('paradiski'), get('paradiski')]);
  assert.equal(calls, 5);
  assert.deepEqual(first.sources.map((s) => s.snow?.avalanche), [4, undefined]);
  assert.deepEqual(first.sources.map((s) => [s.id, s.items.length, now - s.at]), [['les-arcs', 30, 0], ['la-plagne', 31, 60_000]]);

  broken = true;
  const read = now;
  now += 6 * 60_000;
  const later = await get('paradiski');
  assert.equal(calls, 10);
  // The lifts page broke, the snow page did not
  assert.equal(later.sources[0].snow.avalanche, 4);
  assert.equal(later.sources[0].items.length, 30);
  assert.equal(later.sources[0].at, read);
  assert.ok(later.sources[1].at > read);
});

test('answers without entries while a website has never been reached', async () => {
  const get = createConditions({ fetcher: async () => { throw new TypeError('fetch failed'); } });
  assert.deepEqual((await get('paradiski')).sources.map((s) => [s.at, s.items, s.snow]), [[null, [], null], [null, [], null]]);
});
