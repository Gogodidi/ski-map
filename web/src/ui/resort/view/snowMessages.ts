import type { SupportedLocale } from '../../locales.ts';

export interface SnowMessages {
  tab: string;
  title: string;
  depth: string;
  fresh: string;
  avalanche: string;
  /** Level 1 to 5 in words. */
  levels: [string, string, string, string, string];
  avalancheNote: string;
  lastSnow: string;
  groomed: string;
  webcams: string;
  allWebcams: string;
  website: string;
  noData: string;
  loading: string;
  /** Both times: when we read it, and what the website shows. */
  updated: string;
  /** The website shows no time. */
  read: string;
  old: string;
}

export const SNOW_MESSAGES: Record<SupportedLocale, SnowMessages> = {
  'zh-TW': {
    tab: '雪況',
    title: '今日雪況',
    depth: '積雪',
    fresh: '新雪',
    avalanche: '雪崩風險',
    levels: ['低', '中等', '顯著', '高', '極高'],
    avalancheNote: '雪崩風險是官方發布的等級，不能代替現場判斷。離開雪道前，請看現場告示並詢問巡邏隊。',
    lastSnow: '最近降雪 {{day}}',
    groomed: '最近壓過雪的雪道',
    webcams: '攝影機',
    allWebcams: '全部攝影機',
    website: '{{resort}} 官網',
    noData: '沒有資料',
    loading: '正在讀取官網資料…',
    updated: '{{time}} 讀取（當地時間），官網標示 {{stated}} 更新',
    read: '{{time}} 讀取（當地時間）',
    old: '不是今天的資料',
  },
  ja: {
    tab: '雪の状況',
    title: '今日の雪の状況',
    depth: '積雪',
    fresh: '新雪',
    avalanche: '雪崩リスク',
    levels: ['低い', '留意', '警戒', '高い', '極めて高い'],
    avalancheNote: '雪崩リスクは公式発表の段階で、現場での判断の代わりにはなりません。コース外に出る前に、現地の掲示を見てパトロールに確認してください。',
    lastSnow: '最後の降雪 {{day}}',
    groomed: '最近圧雪したコース',
    webcams: 'ライブカメラ',
    allWebcams: 'すべてのカメラ',
    website: '{{resort}} 公式サイト',
    noData: '情報なし',
    loading: '公式サイトの情報を読み込み中…',
    updated: '{{time}} 取得（現地時間）。公式サイトの表示は {{stated}} 更新',
    read: '{{time}} 取得（現地時間）',
    old: '今日の情報ではありません',
  },
  en: {
    tab: 'Snow',
    title: 'Snow today',
    depth: 'Snow depth',
    fresh: 'Fresh snow',
    avalanche: 'Avalanche risk',
    levels: ['Low', 'Moderate', 'Considerable', 'High', 'Very high'],
    avalancheNote:
      'The avalanche risk is the official level. It does not replace judgement on the spot: before you leave the runs, read the signs and ask the ski patrol.',
    lastSnow: 'Last snowfall {{day}}',
    groomed: 'Recently groomed runs',
    webcams: 'Webcams',
    allWebcams: 'All webcams',
    website: '{{resort}} website',
    noData: 'No data',
    loading: 'Reading the resort websites…',
    updated: 'Read {{time}} (local time); the website shows {{stated}} as its update',
    read: 'Read {{time}} (local time)',
    old: 'Not from today',
  },
  fr: {
    tab: 'Neige',
    title: 'Neige du jour',
    depth: 'Hauteur de neige',
    fresh: 'Neige fraîche',
    avalanche: 'Risque d’avalanche',
    levels: ['Faible', 'Limité', 'Marqué', 'Fort', 'Très fort'],
    avalancheNote:
      'Le risque d’avalanche est l’indice officiel. Il ne remplace pas votre jugement sur place : avant de quitter les pistes, lisez les panneaux et demandez aux pisteurs.',
    lastSnow: 'Dernière chute {{day}}',
    groomed: 'Pistes damées récemment',
    webcams: 'Webcams',
    allWebcams: 'Toutes les webcams',
    website: 'Site de {{resort}}',
    noData: 'Pas de données',
    loading: 'Lecture des sites des stations…',
    updated: 'Lu {{time}} (heure locale) ; mise à jour affichée par le site : {{stated}}',
    read: 'Lu {{time}} (heure locale)',
    old: 'Pas d’aujourd’hui',
  },
};
