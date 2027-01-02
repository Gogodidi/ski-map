import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createConditions, RESORTS } from '../src/conditions.js';
import { readHours, readItems, readState, readTime, stateNow } from '../src/conditionsJapan.js';
import { SITES } from '../src/conditionsJapanSites.js';

const at = (clock, day = '2027-01-02') => Date.parse(`${day}T${clock}:00+09:00`);
const minute = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
const states = (items) => Object.fromEntries(items.map((i) => [i.name, i.status]));
const answers = (pages) => async (url) =>
  pages[url] === undefined
    ? { ok: false, status: 404 }
    : { ok: true, status: 200, headers: new Headers(), text: async () => pages[url] };

const HAKUBA = (day = '2027/01/02 11:33') => `
  <h3>WEATHER&SNOW REPORT<span>気象・積雪情報</span></h3><p>${day} 現在</p>
  <table><tr><th>エリア / 項目</th><th>天気</th><th>積雪(cm)</th><th>雪質</th></tr>
  <tr><th>アルプス平</th><td>雪</td><td>-11</td><td>170</td><td>40</td><td>174</td><td>粉雪</td></tr></table>
  <h3>LIFT STATUS<span>リフト運行状況</span></h3><p>${day} 現在</p>
  <table id="y-lift-table"><tr><th>リフト名</th><th>運行状況</th><th>備考</th></tr>
  <tr class="status_open"><td>五竜テレキャビン</td><td>運行中</td><td></td></tr>
  <tr class="status_hold"><td>とおみ第1ペアリフト</td><td>待機調査中</td><td>強風の為</td></tr>
  <tr class="status_closed"><td>アルプス第2・第4ペアリフト</td><td>運休中</td><td></td></tr>
  <tr class="status_closed"><td>とおみスカイフォーリフト（ナイター営業時）</td><td>営業時間外</td><td></td></tr>
  </table>`;

const MADARAO = `
  <p>発表 1/2 6:47</p><div>積雪</div><div>95 cm</div><div>降雪(24H)</div><div>45 cm</div>
  <div class="flex-table-head">滑走可能コース</div>
  <div class="flex-table-cell">パラダイス・ジャイアント（上部除く）・フリーライドパーク</div>
  <div id="lift_canvas"><div id="lift_1404" class="OPERATING"></div><div id="lift_1405" class="TODAY_CLOSED"></div>
  <div id="lift_1406" class="SUSPENDED"></div></div>
  <table><tr><th class="table-head" colspan="2">リフト運行予定</th></tr>
  <tr><th>第1リフト</th><td><span>8:30〜16:30</span></td></tr>
  <tr><th>第2クワッドリフト</th><td>8:30〜16:15</td></tr>
  <tr><th>第3リフト</th><td> 運休 </td></tr></table>`;

test('the words of the websites', () => {
  for (const word of ['運行中', '営業中', '◯', '○', '〇', 'OPEN', 'Operating', '減速運転', 'OPERATION_SLOWED', '本日圧雪']) {
    assert.equal(readState(word), 'open', word);
  }
  for (const word of ['運休中', '本日営業終了', '営業時間外', '×', '✕', 'CLOSED', '準備中', 'COMING_SOON', 'SUSPENDED']) {
    assert.equal(readState(word), 'closed', word);
  }
  for (const word of ['待機調査中', '強風のため見合わせ中', '運行予定', 'OPERATION_TEMPORARILY_SUSPENDED']) {
    assert.equal(readState(word), 'soon', word);
  }
  assert.equal(readState('一部営業中'), 'part');
  // △ means something else on each site, and a new word means nothing to us
  for (const word of ['△', '', '強風につき未定', 'hello']) assert.equal(readState(word), 'unknown', word);
});

test('hours and times are read however they are written', () => {
  assert.deepEqual(readHours('運行時間:8:30〜16:15(最終)'), [510, 975]);
  assert.deepEqual(readHours('8:00 ～ 16:30'), [480, 990]);
  assert.deepEqual(readHours('終日'), [null, null]);
  const now = at('09:00', '2027-01-01');
  assert.equal(readTime('発表 12/31 18:00', /(?<m>\d+)\/(?<d>\d+) (?<h>\d+):(?<min>\d+)/, now), at('18:00', '2026-12-31'));
  assert.equal(readTime('no time here', /(?<m>\d+)\/(?<d>\d+)/, now), null);
});

test('a mark only counts for the hours and the day that it is about', () => {
  const state = (s, clock, { from = null, to = null, dated = true } = {}) =>
    stateNow(s, from && minute(from), to && minute(to), minute(clock), dated);
  const hours = { from: '08:30', to: '16:30' };
  assert.equal(state('open', '07:30', hours), 'soon');
  assert.equal(state('open', '12:00', hours), 'open');
  assert.equal(state('open', '16:30', hours), 'closed');
  assert.equal(state('open', '12:00'), 'open');
  // Marks without hours stay on the page all night
  assert.equal(state('open', '20:00'), 'unknown');
  // Closed before the first lift says nothing about today
  assert.equal(state('closed', '08:00', hours), 'unknown');
  assert.equal(state('closed', '08:00'), 'unknown');
  assert.equal(state('closed', '10:00'), 'closed');
  // A page about another day, or one without a day before dawn
  assert.equal(state('open', '12:00', { ...hours, dated: false }), 'unknown');
  assert.equal(state('closed', '12:00', { dated: false }), 'unknown');
  assert.equal(state('open', '05:00', { ...hours, dated: null }), 'unknown');
});

test('Hakuba: the lifts by the names of the map, without the second row for night hours', () => {
  const { lifts } = SITES.goryu;
  assert.deepEqual(states(readItems(HAKUBA(), 'lift', lifts, at('12:00'))), {
    '五竜テレキャビン': 'open',
    'とうみ第１ペア': 'soon',
    'アルプス第２ペア': 'closed',
    'アルプス第４ペア': 'closed',
  });
  // The page of a resort that has not been updated today
  const old = readItems(HAKUBA('2027/01/01 07:25'), 'lift', lifts, at('12:00'));
  assert.ok(old.length > 0 && old.every((i) => i.status === 'unknown'));
});

test('Madarao: the plan until the lifts start, then the state on their map', () => {
  const { lifts, runs } = SITES.madarao;
  assert.deepEqual(states(readItems(MADARAO, 'lift', lifts, at('07:30'))), { 'No.1': 'soon', 'No. 2': 'soon', 'No.3': 'closed' });
  assert.deepEqual(states(readItems(MADARAO, 'lift', lifts, at('12:00'))), { 'No.1': 'open', 'No. 2': 'closed', 'No.3': 'closed' });
  assert.deepEqual(states(readItems(MADARAO, 'run', runs, at('12:00'))), { Paradise: 'open', Giant: 'part' });
  assert.deepEqual(states(readItems(MADARAO, 'run', runs, at('07:30', '2027-01-03'))), { Paradise: 'unknown', Giant: 'unknown' });
});

test('a resort answers with its own websites, and keeps one part when the other fails', async () => {
  const url = 'https://www.madarao.jp/ski/conditions';
  const logged = [];
  const asked = [];
  const pages = answers({ [url]: MADARAO.replace(/<table>.*<\/table>/s, '') });
  const conditions = createConditions({
    clock: () => at('12:00'),
    fetcher: (address) => {
      asked.push(address);
      return pages(address);
    },
    log: (line) => logged.push(line),
  });
  const { sources } = await conditions('madarao');
  assert.deepEqual(asked, [url]);
  assert.deepEqual(sources.map((s) => s.id), ['madarao']);
  assert.deepEqual(sources[0].snow.places, [{ name: '斑尾高原', totalCm: 95, freshCm: 45 }]);
  assert.equal(sources[0].snow.statedAt, at('06:47'));
  assert.ok(logged.some((line) => line.includes('madarao lift')));
  assert.equal(await conditions('nowhere'), null);
  assert.equal(await conditions('constructor'), null);
});

test('Shiga Kogen: two maps read their own part of one page', async () => {
  const lift = (name, mark, word) =>
    `<p class="live-list-a"><span class="live-no">1</span> ${name} <span>X</span></p><p>${mark}<span class="lift-jo">${word}</span></p>`;
  const area = (name, en, cm, lifts) =>
    `<h3> ${name}スキー場 <span>${en} SKI AREA</span></h3><p>最終更新：2027/01/02</p><p>天気<span>weather</span></p><p>雪</p><p>積雪<span>snowfall</span></p><p>${cm}cm</p>${lifts}`;
  const page =
    '<a href="/lift/kumanoyu/">熊の湯スキー場</a>' +
    area('サンバレー', 'SUN VALLEY', 50, lift('法坂第1クワッド', '準備中', 'Standby')) +
    area('奥志賀高原', 'OKUSHIGA KOGEN', '', lift('奥志賀高原第1ペア', '運休中', 'Closed')) +
    area('焼額山', 'YAKEBITAIYAMA', 80, lift('焼額山第1ゴンドラ', '運行中', 'Open')) +
    area('熊の湯', 'KUMANOYU', 60, lift('熊の湯第1ペア', '運行中', 'Open')) +
    area('横手山', 'YOKOTEYAMA', 25, lift('横手山第1スカイA線', '運休中', 'Closed') + lift('横手山第1スカイB線', '運行中', 'Open'));
  const conditions = createConditions({
    clock: () => at('12:00'),
    fetcher: answers({ 'https://www.shigakogen-ski.or.jp/lift/index.php': page }),
    log: () => {},
  });
  const [north] = (await conditions('shiga-kogen')).sources;
  assert.deepEqual(north.items.map((i) => [i.name, i.status]), [
    ['法坂第1クワッド', 'soon'],
    ['第1ペア', 'closed'],
    ['焼額山第1ゴンドラリフト', 'open'],
  ]);
  assert.deepEqual(north.snow.places.map((p) => [p.name, p.totalCm]), [['焼額山', 80]]);
  const [south] = (await conditions('shiga-yokoteyama')).sources;
  assert.deepEqual(south.items.map((i) => i.status), ['open', 'closed', 'open']);
  assert.deepEqual(south.snow.places.map((p) => p.totalCm), [60, 25]);
});

test("Iwappara: follows the link to today's post, and says nothing when there is none", async () => {
  const post = (slug, title) =>
    `<li><a href="https://iwa-ppara.com/gelandecond/${slug}/" class="x"><h2 class="t">${title}</h2></a></li>`;
  const row = (name, hours) => `<tr><td>${name}</td><td class="c">${hours}</td></tr>`;
  const today =
    '<p>積雪</p><p>気温</p><p>35</p><p>cm</p><h3>リフト運行状況</h3>' +
    row('山頂クワッドリフト', '9:00～16:00') + row('第1ロマンスリフト', '運休') + row('第2ペアリフト', '13:00～20:00') +
    '<h3>アトラクション</h3>' + row('キッズパラダイス', '9:00～16:00');
  let list = post('20270102', '2027年 1月 3日の営業について') + post('20270101', '2027年 1月 2日の営業について');
  const make = () =>
    createConditions({
      clock: () => at('12:00'),
      fetcher: answers({
        'https://www.iwa-ppara.com/gelandecond/': list,
        'https://iwa-ppara.com/gelandecond/20270101/': today,
      }),
      log: () => {},
    });
  const [found] = (await make()('iwappara')).sources;
  assert.deepEqual(found.items.map((i) => [i.name, i.status]), [
    ['山頂クワッドリフト', 'open'],
    ['第1ロマンスリフト', 'closed'],
    ['第2ペアリフト', 'soon'],
  ]);
  assert.equal(found.snow.places[0].totalCm, 35);
  list = post('20270102', '2027年 1月 3日の営業について');
  const [none] = (await make()('iwappara')).sources;
  assert.deepEqual([none.items, none.at, none.snow], [[], null, null]);
});

test('a resort that only publishes its snow has no lifts and no time for them', async () => {
  const conditions = createConditions({
    clock: () => at('12:00'),
    fetcher: answers({
      'https://rusutsu.com/snow-and-weather-report/':
        '<p>更新日時 : 2027/1/2(土) 7:02</p><p>ウエストMt. -11℃ 積雪量 60cm 24時間降雪量 +20cm</p>',
    }),
  });
  const [{ at: read, items, snow }] = (await conditions('rusutsu')).sources;
  assert.equal(read, null);
  assert.deepEqual(items, []);
  assert.deepEqual(snow.places, [{ name: 'ウエストMt.', totalCm: 60, freshCm: 20 }]);
  assert.equal(snow.webcamsUrl, 'https://rusutsu.com/live-mountain-cams/');
});

test('every map has its own website first, over https', () => {
  assert.equal(RESORTS['hakuba-happo-one'][0], 'happo');
  assert.deepEqual(RESORTS['takasu-dynaland'], ['takasu', 'dynaland']);
  for (const [id, site] of Object.entries(SITES)) {
    for (const url of [site.url, site.lifts?.url, site.runs?.url, site.snow?.url, site.webcams]) {
      if (url) assert.match(url, /^https:\/\//, id);
    }
    assert.ok(site.lifts || site.runs || site.snow, id);
  }
});
