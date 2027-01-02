import type { OfficialStatusPage } from './officialStatus.ts';

/**
 * The Japanese resorts whose websites our server reads, by map. The ids are the server's
 * (server/src/conditionsJapanSites.js), and a test keeps the two the same.
 */
const SITES: Record<string, [name: string, url: string]> = {
  madarao: ['斑尾高原スキー場', 'https://www.madarao.jp/ski/conditions'],
  goryu: ['エイブル白馬五竜', 'https://www.hakubavalley.com/weather/detail_goryu/'],
  hakuba47: ['Hakuba47', 'https://www.hakubavalley.com/weather/detail_hakuba47/'],
  happo: ['白馬八方尾根', 'https://www.hakubavalley.com/weather/detail_happo/'],
  iwatake: ['白馬岩岳', 'https://www.hakubavalley.com/weather/detail_iwatake/'],
  tsugaike: ['栂池高原', 'https://www.hakubavalley.com/weather/detail_tsugaike/'],
  norikura: ['白馬乗鞍温泉', 'https://www.hakubavalley.com/weather/detail_norikura/'],
  cortina: ['白馬コルチナ', 'https://www.hakubavalley.com/weather/detail_cortina/'],
  sanosaka: ['白馬さのさか', 'https://www.hakubavalley.com/weather/detail_sanosaka/'],
  kashimayari: ['鹿島槍', 'https://www.hakubavalley.com/weather/detail_kashimayari/'],
  jiigatake: ['爺ガ岳', 'https://www.hakubavalley.com/weather/detail_jiigatake/'],
  nozawa: ['野沢温泉スキー場', 'https://en.nozawaski.com/the-mountain/moutain-info/slopes-lifts'],
  hirafu: ['ニセコユナイテッド', 'https://www.grand-hirafu.jp/snow/status/'],
  kiroro: ['キロロ', 'https://www.kiroro.co.jp/dashboard/'],
  rusutsu: ['ルスツリゾート', 'https://rusutsu.com/lift-and-trail-status/'],
  tomamu: ['星野リゾート トマム', 'https://www.snowtomamu.jp/winter/en/ski/ski-slope/condition'],
  kamui: ['カムイスキーリンクス', 'https://www.kamui-skilinks.com/today/'],
  zao: ['蔵王温泉スキー場', 'https://zaomountainresort.com/ski/'],
  appi: ['安比高原スキー場', 'https://www.appi.co.jp/snow-mountain-resort/info/'],
  nekoma: ['星野リゾート ネコマ マウンテン', 'https://www.nekoma.co.jp/'],
  tazawako: ['たざわ湖スキー場', 'https://www.tazawako-ski.com/'],
  takasu: ['高鷲スノーパーク', 'https://www.takasu.gr.jp/condition/'],
  dynaland: ['ダイナランド', 'https://www.dynaland.co.jp/condition/'],
  sugadaira: ['菅平高原スノーリゾート', 'https://sugadaira-snowresort.com/condition/'],
  'akakura-kanko': ['赤倉観光リゾート', 'https://snow.myokotourism.jp/'],
  ikenotaira: ['池の平温泉アルペンブリック', 'https://snow.myokotourism.jp/'],
  suginohara: ['妙高杉ノ原', 'https://snow.myokotourism.jp/'],
  'akakura-onsen': ['赤倉温泉', 'https://snow.myokotourism.jp/'],
  arai: ['アライマウンテンリゾート', 'https://snow.myokotourism.jp/'],
  ishiuchi: ['石打丸山スキー場', 'https://ishiuchi.or.jp/winter/ski/lift-course/'],
  yuzawakogen: ['湯沢高原スキー場', 'https://www.yuzawakogen.com/'],
  iwakura: ['尾瀬岩鞍スキー場', 'https://www.oze-iwakura.co.jp/ski/slopeguide/today/'],
  kokusai: ['札幌国際スキー場', 'https://www.sapporo-kokusai.jp/slopes/'],
  inawashiro: ['猪苗代スキー場', 'https://www.inawashiro-ski.com/'],
  okuibuki: ['グランスノー奥伊吹', 'https://www.okuibuki.co.jp/gelande/'],
  ryuoo: ['竜王スキーパーク', 'https://ryuoo.com/winter/gelande/'],
  charmant: ['シャルマン火打スキー場', 'https://charmant-hiuchi.jp/'],
  jkokusai: ['上越国際スキー場', 'https://jkokusai.co.jp/ski/gelande'],
  hunter: ['ハンターマウンテン塩原', 'https://www.hunter.co.jp/winter/gelande/'],
  marunuma: ['丸沼高原スキー場', 'https://www.marunuma.jp/winter/status/'],
  teine: ['サッポロテイネ', 'https://sapporo-teine.com/snow/gelande-report'],
  kawaba: ['川場スキー場', 'https://www.kawaba.co.jp/gelande/'],
  shiga: ['志賀高原', 'https://www.shigakogen-ski.or.jp/lift/index.php'],
  'shiga-yokoteyama': ['志賀高原 横手山・熊の湯', 'https://www.shigakogen-ski.or.jp/lift/index.php'],
  iwappara: ['岩原スキー場', 'https://www.iwa-ppara.com/gelandecond/'],
};

const sites = (...ids: string[]): OfficialStatusPage[] => ids.map((id) => ({ id, name: SITES[id][0], url: SITES[id][1] }));

/** The map's own resort comes first, then neighbours that are also on it. */
export const JAPAN_PAGES: Record<string, OfficialStatusPage[]> = {
  madarao: sites('madarao'),
  'hakuba-goryu-47': sites('goryu', 'hakuba47', 'happo'),
  'hakuba-happo-one': sites('happo', 'goryu', 'hakuba47', 'iwatake'),
  'hakuba-iwatake': sites('iwatake', 'happo', 'tsugaike'),
  tsugaike: sites('tsugaike', 'iwatake', 'norikura', 'cortina'),
  'hakuba-norikura': sites('norikura'),
  'hakuba-cortina': sites('cortina'),
  'hakuba-sanosaka': sites('sanosaka'),
  kashimayari: sites('kashimayari'),
  jigatake: sites('jiigatake'),
  'nozawa-onsen': sites('nozawa'),
  'niseko-united': sites('hirafu'),
  kiroro: sites('kiroro'),
  rusutsu: sites('rusutsu'),
  'hoshino-tomamu': sites('tomamu'),
  'kamui-ski-links': sites('kamui'),
  'zao-onsen': sites('zao'),
  'appi-kogen': sites('appi'),
  'nekoma-mountain': sites('nekoma'),
  tazawako: sites('tazawako'),
  'takasu-dynaland': sites('takasu', 'dynaland'),
  'sugadaira-kogen': sites('sugadaira'),
  myoko: sites('akakura-kanko', 'ikenotaira', 'suginohara', 'akakura-onsen'),
  'lotte-arai': sites('arai'),
  'yuzawa-snow-link': sites('ishiuchi', 'yuzawakogen'),
  'oze-iwakura': sites('iwakura'),
  'sapporo-kokusai': sites('kokusai'),
  inawashiro: sites('inawashiro'),
  okuibuki: sites('okuibuki'),
  ryuoo: sites('ryuoo'),
  'charmant-hiuchi': sites('charmant'),
  'joetsu-kokusai': sites('jkokusai'),
  'hunter-mountain-shiobara': sites('hunter'),
  'marunuma-kogen': sites('marunuma'),
  'sapporo-teine': sites('teine'),
  kawaba: sites('kawaba'),
  'shiga-kogen': sites('shiga'),
  'shiga-yokoteyama': sites('shiga-yokoteyama'),
  iwappara: sites('iwappara'),
};

const PRINCE = 'https://www.princehotels.co.jp/ski';
const link = (id: string, name: string, url: string): OfficialStatusPage => ({ id, name, url });

/**
 * Resorts that we only link to. The Prince Hotels websites forbid reuse and keep programs out;
 * the others have no list of today's lifts and snow that a program could read.
 */
export const LINK_ONLY_PAGES: Record<string, OfficialStatusPage[]> = {
  naeba: [link('naeba', '苗場スキー場', `${PRINCE}/naeba/winter/`), link('kagura', 'かぐらスキー場', `${PRINCE}/kagura/winter/`)],
  furano: [link('furano', '富良野スキー場', `${PRINCE}/furano/winter/`)],
  'karuizawa-prince': [link('karuizawa', '軽井沢プリンスホテルスキー場', `${PRINCE}/karuizawa/winter/`)],
  shizukuishi: [link('shizukuishi', '雫石スキー場', `${PRINCE}/shizukuishi/winter/`)],
  'muikamachi-hakkaisan': [link('hakkaisan', '六日町八海山スキー場', `${PRINCE}/hakkaisan/winter/`)],
  'naspa-ski-garden': [link('naspa', 'NASPAスキーガーデン', 'https://www.naspa.co.jp/ski/')],
  'geto-kogen': [link('geto', '夏油高原スキー場', 'https://www.getokogen.com/')],
  'aomori-spring': [link('aomori', '青森スプリング・スキーリゾート', 'https://www.aomorispring.com/ski')],
  meiho: [link('meiho', 'めいほうスキー場', 'https://www.meihoski.co.jp/')],
  'hachikita-hachikogen': [link('hachikita', 'ハチ北スキー場', 'https://www.hachikita.jp/')],
  sahoro: [link('sahoro', '十勝サホロリゾート', 'https://www.sahoro.co.jp/')],
};
