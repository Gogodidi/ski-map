import type { SupportedLocale } from '../ui/locales.ts';

interface LocalizedText {
  'zh-TW'?: string;
  ja: string;
  en: string;
}

/**
 * Localized sample route names keyed by `${resortId}:${routeId}`.
 * Covers all 137 sample routes across all resorts in resortsCatalog.json.
 */
const ROUTE_NAMES: Record<string, LocalizedText> = {
  // niseko-united
  'niseko-united:hirafu-holiday': { ja: '比羅夫 ホリデーロングコース', en: 'Hirafu Holiday Long Run' },
  'niseko-united:hanazono-stairway': { ja: '花園 ステアウェイ・トゥ・ヘブン', en: 'Hanazono Stairway to Heaven' },
  'niseko-united:hirafu-to-village': { ja: '比羅夫からニセコビレッジへ連絡', en: 'Hirafu to Niseko Village Traverse' },
  'niseko-united:annupuri-family': { ja: 'アンヌプリ ファミリー初級ロングコース', en: 'Annupuri Family Beginner Long Run' },

  // furano
  'furano:ladies-downhill': { ja: '北の峰ゴンドラ〜レディースダウンヒル', en: 'Kitanomine Gondola to Ladies Downhill' },
  'furano:spies': { ja: 'ロープウェイ〜スピースロングコース', en: 'Ropeway to Spies Long Run' },
  'furano:kitanomine-rinkan': { ja: '北の峰ゴンドラ〜林間コース', en: 'Kitanomine Gondola to Forest Course' },

  // asahidake
  'asahidake:bc-powder': { ja: '姿見 B・C 定番パウダーロングコース', en: 'Sugatami B & C Classic Powder Run' },
  'asahidake:course-a': { ja: 'A コース 深雪パウダー直滑降', en: 'Course A Deep Powder Direct' },
  'asahidake:bd-advanced': { ja: '姿見 B・D 上級林間コース', en: 'Sugatami B & D Advanced Forest Run' },
  'asahidake:b-upper': { ja: '姿見直滑 B・C ルート', en: 'Sugatami Direct B & C Route' },

  // rusutsu
  'rusutsu:isola-grand': { ja: 'イゾラグラン 最長ロングコース', en: 'Isola Grand Longest Run' },
  'rusutsu:east-vivaldi': { ja: 'イーストビバルディ 東山絶景コース', en: 'East Vivaldi Scenic Run' },
  'rusutsu:steamboat': { ja: 'スティームボート A クルージング', en: 'Steamboat A Cruise' },
  'rusutsu:west-rainbow': { ja: 'ウェストMt. レインボー初級コース', en: 'West Mt. Rainbow Beginner Run' },

  // hakuba-happo-one
  'hakuba-happo-one:riesen-slalom': { ja: 'リーゼンスラローム 定番ロングコース', en: 'Riesen Slalom Classic Long Run' },
  'hakuba-happo-one:skyline': { ja: '山頂スカイライン 稜線コース', en: 'Summit Skyline Ridge Run' },
  'hakuba-happo-one:panorama': { ja: 'パノラマ 絶景コース', en: 'Panorama Scenic Run' },
  'hakuba-happo-one:kurobishi-rindo': { ja: '黒菱林道 初級迂回コース', en: 'Kurobishi Forest Road Beginner Detour' },

  // naeba
  'naeba:daishamen': { ja: '大斜面ゲレンデ 一般コース', en: 'Daishamen Main Slope' },
  'naeba:waku-waku': { ja: 'わくわくファミリースノーランド 林間コース', en: 'Waku Waku Forest Winding Run' },
  'naeba:takenoko-skyline': { ja: '筍山スカイラインコース', en: 'Mt. Takenoko Skyline Run' },

  // nozawa-onsen
  'nozawa-onsen:skyline': { ja: 'スカイライン 長距離林間コース', en: 'Skyline Long Forest Run' },
  'nozawa-onsen:uenotaira': { ja: '上の平 ワイド初級コース', en: 'Uenotaira Wide Beginner Run' },
  'nozawa-onsen:paradise': { ja: 'パラダイス 初級コース', en: 'Paradise Beginner Run' },
  'nozawa-onsen:schneider': { ja: 'シュナイダー 急斜面コース', en: 'Schneider Steep Slope' },

  // hakuba-goryu-47
  'hakuba-goryu-47:alps-to-47': { ja: 'アルプス平から 47 ベースへ滑走', en: 'Alps-Daira to Hakuba47 Base' },
  'hakuba-goryu-47:alps-daira': { ja: 'アルプス平 中級コース', en: 'Alps-Daira Intermediate Run' },
  'hakuba-goryu-47:toomi': { ja: 'とおみゲレンデ', en: 'Toomi Slope' },
  'hakuba-goryu-47:47-line-c': { ja: '47 ルート C 中級コース', en: 'Hakuba47 Route C Intermediate' },

  // kiroro
  'kiroro:asari-dynamic': { ja: '朝里ダイナミックコース', en: 'Asari Dynamic Course' },
  'kiroro:yoichi-1b': { ja: '余市 長距離初級コース', en: 'Yoichi Long Beginner Run' },
  'kiroro:nagamine-2b': { ja: '長峰 上級コース', en: 'Nagamine Advanced Run' },

  // hoshino-tomamu
  'hoshino-tomamu:silver-bell': { ja: 'シルバーベル 長距離初級コース', en: 'Silver Bell Long Beginner Run' },
  'hoshino-tomamu:highway-coaster': { ja: 'ハイウェイコースター 中級コース', en: 'Highway Coaster Intermediate Run' },
  'hoshino-tomamu:sunshine': { ja: 'サンシャイン 初級コース', en: 'Sunshine Beginner Run' },

  // zao-onsen
  'zao-onsen:juhyo-gen': { ja: '樹氷原コース', en: 'Juhyogen Snow Monsters Course' },
  'zao-onsen:yokokura-wall': { ja: '横倉のカベ 38°', en: 'Yokokura Wall (38°)' },
  'zao-onsen:kurohime-giant': { ja: '黒姫スーパージャイアントコース', en: 'Kurohime Super Giant Course' },

  // appi-kogen
  'appi-kogen:hayabusa': { ja: 'ハヤブサ 圧雪コース', en: 'Hayabusa Groomed Run' },
  'appi-kogen:zeiler-long': { ja: 'ザイラーロングコース', en: 'Sailer Long Course' },
  'appi-kogen:second-1': { ja: 'セカンド第1コース', en: 'Second Course 1' },
  'appi-kogen:dragon-tail': { ja: 'ドラゴンテイル 上級コース', en: 'Dragon Tail Advanced Run' },

  // sapporo-teine
  'sapporo-teine:olympic-gs': { ja: '札幌五輪 女子大回転コース', en: 'Sapporo Olympic Women\'s GS' },
  'sapporo-teine:natural': { ja: 'ナチュラル 長距離初級コース', en: 'Natural Long Beginner Run' },
  'sapporo-teine:city-view-cruise': { ja: 'シティビュークルーズ', en: 'City View Cruise' },
  'sapporo-teine:seikadai-stream': { ja: '聖火台オーシャンストリーム', en: 'Olympic Torch Ocean Stream' },

  // tsugaike
  'tsugaike:tsuganomori-long': { ja: '栂の森から山麓へロングコース', en: 'Tsuganomori to Base Long Run' },
  'tsugaike:uma-no-se': { ja: '馬の背 上級コース', en: 'Uma-no-Se Advanced Run' },
  'tsugaike:champion': { ja: 'チャンピオン 上級コース', en: 'Champion Advanced Run' },
  'tsugaike:kane-no-naru-oka': { ja: '鐘の鳴る丘 初級コース', en: 'Kane-no-Naru-Oka Beginner Slope' },

  // hakuba-iwatake
  'hakuba-iwatake:summit-to-base': { ja: '山頂から山麓へ初級コース', en: 'Summit to Base Beginner Run' },
  'hakuba-iwatake:view-d': { ja: 'ビュー D コース', en: 'View D Course' },
  'hakuba-iwatake:white-ribbon': { ja: 'ホワイトリボン 上級コース', en: 'White Ribbon Advanced Run' },
  'hakuba-iwatake:north': { ja: 'ノースゲレンデ', en: 'North Slope' },

  // yuzawa-snow-link
  'yuzawa-snow-link:sunrise-line': { ja: '石打丸山 サンライズライン 初級ロングコース', en: 'Ishiuchi Maruyama Sunrise Line Beginner Long Run' },
  'yuzawa-snow-link:marchen': { ja: '石打丸山 山頂メルヘンコース', en: 'Ishiuchi Maruyama Summit Märchen Course' },
  'yuzawa-snow-link:kokutai': { ja: '石打丸山 国体コース 上級', en: 'Ishiuchi Maruyama Kokutai Advanced Course' },
  'yuzawa-snow-link:dynamic-a': { ja: '石打丸山 ダイナミック A 上級コース', en: 'Ishiuchi Maruyama Dynamic A Advanced Run' },
  'yuzawa-snow-link:falcon': { ja: 'GALA ファルコン 下山コース', en: 'GALA Falcon Downhill Run' },
  'yuzawa-snow-link:edelweiss': { ja: 'GALA エーデルワイス 長距離初級コース', en: 'GALA Edelweiss Long Beginner Run' },
  'yuzawa-snow-link:two-point-six-million': { ja: 'GALA 260万ドル 上級コース', en: 'GALA 2.6 Million Dollar Advanced Run' },
  'yuzawa-snow-link:elisa': { ja: 'GALA イライザコース', en: 'GALA Elisa Course' },

  // ryuoo
  'ryuoo:a-course': { ja: '山頂 A コース 初級ロング', en: 'Summit A Course Beginner Long Run' },
  'ryuoo:b-course': { ja: '山頂 B コース', en: 'Summit B Course' },
  'ryuoo:kiotoshi': { ja: '木落しボウル 非圧雪上級コース', en: 'Kiotoshi Bowl Off-Piste Advanced' },
  'ryuoo:blue': { ja: 'ブルーコース', en: 'Blue Course' },

  // shiga-kogen
  'shiga-kogen:giant-slalom': { ja: '焼額山 ジャイアントスラローム', en: 'Yakebitaiyama Giant Slalom' },
  'shiga-kogen:olympic': { ja: '長野五輪 オリンピック上級コース', en: 'Nagano Olympic Advanced Course' },
  'shiga-kogen:okushiga-downhill': { ja: '奥志賀 ダウンヒルコース', en: 'Okushiga Downhill Course' },
  'shiga-kogen:okushiga-rinkan': { ja: '奥志賀 林間初級コース', en: 'Okushiga Forest Beginner Run' },
  'shiga-kogen:yakebi-to-ichinose-diamond': { ja: '焼額山から一の瀬ダイヤモンドへ連絡', en: 'Yakebitaiyama to Ichinose Diamond' },
  'shiga-kogen:takamagahara-quad': { ja: '高天ヶ原クワッド 山頂滑降', en: 'Takamagahara Quad Summit Descent' },
  'shiga-kogen:higashidate-to-hasuike': { ja: '東館山から蓮池へロング滑降', en: 'Higashidateyama to Hasuike Long Run' },

  // myoko
  'myoko:suginohara-long': { ja: '杉ノ原 山頂から山麓へロングコース', en: 'Suginohara Summit to Base Long Run' },
  'myoko:super-giant': { ja: '杉ノ原 スーパージャイアント上級', en: 'Suginohara Super Giant Advanced' },
  'myoko:ikenotaira-long': { ja: '池の平 中級ロングコース', en: 'Ikenotaira Intermediate Long Run' },
  'myoko:ikenotaira-easy': { ja: '池の平 初級ロングコース', en: 'Ikenotaira Beginner Long Run' },
  'myoko:run-1': { ja: '赤倉 エレガントコース', en: 'Akakura Elegant Course' },
  'myoko:run-2': { ja: '赤倉 女子国体コース', en: 'Akakura Joshi Kokutai Course' },
  'myoko:run-3': { ja: '赤倉 ホテルBコース', en: 'Akakura Hotel B Course' },

  // madarao
  'madarao:sky-view': { ja: 'スカイビュー 初級ロングコース', en: 'Sky View Beginner Long Run' },
  'madarao:utopia': { ja: 'ユートピア 初級コース', en: 'Utopia Beginner Run' },
  'madarao:ocean-view': { ja: 'オーシャンビューコース', en: 'Ocean View Course' },
  'madarao:world-cup': { ja: 'ワールドカップ 上級コース', en: 'World Cup Advanced Run' },

  // karuizawa-prince
  'karuizawa-prince:top-cruise': { ja: 'トップクルーズ 山頂初級ロング', en: 'Top Cruise Summit Beginner Long Run' },
  'karuizawa-prince:panorama': { ja: 'パノラマ 中級ロングコース', en: 'Panorama Intermediate Long Run' },
  'karuizawa-prince:asama': { ja: '浅間 上級コース', en: 'Asama Advanced Run' },
  'karuizawa-prince:usagiyama': { ja: 'うさぎ山 初心者コース', en: 'Usagiyama Beginner Slope' },

  // sapporo-kokusai
  'sapporo-kokusai:rinkan': { ja: '山頂 林間 初級ロングコース', en: 'Summit Forest Beginner Long Run' },
  'sapporo-kokusai:downhill': { ja: 'ダウンヒル 上級コース', en: 'Downhill Advanced Run' },
  'sapporo-kokusai:echo': { ja: 'エコー 中級コース', en: 'Echo Intermediate Run' },
  'sapporo-kokusai:family': { ja: 'ファミリー ワイド中級コース', en: 'Family Wide Intermediate Run' },

  // shiga-yokoteyama
  'shiga-yokoteyama:king': { ja: '横手山頂 キング中級コース', en: 'Yokoteyama Summit King Intermediate' },
  'shiga-yokoteyama:jumbo': { ja: 'ジャンボ 上級コース', en: 'Jumbo Advanced Run' },
  'shiga-yokoteyama:kaiwa': { ja: '海和 A 上級コース', en: 'Kaiwa A Advanced Run' },
  'shiga-yokoteyama:first-gelande': { ja: '第1ゲレンデ 初級ロングコース', en: '1st Gelande Beginner Long Run' },

  // takasu-dynaland
  'takasu-dynaland:bamboo-beginners': { ja: '高鷲 山頂 初級ロングコース', en: 'Takasu Summit Beginner Long Run' },
  'takasu-dynaland:panorama': { ja: '高鷲 パノラマ中級コース', en: 'Takasu Panorama Intermediate' },
  'takasu-dynaland:champion': { ja: '高鷲 チャンピオン上級コース', en: 'Takasu Champion Advanced' },
  'takasu-dynaland:dynaland-downhill': { ja: 'ダイナランド ダウンヒル中級ロング', en: 'Dynaland Downhill Intermediate Long' },

  // inawashiro
  'inawashiro:akahani': { ja: '赤埴大回転 中級コース', en: 'Akahani Giant Slalom Intermediate' },
  'inawashiro:minero-west': { ja: 'ミネロウェスト 初級ロングコース', en: 'Minero West Beginner Long Run' },
  'inawashiro:hayama-rinkan': { ja: '葉山 林間コース', en: 'Hayama Forest Run' },
  'inawashiro:hayama': { ja: '葉山 初心者コース', en: 'Hayama Beginner Slope' },

  // joetsu-kokusai
  'joetsu-kokusai:run-1': { 'zh-TW': '林間滑道', ja: '林間コース', en: 'Forest Course' },
  'joetsu-kokusai:run-2': { 'zh-TW': '大澤雪道', ja: '大沢ゲレンデ', en: 'Osawa Gelande' },
  'joetsu-kokusai:run-3': { 'zh-TW': 'Panorama 第 2 雪道', ja: 'パノラマ第2ゲレンデ', en: 'Panorama 2nd Gelande' },

  // aomori-spring
  'aomori-spring:run-1': { 'zh-TW': 'Sunshine 滑道', ja: 'サンシャインコース', en: 'Sunshine Course' },
  'aomori-spring:run-2': { 'zh-TW': 'Skyline 滑道', ja: 'スカイライン', en: 'Skyline' },
  'aomori-spring:run-3': { 'zh-TW': 'Slender Line 滑道', ja: 'スレンダーライン', en: 'Slender Line' },

  // kamui-ski-links
  'kamui-ski-links:run-1': { 'zh-TW': '初學者滑道', ja: '初心者コース', en: 'Beginner Course' },
  'kamui-ski-links:run-2': { 'zh-TW': 'Fresh Powder 粉雪道', ja: 'フレッシュパウダー', en: 'Fresh Powder' },
  'kamui-ski-links:run-3': { 'zh-TW': '連絡道', ja: '連絡コース', en: 'Connecting Trail' },

  // hakuba-norikura
  'hakuba-norikura:run-1': { 'zh-TW': '若栗中央雪道', ja: '若栗中央ゲレンデ', en: 'Wakakuri Central Gelande' },
  'hakuba-norikura:run-2': { 'zh-TW': '里見尾根滑道', ja: '里見尾根コース', en: 'Satomi Ridge Course' },
  'hakuba-norikura:run-3': { 'zh-TW': '若栗林間滑道', ja: '若栗林間コース', en: 'Wakakuri Forest Course' },

  // hakuba-cortina
  'hakuba-cortina:run-1': { 'zh-TW': '稗田山林間滑道', ja: '稗田山林間コース', en: 'Hiedayama Forest Course' },
  'hakuba-cortina:run-2': { 'zh-TW': '蕨平滑道', ja: 'わらび平コース', en: 'Warabidaira Course' },
  'hakuba-cortina:run-3': { 'zh-TW': 'Rabbit 滑道', ja: 'ラビットコース', en: 'Rabbit Course' },

  // kashimayari
  'kashimayari:run-1': { 'zh-TW': '一本山毛櫸下山滑道', ja: '一本ブナダウンヒルコース', en: 'Ippon-Buna Downhill Course' },
  'kashimayari:run-2': { 'zh-TW': '遠見 Grand View A', ja: '遠見グランドビューA', en: 'Toomi Grand View A' },
  'kashimayari:run-3': { 'zh-TW': '鹿島槍林道滑道', ja: '鹿島槍林道コース', en: 'Kashimayari Forest Road Course' },

  // jigatake
  'jigatake:run-1': { 'zh-TW': '羚羊滑道', ja: 'かもしかコース', en: 'Kamoshika Course' },
  'jigatake:run-2': { 'zh-TW': 'Rabbit 滑道', ja: 'ラビットコース', en: 'Rabbit Course' },
  'jigatake:run-3': { 'zh-TW': '雷鳥滑道', ja: '雷鳥コース', en: 'Raicho Course' },

  // geto-kogen
  'geto-kogen:run-1': { 'zh-TW': 'A6 滑道', ja: 'A6 コース', en: 'A6 Course' },
  'geto-kogen:run-2': { 'zh-TW': 'A1 滑道', ja: 'A1 コース', en: 'A1 Course' },
  'geto-kogen:run-3': { 'zh-TW': 'B1 滑道', ja: 'B1 コース', en: 'B1 Course' },

  // hakkoda
  'hakkoda:run-1': { 'zh-TW': '森林滑道 (Forest Course)', ja: 'フォレストコース', en: 'Forest Course' },

  // otaru-tenguyama
  'otaru-tenguyama:run-1': { 'zh-TW': 'Long Line 滑道', ja: 'ロングラインコース', en: 'Long Line Course' },
  'otaru-tenguyama:run-2': { 'zh-TW': 'Dynamic 滑道', ja: 'ダイナミックコース', en: 'Dynamic Course' },

  // kandatsu
  'kandatsu:run-1': { 'zh-TW': 'Milky Way 滑道', ja: 'ミルキーウェイ', en: 'Milky Way' },
  'kandatsu:run-2': { 'zh-TW': 'Castor 滑道', ja: 'カストル', en: 'Castor' },
  'kandatsu:run-3': { 'zh-TW': 'Pegasus 滑道', ja: 'ペガサス', en: 'Pegasus' },

  // maiko
  'maiko:run-1': { 'zh-TW': '萬條新田越後中里線', ja: '万条新田越後中里停車場線', en: 'Manjo-Shinden Trail' },
  'maiko:run-2': { 'zh-TW': 'Gingin 滑道', ja: 'ギンギンコース', en: 'Gingin Course' },
  'maiko:run-3': { 'zh-TW': 'Guigui 滑道', ja: 'グイグイコース', en: 'Guigui Course' },

  // mount-racey
  'mount-racey:run-1': { 'zh-TW': 'Winding Road 滑道', ja: 'ワインディングロード', en: 'Winding Road' },
  'mount-racey:run-2': { 'zh-TW': 'Swinging Line A 滑道', ja: 'スウィンギングライン A', en: 'Swinging Line A' },
};

/**
 * Localized camera view labels keyed by `${resortId}:${viewId}`.
 */
const VIEW_LABELS: Record<string, LocalizedText> = {
  // niseko-united
  'niseko-united:yotei-from-hirafu': { ja: '比羅夫から羊蹄山を望む', en: 'Mt. Yotei from Hirafu' },
  'niseko-united:niseko-from-yotei-side': { ja: '羊蹄山側からニセコを望む', en: 'Niseko from Mt. Yotei Side' },
  'niseko-united:summit-west-range': { ja: '山頂から西の連峰を望む', en: 'West Mountain Range from Summit' },

  // furano
  'furano:tokachi-from-top': { ja: '山頂から十勝岳連峰を望む', en: 'Tokachidake Range from Summit' },
  'furano:resort-from-basin': { ja: '富良野盆地から全景を望む', en: 'Panorama from Furano Basin' },
  'furano:ashibetsu-from-top': { ja: '山頂から南へ芦別岳を望む', en: 'Mt. Ashibetsu from Summit' },

  // asahidake
  'asahidake:summit-from-sugatami': { ja: '姿見から旭岳主峰を望む', en: 'Mt. Asahidake Peak from Sugatami' },
  'asahidake:daisetsuzan-panorama': { ja: '山頂から大雪山連峰を望む', en: 'Daisetsuzan Range Panorama' },
  'asahidake:courses-from-west': { ja: '山麓からロープウェイと全コースを望む', en: 'Ropeway & All Courses from Base' },

  // rusutsu
  'rusutsu:yotei-from-top': { ja: '山頂から羊蹄山を望む', en: 'Mt. Yotei from Summit' },
  'rusutsu:toya-from-top': { ja: '山頂から南へ洞爺湖を望む', en: 'Lake Toya from Summit' },
  'rusutsu:resort-from-east': { ja: '東側から3つの山を望む', en: 'Three Mountains Panorama from East' },

  // hakuba-happo-one
  'hakuba-happo-one:hakuba-sanzan-from-top': { ja: '山頂から白馬三山を望む', en: 'Hakuba Sanzan from Summit' },
  'hakuba-happo-one:karamatsu-from-top': { ja: '山頂から唐松岳を望む', en: 'Mt. Karamatsu from Summit' },
  'hakuba-happo-one:resort-from-village': { ja: '白馬村からスキー場全景を望む', en: 'Resort Panorama from Hakuba Village' },

  // naeba
  'naeba:mt-naeba-from-top': { ja: '苗場山頂から苗場山を望む', en: 'Mt. Naeba from Summit' },
  'naeba:tanigawa-from-top': { ja: '山頂から東へ谷川連峰を望む', en: 'Tanigawa Range from Summit' },
  'naeba:resort-from-north': { ja: '苗場エリア全景', en: 'Naeba Area Overview' },
  'naeba:tashiro-area': { ja: '田代高原・田代湖エリア', en: 'Tashiro Plateau & Lake Tashiro' },
  'naeba:kagura-summit': { ja: 'かぐらメインゲレンデ・高標高パウダー', en: 'Kagura Main Slope & High-Altitude Powder' },
  'naeba:mitsumata-area': { ja: '三俣エリア全景', en: 'Mitsumata Area Overview' },

  // nozawa-onsen
  'nozawa-onsen:myoko-from-top': { ja: '山頂から妙高山を望む', en: 'Mt. Myoko from Summit' },
  'nozawa-onsen:naeba-from-top': { ja: '山頂から東へ苗場山を望む', en: 'Mt. Naeba from Summit' },
  'nozawa-onsen:resort-from-valley': { ja: '千曲川沿いから全景を望む', en: 'Resort Overview from Chikuma Valley' },

  // hakuba-goryu-47
  'hakuba-goryu-47:goryu-from-top': { ja: '山頂から五竜岳を望む', en: 'Mt. Goryu from Summit' },
  'hakuba-goryu-47:resort-from-village': { ja: '白馬村から全景を望む', en: 'Resort Overview from Hakuba Village' },

  // kiroro
  'kiroro:yoichi-from-top': { ja: '山頂から余市岳を望む', en: 'Mt. Yoichi from Summit' },
  'kiroro:yotei-from-top': { ja: '山頂から南西へ羊蹄山を望む', en: 'Mt. Yotei from Summit' },
  'kiroro:resort-from-north': { ja: '北側から全景を望む', en: 'Resort Overview from North' },

  // hoshino-tomamu
  'hoshino-tomamu:hidaka-from-top': { ja: '山頂から南へ日高山脈を望む', en: 'Hidaka Mountains from Summit' },
  'hoshino-tomamu:resort-from-east': { ja: '東側から全景を望む', en: 'Resort Overview from East' },

  // zao-onsen
  'zao-onsen:kumano-from-top': { ja: '山頂から蔵王熊野岳を望む', en: 'Mt. Zao Kumanodake from Summit' },
  'zao-onsen:yamagata-from-top': { ja: '山頂から北西へ山形盆地を望む', en: 'Yamagata Basin from Summit' },
  'zao-onsen:resort-from-basin': { ja: '山形盆地から全景を望む', en: 'Resort Overview from Yamagata Basin' },

  // appi-kogen
  'appi-kogen:iwate-from-top': { ja: '山頂から岩手山を望む', en: 'Mt. Iwate from Summit' },
  'appi-kogen:hachimantai-from-top': { ja: '山頂から八幡平を望む', en: 'Hachimantai from Summit' },
  'appi-kogen:resort-from-north': { ja: '北側から全景を望む', en: 'Resort Overview from North' },

  // sapporo-teine
  'sapporo-teine:yoichi-from-top': { ja: '山頂から余市岳を望む', en: 'Mt. Yoichi from Summit' },
  'sapporo-teine:bay-from-top': { ja: '山頂から石狩湾を望む', en: 'Ishikari Bay from Summit' },
  'sapporo-teine:resort-from-east': { ja: '東側から全景を望む', en: 'Resort Overview from East' },

  // tsugaike
  'tsugaike:shirouma-from-top': { ja: '山頂から白馬岳を望む', en: 'Mt. Shirouma from Summit' },
  'tsugaike:resort-from-valley': { ja: '山麓から全景を望む', en: 'Resort Overview from Base' },

  // hakuba-iwatake
  'hakuba-iwatake:sanzan-from-top': { ja: '山頂から白馬三山を望む', en: 'Hakuba Sanzan from Summit' },
  'hakuba-iwatake:resort-from-valley': { ja: '山麓から全景を望む', en: 'Resort Overview from Base' },

  // ryuoo
  'ryuoo:sora-terrace': { ja: 'SORA terrace からゲレンデを見下ろす', en: 'View Down from SORA terrace' },
  'ryuoo:iwasuge-from-top': { ja: '山頂から岩菅山を望む', en: 'Mt. Iwasuge from Summit' },
  'ryuoo:resort-from-valley': { ja: '山麓から全景を望む', en: 'Resort Overview from Base' },

  // shiga-kogen
  'shiga-kogen:iwasuge-from-top': { ja: '焼額山頂から岩菅山を望む', en: 'Mt. Iwasuge from Yakebitaiyama' },
  'shiga-kogen:yokote-from-top': { ja: '焼額山頂から南へ横手山を望む', en: 'Mt. Yokote from Yakebitaiyama' },
  'shiga-kogen:resort-from-east': { ja: '東側から焼額山・奥志賀を望む', en: 'Yakebitaiyama & Okushiga from East' },
  'shiga-kogen:ichinose-diamond': { ja: '一の瀬ダイヤモンドスキー場', en: 'Ichinose Diamond Ski Area' },
  'shiga-kogen:takamagahara-summit': { ja: '高天ヶ原クワッド山頂エリア', en: 'Takamagahara Quad Summit Area' },
  'shiga-kogen:higashidateyama': { ja: '東館山から中央エリアを一望', en: 'Central Area from Higashidateyama' },
  'shiga-kogen:hasuike-area': { ja: '蓮池スキー場全景', en: 'Hasuike Ski Area Overview' },

  // myoko
  'myoko:myoko-from-top': { ja: '杉ノ原山頂から妙高山を望む', en: 'Mt. Myoko from Suginohara Summit' },
  'myoko:nojiri-from-top': { ja: '山頂から野尻湖を望む', en: 'Lake Nojiri from Summit' },
  'myoko:resort-from-valley': { ja: '山麓から妙高高原エリアを望む', en: 'Myoko Kogen Panorama from Base' },
  'myoko:akakura-area': { ja: '赤倉温泉・赤倉観光エリア', en: 'Akakura Onsen & Kanko Area' },

  // madarao
  'madarao:myoko-from-top': { ja: '山頂から妙高山を望む', en: 'Mt. Myoko from Summit' },
  'madarao:nojiri-from-top': { ja: '山頂から野尻湖を望む', en: 'Lake Nojiri from Summit' },
  'madarao:resort-from-north': { ja: '北側から全景を望む', en: 'Resort Overview from North' },

  // karuizawa-prince
  'karuizawa-prince:asama-from-top': { ja: '山頂から浅間山を望む', en: 'Mt. Asama from Summit' },
  'karuizawa-prince:resort-from-north': { ja: '北側から全景を望む', en: 'Resort Overview from North' },

  // sapporo-kokusai
  'sapporo-kokusai:yoichi-from-top': { ja: '山頂から余市岳を望む', en: 'Mt. Yoichi from Summit' },
  'sapporo-kokusai:resort-from-east': { ja: '東側から全景を望む', en: 'Resort Overview from East' },

  // shiga-yokoteyama
  'shiga-yokoteyama:iwasuge-from-top': { ja: '横手山頂から岩菅山を望む', en: 'Mt. Iwasuge from Yokoteyama Summit' },
  'shiga-yokoteyama:resort-from-north': { ja: '北側から全景を望む', en: 'Resort Overview from North' },

  // takasu-dynaland
  'takasu-dynaland:bessan-from-top': { ja: '山頂から白山連峰を望む', en: 'Hakusan Range from Summit' },
  'takasu-dynaland:resort-from-east': { ja: '東側から全景を望む', en: 'Resort Overview from East' },

  // inawashiro
  'inawashiro:lake-from-top': { ja: '山頂から猪苗代湖を望む', en: 'Lake Inawashiro from Summit' },
  'inawashiro:bandai-from-base': { ja: '山麓から磐梯山を望む', en: 'Mt. Bandai from Base' },
  'inawashiro:resort-from-south': { ja: '南側から全景を望む', en: 'Resort Overview from South' },
};

const PEAK_NAME_I18N: Record<string, { ja: string; en: string }> = {
  苗場山: { ja: '苗場山', en: 'Mt. Naeba' },
  白神岳: { ja: '白神岳', en: 'Mt. Shirakami' },
  イルムケップ山: { ja: 'イルムケップ山', en: 'Mt. Irumukeppu' },
  白馬岳: { ja: '白馬岳', en: 'Mt. Shirouma' },
  鹿島槍ヶ岳: { ja: '鹿島槍ヶ岳', en: 'Mt. Kashimayari' },
  栗駒山: { ja: '栗駒山', en: 'Mt. Kurikoma' },
  岩手山: { ja: '岩手山', en: 'Mt. Iwate' },
  乗鞍岳: { ja: '乗鞍岳', en: 'Mt. Norikura' },
  余市岳: { ja: '余市岳', en: 'Mt. Yoichi' },
  芦別岳: { ja: '芦別岳', en: 'Mt. Ashibetsu' },
};

/**
 * Localized sub-area region names (used in multi-area resorts).
 */
const REGION_NAMES: Record<string, LocalizedText> = {
  安努普利: { ja: 'アンヌプリ', en: 'Annupuri' },
  二世谷村: { ja: 'ニセコビレッジ', en: 'Niseko Village' },
  比羅夫: { ja: '比羅夫', en: 'Hirafu' },
  花園: { ja: '花園', en: 'Hanazono' },
  '姿見・高山區': { ja: '姿見・高山エリア', en: 'Sugatami / Alpine Zone' },
  '山麓・林間區': { ja: '山麓・林間エリア', en: 'Base / Forest Zone' },
  '苗場 (Naeba)': { ja: '苗場', en: 'Naeba' },
  '田代 (Tashiro)': { ja: '田代', en: 'Tashiro' },
  '神樂 (Kagura)': { ja: 'かぐら', en: 'Kagura' },
  '三俣 (Mitsumata)': { ja: '三俣', en: 'Mitsumata' },
  五龍: { ja: '五竜', en: 'Goryu' },
  '47': { ja: 'Hakuba47', en: 'Hakuba47' },
  燒額山: { ja: '焼額山', en: 'Yakebitaiyama' },
  奧志賀: { ja: '奥志賀', en: 'Okushiga' },
  一之瀬鑽石: { ja: '一の瀬ダイヤモンド', en: 'Ichinose Diamond' },
  一之瀬家族: { ja: '一の瀬ファミリー', en: 'Ichinose Family' },
  高天ヶ原クワッド山頂: { ja: '高天ヶ原クワッド山頂', en: 'Takamagahara Summit' },
  東館山: { ja: '東館山', en: 'Higashidateyama' },
  蓮池: { ja: '蓮池', en: 'Hasuike' },
  杉之原: { ja: '杉ノ原', en: 'Suginohara' },
  池之平: { ja: '池の平', en: 'Ikenotaira' },
  石打丸山: { ja: '石打丸山', en: 'Ishiuchi Maruyama' },
  'GALA 湯澤': { ja: 'GALA湯沢', en: 'GALA Yuzawa' },
  湯澤高原: { ja: '湯沢高原', en: 'Yuzawa Kogen' },
  高鷲冰雪公園: { ja: '高鷲スノーパーク', en: 'Takasu Snow Park' },
  Dynaland: { ja: 'ダイナランド', en: 'Dynaland' },
  'マザーゾーン (飯店前)': { ja: 'マザーゾーン', en: 'Mother Zone' },
  'パノラマゾーン (全景區)': { ja: 'パノラマゾーン', en: 'Panorama Zone' },
  'フォレストゾーン (大別當・森林區)': { ja: 'フォレストゾーン', en: 'Forest Zone' },
  'アクティブゾーン (當間區)': { ja: 'アクティブゾーン', en: 'Active Zone' },
};

export function getLocalizedRouteName(
  resortId: string,
  routeId: string,
  defaultName: string,
  locale: SupportedLocale,
): string {
  const entry = ROUTE_NAMES[`${resortId}:${routeId}`];
  if (!entry) return defaultName;
  if (locale === 'zh-TW') return entry['zh-TW'] ?? defaultName;
  return locale === 'ja' ? entry.ja : entry.en;
}

export function getLocalizedViewLabel(
  resortId: string,
  viewId: string,
  defaultLabel: string,
  locale: SupportedLocale,
): string {
  if (locale === 'zh-TW') return defaultLabel;

  const exact = VIEW_LABELS[`${resortId}:${viewId}`];
  if (exact) return locale === 'ja' ? exact.ja : exact.en;

  // Generic patterns shared across newer resorts
  if (viewId === 'resort-from-valley') {
    return locale === 'ja' ? '山麓から全エリアを望む' : locale === 'fr' ? 'Vue d’ensemble depuis la vallée' : 'Full Resort View from Base';
  }
  if (viewId === 'side-panorama') {
    return locale === 'ja' ? 'サイドパノラマ視点' : locale === 'fr' ? 'Panorama latéral' : 'Side Panorama View';
  }
  if (viewId === 'peak-from-top') {
    const m = defaultLabel.match(/^從山頂遠眺(.+)$/);
    if (m) {
      const peak = PEAK_NAME_I18N[m[1]];
      if (peak) {
        return locale === 'ja'
          ? `山頂から${peak.ja}を望む`
          : locale === 'fr'
            ? `${peak.en} depuis le sommet`
            : `${peak.en} from Summit`;
      }
    }
    return locale === 'ja' ? '山頂からの眺望' : locale === 'fr' ? 'Panorama du sommet' : 'Summit Panorama';
  }
  return defaultLabel;
}

export function getLocalizedRegionName(
  regionName: string,
  locale: SupportedLocale,
): string {
  if (locale === 'zh-TW') return regionName;
  const entry = REGION_NAMES[regionName];
  if (!entry) return regionName;
  return locale === 'ja' ? entry.ja : entry.en;
}

interface LocalizedSpotEntry {
  title: string;
  body: string;
  resortName?: string;
}

/**
 * Localized nearby spot content keyed by spot ID.
 * Covers all 37 spots in resortsCatalog.json.
 */
const SPOT_I18N: Record<string, { ja: LocalizedSpotEntry; en: LocalizedSpotEntry }> = {
  // asahidake
  'asahidake-summit': {
    ja: {
      title: '北海道最高峰・旭岳（2,291 m）',
      body: '大雪山連峰の主峰で標高2,291 m、北海道最高峰。冬季は極めて乾燥したパウダースノーと雄大な火山地形で知られています。',
    },
    en: {
      title: 'Mt. Asahidake (2,291 m) — Highest Peak in Hokkaido',
      body: 'The main peak of the Daisetsuzan range and the highest mountain in Hokkaido at 2,291 m, famous in winter for ultra-dry powder snow and dramatic volcanic terrain.',
    },
  },
  'asahidake-sugatami': {
    ja: {
      title: '姿見の池と地獄谷噴気孔',
      body: '姿見駅（1,600 m）そばの高山火山地形。一年中噴煙を上げる地獄谷の噴気孔や雪に覆われた火口湖を間近に望めます。',
    },
    en: {
      title: 'Sugatami Pond & Jigokudani Fumaroles',
      body: 'Alpine volcanic terrain right beside Sugatami Station (1,600 m), offering close-up views of year-round steaming fumaroles and snow-covered volcanic ponds.',
    },
  },
  'asahidake-onsen': {
    ja: {
      title: '旭岳温泉郷',
      body: '山麓駅（1,100 m）そばの秘湯温泉街。複数の山岳温泉ホテルと登山口が集まっています。',
    },
    en: {
      title: 'Asahidake Onsen Village',
      body: 'A secluded hot-spring village next to the base station (1,100 m), home to mountain onsen hotels and trailheads.',
    },
  },

  // naeba
  'naeba-dragondola': {
    ja: {
      title: 'ドラゴンドラ（5,481 m）',
      body: '日本最長のゴンドラ（全長約5.5 km）。苗場と田代高原を結び、途中では二居湖や清津川の渓谷を眼下に望めます。',
    },
    en: {
      title: 'Dragondola (5,481 m)',
      body: 'Japan\'s longest gondola at nearly 5.5 km, linking Naeba and the Tashiro Plateau with aerial views over Lake Futai and the Kiyotsu River gorge.',
    },
  },
  'kagura-main-summit': {
    ja: {
      title: 'かぐら高標高パウダーエリア（1,845 m）',
      body: '越後湯沢エリアで最も標高が高く、シーズンも最長（11月下旬〜5月下旬）のパウダー＆春雪の聖地です。',
    },
    en: {
      title: 'Kagura High-Altitude Powder Zone (1,845 m)',
      body: 'The highest-elevation area in Echigo-Yuzawa, known for deep powder and the longest season running from late November to late May.',
    },
  },

  // joetsu-kokusai
  'joetsu-green-plaza': {
    ja: {
      title: 'ホテルグリーンプラザ上越',
      body: '上越国際のランドマークとなる赤い屋根のヨーロピアンリゾートホテル。マザーゾーンのゲレンデと温泉大浴場に直結しています。',
    },
    en: {
      title: 'Hotel Green Plaza Joetsu',
      body: 'The iconic red-roofed European-style resort hotel of Joetsu Kokusai, offering ski-in/ski-out access to the Mother Zone and hot-spring baths.',
    },
  },
  'joetsu-atema-summit': {
    ja: {
      title: '当間山頂（1,017 m）',
      body: 'スキー場西側の最高地点。晴れた日には越後三山（八海山・越後駒ヶ岳・中ノ岳）や谷川連峰を望めます。',
    },
    en: {
      title: 'Atema Summit (1,017 m)',
      body: 'The highest point on the west side of the resort, offering clear-day views of the Echigo Sanzan peaks (Hakkaisan, Echigo-Komagatake, Nakanodake) and the Tanigawa range.',
    },
  },

  // iwappara
  'iwappara-wide-burn': {
    ja: {
      title: '超ワイド一枚バーンと飯士山',
      body: '飯士山の南斜面に広がり、最大幅200 mの開放的な緩斜面と谷川連峰を正面に望む絶景で知られています。',
    },
    en: {
      title: 'Ultra-Wide Open Slope & Mt. Iiji',
      body: 'Set on the southern slope of Mt. Iiji, famous for its wide-open gentle runs up to 200 m across and unobstructed views of the Tanigawa range.',
    },
  },

  // aomori-spring
  'aomori-spring-iwaki': {
    ja: {
      title: '津軽富士・岩木山の北斜面',
      body: '岩木山の北斜面に位置し、ゴンドラで標高921 mまで直行。日本海と津軽平野を遠望できます。',
    },
    en: {
      title: 'North Slope of Mt. Iwaki (Tsugaru Fuji)',
      body: 'Located on the northern slope of Mt. Iwaki, where the gondola reaches 921 m with sweeping views of the Sea of Japan and the Tsugaru Plain.',
    },
  },

  // kamui-ski-links
  'kamui-summit': {
    ja: {
      title: 'カムイ山頂（751 m）パウダー＆ツリーラン',
      body: '旭川近郊を代表するパウダースポット。非圧雪のツリーランや全長4 kmのパノラマ初級コースが魅力です。',
    },
    en: {
      title: 'Kamui Summit (751 m) Powder & Tree Zone',
      body: 'Asahikawa\'s premier powder destination, offering abundant ungroomed tree runs alongside a 4 km panoramic beginner trail.',
    },
  },

  // santa-present-park
  'santa-nicolas-tower': {
    ja: {
      title: 'ニコラス展望タワーと旭川夜景',
      body: '旭川市街から車でわずか15分。ナイター滑走では旭川盆地のきらめく夜景を一望できます。',
    },
    en: {
      title: 'Nicolas Observation Tower & Asahikawa Night View',
      body: 'Just 15 minutes from downtown Asahikawa, offering panoramic views over the illuminated Asahikawa Basin during night skiing.',
    },
  },

  // hakuba-norikura
  'hakunori-alps-hotel': {
    ja: {
      title: '白馬アルプスホテルと温泉',
      body: 'ゲレンデ山麓に位置し、天然のナトリウム炭酸水素塩泉を完備。山頂コースで白馬コルチナと行き来できます。',
    },
    en: {
      title: 'Hakuba Alps Hotel & Onsen',
      body: 'Located at the base of the slopes with natural bicarbonate hot springs, and linked at the summit to Hakuba Cortina.',
    },
  },

  // hakuba-cortina
  'cortina-green-plaza': {
    ja: {
      title: 'ホテルグリーンプラザ白馬',
      body: 'ボウル状地形のベースに建つ赤い屋根のランドマークホテル。白馬コルチナは日本トップクラスの積雪量と公式開放ツリーランで知られます。',
    },
    en: {
      title: 'Hotel Green Plaza Hakuba',
      body: 'The landmark red-roofed hotel at the bottom of the bowl. Hakuba Cortina is famed for some of Japan\'s heaviest snowfall and officially open tree-run powder zones.',
    },
  },

  // kashimayari
  'kashimayari-nakatsuna': {
    ja: {
      title: '鹿島槍ヶ岳と仁科三湖の眺望',
      body: '白馬バレー南側の人気スキー場。山頂から青木湖・中綱湖を見下ろし、北アルプス連峰を仰ぎ見ることができます。',
    },
    en: {
      title: 'Views of Mt. Kashimayari & the Nishina Lakes',
      body: 'A popular resort in southern Hakuba Valley where the summit overlooks Lakes Aoki and Nakatsuna beneath the Northern Japanese Alps.',
    },
  },

  // jigatake
  'jigatake-family': {
    ja: {
      title: '北アルプス山麓のワイドな初心者ゲレンデ',
      body: '大町盆地に向いた広々とした一枚バーン。緩やかな斜度と見通しの良さで、初心者やファミリーに最適です。',
    },
    en: {
      title: 'Wide Beginner Slope at the Foot of the Northern Alps',
      body: 'A spacious single-face slope facing the Omachi Basin, with gentle grades and great visibility ideal for beginners and families.',
    },
  },

  // muikamachi-hakkaisan
  'hakkaisan-ropeway': {
    ja: {
      title: '八海山ロープウェー山頂駅（1,147 m）',
      body: '81人乗りの大型ロープウェーで約5分で山頂へ。標高差800 m超のロングな深雪・急斜面コースが魅力です。',
    },
    en: {
      title: 'Hakkaisan Ropeway Summit Station (1,147 m)',
      body: 'An 81-passenger ropeway climbs to the summit in 5 minutes, unlocking over 800 m of vertical drop with deep powder and steep terrain.',
    },
  },

  // geto-kogen
  'geto-treerun': {
    ja: {
      title: '本州屈指の豪雪・ツリーランの聖地',
      body: '本州有数の豪雪地帯。2本のゴンドラと10か所以上の公式ブナ原生林ツリーランエリアを備えています。',
    },
    en: {
      title: 'Heavy-Snow Tree Run Mecca',
      body: 'One of Honshu\'s snowiest regions, featuring two gondolas and more than a dozen officially managed old-growth beech tree-run zones.',
    },
  },

  // shizukuishi
  'shizukuishi-iwatesan': {
    ja: {
      title: '1993年世界選手権コースと岩手山の大パノラマ',
      body: 'アルペンスキー世界選手権の開催地。高倉山の斜面正面から東北の名峰・岩手山を仰ぎ見られます。',
    },
    en: {
      title: '1993 World Championships Course & Mt. Iwate Panorama',
      body: 'Host of the 1993 Alpine Ski World Championships, with direct front-facing views of Mt. Iwate from the slopes of Mt. Takakura.',
    },
  },

  // hakkoda
  'hakkoda-juhyo': {
    ja: {
      title: '田茂萢岳山頂の樹氷群（1,324 m）',
      body: '八甲田ロープウェーで山頂公園駅へ直行。冬は壮大な樹氷（スノーモンスター）の間を縫うロングパウダーコースを楽しめます。',
    },
    en: {
      title: 'Snow Monsters on Mt. Tamoyachi Summit (1,324 m)',
      body: 'Take the Hakkoda Ropeway straight to Summit Park Station to ski long natural powder runs weaving among towering snow monsters.',
    },
  },

  // otaru-tenguyama
  'otaru-tenguyama-view': {
    ja: {
      title: '北海道三大夜景・小樽港展望台',
      body: '滑走中に小樽市街・小樽港・石狩湾を一望できる、北海道でも歴史の長いクラシックなスキー場です。',
    },
    en: {
      title: 'Otaru Port Lookout (One of Hokkaido\'s Top 3 Night Views)',
      body: 'One of Hokkaido\'s oldest classic ski areas, offering sweeping views of Otaru City, Otaru Port, and Ishikari Bay right from the runs.',
    },
  },

  // yuzawa-snow-link
  'yuzawa-kogen-ropeway': {
    ja: {
      title: '世界最大級166人乗りロープウェイと高原パノラマ',
      body: '越後湯沢温泉街から約7分で標高1,000 mの高原エリアへ。湯沢盆地と谷川連峰を見渡せます。',
    },
    en: {
      title: '166-Passenger Ropeway & Plateau Panorama',
      body: 'One of the world\'s largest ropeways climbs from Echigo-Yuzawa Onsen town to the 1,000 m plateau in 7 minutes, overlooking the Yuzawa Basin and Tanigawa range.',
    },
  },

  // kandatsu
  'kandatsu-base': {
    ja: {
      title: '神立の湯とナイター・パーク',
      body: '湯沢ICから車で約3分。充実のスノーパーク、早いシーズンイン、週末オールナイト営業で人気です。',
    },
    en: {
      title: 'Kandatsu-no-Yu Onsen & Night Park',
      body: 'Just 3 minutes from Yuzawa IC, popular for its progressive terrain parks, early season opening, and weekend all-night skiing.',
    },
  },

  // naspa-ski-garden
  'naspa-new-otani': {
    ja: {
      title: 'NASPAニューオータニ リゾートホテル',
      body: '国内では希少なスキー専用ゲレンデ。ホテルはコースと温泉大浴場に直結しています。',
    },
    en: {
      title: 'NASPA New Otani Resort Hotel',
      body: 'One of Japan\'s rare ski-only resorts, featuring direct ski-in/ski-out hotel access and spacious hot-spring baths.',
    },
  },

  // nakazato-snow-wood
  'nakazato-angel-grandia': {
    ja: {
      title: 'エンゼルグランディア越後中里（ゲレンデ直結）',
      body: '越後中里・湯沢中里に隣接し、ホテル目の前はファミリーや初心者に優しい広々とした緩斜面です。',
    },
    en: {
      title: 'Angel Grandia Echigo-Nakazato (Ski-In/Out)',
      body: 'Adjacent to Echigo-Nakazato and Yuzawa Nakazato, opening directly onto wide, gentle slopes ideal for families and first-timers.',
    },
  },

  // yuzawa-park
  'yuzawa-park-hotel': {
    ja: {
      title: '湯沢パークホテル',
      body: 'ホテル直結で緩中斜面が充実。落ち着いた雰囲気の中、初心者やファミリーでも安心して楽しめます。',
    },
    en: {
      title: 'Yuzawa Park Hotel',
      body: 'A ski-in/ski-out hotel fronting a varied mix of gentle and intermediate slopes in a relaxed, family- and beginner-friendly setting.',
    },
  },

  // maiko
  'maiko-gondola': {
    ja: {
      title: '舞子・長峰・奥添地の3エリア',
      body: '塩沢石打ICから車で1分。長峰ゴンドラを使えば最長約6 kmのロングランが楽しめます。',
    },
    en: {
      title: 'Maiko, Nagamine & Okusoji Three Areas',
      body: 'Just 1 minute from Shiozawa-Ishiuchi IC. Ride the Nagamine Gondola for a continuous run of up to 6 km.',
    },
  },

  // mount-racey
  'mount-racey-summit': {
    ja: {
      title: '冷水山山頂（702 m）と夕張パウダー',
      body: '北海道夕張市にあり、最大斜度43度のカービングラインなど中上級コースと乾いた内陸パウダースノーが魅力です。',
    },
    en: {
      title: 'Mt. Hiyamizu Summit (702 m) & Yubari Powder',
      body: 'Located in Yubari, Hokkaido, known for dry inland powder and challenging steep runs including the extreme 43-degree Carving Line.',
    },
  },

  // sandanyama
  'sandanyama-summit': {
    ja: {
      title: '三段山山頂（1,748 m）',
      body: '北海道道央を代表するバックカントリーの聖地。白銀荘や十勝岳温泉から登攀し、標高帯ごとに一段〜三段と呼ばれ、乾いた内陸パウダーと開けたツリーランが魅力です。',
    },
    en: {
      title: 'Mt. Sandanyama Summit (1,748 m)',
      body: 'A classic central Hokkaido backcountry destination accessed from Shiroganeso or Tokachidake Onsen. Known for its three-tier slopes, dry inland powder, and open glades.',
    },
  },
  'sandanyama-ryounkaku': {
    ja: {
      title: '湯元 凌雲閣（十勝岳温泉 1,280 m）',
      body: '北海道最高所の温泉宿で、安政火口・上ホロカメットク山・富良野岳方面へ向かう登山・BCの主要拠点です。',
    },
    en: {
      title: 'Yumoto Ryounkaku (Tokachidake Onsen, 1,280 m)',
      body: 'Hokkaido’s highest hot spring inn and a key trailhead base for Ansei Crater, Mt. Kamihorokamettoku, and Mt. Furanodake.',
    },
  },
  'sandanyama-shiroganeso': {
    ja: {
      title: '吹上温泉保養センター 白銀荘',
      body: '三段山バックカントリーで最も有名な拠点・温泉施設。冬季はここから定番の三段山ルートへ直接アプローチできます。',
    },
    en: {
      title: 'Fukiage Onsen Shiroganeso',
      body: 'The most iconic backcountry base and hot spring lodge for Mt. Sandanyama, offering direct winter access to the classic Sandanyama skin track.',
    },
  },
  'sandanyama-kamihoro-hut': {
    ja: {
      title: '上ホロカメットク山（1,920 m）・避難小屋',
      body: '十勝岳連峰の主稜線に位置し、北側には迫力ある安政火口や爆裂火口地形が広がる展望ピークです。',
    },
    en: {
      title: 'Mt. Kamihorokamettoku (1,920 m) & Refuge Hut',
      body: 'Set along the main Tokachidake ridge with sweeping alpine views overlooking the dramatic Ansei Crater and volcanic gullies.',
    },
  },
  'sandanyama-furanodake': {
    ja: {
      title: '富良野岳（1,912 m）と三峰山',
      body: '十勝岳連峰南端の名峰。冬季は上ホロ分岐や複数の沢・滝を越える長大な高山BCルートとして知られます。',
    },
    en: {
      title: 'Mt. Furanodake (1,912 m) & Mt. Sanpo',
      body: 'A prominent peak at the southern end of the Tokachidake range, offering big alpine touring terrain past Kamihoro junction and valley waterfalls.',
    },
  },
  'sandanyama-crater': {
    ja: {
      title: '十勝岳 62-Ⅱ 火口・噴気孔群',
      body: '活火山・十勝岳の現役噴気火口群。冬季は白雪と立ち上る噴煙が織りなすダイナミックな火山景観を楽しめます。',
    },
    en: {
      title: 'Tokachidake 62-II Crater & Fumaroles',
      body: 'Active fumaroles and volcanic vents on Mt. Tokachidake, creating a striking winter landscape of snowfields and rising volcanic steam.',
    },
  },
  'mt-yotei-crater': {
    ja: {
      title: '羊蹄山山頂・火口（1,898 m）',
      body: 'ニセコの向かいにそびえる独立成層火山。360°の放射状ルートと直径約700mの山頂火口（お鉢）滑走で世界的に有名です。',
    },
    en: {
      title: 'Mt. Yotei Summit & Crater (1,898 m)',
      body: 'An iconic stratovolcano facing Niseko, famous for 360-degree touring lines and descents inside the 700 m summit crater.',
    },
  },
  'mt-yotei-hirafu-trailhead': {
    ja: {
      title: '半月湖・比羅夫登山口',
      body: '冬季に最も人気のある西面の入山口。樹林の尾根を登り詰めるとニセコ連峰を一望できます。',
    },
    en: {
      title: 'Hangetsuko / Hirafu Trailhead',
      body: 'The most popular winter western trailhead, ascending forested ridges with views across the Niseko range.',
    },
  },
  'niseko-goshiki-onsen': {
    ja: {
      title: '五色温泉郷（750 m）',
      body: 'アンヌプリとイワオヌプリの間に湧く秘湯。ニセコ西側の純バックカントリーエリアへの定番拠点です。',
    },
    en: {
      title: 'Goshiki Onsen (750 m)',
      body: 'A secluded hot spring nestled between Annupuri and Iwaonupuri, serving as the classic base for western Niseko backcountry touring.',
    },
  },
  'niseko-goshiki-chisenupuri': {
    ja: {
      title: 'チセヌプリ（1,134 m）・イワオヌプリ',
      body: '旧チセヌプリスキー場跡を含む純BCエリア。美しい白樺ツリーランと深雪のボウル地形が魅力です。',
    },
    en: {
      title: 'Mt. Chisenupuri (1,134 m) & Iwaonupuri',
      body: 'A pure backcountry zone encompassing the former Chisenupuri ski area, known for birch glades and deep powder bowls.',
    },
  },
  'shiribetsudake-summit': {
    ja: {
      title: '尻別岳山頂（1,107 m）',
      body: 'ルスツ向かいの独立峰。日帰りで登りやすく、羊蹄山を望む北西斜面のボウル状パウダーが人気です。',
    },
    en: {
      title: 'Mt. Shiribetsu Summit (1,107 m)',
      body: 'A standalone peak across from Rusutsu, prized for accessible day tours and northwest powder bowls facing Mt. Yotei.',
    },
  },
  'nissho-pass-pekerebetsu': {
    ja: {
      title: 'ペケレベツ岳（1,532 m）',
      body: '国道274号日勝峠から標高1,000mでアプローチでき、乾いた十勝パウダーと開けた尾根が楽しめます。',
    },
    en: {
      title: 'Mt. Pekerebetsu (1,532 m)',
      body: 'Direct access from Route 274 at 1,000 m leads to open ridgelines and dry Tokachi powder.',
    },
  },
  'rishirizan-summit': {
    ja: {
      title: '利尻山山頂（1,721 m）',
      body: '日本最北の「Ski to the Sea」独立火山島。放射状の深い沢筋と海を望む壮大な景観が圧巻です。',
    },
    en: {
      title: 'Mt. Rishiri Summit (1,721 m)',
      body: 'Japan’s northernmost “Ski to the Sea” volcanic island, featuring dramatic radial gullies and sweeping ocean views.',
    },
  },
  'mt-iwaki-summit': {
    ja: {
      title: '岩木山山頂（1,625 m）',
      body: '青森最高峰の独立火山。春の津軽岩木スカイライン開通後は八合目から長大な春雪ボウル滑走が楽しめます。',
    },
    en: {
      title: 'Mt. Iwaki Summit (1,625 m)',
      body: 'Aomori’s highest standalone volcano, offering long spring corn bowls once the Tsugaru Iwaki Skyline opens.',
    },
  },
  'hachimantai-summit': {
    ja: {
      title: '八幡平山頂と樹氷原（1,613 m）',
      body: '八甲田と並ぶ東北のパウダー＆樹氷の名所。旧スキー場跡も含め広大な樹林帯と緩斜面が広がります。',
    },
    en: {
      title: 'Hachimantai Summit & Snow Monsters (1,613 m)',
      body: 'Renowned alongside Hakkoda for dry Tohoku powder and rime-covered trees across expansive glades and gentle alpine terrain.',
    },
  },
  'hachimantai-toshichi': {
    ja: {
      title: '藤七温泉・アスピーテライン',
      body: '東北最高所の秘湯温泉。春の雪の回廊開通後は春雪BCの人気拠点となります。',
    },
    en: {
      title: 'Toshichi Onsen & Aspite Line',
      body: 'Tohoku’s highest hot spring and a popular spring touring trailhead along the Aspite Line.',
    },
  },
  'akita-komagatake-summit': {
    ja: {
      title: '秋田駒ヶ岳・男女岳（1,637 m）',
      body: '乳頭温泉郷や田沢湖の背後にそびえ、火口地形と秘湯を同時に楽しめる名峰です。',
    },
    en: {
      title: 'Mt. Akita-Komagatake (1,637 m)',
      body: 'Rising above Nyuto Onsen and Lake Tazawa, pairing volcanic crater terrain with classic Tohoku hot springs.',
    },
  },
  'mt-chokai-summit': {
    ja: {
      title: '鳥海山 新山・七高山（2,236 m）',
      body: '東北春雪BCの王者（4〜6月）。鳥海ブルーライン開通後は標高差1,000m超の大斜面と日本海の絶景が広がります。',
    },
    en: {
      title: 'Mt. Chokai (2,236 m)',
      body: 'King of Tohoku spring touring (April–June), offering 1,000 m+ descents overlooking the Sea of Japan.',
    },
  },
  'azuma-jododaira-spot': {
    ja: {
      title: '一切経山（1,949 m）・浄土平',
      body: '春の磐梯吾妻スカイライン開通後、標高1,600mの浄土平から火山口や五色沼を望む春雪斜面へアクセスできます。',
    },
    en: {
      title: 'Mt. Issaikyo (1,949 m) & Jododaira',
      body: 'Spring access via Bandai-Azuma Skyline opens scenic crater views and expansive corn-snow slopes.',
    },
  },
  'mt-shibutsu-summit': {
    ja: {
      title: '至仏山山頂（2,228 m）',
      body: '毎年4月下旬〜5月初旬の短期間のみ開放。鳩待峠や尾瀬ヶ原側からの春雪大斜面が魅力です。',
    },
    en: {
      title: 'Mt. Shibutsu Summit (2,228 m)',
      body: 'Open briefly in late April and early May for classic Golden Week spring descents above Oze National Park.',
    },
  },
  'tateyama-murodo-base': {
    ja: {
      title: '室堂平（2,450 m）・雷鳥沢',
      body: '日本随一の純BC聖地（11月初雪・4〜6月春雪）。立山三山・御山谷・広大なカール地形が目の前に広がります。',
    },
    en: {
      title: 'Murodo Plateau (2,450 m) & Raichozawa',
      body: 'Japan’s premier alpine touring destination for November powder and spring corn, surrounded by Tateyama’s glacial bowls.',
    },
  },
  'tateyama-oyama-summit': {
    ja: {
      title: '立山・雄山（3,003 m）',
      body: '立山連峰を代表する主峰。剱岳や日本海を望む北アルプス屈指の高山BCステージです。',
    },
    en: {
      title: 'Mt. Oyama / Tateyama (3,003 m)',
      body: 'The signature peak of the Tateyama range, delivering big-mountain alpine lines with views of Mt. Tsurugi.',
    },
  },
  'shiroumadake-summit': {
    ja: {
      title: '白馬岳（2,932 m）・白馬大雪渓',
      body: '日本三大雪渓の一つ。猿倉から雄大な大雪渓を登る北アルプス定番のロング春雪ルートです。',
    },
    en: {
      title: 'Mt. Shirouma (2,932 m) & Daisekkei',
      body: 'One of Japan’s three great snowfields, offering a classic long-distance spring alpine tour from Sarukura.',
    },
  },
  'mt-norikura-kengamine': {
    ja: {
      title: '乗鞍岳・剣ヶ峰（3,026 m）',
      body: '最も親しみやすい3,000m級BC名山。乗鞍高原から位ヶ原・大雪渓を経て広大なボウル地形へ続きます。',
    },
    en: {
      title: 'Mt. Norikura / Kengamine (3,026 m)',
      body: 'Japan’s most accessible 3,000 m touring mountain, linking Kurai-ga-hara glades with the sweeping Daisekkei bowl.',
    },
  },
  'kisokomagatake-cirque': {
    ja: {
      title: '千畳敷カール（2,612 m）・駒ヶ岳ロープウェイ',
      body: 'ロープウェイで標高2,612mの壮麗な氷河圏谷へ直結。宝剣岳の岩壁に囲まれた迫力ある春雪エリアです。',
    },
    en: {
      title: 'Senjojiki Cirque (2,612 m) & Ropeway',
      body: 'Direct ropeway access to a dramatic glacial cirque ringed by Mt. Hoken’s granite walls.',
    },
  },
  'mt-fuji-summit': {
    ja: {
      title: '富士山山頂・剣ヶ峰（3,776 m）',
      body: '日本最高峰の春雪滑降ステージ。吉田大沢・富士宮口・宝永火口など桁違いの標高差を誇ります。',
    },
    en: {
      title: 'Mt. Fuji Summit / Kengamine (3,776 m)',
      body: 'Japan’s highest mountain ski descent, featuring massive vertical relief across Yoshida-Osawa and Hoei Crater.',
    },
  },
  'mt-daisen-summit': {
    ja: {
      title: '大山・弥山と元谷（1,709 m）',
      body: '西日本随一の独立火山BC（北壁・元谷）。日本海と弓ヶ浜を望む峻峭な山容が特徴です。',
    },
    en: {
      title: 'Mt. Daisen / Misen & Motodani (1,709 m)',
      body: 'Western Japan’s flagship volcano tour, boasting dramatic north-face terrain overlooking the Sea of Japan.',
    },
  },
};

export interface SpotLike {
  id: string;
  title: string;
  body: string;
  resortName?: string;
  photo?: { url: string; alt: string } | null;
  lang?: string;
  [key: string]: unknown;
}

export function localizeSpot<T extends SpotLike>(
  spot: T,
  locale: SupportedLocale,
): T {
  const htmlLang = locale === 'zh-TW' ? 'zh-Hant' : locale;
  if (locale === 'zh-TW') {
    return {
      ...spot,
      lang: htmlLang,
    };
  }
  const entry = SPOT_I18N[spot.id]?.[locale === 'fr' ? 'en' : locale];
  if (!entry) {
    return {
      ...spot,
      lang: htmlLang,
    };
  }
  return {
    ...spot,
    title: entry.title,
    body: entry.body,
    resortName:
      spot.resortName !== undefined
        ? (entry.resortName ?? spot.resortName)
        : spot.resortName,
    photo: spot.photo
      ? {
          ...spot.photo,
          alt: entry.title,
        }
      : spot.photo,
    lang: htmlLang,
  };
}
