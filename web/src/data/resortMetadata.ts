import type { SupportedLocale } from '../ui/locales.ts';

export interface PrefectureMeta {
  regionName: string;
  jaName: string;
  enName: string;
  areaGroup: string;
  jaAreaGroup: string;
  enAreaGroup: string;
  order: number;
}

/**
 * Regions in display order: France first, then Japanese prefectures from North to South.
 */
export const PREFECTURE_LIST: readonly PrefectureMeta[] = [
  { regionName: '法國薩瓦', jaName: 'フランス・サヴォワ', enName: 'Savoie, France', areaGroup: '法國', jaAreaGroup: 'フランス', enAreaGroup: 'France', order: 0 },
  { regionName: '法國上薩瓦', jaName: 'フランス・オート＝サヴォワ', enName: 'Haute-Savoie, France', areaGroup: '法國', jaAreaGroup: 'フランス', enAreaGroup: 'France', order: 1 },
  { regionName: '法國伊澤爾', jaName: 'フランス・イゼール', enName: 'Isère, France', areaGroup: '法國', jaAreaGroup: 'フランス', enAreaGroup: 'France', order: 2 },
  { regionName: '法國上阿爾卑斯', jaName: 'フランス・オート＝ザルプ', enName: 'Hautes-Alpes, France', areaGroup: '法國', jaAreaGroup: 'フランス', enAreaGroup: 'France', order: 3 },
  { regionName: '北海道', jaName: '北海道', enName: 'Hokkaido', areaGroup: '北海道', jaAreaGroup: '北海道', enAreaGroup: 'Hokkaido', order: 4 },
  { regionName: '青森縣', jaName: '青森県', enName: 'Aomori', areaGroup: '東北', jaAreaGroup: '東北', enAreaGroup: 'Tohoku', order: 5 },
  { regionName: '岩手縣', jaName: '岩手県', enName: 'Iwate', areaGroup: '東北', jaAreaGroup: '東北', enAreaGroup: 'Tohoku', order: 6 },
  { regionName: '秋田縣', jaName: '秋田県', enName: 'Akita', areaGroup: '東北', jaAreaGroup: '東北', enAreaGroup: 'Tohoku', order: 7 },
  { regionName: '宮城縣', jaName: '宮城県', enName: 'Miyagi', areaGroup: '東北', jaAreaGroup: '東北', enAreaGroup: 'Tohoku', order: 8 },
  { regionName: '山形縣', jaName: '山形県', enName: 'Yamagata', areaGroup: '東北', jaAreaGroup: '東北', enAreaGroup: 'Tohoku', order: 9 },
  { regionName: '福島縣', jaName: '福島県', enName: 'Fukushima', areaGroup: '東北', jaAreaGroup: '東北', enAreaGroup: 'Tohoku', order: 10 },
  { regionName: '栃木縣', jaName: '栃木県', enName: 'Tochigi', areaGroup: '關東甲信越', jaAreaGroup: '関東甲信越', enAreaGroup: 'Kanto-Koshinetsu', order: 11 },
  { regionName: '群馬縣', jaName: '群馬県', enName: 'Gunma', areaGroup: '關東甲信越', jaAreaGroup: '関東甲信越', enAreaGroup: 'Kanto-Koshinetsu', order: 12 },
  { regionName: '新潟縣', jaName: '新潟県', enName: 'Niigata', areaGroup: '關東甲信越', jaAreaGroup: '関東甲信越', enAreaGroup: 'Kanto-Koshinetsu', order: 13 },
  { regionName: '長野縣', jaName: '長野県', enName: 'Nagano', areaGroup: '關東甲信越', jaAreaGroup: '関東甲信越', enAreaGroup: 'Kanto-Koshinetsu', order: 14 },
  { regionName: '富山縣', jaName: '富山県', enName: 'Toyama', areaGroup: '中部', jaAreaGroup: '中部', enAreaGroup: 'Chubu', order: 15 },
  { regionName: '靜岡縣', jaName: '静岡県', enName: 'Shizuoka', areaGroup: '中部', jaAreaGroup: '中部', enAreaGroup: 'Chubu', order: 16 },
  { regionName: '岐阜縣', jaName: '岐阜県', enName: 'Gifu', areaGroup: '中部', jaAreaGroup: '中部', enAreaGroup: 'Chubu', order: 17 },
  { regionName: '滋賀縣', jaName: '滋賀県', enName: 'Shiga', areaGroup: '關西', jaAreaGroup: '関西', enAreaGroup: 'Kansai', order: 18 },
  { regionName: '兵庫縣', jaName: '兵庫県', enName: 'Hyogo', areaGroup: '關西', jaAreaGroup: '関西', enAreaGroup: 'Kansai', order: 19 },
  { regionName: '鳥取縣', jaName: '鳥取県', enName: 'Tottori', areaGroup: '中國', jaAreaGroup: '中国', enAreaGroup: 'Chugoku', order: 20 },
];

const PREFECTURE_MAP = new Map<string, PrefectureMeta>(
  PREFECTURE_LIST.map((p) => [p.regionName, p]),
);

export function getPrefectureMeta(regionName: string): PrefectureMeta {
  return (
    PREFECTURE_MAP.get(regionName) ?? {
      regionName,
      jaName: regionName,
      enName: regionName,
      areaGroup: '其他',
      jaAreaGroup: 'その他',
      enAreaGroup: 'Other',
      order: 999,
    }
  );
}

export const isFrenchRegion = (regionName: string): boolean =>
  getPrefectureMeta(regionName).areaGroup === '法國';

/** Text for searching: the same with or without accents, apostrophes and hyphens ("val disere"). */
export const searchKey = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’-]/g, '')
    .normalize('NFC')
    .trim();

/**
 * Format prefecture heading according to active locale.
 */
export function formatPrefectureTitle(
  regionName: string,
  locale: SupportedLocale = 'zh-TW',
): string {
  const meta = getPrefectureMeta(regionName);
  if (locale === 'ja') return meta.jaName;
  if (locale === 'en') return meta.enName;
  return meta.jaName === meta.regionName
    ? meta.regionName
    : `${meta.regionName} / ${meta.jaName}`;
}

export function getPrefectureDisplayName(
  regionName: string,
  locale: SupportedLocale = 'zh-TW',
): string {
  const meta = getPrefectureMeta(regionName);
  if (locale === 'ja') return meta.jaName;
  if (locale === 'en') return meta.enName;
  return meta.regionName;
}

export function getPrefectureAreaGroup(
  regionName: string,
  locale: SupportedLocale = 'zh-TW',
): string {
  const meta = getPrefectureMeta(regionName);
  if (locale === 'ja') return meta.jaAreaGroup;
  if (locale === 'en') return meta.enAreaGroup;
  return meta.areaGroup;
}

export function comparePrefectures(a: string, b: string): number {
  const ma = getPrefectureMeta(a);
  const mb = getPrefectureMeta(b);
  if (ma.order !== mb.order) return ma.order - mb.order;
  return a.localeCompare(b, 'zh-Hant');
}

export interface LocalizedResortNames {
  ja: string;
  en: string;
}

export const RESORT_LOCALIZED_NAMES: Record<string, LocalizedResortNames> = {
  paradiski: { ja: 'レ・ザルク／ラ・プラーニュ', en: 'Les Arcs & La Plagne (Paradiski)' },
  'trois-vallees': { ja: 'レ・トロワ・ヴァレ', en: 'Les 3 Vallées' },
  'tignes-val-disere': { ja: 'ティーニュ／ヴァル・ディゼール', en: "Tignes & Val d'Isère" },
  'portes-du-soleil': { ja: 'ポルト・デュ・ソレイユ', en: 'Portes du Soleil' },
  chamonix: { ja: 'シャモニー・モンブラン', en: 'Chamonix Mont-Blanc' },
  'grand-massif': { ja: 'グラン・マシフ', en: 'Grand Massif (Flaine)' },
  'alpe-dhuez': { ja: 'アルプ・デュエズ', en: "Alpe d'Huez" },
  'les-2-alpes': { ja: 'レ・ドゥー・ザルプ／ラ・グラーヴ', en: 'Les 2 Alpes & La Grave' },
  'serre-chevalier': { ja: 'セール・シュヴァリエ', en: 'Serre Chevalier' },
  'niseko-united': { ja: 'ニセコユナイテッド', en: 'Niseko United' },
  furano: { ja: '富良野スキー場', en: 'Furano Ski Resort' },
  asahidake: { ja: '大雪山旭岳', en: 'Daisetsuzan Asahidake' },
  rusutsu: { ja: 'ルスツリゾート', en: 'Rusutsu Resort' },
  'hakuba-happo-one': { ja: '白馬八方尾根', en: 'Hakuba Happo-One' },
  naeba: { ja: '苗場・かぐら・田代', en: 'Naeba / Kagura / Tashiro' },
  'nozawa-onsen': { ja: '野沢温泉スキー場', en: 'Nozawa Onsen' },
  'hakuba-goryu-47': { ja: '白馬五竜＆Hakuba47', en: 'Hakuba Goryu & Hakuba47' },
  kiroro: { ja: 'キロロリゾート', en: 'Kiroro Resort' },
  'hoshino-tomamu': { ja: '星野リゾート トマム', en: 'Hoshino Resorts Tomamu' },
  'zao-onsen': { ja: '蔵王温泉スキー場', en: 'Zao Onsen' },
  'appi-kogen': { ja: '安比高原スキー場', en: 'Appi Kogen' },
  'sapporo-teine': { ja: 'サッポロテイネ', en: 'Sapporo Teine' },
  tsugaike: { ja: 'つがいけマウンテンリゾート', en: 'Tsugaike Mountain Resort' },
  'hakuba-iwatake': { ja: '白馬岩岳スノーフィールド', en: 'Hakuba Iwatake' },
  'yuzawa-snow-link': { ja: '石打丸山・GALA湯沢・湯沢高原', en: 'Ishiuchi Maruyama / GALA Yuzawa / Yuzawa Kogen' },
  ryuoo: { ja: '竜王スキーパーク', en: 'Ryuoo Ski Park' },
  'shiga-kogen': { ja: '志賀高原（焼額山・奥志賀・中央）', en: 'Shiga Kogen (Yakebitaiyama / Okushiga / Central)' },
  myoko: { ja: '妙高高原（杉ノ原・池の平・赤倉）', en: 'Myoko Kogen (Suginohara / Ikenotaira / Akakura)' },
  madarao: { ja: '斑尾高原スキー場', en: 'Madarao Mountain Resort' },
  'karuizawa-prince': { ja: '軽井沢プリンスホテルスキー場', en: 'Karuizawa Prince Hotel Ski Resort' },
  'sapporo-kokusai': { ja: '札幌国際スキー場', en: 'Sapporo Kokusai' },
  'shiga-yokoteyama': { ja: '志賀高原 横手山・渋峠', en: 'Shiga Kogen Yokoteyama & Shibutoge' },
  'takasu-dynaland': { ja: '高鷲スノーパーク＆ダイナランド', en: 'Takasu Snow Park & Dynaland' },
  inawashiro: { ja: '猪苗代スキー場', en: 'Inawashiro Ski Resort' },
  'joetsu-kokusai': { ja: '上越国際スキー場', en: 'Joetsu Kokusai' },
  iwappara: { ja: '岩原スキー場', en: 'Iwappara' },
  'aomori-spring': { ja: '青森スプリング・スキーリゾート', en: 'Aomori Spring Ski Resort' },
  'kamui-ski-links': { ja: 'カムイスキーリンクス', en: 'Kamui Ski Links' },
  'santa-present-park': { ja: 'サンタプレゼントパーク', en: 'Santa Present Park' },
  'hakuba-norikura': { ja: '白馬乗鞍温泉スキー場', en: 'Hakuba Norikura Onsen' },
  'hakuba-cortina': { ja: '白馬コルチナスキー場', en: 'Hakuba Cortina' },
  kashimayari: { ja: '鹿島槍スキー場', en: 'Kashimayari Ski Resort' },
  jigatake: { ja: '爺ガ岳スキー場', en: 'Jiigatake Ski Resort' },
  'muikamachi-hakkaisan': { ja: '六日町八海山スキー場', en: 'Muikamachi Hakkaisan' },
  'geto-kogen': { ja: '夏油高原スキー場', en: 'Geto Kogen' },
  shizukuishi: { ja: '雫石スキー場', en: 'Shizukuishi Ski Resort' },
  hakkoda: { ja: '八甲田スキー場', en: 'Hakkoda Ski Area' },
  'otaru-tenguyama': { ja: '小樽天狗山スキー場', en: 'Otaru Tenguyama' },
  kandatsu: { ja: '神立スノーリゾート', en: 'Kandatsu Snow Resort' },
  'naspa-ski-garden': { ja: 'NASPAスキーガーデン', en: 'NASPA Ski Garden' },
  'nakazato-snow-wood': { ja: '中里スノーウッドスキー場', en: 'Nakazato Snow Wood' },
  'yuzawa-park': { ja: '湯沢パークスキー場', en: 'Yuzawa Park' },
  maiko: { ja: '舞子スノーリゾート', en: 'Maiko Snow Resort' },
  'mount-racey': { ja: 'マウントレースイスキー場', en: 'Mount Racey' },
  'lotte-arai': { ja: 'ロッテアライリゾート', en: 'Lotte Arai Resort' },
  'nekoma-mountain': { ja: '星野リゾート ネコマ マウンテン', en: 'Nekoma Mountain' },
  'yuzawa-nakazato': { ja: '湯沢中里スノーリゾート', en: 'Yuzawa Nakazato' },
  'hakuba-sanosaka': { ja: '白馬さのさかスキー場', en: 'Hakuba Sanosaka' },
  kawaba: { ja: '川場スキー場', en: 'Kawaba Ski Resort' },
  'marunuma-kogen': { ja: '丸沼高原スキー場', en: 'Marunuma Kogen' },
  'hunter-mountain-shiobara': { ja: 'ハンターマウンテン塩原', en: 'Hunter Mountain Shiobara' },
  tazawako: { ja: 'たざわ湖スキー場', en: 'Tazawako Ski Resort' },
  meiho: { ja: 'めいほうスキー場', en: 'Meiho Ski Resort' },
  'hachikita-hachikogen': { ja: 'ハチ北・ハチ高原スキー場', en: 'Hachi Kita & Hachi Kogen' },
  sahoro: { ja: 'サホロリゾートスキー場', en: 'Tokachi Sahoro Resort' },
  gassan: { ja: '月山スキー場', en: 'Gassan Ski Resort' },
  okuibuki: { ja: 'グランスノー奥伊吹', en: 'Gransnow Okuibuki' },
  'oze-iwakura': { ja: 'ホワイトワールド尾瀬岩鞍', en: 'White World Oze Iwakura' },
  'sugadaira-kogen': { ja: '菅平高原スノーリゾート', en: 'Sugadaira Kogen Snow Resort' },
  'tanigawadake-tenjindaira': { ja: '谷川岳天神平スキー場', en: 'Tanigawadake Tenjindaira (Mt.T)' },
  'charmant-hiuchi': { ja: 'シャルマン火打スキー場', en: 'Charmant Hiuchi' },
  kurodake: { ja: '大雪山層雲峡黒岳スキー場', en: 'Daisetsuzan Sounkyo Kurodake' },
  sandanyama: { ja: '三段山（十勝岳温泉 BC）', en: 'Mt. Sandanyama (BC)' },
  'mt-yotei': { ja: '羊蹄山（蝦夷富士）', en: 'Mt. Yotei (BC)' },
  'niseko-goshiki': { ja: 'ニセコ・五色温泉（イワオヌプリ・チセヌプリ）', en: 'Niseko Goshiki Onsen (BC)' },
  shiribetsudake: { ja: '尻別岳', en: 'Mt. Shiribetsu (BC)' },
  'nissho-pass': { ja: '日勝峠（ペケレベツ岳）', en: 'Nissho Pass / Mt. Pekerebetsu (BC)' },
  rishirizan: { ja: '利尻山（利尻富士）', en: 'Mt. Rishiri (BC)' },
  'mt-iwaki': { ja: '岩木山（津軽富士）', en: 'Mt. Iwaki (BC)' },
  hachimantai: { ja: '八幡平', en: 'Hachimantai (BC)' },
  'akita-komagatake': { ja: '秋田駒ヶ岳', en: 'Mt. Akita-Komagatake (BC)' },
  'mt-chokai': { ja: '鳥海山（出羽富士）', en: 'Mt. Chokai (BC)' },
  'azuma-jododaira': { ja: '吾妻連峰・浄土平（一切経山）', en: 'Azuma / Jododaira (BC)' },
  'mt-shibutsu': { ja: '至仏山（尾瀬）', en: 'Mt. Shibutsu (Oze BC)' },
  'tateyama-murodo': { ja: '立山・室堂（立山三山）', en: 'Tateyama Murodo (BC)' },
  shiroumadake: { ja: '白馬岳・白馬大雪渓', en: 'Mt. Shirouma / Daisekkei (BC)' },
  'mt-norikura': { ja: '乗鞍岳（剣ヶ峰・大雪渓）', en: 'Mt. Norikura (BC)' },
  kisokomagatake: { ja: '木曽駒ヶ岳・千畳敷カール', en: 'Mt. Kisokoma / Senjojiki (BC)' },
  'mt-fuji': { ja: '富士山', en: 'Mt. Fuji (BC)' },
  'mt-daisen': { ja: '大山（伯耆富士）', en: 'Mt. Daisen (BC)' },
};

export const BACKCOUNTRY_RESORT_IDS = new Set<string>([
  'sandanyama',
  'asahidake',
  'kurodake',
  'hakkoda',
  'gassan',
  'mt-yotei',
  'niseko-goshiki',
  'shiribetsudake',
  'nissho-pass',
  'rishirizan',
  'mt-iwaki',
  'hachimantai',
  'akita-komagatake',
  'mt-chokai',
  'azuma-jododaira',
  'mt-shibutsu',
  'tateyama-murodo',
  'shiroumadake',
  'mt-norikura',
  'kisokomagatake',
  'mt-fuji',
  'mt-daisen',
]);

export function isBackcountryResort(resortId: string): boolean {
  return BACKCOUNTRY_RESORT_IDS.has(resortId);
}

export function getBackcountryBadgeLabel(locale: SupportedLocale = 'zh-TW'): string {
  if (locale === 'ja') return 'BC / 野雪エリア';
  if (locale === 'en') return 'BC / Backcountry';
  return 'BC / 野雪區';
}

export function getLocalizedResortName(
  resortId: string,
  defaultName: string,
  locale: SupportedLocale,
): string {
  if (locale === 'zh-TW') return defaultName;
  const localized = RESORT_LOCALIZED_NAMES[resortId];
  if (!localized) return defaultName;
  return locale === 'ja' ? localized.ja : localized.en;
}

export function getLocalizedResortSubtitle(
  regionName: string,
  defaultSubtitle: string | undefined,
  locale: SupportedLocale,
): string | undefined {
  if (locale === 'zh-TW') return defaultSubtitle;
  const meta = getPrefectureMeta(regionName);
  // Names of regions outside Japan already carry their country
  if (isFrenchRegion(regionName)) return locale === 'ja' ? meta.jaName : meta.enName;
  if (locale === 'ja') return `日本・${meta.jaName}`;
  return `${meta.enName}, Japan`;
}

export type ForecastElevation = 'top' | 'mid' | 'bot';

export interface WeatherForecastTarget {
  slug: string;
  label?: string;
  labels?: Record<SupportedLocale, string>;
}

/**
 * Verified snow-forecast.com slugs per resort ID (see Spec.md §11).
 * Supports multiple forecast targets for merged resort areas.
 */
export const RESORT_WEATHER_FORECASTS: Record<string, readonly WeatherForecastTarget[]> = {
  paradiski: [
    { slug: 'Les-Arcs', label: 'Les Arcs' },
    { slug: 'La-Plagne', label: 'La Plagne' },
  ],
  'trois-vallees': [
    { slug: 'Val-Thorens', label: 'Val Thorens' },
    { slug: 'Courchevel', label: 'Courchevel' },
    { slug: 'Les-Menuires', label: 'Les Menuires' },
  ],
  'tignes-val-disere': [
    { slug: 'Tignes', label: 'Tignes' },
    { slug: 'Val-d-Isere', label: "Val d'Isère" },
  ],
  'portes-du-soleil': [
    { slug: 'Avoriaz', label: 'Avoriaz' },
    { slug: 'Chatel', label: 'Châtel' },
    { slug: 'Morzine', label: 'Morzine' },
  ],
  chamonix: [{ slug: 'Chamonix' }],
  'grand-massif': [
    { slug: 'Flaine', label: 'Flaine' },
    { slug: 'Samoens', label: 'Samoëns' },
  ],
  'alpe-dhuez': [{ slug: 'Alpe-d-Huez' }],
  'les-2-alpes': [{ slug: 'Les-Deux-Alpes' }],
  'serre-chevalier': [{ slug: 'Serre-Chevalier' }],
  'niseko-united': [{ slug: 'Niseko' }],
  furano: [{ slug: 'Furano' }],
  asahidake: [{ slug: 'Asahidake' }],
  rusutsu: [{ slug: 'RusutsuResort' }],
  'hakuba-happo-one': [{ slug: 'Happo-One' }],
  naeba: [
    { slug: 'Naeba', label: '苗場', labels: { 'zh-TW': '苗場', ja: '苗場', en: 'Naeba' } },
    {
      slug: 'TashiroKaguraMitsumata',
      label: '神樂・田代',
      labels: { 'zh-TW': '神樂・田代', ja: 'かぐら・田代', en: 'Kagura / Tashiro' },
    },
  ],
  'nozawa-onsen': [{ slug: 'Nozawa-Onsen' }],
  'hakuba-goryu-47': [{ slug: 'Hakuba47' }],
  kiroro: [{ slug: 'KiroroSnowWorld' }],
  'hoshino-tomamu': [{ slug: 'AlphaResortTomamu' }],
  'zao-onsen': [{ slug: 'Yamagata-Zao-Onsen' }],
  'appi-kogen': [{ slug: 'Appi-Kogen' }],
  'sapporo-teine': [{ slug: 'TeineOlympia' }],
  tsugaike: [{ slug: 'TsugaikeKogen' }],
  'hakuba-iwatake': [{ slug: 'HakubaIwatake' }],
  'yuzawa-snow-link': [
    {
      slug: 'IshiuchiMaruyama',
      label: '石打丸山',
      labels: { 'zh-TW': '石打丸山', ja: '石打丸山', en: 'Ishiuchi Maruyama' },
    },
    {
      slug: 'Gala-Yuzawa',
      label: 'GALA 湯澤',
      labels: { 'zh-TW': 'GALA 湯澤', ja: 'GALA湯沢', en: 'GALA Yuzawa' },
    },
    {
      slug: 'YuzawaKogen-Nunoba',
      label: '湯澤高原',
      labels: { 'zh-TW': '湯澤高原', ja: '湯沢高原', en: 'Yuzawa Kogen' },
    },
  ],
  ryuoo: [{ slug: 'KitaShigaRyuo' }],
  'shiga-kogen': [
    {
      slug: 'Shiga-Kogen-Yakebitaiyama',
      label: '燒額山',
      labels: { 'zh-TW': '燒額山', ja: '焼額山', en: 'Yakebitaiyama' },
    },
    {
      slug: 'ShigaKogen-Maruike',
      label: '丸池・中央',
      labels: { 'zh-TW': '丸池・中央', ja: '丸池・中央', en: 'Maruike / Central' },
    },
  ],
  myoko: [
    { slug: 'MyokoSuginohara', label: '杉之原', labels: { 'zh-TW': '杉之原', ja: '杉ノ原', en: 'Suginohara' } },
    { slug: 'AkakuraChampion', label: '赤倉溫泉', labels: { 'zh-TW': '赤倉溫泉', ja: '赤倉温泉', en: 'Akakura Onsen' } },
    { slug: 'Akakura-Shin-Akakura', label: '赤倉觀光', labels: { 'zh-TW': '赤倉觀光', ja: '赤倉観光', en: 'Akakura Kanko' } },
  ],
  madarao: [{ slug: 'MadaraoKogen' }],
  'karuizawa-prince': [{ slug: 'KaruizawaPrinceHotel' }],
  'sapporo-kokusai': [{ slug: 'SapporoKokusai' }],
  'shiga-yokoteyama': [{ slug: 'Yokoteyama' }],
  'takasu-dynaland': [{ slug: 'Dynaland' }],
  inawashiro: [{ slug: 'Inawashiro' }],
  'joetsu-kokusai': [{ slug: 'JoetsuKokusai' }],
  iwappara: [{ slug: 'Iwappara' }],
  'aomori-spring': [{ slug: 'Ajigasawa' }],
  'kamui-ski-links': [{ slug: 'KamuiSkiLinks' }],
  'santa-present-park': [{ slug: 'Saint-Present-Park' }],
  'hakuba-norikura': [{ slug: 'HakubaNorikura' }],
  'hakuba-cortina': [{ slug: 'HakubaCortinaKokusai' }],
  kashimayari: [{ slug: 'SunAlpinaKashimayari' }],
  jigatake: [{ slug: 'Jigatake' }],
  'muikamachi-hakkaisan': [{ slug: 'MuikamachiHakkaisan' }],
  'geto-kogen': [{ slug: 'GetouKogen' }],
  shizukuishi: [{ slug: 'Shizukuishi' }],
  hakkoda: [{ slug: 'Hakkoda' }],
  'otaru-tenguyama': [{ slug: 'OtaruTenguyama' }],
  kandatsu: [{ slug: 'PineRidgeResortsKandatsu' }],
  'naspa-ski-garden': [{ slug: 'NASPASkiGarden' }],
  'nakazato-snow-wood': [{ slug: 'YuzawaNakazato' }],
  'yuzawa-park': [{ slug: 'YuzawaPark' }],
  maiko: [{ slug: 'MaikoKorakuen' }],
  'mount-racey': [{ slug: 'YuubariMtRaceyResort' }],
  'lotte-arai': [{ slug: 'ARAIMountainandSpa' }],
  'nekoma-mountain': [
    { slug: 'AltsBandai', label: '南區 (Alts磐梯)' },
    { slug: 'UrabandaiNekoma', label: '北區 (貓魔)' },
  ],
  'yuzawa-nakazato': [{ slug: 'YuzawaNakazato' }],
  'hakuba-sanosaka': [{ slug: 'SunAlpinaHakubaSanosaka' }],
  kawaba: [{ slug: 'Kawaba' }],
  'marunuma-kogen': [{ slug: 'MarunumaKogen' }],
  'hunter-mountain-shiobara': [{ slug: 'HunterMountainShiobara' }],
  tazawako: [{ slug: 'Tazawako' }],
  meiho: [{ slug: 'Meihou' }],
  'hachikita-hachikogen': [
    { slug: 'HachiKitaKogen', label: 'ハチ北' },
    { slug: 'HachiKogen', label: 'ハチ高原' },
  ],
  sahoro: [{ slug: 'SahoroResort' }],
  gassan: [{ slug: 'Gassan-Glacier' }],
  okuibuki: [{ slug: 'Okuibuki' }],
  'oze-iwakura': [{ slug: 'OzeIwakuraSkiResort' }],
  'sugadaira-kogen': [{ slug: 'Sugadaira' }],
  'tanigawadake-tenjindaira': [{ slug: 'TanigawadakeTenjindaira' }],
  'charmant-hiuchi': [{ slug: 'CharmantHiuchi' }],
  kurodake: [{ slug: 'DaisetsuzanKurodake' }],
};

export function getWeatherForecasts(resortId: string): readonly WeatherForecastTarget[] {
  return RESORT_WEATHER_FORECASTS[resortId] ?? [];
}

export function buildSnowForecastUrl(
  slug: string,
  elevation: ForecastElevation = 'mid',
  locale?: string,
): string {
  const host = locale?.toLowerCase().startsWith('ja')
    ? 'ja.snow-forecast.com'
    : 'www.snow-forecast.com';
  return `https://${host}/resorts/${encodeURIComponent(slug)}/6day/${elevation}`;
}

export function buildWindyUrl(
  lat: number,
  lon: number,
  zoom = 12,
  overlay: 'snowAccu' | 'wind' | 'temp' = 'snowAccu',
): string {
  const latStr = lat.toFixed(4);
  const lonStr = lon.toFixed(4);
  return `https://www.windy.com/${latStr}/${lonStr}?${overlay},${latStr},${lonStr},${zoom}`;
}

/** Names that would not fit the map's title row, at most 22 characters. */
const RESORT_SHORT_NAMES: Record<string, { zh: string; ja: string; en: string }> = {
  paradiski: {
    zh: 'Les Arcs・La Plagne',
    ja: 'Les Arcs・La Plagne',
    en: 'Les Arcs & La Plagne',
  },
};

export function getResortShortName(id: string, locale: string): string | null {
  const names = RESORT_SHORT_NAMES[id];
  if (!names) return null;
  return locale === 'ja' ? names.ja : locale === 'en' ? names.en : names.zh;
}
