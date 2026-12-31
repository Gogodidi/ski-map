export type MountainPoiKind = 'peak' | 'hut' | 'trailhead' | 'pass';

export interface MountainPoi {
  id: string;
  kind: MountainPoiKind;
  lat: number;
  lon: number;
  elevation?: number;
  prefecture?: string;
  name: {
    'zh-TW': string;
    ja: string;
    en: string;
  };
}

/**
 * Curated offline index of iconic Japanese mountains, huts, and major trailheads
 * used for instant client-side search and map overlays without external API calls.
 */
export const JAPAN_PEAKS_INDEX: readonly MountainPoi[] = [
  // Hokkaido
  { id: 'peak-rishiri', kind: 'peak', lat: 45.1822, lon: 141.2422, elevation: 1721, prefecture: '北海道', name: { 'zh-TW': '利尻山', ja: '利尻山', en: 'Mt. Rishiri' } },
  { id: 'peak-asahidake', kind: 'peak', lat: 43.6636, lon: 142.8542, elevation: 2291, prefecture: '北海道', name: { 'zh-TW': '大雪山旭岳', ja: '大雪山旭岳', en: 'Mt. Asahidake' } },
  { id: 'peak-kurodake', kind: 'peak', lat: 43.6975, lon: 142.9203, elevation: 1984, prefecture: '北海道', name: { 'zh-TW': '黑岳', ja: '黒岳', en: 'Mt. Kurodake' } },
  { id: 'peak-tomuraushi', kind: 'peak', lat: 43.5272, lon: 142.8489, elevation: 2141, prefecture: '北海道', name: { 'zh-TW': '富良牛山', ja: 'トムラウシ山', en: 'Mt. Tomuraushi' } },
  { id: 'peak-tokachi', kind: 'peak', lat: 43.4178, lon: 142.6861, elevation: 2077, prefecture: '北海道', name: { 'zh-TW': '十勝岳', ja: '十勝岳', en: 'Mt. Tokachi' } },
  { id: 'peak-yotei', kind: 'peak', lat: 42.8267, lon: 140.8114, elevation: 1898, prefecture: '北海道', name: { 'zh-TW': '羊蹄山', ja: '羊蹄山', en: 'Mt. Yotei' } },
  { id: 'peak-rausu', kind: 'peak', lat: 44.0758, lon: 145.1219, elevation: 1661, prefecture: '北海道', name: { 'zh-TW': '羅臼岳', ja: '羅臼岳', en: 'Mt. Rausu' } },
  { id: 'peak-shari', kind: 'peak', lat: 43.7658, lon: 144.7181, elevation: 1547, prefecture: '北海道', name: { 'zh-TW': '斜里岳', ja: '斜里岳', en: 'Mt. Shari' } },
  { id: 'peak-meakan', kind: 'peak', lat: 43.3861, lon: 144.0086, elevation: 1499, prefecture: '北海道', name: { 'zh-TW': '雌阿寒岳', ja: '雌阿寒岳', en: 'Mt. Meakan' } },
  { id: 'peak-poroshiri', kind: 'peak', lat: 42.7192, lon: 142.6828, elevation: 2052, prefecture: '北海道', name: { 'zh-TW': '幌尻岳', ja: '幌尻岳', en: 'Mt. Poroshiri' } },

  // Tohoku
  { id: 'peak-iwaki', kind: 'peak', lat: 40.6561, lon: 140.3033, elevation: 1625, prefecture: '青森縣', name: { 'zh-TW': '岩木山', ja: '岩木山', en: 'Mt. Iwaki' } },
  { id: 'peak-hakkoda', kind: 'peak', lat: 40.6589, lon: 140.8772, elevation: 1584, prefecture: '青森縣', name: { 'zh-TW': '八甲田山（大岳）', ja: '八甲田山（大岳）', en: 'Mt. Hakkoda (Odake)' } },
  { id: 'peak-hachimantai', kind: 'peak', lat: 39.9578, lon: 140.8542, elevation: 1613, prefecture: '岩手縣', name: { 'zh-TW': '八幡平', ja: '八幡平', en: 'Mt. Hachimantai' } },
  { id: 'peak-iwate', kind: 'peak', lat: 39.8528, lon: 141.0011, elevation: 2038, prefecture: '岩手縣', name: { 'zh-TW': '岩手山', ja: '岩手山', en: 'Mt. Iwate' } },
  { id: 'peak-akita-koma', kind: 'peak', lat: 39.7611, lon: 140.7997, elevation: 1637, prefecture: '秋田縣', name: { 'zh-TW': '秋田駒岳', ja: '秋田駒ヶ岳', en: 'Mt. Akita-Komagatake' } },
  { id: 'peak-hayachine', kind: 'peak', lat: 39.5583, lon: 141.4889, elevation: 1917, prefecture: '岩手縣', name: { 'zh-TW': '早池峰山', ja: '早池峰山', en: 'Mt. Hayachine' } },
  { id: 'peak-chokai', kind: 'peak', lat: 39.0992, lon: 140.0511, elevation: 2236, prefecture: '山形縣', name: { 'zh-TW': '鳥海山', ja: '鳥海山', en: 'Mt. Chokai' } },
  { id: 'peak-gassan', kind: 'peak', lat: 38.5486, lon: 140.0267, elevation: 1984, prefecture: '山形縣', name: { 'zh-TW': '月山', ja: '月山', en: 'Mt. Gassan' } },
  { id: 'peak-zao-kumano', kind: 'peak', lat: 38.1442, lon: 140.4408, elevation: 1841, prefecture: '山形縣', name: { 'zh-TW': '藏王山（熊野岳）', ja: '蔵王山（熊野岳）', en: 'Mt. Zao (Kumanodake)' } },
  { id: 'peak-asahi', kind: 'peak', lat: 38.2606, lon: 139.9244, elevation: 1871, prefecture: '山形縣', name: { 'zh-TW': '朝日岳（大朝日岳）', ja: '大朝日岳', en: 'Mt. Oasahidake' } },
  { id: 'peak-iide', kind: 'peak', lat: 37.8550, lon: 139.7072, elevation: 2105, prefecture: '福島縣', name: { 'zh-TW': '飯豐山', ja: '飯豊山', en: 'Mt. Iide' } },
  { id: 'peak-bandai', kind: 'peak', lat: 37.6011, lon: 140.0722, elevation: 1816, prefecture: '福島縣', name: { 'zh-TW': '磐梯山', ja: '磐梯山', en: 'Mt. Bandai' } },
  { id: 'peak-adatara', kind: 'peak', lat: 37.6211, lon: 140.2856, elevation: 1700, prefecture: '福島縣', name: { 'zh-TW': '安達太良山', ja: '安達太良山', en: 'Mt. Adatara' } },
  { id: 'peak-azuma', kind: 'peak', lat: 37.7347, lon: 140.2442, elevation: 2035, prefecture: '山形縣', name: { 'zh-TW': '吾妻山（西吾妻山）', ja: '西吾妻山', en: 'Mt. Nishi-Azuma' } },

  // Kanto / Joshinetsu / Oze / Nikko
  { id: 'peak-nasu', kind: 'peak', lat: 37.1244, lon: 139.9631, elevation: 1915, prefecture: '栃木縣', name: { 'zh-TW': '那須岳（茶臼岳）', ja: '那須岳（茶臼岳）', en: 'Mt. Nasu (Chausudake)' } },
  { id: 'peak-nantai', kind: 'peak', lat: 36.7650, lon: 139.4908, elevation: 2486, prefecture: '栃木縣', name: { 'zh-TW': '男體山', ja: '男体山', en: 'Mt. Nantai' } },
  { id: 'peak-nikko-shirane', kind: 'peak', lat: 36.7986, lon: 139.3761, elevation: 2578, prefecture: '群馬縣', name: { 'zh-TW': '日光白根山', ja: '日光白根山', en: 'Mt. Nikko-Shirane' } },
  { id: 'peak-hiuchigatake', kind: 'peak', lat: 36.9531, lon: 139.2886, elevation: 2356, prefecture: '福島縣', name: { 'zh-TW': '燧岳', ja: '燧ヶ岳', en: 'Mt. Hiuchigatake' } },
  { id: 'peak-shibutsu', kind: 'peak', lat: 36.9036, lon: 139.1731, elevation: 2228, prefecture: '群馬縣', name: { 'zh-TW': '至佛山', ja: '至仏山', en: 'Mt. Shibutsu' } },
  { id: 'peak-tanigawa', kind: 'peak', lat: 36.8372, lon: 138.9300, elevation: 1977, prefecture: '群馬縣', name: { 'zh-TW': '谷川岳', ja: '谷川岳', en: 'Mt. Tanigawa' } },
  { id: 'peak-makihata', kind: 'peak', lat: 36.9744, lon: 138.9636, elevation: 1967, prefecture: '新潟縣', name: { 'zh-TW': '卷機山', ja: '巻機山', en: 'Mt. Makihata' } },
  { id: 'peak-naeba', kind: 'peak', lat: 36.8458, lon: 138.6903, elevation: 2145, prefecture: '新潟縣', name: { 'zh-TW': '苗場山', ja: '苗場山', en: 'Mt. Naeba' } },
  { id: 'peak-asama', kind: 'peak', lat: 36.4064, lon: 138.5231, elevation: 2568, prefecture: '長野縣', name: { 'zh-TW': '淺間山', ja: '浅間山', en: 'Mt. Asama' } },
  { id: 'peak-akagi', kind: 'peak', lat: 36.5600, lon: 139.1931, elevation: 1828, prefecture: '群馬縣', name: { 'zh-TW': '赤城山（黑檜山）', ja: '赤城山（黒檜山）', en: 'Mt. Akagi' } },
  { id: 'peak-tsukuba', kind: 'peak', lat: 36.2253, lon: 140.1069, elevation: 877, prefecture: '茨城縣', name: { 'zh-TW': '筑波山', ja: '筑波山', en: 'Mt. Tsukuba' } },
  { id: 'peak-takao', kind: 'peak', lat: 35.6251, lon: 139.2437, elevation: 599, prefecture: '東京都', name: { 'zh-TW': '高尾山', ja: '高尾山', en: 'Mt. Takao' } },
  { id: 'th-takaosanguchi', kind: 'trailhead', lat: 35.6328, lon: 139.2699, elevation: 199, prefecture: '東京都', name: { 'zh-TW': '高尾山口站', ja: '高尾山口駅', en: 'Takaosanguchi Station' } },
  { id: 'peak-tanzawa-oyama', kind: 'peak', lat: 35.4408, lon: 139.2314, elevation: 1252, prefecture: '神奈川縣', name: { 'zh-TW': '丹澤大山', ja: '大山（丹沢）', en: 'Mt. Oyama (Tanzawa)' } },
  { id: 'peak-tonodake', kind: 'peak', lat: 35.4536, lon: 139.1631, elevation: 1491, prefecture: '神奈川縣', name: { 'zh-TW': '塔之岳', ja: '塔ノ岳', en: 'Mt. Tonodake' } },
  { id: 'peak-kumotori', kind: 'peak', lat: 35.8553, lon: 138.9439, elevation: 2017, prefecture: '東京都', name: { 'zh-TW': '雲取山', ja: '雲取山', en: 'Mt. Kumotori' } },
  { id: 'peak-kinpu', kind: 'peak', lat: 35.8714, lon: 138.6256, elevation: 2599, prefecture: '長野縣', name: { 'zh-TW': '金峰山', ja: '金峰山', en: 'Mt. Kinpu' } },
  { id: 'peak-mizugaki', kind: 'peak', lat: 35.8931, lon: 138.5919, elevation: 2230, prefecture: '山梨縣', name: { 'zh-TW': '瑞牆山', ja: '瑞牆山', en: 'Mt. Mizugaki' } },
  { id: 'peak-daibosatsu', kind: 'peak', lat: 35.7486, lon: 138.8447, elevation: 2057, prefecture: '山梨縣', name: { 'zh-TW': '大菩薩嶺', ja: '大菩薩嶺', en: 'Mt. Daibosatsu' } },

  // Fuji & Yatsugatake
  { id: 'peak-fuji', kind: 'peak', lat: 35.3606, lon: 138.7274, elevation: 3776, prefecture: '山梨縣', name: { 'zh-TW': '富士山', ja: '富士山', en: 'Mt. Fuji' } },
  { id: 'th-fuji-fujinomiya', kind: 'trailhead', lat: 35.3358, lon: 138.7336, elevation: 2380, prefecture: '靜岡縣', name: { 'zh-TW': '富士山富士宮口五合目', ja: '富士宮口五合目', en: 'Fuji Fujinomiya 5th Station' } },
  { id: 'th-fuji-subashiri', kind: 'trailhead', lat: 35.3944, lon: 138.7331, elevation: 2305, prefecture: '山梨縣', name: { 'zh-TW': '富士斯巴魯線五合目', ja: '富士スバルライン五合目', en: 'Fuji Subaru Line 5th Station' } },
  { id: 'peak-akadake', kind: 'peak', lat: 35.9708, lon: 138.3700, elevation: 2899, prefecture: '長野縣', name: { 'zh-TW': '八岳（赤岳）', ja: '赤岳（八ヶ岳）', en: 'Mt. Akadake (Yatsugatake)' } },
  { id: 'peak-myoko', kind: 'peak', lat: 36.8908, lon: 138.1136, elevation: 2454, prefecture: '新潟縣', name: { 'zh-TW': '妙高山', ja: '妙高山', en: 'Mt. Myoko' } },
  { id: 'peak-hiuchi', kind: 'peak', lat: 36.9219, lon: 138.0672, elevation: 2462, prefecture: '新潟縣', name: { 'zh-TW': '火打山', ja: '火打山', en: 'Mt. Hiuchi' } },

  // North Alps (Hida Mountains)
  { id: 'peak-shirouma', kind: 'peak', lat: 36.7586, lon: 137.7586, elevation: 2932, prefecture: '長野縣', name: { 'zh-TW': '白馬岳', ja: '白馬岳', en: 'Mt. Shirouma' } },
  { id: 'th-sarukura', kind: 'trailhead', lat: 36.7375, lon: 137.7819, elevation: 1250, prefecture: '長野縣', name: { 'zh-TW': '猿倉莊登山口', ja: '猿倉荘', en: 'Sarukura Trailhead' } },
  { id: 'th-tsugaike-nature', kind: 'trailhead', lat: 36.7836, lon: 137.8261, elevation: 1860, prefecture: '長野縣', name: { 'zh-TW': '栂池自然園', ja: '栂池自然園', en: 'Tsugaike Nature Park' } },
  { id: 'peak-tsurugi', kind: 'peak', lat: 36.6233, lon: 137.6169, elevation: 2999, prefecture: '富山縣', name: { 'zh-TW': '劍岳', ja: '剱岳', en: 'Mt. Tsurugi' } },
  { id: 'peak-tateyama', kind: 'peak', lat: 36.5758, lon: 137.6197, elevation: 3003, prefecture: '富山縣', name: { 'zh-TW': '立山（雄山）', ja: '立山（雄山）', en: 'Mt. Tateyama (Oyama)' } },
  { id: 'th-murodo', kind: 'trailhead', lat: 36.5778, lon: 137.5950, elevation: 2450, prefecture: '富山縣', name: { 'zh-TW': '室堂總站', ja: '室堂ターミナル', en: 'Murodo Terminal' } },
  { id: 'peak-tsubakuro', kind: 'peak', lat: 36.4067, lon: 137.7128, elevation: 2763, prefecture: '長野縣', name: { 'zh-TW': '燕岳', ja: '燕岳', en: 'Mt. Tsubakuro' } },
  { id: 'peak-jonen', kind: 'peak', lat: 36.3256, lon: 137.7278, elevation: 2857, prefecture: '長野縣', name: { 'zh-TW': '常念岳', ja: '常念岳', en: 'Mt. Jonen' } },
  { id: 'peak-yarigatake', kind: 'peak', lat: 36.3419, lon: 137.6475, elevation: 3180, prefecture: '長野縣', name: { 'zh-TW': '槍岳', ja: '槍ヶ岳', en: 'Mt. Yarigatake' } },
  { id: 'peak-okuhotaka', kind: 'peak', lat: 36.2892, lon: 137.6478, elevation: 3190, prefecture: '長野縣', name: { 'zh-TW': '奧穗高岳', ja: '奥穂高岳', en: 'Mt. Okuhotaka' } },
  { id: 'hut-yarigatake', kind: 'hut', lat: 36.3414, lon: 137.6486, elevation: 3080, prefecture: '長野縣', name: { 'zh-TW': '槍岳山莊', ja: '槍ヶ岳山荘', en: 'Yarigatake Sanso Hut' } },
  { id: 'hut-hotakadake', kind: 'hut', lat: 36.2942, lon: 137.6486, elevation: 2996, prefecture: '長野縣', name: { 'zh-TW': '穗高岳山莊', ja: '穂高岳山荘', en: 'Hotakadake Sanso Hut' } },
  { id: 'th-kamikochi', kind: 'trailhead', lat: 36.2489, lon: 137.6383, elevation: 1505, prefecture: '長野縣', name: { 'zh-TW': '上高地巴士總站', ja: '上高地バスターミナル', en: 'Kamikochi Bus Terminal' } },
  { id: 'peak-norikura', kind: 'peak', lat: 36.1061, lon: 137.5536, elevation: 3026, prefecture: '長野縣', name: { 'zh-TW': '乘鞍岳（劍峰）', ja: '乗鞍岳（剣ヶ峰）', en: 'Mt. Norikura' } },
  { id: 'peak-ontake', kind: 'peak', lat: 35.8928, lon: 137.4803, elevation: 3067, prefecture: '長野縣', name: { 'zh-TW': '御嶽山', ja: '御嶽山', en: 'Mt. Ontake' } },

  // Central & South Alps / Chubu
  { id: 'peak-kisokoma', kind: 'peak', lat: 35.7897, lon: 137.8136, elevation: 2956, prefecture: '長野縣', name: { 'zh-TW': '木曾駒岳', ja: '木曽駒ヶ岳', en: 'Mt. Kisokomagatake' } },
  { id: 'peak-kaikoma', kind: 'peak', lat: 35.7578, lon: 138.2367, elevation: 2967, prefecture: '山梨縣', name: { 'zh-TW': '甲斐駒岳', ja: '甲斐駒ヶ岳', en: 'Mt. Kaikomagatake' } },
  { id: 'peak-senjo', kind: 'peak', lat: 35.7200, lon: 138.1836, elevation: 3033, prefecture: '長野縣', name: { 'zh-TW': '仙丈岳', ja: '仙丈ヶ岳', en: 'Mt. Senjogatake' } },
  { id: 'peak-kitadake', kind: 'peak', lat: 35.6744, lon: 138.2389, elevation: 3193, prefecture: '山梨縣', name: { 'zh-TW': '北岳', ja: '北岳', en: 'Mt. Kitadake' } },
  { id: 'peak-ainodake', kind: 'peak', lat: 35.6461, lon: 138.2283, elevation: 3190, prefecture: '山梨縣', name: { 'zh-TW': '間之岳', ja: '間ノ岳', en: 'Mt. Ainodake' } },
  { id: 'peak-hakusan', kind: 'peak', lat: 36.1550, lon: 136.7714, elevation: 2702, prefecture: '石川縣', name: { 'zh-TW': '白山', ja: '白山', en: 'Mt. Hakusan' } },
  { id: 'peak-ibuki', kind: 'peak', lat: 35.4178, lon: 136.4064, elevation: 1377, prefecture: '滋賀縣', name: { 'zh-TW': '伊吹山', ja: '伊吹山', en: 'Mt. Ibuki' } },

  // Kansai / Chugoku / Shikoku / Kyushu
  { id: 'peak-hakkyo', kind: 'peak', lat: 34.1736, lon: 135.9078, elevation: 1915, prefecture: '奈良縣', name: { 'zh-TW': '大峰山（八經岳）', ja: '八経ヶ岳（大峰山）', en: 'Mt. Hakkyogatake' } },
  { id: 'peak-odaigahara', kind: 'peak', lat: 34.1856, lon: 136.1092, elevation: 1695, prefecture: '奈良縣', name: { 'zh-TW': '大台原（日出岳）', ja: '大台ヶ原（日出ヶ岳）', en: 'Mt. Odaigahara' } },
  { id: 'peak-daisen', kind: 'peak', lat: 35.3711, lon: 133.5397, elevation: 1729, prefecture: '鳥取縣', name: { 'zh-TW': '大山', ja: '大山（鳥取）', en: 'Mt. Daisen' } },
  { id: 'peak-ishizuchi', kind: 'peak', lat: 33.7678, lon: 133.1153, elevation: 1982, prefecture: '愛媛縣', name: { 'zh-TW': '石鎚山', ja: '石鎚山', en: 'Mt. Ishizuchi' } },
  { id: 'peak-tsurugisan', kind: 'peak', lat: 33.8536, lon: 134.0942, elevation: 1955, prefecture: '德島縣', name: { 'zh-TW': '劍山', ja: '剣山', en: 'Mt. Tsurugi (Tokushima)' } },
  { id: 'peak-kuju', kind: 'peak', lat: 33.0819, lon: 131.2408, elevation: 1791, prefecture: '大分縣', name: { 'zh-TW': '九重山（中岳）', ja: '九重山（中岳）', en: 'Mt. Kuju' } },
  { id: 'peak-aso', kind: 'peak', lat: 32.8842, lon: 131.1042, elevation: 1592, prefecture: '熊本縣', name: { 'zh-TW': '阿蘇山（高岳）', ja: '阿蘇山（高岳）', en: 'Mt. Aso' } },
  { id: 'peak-sobo', kind: 'peak', lat: 32.8286, lon: 131.3469, elevation: 1756, prefecture: '大分縣', name: { 'zh-TW': '祖母山', ja: '祖母山', en: 'Mt. Sobo' } },
  { id: 'peak-karakuni', kind: 'peak', lat: 31.9344, lon: 130.8617, elevation: 1700, prefecture: '宮崎縣', name: { 'zh-TW': '霧島山（韓國岳）', ja: '韓国岳（霧島山）', en: 'Mt. Karakuni (Kirishima)' } },
  { id: 'peak-kaimondake', kind: 'peak', lat: 31.1800, lon: 130.5283, elevation: 924, prefecture: '鹿兒島縣', name: { 'zh-TW': '開聞岳', ja: '開聞岳', en: 'Mt. Kaimondake' } },
  { id: 'peak-miyanoura', kind: 'peak', lat: 30.3358, lon: 130.5042, elevation: 1936, prefecture: '鹿兒島縣', name: { 'zh-TW': '宮之浦岳', ja: '宮之浦岳', en: 'Mt. Miyanoura' } },
];
