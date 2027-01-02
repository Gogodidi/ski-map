/**
 * The Japanese resorts' own pages, one entry for each site.
 * - resorts: the map of the app that it speaks for, then those that also show some of its lifts
 * - lifts, runs: where each list stands (`part`), its rows (`cells` of a table, or a `row` pattern), and the day it is about
 *   (`date`; leave it out when the page gives none)
 * - alias: their name, then the map's name or names, where no rule links the two
 * - snow: `at` finds the depth, and the fresh snow when the page has it, in the page's plain text
 * Patterns on plain text see full-width characters as plain ones.
 */
const YMD = String.raw`(?<y>20\d\d)[./年-](?<m>\d{1,2})[./月-](?<d>\d{1,2})日?`;
const HM = String.raw`(?<h>\d{1,2})[:時](?<min>\d\d)?`;
const after = (words, gap = '[^\\d]{0,20}') => new RegExp(`${words}${gap}${YMD}(?:[^\\d]{1,6}${HM})?`);

const SHIGA = 'https://www.shigakogen-ski.or.jp/lift/index.php';
/** One page for all 18 ski areas of Shiga Kogen; two maps of the app share it. */
const SHIGA_LIFTS = {
  row: /class="live-no">[^<]*<\/span>(?<name>[^<]*)<.*?class="lift-jo">(?<state>[^<]*)</gs,
  // △ stands for waiting for the weather, getting ready and lifts without fixed days
  words: { standby: 'soon' },
  date: /最終更新:(?<y>\d{4})\/(?<m>\d\d)\/(?<d>\d\d)/,
};
const shigaSnow = (...areas) => ({
  url: SHIGA,
  date: SHIGA_LIFTS.date,
  places: areas.map((name) => ({ name, at: new RegExp(`${name}スキー場 [A-Z -]+ 最終更新:\\S+ 天気.{0,60}?積雪 ?snowfall (?<total>\\d+)cm`) })),
});

const HAKUBA = 'https://www.hakubavalley.com/weather/detail_';
/** One site has the same page for each of the ten resorts of Hakuba. It lists lifts, not runs. */
const hakuba = (slug, name, resorts, place, alias = {}) => ({
  name,
  url: `${HAKUBA}${slug}/`,
  resorts,
  lifts: {
    part: [/id="y-lift-table"/, /<\/table>/],
    cells: { name: 0, state: 1, note: 2 },
    date: after('LIFT STATUS リフト運行状況'),
    // The same lift once more, for its early or late hours
    skip: /営業時\)/,
    alias,
  },
  snow: {
    url: `${HAKUBA}${slug}/`,
    date: after('気象・積雪情報'),
    // Weather, temperature, depth, today's snow, the season's total: a missing one leaves no trace, so then we only trust the depth
    places: [{ name: place, at: /雪質 (?:\S+ ){1,3}?-?\d+(?:\.\d+)? (?<total>\d+) (?:(?<fresh>\d+) \d+ )?/ }],
  },
});

/** Dynaland and Takasu share a page layout, and each page is about "now" without a date. */
const takasu = (url, name, snow) => ({
  name,
  url,
  resorts: ['takasu-dynaland'],
  lifts: {
    part: [/<th>リフト名/, /<\/table>/],
    cells: { name: 0, hours: 1, state: 2, note: 3 },
    alias: {
      'アルファーライナー': 'αライナー',
      'ベータライナー': 'βライナー',
      'ガンマライナー': 'γライナー',
      'からまつビギナーリフト': 'から松ビギナーリフト',
    },
  },
  runs: {
    part: [/各コース利用状況/, /パーク(?:利用)?状況|STEP UP PARK|id="park"/],
    cells: { name: 0, state: 1, note: 2 },
    alias: {
      '乙女ツリーランエリア': 'オトメツリーラン',
      'チャレンジツリーランエリア': 'チャレンジツリーラン',
    },
  },
  ...(snow ? { snow } : {}),
});

const MYOKO = 'https://snow.myokotourism.jp/';
/** The town's page has depth and fresh snow of each of its resorts; what runs is only in free text there. */
const myoko = (name, resorts, heading, place) => ({
  name,
  url: MYOKO,
  resorts,
  snow: {
    url: MYOKO,
    date: new RegExp(`${heading} 公式 HP .{0,80}?更新: (?<m>\\d\\d)月(?<d>\\d\\d)日 (?<h>\\d{1,2}):(?<min>\\d\\d) (?<pm>[AP]M)`),
    places: [{ name: place, at: new RegExp(`${heading} 公式 HP .{0,120}?新雪 (?<fresh>\\d+)cm 積雪 (?<total>\\d+)cm`) }],
  },
});

/** The map's own numbers for its lifts. Which ones were closed on 2 January 2027 agrees with the table. */
const MADARAO_BOXES = {
  '第1リフト': 1404,
  '第2クワッドリフト': 1405,
  '第3リフト': 1406,
  '第5リフト': 1407,
  'スーパークワッドリフト': 1408,
  '第11リフト': 1409,
  '第12リフト': 1410,
  '第13リフト': 1411,
  '第15リフト': 1412,
};

export const SITES = {
  madarao: {
    name: '斑尾高原スキー場',
    url: 'https://www.madarao.jp/ski/conditions',
    resorts: ['madarao'],
    webcams: 'https://www.madarao.jp/ski/live-camera',
    lifts: {
      date: /発表 (?<m>\d{1,2})\/(?<d>\d{1,2}) (?<h>\d{1,2}):(?<min>\d\d)/,
      // The morning's plan is a table with hours; the state now is the class of each lift's box on their map
      read(html, { withoutTags }) {
        const now = new Map([...html.matchAll(/<div id="lift_(\d+)" class="(\w*)"/g)].map((m) => [Number(m[1]), m[2]]));
        const table = /リフト運行予定<\/th>(.*?)(?:table-head|<\/table>)/s.exec(html)?.[1] ?? '';
        const plan = [...table.matchAll(/<th>(.*?)<\/th>\s*<td[^>]*>(.*?)<\/td>/gs)].map((m) => [withoutTags(m[1]), withoutTags(m[2])]);
        return plan.map(([name, text]) => ({ name, state: now.get(MADARAO_BOXES[name]) ?? '', hours: text, note: '', plan: text }));
      },
      alias: {
        '第1リフト': 'No.1',
        '第2クワッドリフト': 'No. 2',
        '第3リフト': 'No.3',
        '第5リフト': 'No.5',
        'スーパークワッドリフト': 'Super Quad',
        '第11リフト': 'No.11',
        '第12リフト': 'No.12',
        '第13リフト': 'No.13',
        '第15リフト': 'No.15',
      },
    },
    runs: {
      date: /発表 (?<m>\d{1,2})\/(?<d>\d{1,2}) (?<h>\d{1,2}):(?<min>\d\d)/,
      // Only the open ones are listed
      read(html, { withoutTags }) {
        const list = /滑走可能コース<\/div>\s*<div[^>]*>(.*?)<\/div>/s.exec(html)?.[1] ?? '';
        return withoutTags(list)
          .split('・')
          .filter(Boolean)
          .map((text) => ({ name: text.replace(/\(.*?\)/, ''), state: /除く|のみ/.test(text) ? '一部' : 'open', hours: '', note: '' }));
      },
      skip: /パーク|エリア|Snow Base/,
      alias: {
        '初心者A': 'Begginer:A',
        '初心者B': 'Begginer:B',
        'パラダイス': 'Paradise',
        'ユートピア': 'Utopia',
        '白樺コース': 'Shirakaba',
        'チャンピオン': 'Champion',
        'ワールドカップ': 'World Cup',
        'カービング': 'Carving',
        'ジャイアント': 'Giant',
        'ポールA': 'Pole Slope A',
        'トラバース': 'Traverse',
        'クリスタル': ['Crystal', 'クリスタル'],
        'クリスタルボウル': 'Crystal Bowl',
        'スカイラブ': 'Sky Love',
        'スカイビュー': 'Sky View',
        'ハイジ方面連絡路': 'Path to Heidi Restaurant',
        'パウダーウェーブ2': 'Powder Wave 2',
        'パウダーシアター': 'Powder Theater',
        'パウダーライン': 'Powder Line',
        'オーシャンビュー': 'Ocean View',
        'レイクビューライン': 'Lake View Line',
        'リバーライン': 'River Line',
        'ジグザグライン': 'Zigzag Line',
      },
    },
    snow: {
      url: 'https://www.madarao.jp/ski/conditions',
      date: /発表 (?<m>\d{1,2})\/(?<d>\d{1,2}) (?<h>\d{1,2}):(?<min>\d\d)/,
      places: [{ name: '斑尾高原', at: /積雪 (?<total>\d+) cm 降雪\(24H\) (?<fresh>\d+) cm/ }],
    },
  },

  goryu: hakuba('goryu', 'エイブル白馬五竜', ['hakuba-goryu-47', 'hakuba-happo-one'], 'アルプス平', {
    'アルプス第2・第4ペアリフト': ['アルプス第２ペア', 'アルプス第４ペア'],
    'とおみスカイフォーリフト': 'とうみスカイフォー',
    'とおみ第1ペアリフト': 'とうみ第１ペア',
    'とおみ第2ペアリフト': 'とうみ第２ペア',
    'いいもり第6ペアリフト': 'いいもり第６',
    'LAND ROVER コスモフォーリフト': 'コスモフォー',
  }),
  hakuba47: hakuba('hakuba47', 'Hakuba47', ['hakuba-goryu-47', 'hakuba-happo-one'], '山頂 1,450m', {
    'ゴンドラLine-8': 'ゴンドラリフトLine8',
    'ペアリフトLine-A.B': 'ペアリフト Line A,B',
    'クワットリフトLine-C': 'クワッドリフト Line C',
  }),
  happo: hakuba('happo', '白馬八方尾根', ['hakuba-happo-one', 'hakuba-goryu-47', 'hakuba-iwatake'], '黒菱', {
    '八方尾根ゴンドラリフト「アダム」': '八方ゴンドラリフト「アダム」',
    'アルペンクワッド': 'アルペンクワッドリフト',
    'グラートクワッド': 'グラートクワッドリフト',
    'スカイライン第2ペア': 'スカイライン2',
    '八方リーゼンクワッド': '八方リーセンクワッド',
  }),
  iwatake: hakuba('iwatake', '白馬岩岳', ['hakuba-iwatake', 'hakuba-happo-one', 'tsugaike'], '山頂', { 'ゴンドラリフト': 'ノア' }),
  tsugaike: hakuba('tsugaike', '栂池高原', ['tsugaike', 'hakuba-iwatake'], '栂の森', {
    'ゴンドラリフト１区': 'Eve Gondola',
    'ゴンドラリフト２区': 'Eve Gondola',
    '栂池中央トリプルチェアリフト': '栂池中央トリプル',
    '鐘の鳴る丘ロマンスリフト': 'ロマンスリフト',
  }),
  norikura: hakuba('norikura', '白馬乗鞍温泉', ['hakuba-norikura', 'tsugaike'], '白馬乗鞍'),
  cortina: hakuba('cortina', '白馬コルチナ', ['hakuba-cortina', 'tsugaike'], '白馬コルチナ'),
  sanosaka: hakuba('sanosaka', '白馬さのさか', ['hakuba-sanosaka'], '白馬さのさか'),
  kashimayari: hakuba('kashimayari', '鹿島槍', ['kashimayari'], '鹿島槍'),
  jiigatake: hakuba('jiigatake', '爺ガ岳', ['jigatake'], '山麓'),

  nozawa: {
    name: '野沢温泉スキー場',
    url: 'https://en.nozawaski.com/the-mountain/moutain-info/slopes-lifts',
    resorts: ['nozawa-onsen'],
    lifts: {
      part: [/class="tb_lift"/],
      cells: { name: 1, hours: 2, state: 3 },
      date: /Latest update \(date\/time\): ?(?<d>\d\d)\/(?<m>[A-Z][a-z]{2})\/(?<y>\d{4}) (?<h>\d\d):(?<min>\d\d)/,
      alias: {
        'Nagasaka Gondola': '長坂ゴンドラ',
        'Hikage Gondola': '日陰ゴンドラ',
        'Yamabiko Quad': 'やまびこフォー',
        'Yamabiko No 2 Quad': 'やまびこ第2フォー',
        'Skyline Double': 'スカイライン連絡ペア',
        'Uenotaira Quad': '上ノ平フォー',
        'Paradise Quad': 'パラダイスフォー',
        'Challenge Double': 'チャレンジペア',
        'Kandahar Double': 'カンダハーペア',
        'Hikage Quad': '日陰フォー',
        'Yu road': '遊ロード',
        'Hikage Triple': '日陰トリプル',
        'Nagasaka Triple': '長坂トリプル',
        'Nagasaka Quad': '長坂フォー',
        'Karasawa Double': '柄沢ペア',
        'Utopia Double': 'ユートピアペア',
        'Nagasaka gondola-link Double': '長坂ゴンドラ連絡ペア',
      },
    },
    runs: {
      part: [/class="table_course"/, /class="tb_lift"/],
      cells: { name: 1, state: 2 },
      date: /Latest update \(date\/time\): ?(?<d>\d\d)\/(?<m>[A-Z][a-z]{2})\/(?<y>\d{4}) (?<h>\d\d):(?<min>\d\d)/,
      words: { '△': 'part' },
      alias: {
        'YAMABIKO A': 'やまびこゲレンデAコース',
        'YAMABIKO B': 'やまびこゲレンデBコース',
        'YAMABIKO C': 'やまびこゲレンデCコース',
        'YAMABIKO D': 'やまびこゲレンデDコース',
        'YAMABIKO E': 'やまびこゲレンデEコース',
        'KOKENASHI A': '小毛無ゲレンデAコース',
        'KOKENASHI B': '小毛無ゲレンデBコース',
        'UENOTAIRA': '上の平ゲレンデ',
        'UENOTAIRA Family': '上の平ゲレンデファミリーレーン',
        'PARADISE': 'パラダイスゲレンデ',
        'MIZUNASHI A': '水無ゲレンデAコース',
        'MIZUNASHI B': '水無ゲレンデBコース',
        'BUNA BAYASHI': 'ブナ林コース',
        'SCHNEIDER': 'シュナイダーコース',
        'CHALLENGE': 'チャレンジコース',
        'UTOPIA A': 'ユートピアA コース',
        'USHIKUBI': '牛首コース',
        'KUROKURA': '黒鞍コース',
        'KANDAHAR WEST': 'カンダハー西コース',
        'KANDAHAR EAST': 'カンダハー東コース',
        'SKYLINE': 'スカイラインコース',
        'GRANDPRIX': 'グランプリコース',
        'JUMPING': 'ジャンピングコース',
        'HIKAGE GELAANDE A': '日影ゲレンデAコース',
        'HIKAGE WALL': '日影のカベ',
        'ISEMIYA': '伊勢宮ゲレンデ',
        'NAGASAKA': '長坂ゲレンデ',
        'MUKOBAYASHI': '向林コース',
        'KARASAWA': '柄沢ゲレンデ',
        'HACHIMAN': 'はちまんコース',
        'FOREST Shortcut': '林間コース（ショートカット）',
        'KUMATAKA': 'クマタカコース',
        'KITSUNE': 'キツネコース',
        'KARASAWA-LINK': '柄沢連絡コース',
        'KAMOSHIKA': 'カモシカコース',
        'TANUKI': 'タヌキコース',
        'USAGI': 'ウサギコース',
      },
    },
    snow: {
      url: 'https://en.nozawaski.com/the-mountain/moutain-info/slopes-lifts',
      date: /elevation: ?1,407m update: ?(?<m>\d\d)\/(?<d>\d\d) (?<h>\d\d):(?<min>\d\d)/,
      // "since 8:00 today" would be 0 every morning: the night's snow is what fell before the first lift
      places: [
        ['やまびこ', 1407],
        ['上ノ平', 1230],
        ['日影', 660],
        ['長坂', 616],
      ].map(([name, altitude]) => ({
        name,
        altitude,
        at: new RegExp(`elevation: ?${altitude > 999 ? `1,${altitude - 1000}` : altitude}m .{0,90}?snow depth (?<total>\\d+) cm snow depth \\[yesterday.{0,30}?\\] (?<fresh>\\d+) cm`),
      })),
    },
  },

  hirafu: {
    name: 'ニセコユナイテッド',
    url: 'https://www.grand-hirafu.jp/snow/status/',
    resorts: ['niseko-united'],
    lifts: {
      row: /class="p-status__lift-name">(?<name>.*?)<\/p>.*?class="p-status__lift-status">(?<state>.*?)<\/span>\s*<\/span>.*?class="p-status__lift-time">(?<hours>.*?)<\/p>.*?class="p-status__lift-note">(?<note>.*?)<\/p>/gs,
      alias: {
        'エース第3クワッド': 'エース第3ペアリフト',
        'キング第3シックス': 'キング第３リフト',
        'キング第4シングル': 'キング第4リフト',
        'キングホリデーペア': 'キングホリデー第1ペア',
        'キングゴンドラ(8人乗り)': 'King Gondola',
        'HANAZONO第1リフト フード付': 'HANAZONO第1リフトフード付き',
        'ワンダーランドチェアA・B': 'ワンダーランドチェア',
      },
    },
    runs: {
      row: /class="p-status__course-name">(?<name>.*?)<\/p>\s*<p class="p-status__course-note">(?<note>.*?)<\/p>.*?class="c-visually-hidden">(?<state>.*?)<\/span>/gs,
      strip: /^\d+\.\s*/,
      alias: {
        'キング・エース連絡通路': 'キングエリア連絡通路',
      },
    },
    snow: {
      url: 'https://www.grand-hirafu.jp/snow/status/',
      date: /積雪状況 (?<y>\d{4})\.(?<m>\d{1,2})\.(?<d>\d{1,2}) (?<h>\d{1,2}):(?<min>\d\d)(?<pm>[AP]M)/,
      fresh: /24時間降雪 (?<fresh>\d+)cm/,
      places: [
        { name: 'グラン・ヒラフ 山頂', at: /積雪合計 山頂 (?<total>\d+)cm/ },
        { name: 'グラン・ヒラフ 山麓', at: /積雪合計 山頂 \d+cm 山麓 (?<total>\d+)cm/ },
      ],
    },
  },

  kiroro: {
    name: 'キロロ',
    url: 'https://www.kiroro.co.jp/dashboard/',
    resorts: ['kiroro'],
    webcams: 'https://www.kiroro.co.jp/livecamera',
    lifts: {
      part: [/<h6>LIFT STATUS/, /<\/section>/],
      cells: { name: 0, state: 1 },
      date: after('Lift and Trail Status', ' '),
      alias: {
        'Kiroro Gondola': 'キロロゴンドラ',
        'Asari No.1 Lift': '朝里第１リフト',
        'Asari No.2 Express': '朝里第２エクスプレス',
        'Yoichi No.1 Express': '余市第１エクスプレス',
        'Yoichi No.2 Lift': '余市第２リフト',
        'Center Express': 'センターエクスプレス',
        'Nagamine No.1 Express': '長峰第１エクスプレス',
        'Nagamine No.2 Express': '長峰第２エクスプレス',
        'Family Lift': 'ファミリーリフト',
        'Gateway Express': 'ゲートウェイエクスプレス',
      },
    },
    runs: { part: [/<h6>COURSE STATUS/, /<\/section>/], cells: { name: 0, state: 1 }, date: after('Lift and Trail Status', ' ') },
    snow: {
      url: 'https://www.kiroro.co.jp/dashboard/',
      date: after('Snowfall\\(cm\\)', ' '),
      places: [
        { name: '山頂', at: /Snow Depth (?<total>\d+)cm \d+cm Snowfall in last 24 hours (?<fresh>\d+)cm/ },
        { name: '山麓', at: /Snow Depth \d+cm (?<total>\d+)cm Snowfall in last 24 hours \d+cm (?<fresh>\d+)cm/ },
      ],
    },
  },

  rusutsu: {
    name: 'ルスツリゾート',
    url: 'https://rusutsu.com/lift-and-trail-status/',
    resorts: ['rusutsu'],
    webcams: 'https://rusutsu.com/live-mountain-cams/',
    snow: {
      url: 'https://rusutsu.com/snow-and-weather-report/',
      date: after('更新日時 :', ' '),
      places: [
        ['ウエストMt.', 'ウエストMt\\.'],
        ['イーストMt.', 'イーストMt\\.'],
        ['Mt.イゾラ', 'Mt\\.イゾラ'],
      ].map(([name, pattern]) => ({
        name,
        at: new RegExp(`${pattern} \\S+ 積雪量 (?<total>\\d+)cm 24時間降雪量 \\+?(?<fresh>\\d+)cm`),
      })),
    },
  },

  tomamu: {
    name: '星野リゾート トマム',
    url: 'https://www.snowtomamu.jp/winter/en/ski/ski-slope/condition',
    resorts: ['hoshino-tomamu'],
    lifts: {
      row: /<div class="lift-name \w+ (?<state>[\w-]*)">(?<name>[^<]*)</g,
      date: after('Operation Status', ' .{0,200}?'),
      alias: {
        'UNKAI Gondola': '雲海テラスゴンドラ',
        'Tomamu Express': 'トマムエキスペレス',
        'Romance Chair': 'ロマンスチェア',
        'Powder Express': 'パウダーエクスプレス',
        'Tower Express': 'タワーエキスペレス',
        'Nipo Chair': 'ニポチェア',
      },
    },
    runs: {
      row: /<div class="tooltip-box [^"]*">\s*<div class="tooltip-box-title">(?<name>[^<]*)<\/div>\s*<div class="tooltip-box-p">(?<state>[^<]*)</g,
      date: after('Slopes Operation Status', ' '),
      groomed: /\bGroomed/,
      alias: {
        'Dragon Ridge': ['Dragon Ridge', 'ドラゴンリッジ'],
        'The Glory': ['The Glory', 'グローリー'],
        'Short Story': ['Short Story', 'ショートストーリー'],
        'No Gravity': ['No Gravity', 'ノーグラビティ'],
        'North Star': ['North Star', 'ノーススター'],
        'Silky Way': ['Silky Way', 'シルキーウェイ'],
        'Natural Terrain': ['Natural Terrain', 'ナチュラルテレイン'],
        'Panorama Ridge': ['Panorama Ridge', 'パノラマリッジ'],
        'Platinum Bell': ['Platinum Bell', 'プラチナベル'],
        'Silver Bell': ['Silver Bell', 'シルバーベル'],
        'Aspen Bahn': ['Aspen Bahn', 'アスペンバーン'],
        'Knaster': ['Knaster', 'ナスタ−コース'],
        'Twisting Forest': ['Twisting Forest', 'クネクネフォレスト'],
        'Exhibition': ['Exhibition', 'エキシビジョン'],
        'Highway Coaster': ['Highway Coaster', 'ハイウェイコースター'],
        'Beginners Choice': ['Beginner\'s Choice', 'ビギナーズチョイス'],
        'Forest Maze': ['Forest Maze', '森の迷路'],
        'Grand Prix Z': ['Grand Prix Z', 'グランプリZ'],
        'Gemini': ['Gemini', 'ジェミニ'],
        'Venus': ['Venus', 'ヴィーナス'],
        'Road to Gondola': ['Road to Gondola', 'ロードトゥゴンドラ'],
        'Moonshine': ['Moonshine', 'ムーンシャイン'],
        'Sunshine': ['Sunshine', 'サンシャイン'],
        'Hello Nipo': ['Hello Nipo', 'ハローニポコース'],
        'Freeway': ['Freeway', 'フリーウェイ'],
        'Bird Watcher': ['Bird Watcher', 'バードウォッチャー'],
        'hotaru street': ['hotaru street', 'ホタルストリート'],
        'Fairy Woods': ['Fairy Woods', 'フェアリーウッズ'],
        'Pine Road': ['Pine Road', 'パインロード'],
      },
    },
    snow: {
      url: 'https://www.snowtomamu.jp/winter/en/ski/ski-slope/condition',
      date: after("Today's Operation Information", ' '),
      fresh: /24-hour snowfall (?<fresh>\d+)cm/,
      places: [
        { name: '山頂', at: /Snow depth \(Summit \/ Base\) (?<total>\d+) cm/ },
        { name: '山麓', at: /Snow depth \(Summit \/ Base\) \d+ cm \/ (?<total>\d+) cm/ },
      ],
    },
  },

  kamui: {
    name: 'カムイスキーリンクス',
    url: 'https://www.kamui-skilinks.com/today/',
    resorts: ['kamui-ski-links'],
    lifts: {
      row: /class="today-page__lift-name">(?<name>.*?)<\/span>.*?class="today-page__lift-mark"[^>]*><\/span>(?<state>[^<]*)(?<hours>.*?)<\/li>/gs,
      alias: {
        '第1リフト': '第1ペアリフト',
        '第2リフト': '第2ペアリフト',
        '第3リフト': '第3ペアリフト',
        '第4リフト': '第4ペアリフト',
        '第5リフト': '第5ペアリフト',
      },
      date: after('山の状況', ' '),
    },
    runs: {
      row: /class="today-page__course-name">(?<name>.*?)<\/span>.*?class="today-page__course-mark"[^>]*><\/span>(?<state>[^<]*)(?<note>.*?)<\/li>/gs,
      date: after('山の状況', ' '),
    },
    snow: {
      url: 'https://www.kamui-skilinks.com/today/',
      date: after('山の状況', ' '),
      places: [{ name: 'カムイ', at: /気温 \S+ °?C 積雪 (?<total>\d+) cm/ }],
    },
  },

  zao: {
    name: '蔵王温泉スキー場',
    url: 'https://zaomountainresort.com/ski/',
    resorts: ['zao-onsen'],
    lifts: {
      row: /<td class="name">(?<name>[^<]*)<\/td>\s*<td class="jyoko"[^>]*>(?<state>[^<]*)<\/td>\s*<td class="time"[^>]*>(?<hours>[^<]*)</g,
      date: after('最終更新日時/', ' '),
      alias: {
        '蔵王中央ロープウェイ': '蔵王中央ケーブル',
        'スカイケーブル': '蔵王スカイケーブル',
        '温泉第3パラレルAB': '温泉第３',
        '竜山ペア': ['竜山ペアリフト 1', '竜山ペアリフト 2'],
        '中央第1ペアAB': '14 中央第１ペア',
        '蔵王パラダイスペアA・B': '17 パラダイスペアA,B',
        '菖蒲沼第2ペア': '菖蒲沼第１第２',
        '蔵王国体ペア': '32 国体ペア',
      },
    },
    runs: {
      row: /<td class="name">(?<name>[^<]*)<\/td>\s*<td class="kahi"[^>]*>(?<state>[^<]*)<\/td>\s*<td class="yukishitsu"[^>]*>(?<note>[^<]*)</g,
      date: after('最終更新日時/', ' '),
      alias: {
        '大平コース': '太平コース',
        'ザンゲ坂コース': 'ザンゲ坂・樹氷原コース',
        '樹氷原コース': 'ザンゲ坂・樹氷原コース',
        'ダイヤモンドバレーゲレンデ': 'ダイヤモンド',
      },
    },
    snow: {
      url: 'https://zaomountainresort.com/ski/',
      date: after('最終更新日時/', ' '),
      places: [
        { name: 'ユートピア', at: /ユートピアエリア \S+ \S+ °?C (?<total>\d+) cm/ },
        { name: '上の台', at: /上の台エリア \S+ \S+ °?C (?<total>\d+) cm/ },
        { name: '横倉・大森', at: /横倉・大森エリア \S+ \S+ °?C (?<total>\d+) cm/ },
      ],
    },
  },

  appi: {
    name: '安比高原スキー場',
    url: 'https://www.appi.co.jp/snow-mountain-resort/info/',
    resorts: ['appi-kogen'],
    lifts: {
      part: [/class="lift-list"/, /class="lift-status"/],
      row: /<li>\s*<div>(?<name>[^<]*)<\/div>\s*<div>(?<hours>[^<]*)<\/div>(?:\s*<div>\s*<span class="(?<state>\w*)")?/g,
      date: /(?<m>\d\d)月(?<d>\d\d)日 (?<h>\d\d):(?<min>\d\d) 更新/,
      words: { standby: 'soon', closed: 'closed', '': 'closed' },
      alias: {},
    },
    runs: {
      part: [/grooming-report-table/, /<\/table>/],
      row: /class='c1'>(?<name>[^<]*)<\/td>(?:(?!class='c1').)*?class='c5'>(?<state>[^<]*)</g,
      skip: /^コース名$/,
      date: /(?<m>\d\d)月(?<d>\d\d)日 (?<h>\d\d):(?<min>\d\d) 更新/,
      alias: {
        'ハヤブサ第2リフト区間': 'ハヤブサ',
        'オオタカ第2リフト区間': 'オオタカ',
        '白樺(スノーパーク)': '白樺ゲレンデ',
        '白樺(センター)': '白樺ゲレンデ',
        '白樺(ホテル側)': '白樺ゲレンデ',
      },
    },
    snow: {
      url: 'https://www.appi.co.jp/snow-mountain-resort/info/',
      date: /(?<m>\d\d)月(?<d>\d\d)日 (?<h>\d\d):(?<min>\d\d) 更新/,
      places: [{ name: '安比高原', at: /積雪 (?<total>\d+)cm 新雪 (?<fresh>\d+)cm/ }],
    },
  },

  nekoma: {
    name: '星野リゾート ネコマ マウンテン',
    url: 'https://www.nekoma.co.jp/',
    resorts: ['nekoma-mountain'],
    lifts: {
      date: /最終更新: ?(?<m>\d\d)\/(?<d>\d\d) (?<h>\d\d):(?<min>\d\d)/,
      // Only the open ones are listed, in the day's notice
      read(html, { withoutTags }) {
        const [, hours, list] = /営業時間 (\d[^】]{5,20})】\s*●リフト(.*?)●/.exec(withoutTags(html)) ?? [];
        return (list ?? '')
          .split('・')
          .slice(1)
          .map((text) => ({ name: text.replace(/\(.*/, ''), state: 'open', hours, note: '' }));
      },
      alias: {
        'デビルキャットチェア': 'Devil Cat Chair',
        'フォレストキャットチェア': 'Forest Cat Chair',
        'ディープキャットチェア': 'Deep Cat Chair',
        'フレンドリーキャットチェア': 'Friendly Cat Express',
        'エキサイトチェア': 'Excite Cat Chair',
        'ニャルツチェア': 'Nyalts chair',
        '霧氷チェア': 'Frozen Chair',
        'ブラックバレーエクスプレス': 'Black Valley Express',
        'アルツエクスプレス': 'Alts Express',
      },
    },
    snow: {
      url: 'https://www.nekoma.co.jp/',
      date: /最終更新: ?(?<m>\d\d)\/(?<d>\d\d) (?<h>\d\d):(?<min>\d\d)/,
      places: [
        { name: '山頂', at: /積雪\(山頂\) (?<total>\d+)cm/ },
        { name: '山麓', at: /積雪\(山麓\) (?<total>\d+)cm/ },
      ],
    },
  },

  tazawako: {
    name: 'たざわ湖スキー場',
    url: 'https://www.tazawako-ski.com/',
    resorts: ['tazawako'],
    lifts: {
      row: /class="box01_c_l">(?<name>[^<]*)<\/div>\s*<div class="box01_c_c">(?<state>[^<]*)<\/div>\s*<div class="box01_c_r">(?<hours>[^<]*)</g,
      date: /(?<y>\d{4}) (?<m>\d{1,2})\/(?<d>\d{1,2}) \(.\) (?<h>\d\d):(?<min>\d\d)更新/,
    },
    runs: {
      row: /class="box01_inner02_box01_contents_l">(?<name>[^<]*)<\/div>\s*<div class="box01_inner02_box01_contents_r">(?<state>[^<]*)</g,
      skip: /コース名|スノーパーク/,
      date: /(?<y>\d{4}) (?<m>\d{1,2})\/(?<d>\d{1,2}) \(.\) (?<h>\d\d):(?<min>\d\d)更新/,
      groomed: /^本日圧雪/,
      alias: {
        'ユートピアコース': 'ぎんれいユートピアコース',
      },
    },
    snow: {
      url: 'https://www.tazawako-ski.com/',
      date: /(?<y>\d{4}) (?<m>\d{1,2})\/(?<d>\d{1,2}) \(.\) (?<h>\d\d):(?<min>\d\d)更新/,
      places: [{ name: 'たざわ湖', at: /積雪 (?<total>\d+)cm/ }],
    },
  },

  takasu: takasu('https://www.takasu.gr.jp/condition/', '高鷲スノーパーク', {
    url: 'https://www.takasu.gr.jp/condition/',
    places: [
      { name: '高鷲 山頂', at: /山頂の状況 天候 現在の積雪量 (?<total>\d+)cm/ },
      { name: '高鷲 中腹', at: /中腹の状況 天候 現在の積雪量 (?<total>\d+)cm/ },
    ],
  }),
  dynaland: takasu('https://www.dynaland.co.jp/condition/', 'ダイナランド'),

  sugadaira: {
    name: '菅平高原スノーリゾート',
    url: 'https://sugadaira-snowresort.com/condition/',
    resorts: ['sugadaira-kogen'],
    lifts: {
      // Three areas, each with its lifts and runs in tables that only differ in the column for the level
      part: [/リフト運行状況<\/h3>/],
      cells: { name: 1, state: 2, count: 3 },
      alias: {
        '第1トリプルリフト': '奥ダボス第1トリプルリフト',
        'シュナイダー': 'シュナイダートリプルリフト',
      },
    },
    runs: {
      part: [/リフト運行状況<\/h3>/],
      cells: { name: 1, state: 3, count: 4 },
      words: { '△': 'part' },
      alias: {
        '大松山SAJ公認 グランプリ': 'グランプリコース',
        '大松山富士見': '富士見コース',
        '大松山フレンド': 'フレンドコース',
        '大松山GOの原': 'Goの原コース',
        '大松山ホワイトピーク(上部)': 'ホワイトピークコース',
        '大松山ホワイトピーク(下部)': 'ホワイトピークコース',
        '大松山アルペン': 'アルペンコース',
        '大松山ホリデー': 'ホリデーコース',
        '裏太郎うさぎ': 'ウサギコース',
        '裏太郎かもしか': 'カモシカコース',
        '裏太郎シーハイル': 'シーハイルコース',
        '天狗A': '天狗ゲレンデ',
      },
    },
  },

  'akakura-kanko': myoko('赤倉観光リゾート', ['myoko'], '赤倉観光リゾートスキー場', '赤倉観光リゾート'),
  ikenotaira: myoko('池の平温泉アルペンブリック', ['myoko'], '池の平温泉アルペンブリックスキー場', '池の平温泉'),
  suginohara: myoko('妙高杉ノ原', ['myoko'], '妙高杉ノ原スキー場', '杉ノ原'),
  'akakura-onsen': myoko('赤倉温泉', ['myoko'], '赤倉温泉スキー場', '赤倉温泉'),
  arai: myoko('アライマウンテンリゾート', ['lotte-arai'], 'アライマウンテンリゾート', 'アライ'),

  ishiuchi: {
    name: '石打丸山スキー場',
    url: 'https://ishiuchi.or.jp/winter/ski/lift-course/',
    resorts: ['yuzawa-snow-link'],
    lifts: {
      row: /<td class="first2">(?<name>.*?)<\/td>\s*<td[^>]*>(?<state>.*?)<\/td>\s*<td[^>]*>(?<hours>.*?)<\/td>/gs,
      alias: {
        'サンライズエクスプレス (チェア/ゴンドラ)': 'サンライズエクスプレス',
        'ハツカ石ファミリートリプルリフト/ペアリフト': ['ハツカ石ファミリートリプルリフト', 'ハツカ石ファミリーペアリフト'],
      },
    },
    runs: {
      row: /<td class="first">(?<name>.*?)<\/td>\s*<td[^>]*>(?<state>.*?)<\/td>\s*<td[^>]*>(?<hours>.*?)<\/td>/gs,
      alias: {
        'ハツカ石バイパス': ['ハツカ石バイパスA', 'ハツカ石バイパスB'],
      },
    },
  },
  yuzawakogen: {
    name: '湯沢高原スキー場',
    url: 'https://www.yuzawakogen.com/',
    resorts: ['yuzawa-snow-link'],
    snow: {
      url: 'https://www.yuzawakogen.com/',
      date: new RegExp(`${YMD} ${HM} 更新`),
      places: [
        { name: '湯沢高原 高原エリア', at: /積雪:高原エリア(?<total>\d+)cm/ },
        { name: '湯沢高原 山ろくエリア', at: /山ろくエリア(?<total>\d+)cm/ },
      ],
    },
  },

  iwakura: {
    name: '尾瀬岩鞍スキー場',
    url: 'https://www.oze-iwakura.co.jp/ski/slopeguide/today/',
    resorts: ['oze-iwakura'],
    lifts: {
      // The table has today and tomorrow side by side
      part: [/<h2>運行リフト/, /<\/table>/],
      row: /<th>(?<name>[^<]*)<\/th>\s*<td class="[^"]*">\s*<p class="mark">(?<state>[^<]*)<\/p>(?:\s*<p class="remark">(?<hours>[^<]*)<)?/g,
      date: /(?<m>\d{1,2})\/(?<d>\d\d) (?<h>\d\d):(?<min>\d\d) 更新/,
      words: { '△': 'soon' },
    },
    runs: {
      row: /class="name">(?<name>[^<]*)<span class="cd">(?<state>[^<]*)</g,
      date: /(?<m>\d{1,2})\/(?<d>\d\d) (?<h>\d\d):(?<min>\d\d) 更新/,
      alias: {},
    },
    snow: {
      url: 'https://www.oze-iwakura.co.jp/ski/slopeguide/today/',
      date: /(?<m>\d{1,2})\/(?<d>\d\d) (?<h>\d\d):(?<min>\d\d) 更新/,
      places: [
        { name: '上部', at: /積雪:上部 (?<total>\d+) cm/ },
        { name: '中間', at: /積雪:中間 (?<total>\d+) cm/ },
        { name: 'ベース', at: /積雪:ベース (?<total>\d+) cm/ },
      ],
    },
  },

  kokusai: {
    name: '札幌国際スキー場',
    url: 'https://www.sapporo-kokusai.jp/slopes/',
    resorts: ['sapporo-kokusai'],
    lifts: {
      part: [/class="lift-table"/, /<\/table>/],
      cells: { name: 0, state: 3 },
      alias: { 'メルヘンクワッドリフト': 'メルヘン第１リフト' },
    },
    runs: {
      part: [/>本日のコース状況</, /<\/table>/],
      cells: { name: 0, state: 6 },
      alias: {
        '林間コース': ['林間コース', 'Forest Trail'],
        'メルヘンコース': ['メルヘンコース', 'Märchen Trail'],
        'ウッディコース': ['ウッデイーコース', 'Woody Trail'],
        'スイングコース': ['スウィングコース', 'Swing Trail'],
        'エコーコース': ['エコーコース', 'Echo Trail'],
        'ダウンヒルコース': ['ダウンヒルコース', 'Downhill'],
        'ファミリーコース': ['ファミリコース', 'Family Trail'],
      },
    },
    snow: {
      url: 'https://www.sapporo-kokusai.jp/',
      date: new RegExp(`${YMD}(?<h>\\d\\d)時 現在`),
      fresh: /(?<fresh>\d+) cm SNOWFALL/,
      places: [{ name: '山頂', at: /(?<total>\d+) cm SNOW ACCUMULATION/ }],
    },
  },

  inawashiro: {
    name: '猪苗代スキー場',
    url: 'https://www.inawashiro-ski.com/',
    resorts: ['inawashiro'],
    lifts: {
      url: 'https://www.inawashiro-ski.com/jsonData/lift.json',
      read: readInawashiro,
      strip: /^L\d+\.\s*/,
      alias: {
        '第1クワッド': 'はやま第1クアッドリフト',
        '第2クワッド': 'はやま第2初心者リフト',
        '第3ペア': 'はやま第3ファミリーリフト',
        '第4ペア': 'はやま第4パノラマリフト',
        '第6ペア': 'はやま第6ペアリフト',
        'ミネロ 第1フード付クワッド': 'ミネロ第1フード付きリフト',
        'ミネロ 第2ペア': 'ミネロ第2初級者リフト',
        'ミネロ 第3ペア': 'ミネロ第3ロマンスリフト',
        'ミネロ 第4ペア': 'ミネロ第4こぶこぶリフト',
      },
    },
    runs: {
      url: 'https://www.inawashiro-ski.com/jsonData/course.json',
      read: readInawashiro,
      strip: /^\d+\.\s*/,
      alias: {},
    },
    snow: {
      url: 'https://www.inawashiro-ski.com/',
      date: after('CONDITION', ' '),
      places: [
        { name: 'スカイエリア', at: /積雪 \(スカイエリア\) (?<total>\d+)cm/ },
        { name: 'ベースエリア', at: /積雪 \(ベースエリア\) (?<total>\d+)cm/ },
        { name: 'ミネロエリア', at: /積雪 \(ミネロエリア\) (?<total>\d+)cm/ },
      ],
    },
  },

  okuibuki: {
    name: 'グランスノー奥伊吹',
    url: 'https://www.okuibuki.co.jp/gelande/',
    resorts: ['okuibuki'],
    // In the evening the lists already say what opens the next day
    lifts: {
      part: [/class="contents-01 lcl-lift/],
      row: /lcl-course__status">\s*<\w+ class="lcl-course__(?<state>\w+)".*?class="lcl-course__ttl">(?<name>[^<]*)<\/h\d>(?:\s*<p class="lcl-course__time">(?<hours>[^<]*)<)?/gs,
      date: /リフト運行情報 .{0,20}?(?<y>\d{4})\/(?<m>\d\d)\/(?<d>\d\d) の/,
      words: { mark: 'open', prep: 'closed', sign: 'unknown' },
      alias: {
        'パラダイスペアA線・B線': 'パラダイスペア',
        'トンネル付動く歩道(グリーン)': 'グリーントンネル',
        'トンネル付動く歩道(オレンジ)': 'オレンジトンネル',
      },
    },
    runs: {
      part: [/オープンコース情報<\/h2>/, /class="contents-01 lcl-lift/],
      row: /lcl-course__status">\s*<\w+ class="lcl-course__(?<state>\w+)".*?class="lcl-course__ttl">(?<name>[^<]*)<\/h\d>(?:\s*<p class="lcl-course__time">(?<hours>[^<]*)<)?/gs,
      date: /(?<y>\d{4})\/(?<m>\d\d)\/(?<d>\d\d) のオープンコース/,
      words: { mark: 'open', prep: 'closed', sign: 'unknown' },
    },
    snow: {
      url: 'https://www.okuibuki.co.jp/gelande/',
      places: [{ name: '奥伊吹', at: /積雪 (?<total>\d+) cm/ }],
    },
  },

  ryuoo: {
    name: '竜王スキーパーク',
    url: 'https://ryuoo.com/winter/gelande/',
    resorts: ['ryuoo'],
    lifts: {
      part: [/リフト運行状況/, /id="lnk_status_course"/],
      row: /class="b-name">(?<name>.*?)<\/div>\s*<div class="b-time">(?<state>.*?)<\/div>/gs,
      // Open lifts may show their hours in place of a word
      words: {},
      alias: {
        'RW.ロープウェイ': '竜王RW',
      },
    },
    runs: {
      part: [/id="lnk_status_course"/, /<\/table>/],
      cells: { name: 0, state: 3 },
      strip: /^\d+\./,
    },
    snow: {
      url: 'https://ryuoo.com/winter/',
      date: /TODAY.S RYUOO (?<m>\d{1,2})\/(?<d>\d{1,2})/,
      places: [{ name: '竜王', at: /RYUOO \S+ \S+ \S+ \S+ (?<total>\d+)cm/ }],
    },
  },

  charmant: {
    name: 'シャルマン火打スキー場',
    url: 'https://charmant-hiuchi.jp/',
    resorts: ['charmant-hiuchi'],
    snow: {
      url: 'https://charmant-hiuchi.jp/',
      date: new RegExp(`${YMD} ${HM} 更新`),
      places: [{ name: 'シャルマン火打', at: /パウダー \S+ \S+℃? ?C? (?<total>\d+)cm \S+ (?<fresh>\d+)cm/ }],
    },
    runs: {
      part: [/>コース名</, /<\/table>/],
      cells: { name: 0, state: 2, note: 3 },
      words: { '△': 'part' },
      date: new RegExp(`${YMD} ${HM} 更新`),
      alias: {},
    },
  },

  jkokusai: {
    name: '上越国際スキー場',
    url: 'https://jkokusai.co.jp/ski/gelande',
    resorts: ['joetsu-kokusai'],
    snow: {
      url: 'https://jkokusai.co.jp/ski/gelande',
      date: new RegExp(`本日のゲレンデコンディション ${YMD} \\[(?<h>\\d{1,2})時`),
      places: [{ name: '上越国際', at: /積雪: (?<total>\d+) cm/ }],
    },
  },

  hunter: {
    name: 'ハンターマウンテン塩原',
    url: 'https://www.hunter.co.jp/winter/gelande/',
    resorts: ['hunter-mountain-shiobara'],
    lifts: {
      part: [/LIFT CONDITION/, /<\/table>/],
      cells: { name: 0, state: 1, hours: 2, note: 3 },
      date: after("TODAY'S CONDITION", ' '),
    },
    runs: {
      part: [/COURSE INFO/, /<\/table>/],
      cells: { name: 0, state: 1, note: 2 },
      date: after("TODAY'S CONDITION", ' '),
    },
    snow: {
      url: 'https://www.hunter.co.jp/winter/gelande/',
      date: after("TODAY'S CONDITION", ' '),
      places: [{ name: 'ハンターマウンテン', at: /積雪 (?<total>\d+)cm/ }],
    },
  },

  marunuma: {
    name: '丸沼高原スキー場',
    url: 'https://www.marunuma.jp/winter/status/',
    resorts: ['marunuma-kogen'],
    lifts: {
      part: [/リフト運行状況一覧/, /<\/table>/],
      cells: { name: 0, state: 1, hours: 3 },
      words: { '△': 'soon' },
      alias: {
        '中央ペアリフト': '中央リフト',
        '第1ペアリフト': '第1リフト',
        '第2ペアリフト': '第2リフト',
        '第3ペアリフト': '第3リフト',
        '第4スーパーツインリフト': '第4リフト',
        '第5スーパーツインリフト': '第5リフト',
        '第8ペアリフト': '第8リフト',
      },
    },
    runs: {
      part: [/コース(?:滑走)?状況一覧/, /<\/table>/],
      cells: { name: 0, state: 2, note: 4 },
      words: { '△': 'soon' },
      alias: {},
    },
  },

  teine: {
    name: 'サッポロテイネ',
    url: 'https://sapporo-teine.com/snow/gelande-report',
    resorts: ['sapporo-teine'],
    lifts: {
      row: /class="list-label__title list-label__title--has-icon icon-(?:lift|gondola)\w*">(?<name>[^<]*)<\/p>\s*<p class="list-label__text">(?<hours>.*?)<\/p>\s*<p class="list-label__status (?<state>\w+)"/gs,
      date: after('UPDATED', ' '),
      alias: {},
    },
    runs: {
      row: /class="list-label__item list-label__item--zone"[^>]*>\s*<p class="list-label__title">(?<name>[^<]*)<\/p>\s*<p class="list-label__status (?<state>\w+)"/g,
      date: after('UPDATED', ' '),
      alias: {
        '女子大回転': '（札幌オリンピック）女子大回転',
      },
    },
    snow: {
      url: 'https://sapporo-teine.com/snow/gelande-report',
      date: after('UPDATED', ' '),
      fresh: /(?<fresh>\d+)cm 24時間降雪量/,
      places: [
        { name: '山頂', at: /(?<total>\d+)cm 山頂積雪/ },
        { name: '山麓', at: /(?<total>\d+)cm 山麓積雪/ },
      ],
    },
  },

  kawaba: {
    name: '川場スキー場',
    url: 'https://www.kawaba.co.jp/gelande/',
    resorts: ['kawaba'],
    lifts: {
      part: [/<span>リフト状況|class="operation"/, /id="course"/],
      row: /class="status-icon (?<state>\w+)">[^<]*<\/span>\s*<div class="info-box">\s*<span class="info-title">(?<name>[^<]*)</g,
      date: after('更新時間', ' '),
      alias: { 'SunKid(スノーエスカレーター': 'サンキッド' },
    },
    runs: {
      part: [/id="course"/, /id="park"|<\/section>/],
      row: /class="status-icon (?<state>\w+)">[^<]*<\/span>\s*<div class="info-box">\s*<span class="info-title">(?<name>[^<]*)</g,
      date: after('更新時間', ' '),
      alias: {},
    },
    snow: {
      url: 'https://www.kawaba.co.jp/gelande/',
      date: after('更新時間', ' '),
      places: [{ name: '川場', at: /積雪 (?<total>\d+) CM/ }],
    },
  },

  shiga: {
    name: '志賀高原',
    url: SHIGA,
    resorts: ['shiga-kogen'],
    lifts: {
      ...SHIGA_LIFTS,
      part: [/サンバレースキー場\s*<span/, /熊の湯スキー場\s*<span/],
      alias: {
        '東館山ゴンドラ': '東館山ゴンドラリフト',
        'ブナ平ゴンドラ': 'ブナ平ゴンドラリフト',
        '西館山第2トリプル': '西館第2トリプル',
        '焼額山第1ゴンドラ': '焼額山第1ゴンドラリフト',
        '焼額山第2ゴンドラ': '第2ゴンドラリフト',
        '焼額山第2高速': '第2高速リフト',
        '焼額山第3高速': '第3高速リフト',
        '焼額山第4ロマンス': '第4ロマンスリフト',
        '奥志賀高原ゴンドラ': '奥志賀ゴンドラ',
        '奥志賀高原第1ペア': '第1ペア',
        '奥志賀高原第2高速ペア': '第2高速ペア',
        '奥志賀高原第3高速ペア': '第3高速ペア',
        '奥志賀高原第4ペア': '第４ペア',
      },
    },
    snow: shigaSnow('一の瀬ファミリー', '焼額山', '奥志賀高原', '高天ヶ原マンモス', '丸池'),
  },

  'shiga-yokoteyama': {
    name: '志賀高原 横手山・熊の湯',
    url: SHIGA,
    resorts: ['shiga-yokoteyama'],
    lifts: {
      ...SHIGA_LIFTS,
      part: [/熊の湯スキー場\s*<span/],
      alias: {
        // The map has one name for both lines: with one of them closed it shows as partly open
        '横手山第1スカイA線': '横手山第1スカイリフトA,B線',
        '横手山第1スカイB線': '横手山第1スカイリフトA,B線',
        '横手山第2スカイ': '横手山第2スカイリフト',
        '横手山第3スカイ': '横手山第3スカイリフト',
        '渋峠第1ロマンス': '渋峠第1ロマンスリフト',
        '熊の湯第2ペアA線': '熊の湯第2ペアA',
        '熊の湯第2ペアB線': '熊の湯第2ペアB',
      },
    },
    snow: shigaSnow('熊の湯', '横手山', '渋峠'),
  },

  iwappara: {
    name: '岩原スキー場',
    url: 'https://www.iwa-ppara.com/gelandecond/',
    resorts: ['iwappara'],
    // A new post every evening for the next day
    follow(html, day) {
      for (const [, link, title] of html.matchAll(/<a href="(https:\/\/iwa-ppara\.com\/gelandecond\/[^"]+)"[^>]*>.*?<h2[^>]*>(.*?)<\/h2>/gs)) {
        const [, y, m, d] = /(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日の営業/.exec(title) ?? [];
        if (y && day === `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`) return link;
      }
      return null;
    },
    lifts: {
      part: [/リフト運行状況/, /アトラクション/],
      // Hours, or 運休 in their place
      read(html, { withoutTags }) {
        return [...html.matchAll(/<td>(.*?)<\/td>\s*<td[^>]*>(.*?)<\/td>/gs)].map((m) => {
          const hours = withoutTags(m[2]);
          return { name: withoutTags(m[1]), state: /\d:\d\d/.test(hours) ? 'open' : hours, hours, note: '' };
        });
      },
    },
    snow: {
      url: 'https://www.iwa-ppara.com/gelandecond/',
      places: [{ name: '岩原', at: /積雪 気温 (?<total>\d+) ?cm/ }],
    },
  },
};

/** Their page fills its lists from two small files. They carry no date. */
function readInawashiro(text) {
  return JSON.parse(text).map(({ name, openFlag, note, gerendeDiv }) => ({
    // Two of its areas have a third and a fourth lift of their own
    name: `${Number(gerendeDiv) === 3 ? 'ミネロ ' : ''}${String(name ?? '').replace(/^[A-Z]?\d+\.\s*/, '')}`,
    state: Number(openFlag) === 1 ? 'open' : Number(openFlag) === 0 ? 'closed' : '',
    hours: note ?? '',
    note: note ?? '',
  }));
}
