import type { SupportedLocale } from '../ui/locales.ts';

export const FEATURE_IDS = [
  '3d-resort',
  'terrain-analysis',
  'route-navigation',
  'explore-planner',
  'weather-forecast',
  'relive-season',
  'offline-recording',
  'team-ble',
  'safety-ar',
  'firebase-setup',
] as const;

export type FeatureId = (typeof FEATURE_IDS)[number];

export type PlatformSupport = 'both' | 'web' | 'app' | 'hybrid';

export type FirebaseDependency = 'none' | 'partial' | 'required';

export function isValidFeatureId(value: string | null | undefined): value is FeatureId {
  return typeof value === 'string' && (FEATURE_IDS as readonly string[]).includes(value);
}

export interface FeatureCta {
  label: string;
  action: 'resort' | 'explore' | 'download';
  resortId?: string;
}

export interface GuideSubStep {
  title: string;
  detail: string;
  code?: string;
}

export interface GuideSection {
  id: string;
  badge: string;
  title: string;
  lead?: string;
  bullets?: string[];
  steps?: GuideSubStep[];
  callout?: string;
}

export interface FeatureGuideItem {
  id: FeatureId;
  icon: string;
  platform: PlatformSupport;
  firebaseDependency: FirebaseDependency;
  firebaseNote?: string;
  title: string;
  shortTitle: string;
  tagline: string;
  summary: string;
  platformNote: string;
  highlights: string[];
  steps: { title: string; detail: string }[];
  guideSections?: GuideSection[];
  tips: string[];
  cta: FeatureCta;
}

export interface FirebaseAffectedItem {
  featureId: FeatureId;
  icon: string;
  title: string;
  requires: string;
  withoutFirebase: string;
  stillWorks: string;
}

export interface ComparisonRow {
  featureId: FeatureId;
  label: string;
  web: string;
  app: string;
  firebase: string;
}

export type FaqCategory = 'legal' | 'firebase' | 'usage' | 'privacy';

export interface FaqItem {
  id: string;
  category: FaqCategory;
  question: string;
  answer: string[];
  bullets?: string[];
  relatedFeatureId?: FeatureId;
  relatedFeatureLabel?: string;
}

export interface FeaturesGuideContent {
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  overviewTab: string;
  filterAll: string;
  filterWeb: string;
  filterApp: string;
  filterAppOnly: string;
  searchPlaceholder: string;
  searchEmpty: string;
  resetFiltersLabel: string;
  keyboardHint: string;
  platformLabels: Record<PlatformSupport, string>;
  platformSummary: Record<PlatformSupport, string>;
  firebaseLabels: Record<FirebaseDependency, string>;
  firebaseRequirementTitle: string;
  firebaseOpenSetupLabel: string;
  firebaseSectionTitle: string;
  firebaseSectionSubtitle: string;
  firebaseRequiresLabel: string;
  firebaseWithoutLabel: string;
  firebaseStillWorksLabel: string;
  firebaseSectionCtaLabel: string;
  firebaseAffectedItems: FirebaseAffectedItem[];
  openSubpageLabel: string;
  backToOverviewLabel: string;
  platformAvailabilityTitle: string;
  usageStepsTitle: string;
  tipsTitle: string;
  demoTitle: string;
  demoBadge: string;
  prevFeatureLabel: string;
  nextFeatureLabel: string;
  matrixTitle: string;
  matrixSubtitle: string;
  matrixColFeature: string;
  matrixColWeb: string;
  matrixColApp: string;
  matrixColFirebase: string;
  matrixRows: ComparisonRow[];
  faqTitle: string;
  faqSubtitle: string;
  faqCategoryLabels: Record<'all' | FaqCategory, string>;
  faqExpandAllLabel: string;
  faqCollapseAllLabel: string;
  faqItems: FaqItem[];
  feedbackTitle: string;
  feedbackSubtitle: string;
  feedbackBugLabel: string;
  feedbackBugSubject: string;
  feedbackBugBody: string;
  feedbackFeatureLabel: string;
  feedbackFeatureSubject: string;
  feedbackFeatureBody: string;
  feedbackEmailHint: string;
  feedbackCopyEmailLabel: string;
  feedbackCopiedLabel: string;
  features: FeatureGuideItem[];
}

const ZH_TW_CONTENT: FeaturesGuideContent = {
  heroEyebrow: 'WEB & MOBILE GUIDE',
  heroTitle: '功能介紹',
  heroSubtitle:
    '完整整理 3D Ski Resort Map 在網頁版（Web）與手機版（Android / iOS App）的 9 大核心功能，加上 1 篇「進階設定 - Firebase 連線」零基礎自建教學。點擊任一子頁面查看操作步驟、支援平台、Firebase 連線需求與互動 Demo。',
  overviewTab: '總覽',
  filterAll: '全部功能 (9)',
  filterWeb: 'Web 支援',
  filterApp: 'App 支援',
  filterAppOnly: '僅 App 專屬 (2)',
  searchPlaceholder: '搜尋功能或關鍵字（如 GPX、Firebase、Vercel、BLE、末班纜車）…',
  searchEmpty: '找不到符合「{{query}}」的功能，請嘗試其他關鍵字或重設篩選。',
  resetFiltersLabel: '重設篩選',
  keyboardHint: '提示：可用鍵盤 ← / → 切換功能子頁',
  platformLabels: {
    both: 'Web + App 皆可使用',
    web: 'Web 專屬',
    app: 'App 專屬（Android / iOS）',
    hybrid: 'Web 觀看 / App 完整功能',
  },
  platformSummary: {
    both: '雙平台完整同步支援，出門前用 Web 規劃、上山時用 App 離線操作。',
    web: '僅限網頁瀏覽器使用，適合行前大螢幕檢視與分享。',
    app: '需要手機硬體感測器（背景 GPS、BLE 藍牙、本機離線儲存），僅於 Android / iOS App 提供。',
    hybrid: '部分功能（如 AR 找山頭、平安回報發送與 SOS）為 App 專屬，親友追蹤畫面可直接透過 Web 瀏覽器即時開啟。',
  },
  firebaseLabels: {
    none: '免 Firebase',
    partial: '部分需 Firebase（無則降級）',
    required: '需 Firebase 連線（無則降級／無法使用）',
  },
  firebaseRequirementTitle: 'Firebase 連線需求與降級說明',
  firebaseOpenSetupLabel: '查看「進階設定 - Firebase 連線」完整教學 →',
  firebaseSectionTitle: '哪些功能需要 Firebase 連線？（無連線會降級或無法使用）',
  firebaseSectionSubtitle:
    '本專案大多數 3D 地圖、地形分析、離線紀錄與氣象預報皆完全免費且免 Firebase 即可運作。僅有下列 2 項「跨手機即時雲端同步」功能需要 Firebase；若未設定 Firebase，會自動降級為離線／展示模式或暫停即時連線。',
  firebaseRequiresLabel: '需要的 Firebase 服務',
  firebaseWithoutLabel: '沒有 Firebase 會怎樣',
  firebaseStillWorksLabel: '仍可離線正常使用的部分',
  firebaseSectionCtaLabel: '前往「進階設定 - Firebase 連線」免費自建教學 →',
  firebaseAffectedItems: [
    {
      featureId: 'team-ble',
      icon: '📡',
      title: '小隊即時定位與 BLE 藍牙安全繩',
      requires: 'Firebase Auth (Google 登入)、Cloud Firestore、Realtime Database、Cloud Storage 與 FCM 推播。',
      withoutFirebase:
        '降級為「離線展示模式（Offline Demo）」— 無法與真實雪友透過邀請碼／QR Code 跨手機即時共享位置、無法即時發布隊長路線、無法雲端合併多人軌跡與接收小隊推播（僅顯示內建模擬隊友）。',
      stillWorks: 'BLE 藍牙安全繩（近距離防走散警報）完全不需 Firebase 與網路，仍可正常使用。',
    },
    {
      featureId: 'safety-ar',
      icon: '🛟',
      title: '平安回報、緊急 SOS 與 AR 找山頭',
      requires: 'Firebase Realtime Database（VITE_FIREBASE_RTDB_URL）與匿名驗證（Anonymous Auth）。',
      withoutFirebase:
        '「平安回報即時 Web 追蹤」無法使用 — App 無法將即時座標上傳雲端，親友在瀏覽器打開 ?watch=<token> 追蹤頁會顯示「尚未設定 Firebase 即時資料庫」提示；僅保留手機本機倒數提醒。',
      stillWorks: '一鍵 SOS 座標求救簡訊與 AR 相機找山頭完全不需 Firebase，仍可完整使用。',
    },
  ],
  openSubpageLabel: '查看教學與 Demo →',
  backToOverviewLabel: '← 返回功能總覽',
  platformAvailabilityTitle: '支援平台說明',
  usageStepsTitle: '操作與使用方式',
  tipsTitle: '實用小提示',
  demoTitle: '互動 Demo 範例',
  demoBadge: 'LIVE DEMO',
  prevFeatureLabel: '← 上一個功能',
  nextFeatureLabel: '下一個功能 →',
  matrixTitle: 'Web vs. App 功能支援總表',
  matrixSubtitle: '一眼確認各項功能在網頁版、手機版的支援範圍與 Firebase 需求，點擊功能名稱可直接跳轉至對應子頁面。',
  matrixColFeature: '功能大項',
  matrixColWeb: '網頁版 (Web)',
  matrixColApp: '手機版 (Android / iOS)',
  matrixColFirebase: 'Firebase 連線需求',
  matrixRows: [
    { featureId: '3d-resort', label: '3D 滑雪場與 BC 野雪地圖', web: '✓ 線上串流載入（81 座）', app: '✓ 支援離線下載圖資包', firebase: '不需要' },
    { featureId: 'terrain-analysis', label: '3D 地形分析與雪況評估', web: '✓ 完整支援', app: '✓ 完整支援', firebase: '不需要' },
    { featureId: 'route-navigation', label: '3D 路徑規劃、導航與末班纜車', web: '✓ 規劃＋瀏覽器定位導航', app: '✓ 離線規劃＋背景導航', firebase: '不需要' },
    { featureId: 'explore-planner', label: '全日本探索地圖與登山規劃', web: '✓ 完整支援', app: '✓ 完整支援（可匯出離線）', firebase: '不需要' },
    { featureId: 'weather-forecast', label: '14 天雪況與氣象預報', web: '✓ 完整支援（含 2h 快取）', app: '✓ 完整支援（聯網更新）', firebase: '不需要' },
    { featureId: 'relive-season', label: '3D 軌跡回放與雪季熱力圖', web: '✓ 匯入 GPX / MP4 匯出', app: '✓ 直接回放本機滑行紀錄', firebase: '不需要' },
    { featureId: 'offline-recording', label: '離線圖資管理與 GPS 滑行紀錄', web: '— 僅支援即時定位檢視', app: '✓ App 專屬完整功能', firebase: '不需要' },
    { featureId: 'team-ble', label: '小隊即時定位與 BLE 安全繩', web: '— 不支援藍牙硬體連線', app: '✓ App 專屬完整功能', firebase: '部分需要（無則降級為展示模式；BLE 不需）' },
    { featureId: 'safety-ar', label: '平安回報、SOS 與 AR 找山頭', web: '◐ 親友可開 Web 追蹤頁', app: '✓ 平安回報發送・SOS・AR 全支援', firebase: '部分需要（無則 Web 追蹤無法使用；SOS/AR 不需）' },
    { featureId: 'firebase-setup', label: '進階設定 - Firebase 連線', web: '✓ Vercel 自建教學', app: '✓ APK / IPA 自建教學', firebase: '設定教學（免費 Spark 方案）' },
  ],
  faqTitle: '常見問題 (FAQ)',
  faqSubtitle: '整理授權與著作權、商業使用、Firebase 多人連線、改版相容性、離線功能與隱私等常見疑問。',
  faqCategoryLabels: {
    all: '全部 (23)',
    legal: '著作權與授權',
    firebase: '連線與改版相容',
    usage: '離線・安裝・雪場實務',
    privacy: '隱私與貢獻',
  },
  faqExpandAllLabel: '全部展開',
  faqCollapseAllLabel: '全部收合',
  faqItems: [
    {
      id: 'copyright-inspiration',
      category: 'legal',
      question: '這網頁和 APP 參考多項不同產品的功能設計，是否有侵權或抄襲問題？',
      answer: [
        '著作權保護的是「具體的表達形式」（例如原始碼、美術素材、UI 圖示、專有圖資與文案），並不保護「抽象的功能概念」（例如 3D 地形檢視、雪道導航、軌跡錄製、3D 回放或小隊定位等業界常見功能）。',
        '本專案的網頁端（Three.js + MapLibre GL JS）、Android（Kotlin）與 iOS（Swift）核心功能皆為獨立原創開發（clean-room 實作），並未使用其他商業產品的專有程式碼、素材或私密 API。',
      ],
      bullets: [
        '所有地形、空照、森林與圖資皆來自公開授權資料，並於 README 完整標註來源與條款：日本國土地理院 (GSI)、AWS Terrain Tiles (Terrarium)、Meta / WRI 1m Global Canopy Height、Copernicus Sentinel-2 L2A。',
        '底圖、雪道、纜車、步道與搜尋採用 OpenStreetMap (ODbL-1.0)、BRouter 與 Open-Meteo ECMWF 預報；字型採用 Archivo (SIL OFL 1.1)。',
        '專案完全開源，任何人都可以檢視程式碼與建置管線，確認資料來源透明合規。',
      ],
    },
    {
      id: 'gpl-commercial',
      category: 'legal',
      question: 'GNU GPL v3.0 授權是什麼？可以商用嗎？我可以拿來做成自己的 APP 賣錢嗎？',
      answer: [
        'GNU GPL v3.0（強著作權傳染 / Strong Copyleft 授權）的核心精神是「保障自由，而非免費」：你可以自由使用、修改、散布本專案，也可以用於商業用途甚至收費販售。',
        '但只要你「對外散布」修改後的版本或衍生軟體（例如打包成 APK / IPA 提供給他人下載、販售或預載），就必須嚴格遵守 GPLv3 的回饋義務：',
      ],
      bullets: [
        '強制開源（Copyleft）：你的衍生作品也必須整體採用 GPLv3 授權，並提供完整且對應的原始碼（Corresponding Source）給取得軟體的使用者。',
        '保留聲明：必須保留原作者版權聲明、修改紀錄說明，以及完整的 GPLv3 LICENSE 條款文件。',
        '不得施加額外限制：不能加入禁止使用者修改、逆向或再散布的附加法律或技術限制（註：Apple App Store 的標準 DRM 條款在開源社群中普遍被認為與 GPLv3 存在相容性衝突，若欲上架需自行評估並確保授權合規，例如取得著作權人另外的商業授權或採其他散布方式）。',
        '僅內部自用不散布：若你只是在公司或團隊內部修改使用、完全不對外散布，原則上不觸發公開原始碼義務。',
        '第三方資料另計：本專案使用的 OSM (ODbL-1.0)、日本國土地理院 (GSI) 等開放資料仍須依各自授權規範標註出處。',
      ],
    },
    {
      id: 'gnu-practical-use-coach',
      category: 'legal',
      question: '既然有 GNU GPL v3.0 授權限制，我還能怎麼用？滑雪教練或旅行社能打包成自己的教學 APP 給學員用嗎？',
      answer: [
        '完全可以！GNU GPL v3.0 並不會限制你「使用」本專案來賺錢或帶團教學，它要求的只是「如果你有修改並對外散布程式，必須同樣維持開源」。',
        '無論是一般雪友、滑雪教練、滑雪學校或旅行社，都可以合法運用以下方式：',
      ],
      bullets: [
        '自建專屬 Firebase 給學員／團員用：依照「進階設定 - Firebase 連線」教學建立你的獨立 Firebase 專案與 Vercel 平安回報網頁，把打包好的 APK 傳給學員（iOS 學員則貼上同一組 RTDB 網址），即可在專屬房間內互看位置與追蹤。只要保留原作者版權聲明、GPLv3 LICENSE，並提供對應原始碼連結（例如你的 GitHub 倉庫）給學員即可。',
        '客製化品牌與教學功能（如加上 Logo、集合點、預設雪場）：即使作為付費課程或旅行團的加值服務也完全合法；對外散布修改版時只需以 GPLv3 公開修改後的原始碼即可（注意：私密的 Firebase 憑證、金鑰與學員個資屬於設定與資料，並非原始碼，請勿一併公開）。',
        '零程式直接教學應用：不改程式碼也沒關係，行前直接用網頁版做 3D 地形與路線簡報，上山用標準 App 離線看圖、錄製軌跡，課後用 3D 軌跡回放與坡度分析幫學員檢討滑行路線。',
      ],
      relatedFeatureId: 'firebase-setup',
      relatedFeatureLabel: '查看「進階設定 - Firebase 連線」教學 →',
    },
    {
      id: 'pack-data-license',
      category: 'legal',
      question: '你用 OSM 和日本國土地理院 (GSI) 資料做成離線 3D 圖資包，我可以拿你的圖資包去商用或再分發嗎？',
      answer: [
        'GPLv3 規範的是「程式碼」，但離線 3D 圖資包（public/packs/）屬於衍生資料集，再分發或商用時除了程式碼授權外，也必須同時遵守原始公開資料的授權條款：',
      ],
      bullets: [
        'OpenStreetMap (ODbL-1.0)：凡是雪道、纜車、步道、道路與建築資料皆受 ODbL-1.0 約束，必須明確標示「© OpenStreetMap contributors」出處，且衍生資料庫亦須維持開放共享。',
        '日本國土地理院 (GSI)：地形高程 DEM 與空照圖可依 GSI 利用規約免費使用與商用，但必須清楚標示資料來源（出典：国土地理院），不得移除或誤導來源。',
        '建議：若你要另做商業產品或重新打包圖資，請完整保留本專案 README 中的資料來源致謝聲明，或使用內建建置管線自行抓取最新資料並確認最新授權條款。',
      ],
    },
    {
      id: 'saas-web-gpl',
      category: 'legal',
      question: '如果我只拿去改版部署在自己的付費網站（SaaS）上，不提供下載 App，是不是就不用遵守 GPLv3 開源？',
      answer: [
        '這是常見的 GPLv3 vs. AGPLv3 誤解：純粹跑在「伺服器後端」且不對外散布的程式，在 GPLv3 下確實不會觸發開源義務；但本專案的核心引擎與介面幾乎都在「前端瀏覽器」執行。',
      ],
      bullets: [
        '依據 FSF（自由軟體基金會）對 GPLv3 的解釋，當使用者打開網站、瀏覽器下載並執行你的前端 JavaScript / WebAssembly 程式碼時，這個傳遞行為本身即屬於「散布（Convey / Distribution）」。',
        '因此，只要你修改了前端程式碼並公開部署網站給他人使用（無論免費或付費訂閱），仍須以 GPLv3 提供修改後對應的原始碼給使用者。',
        '只有完全跑在伺服器端且不傳送到使用者裝置的獨立後端邏輯（例如另外寫的會員帳務系統），才不受 GPLv3 傳染。',
      ],
    },
    {
      id: 'trade-dress-ui',
      category: 'legal',
      question: '畫面排版跟某商業滑雪 App / 3D 地圖網站有點像，會不會被告商業外觀（Trade Dress）或軟體專利？',
      answer: [
        '不會僅因「版面配置相似」就構成侵權。3D 地形主視窗搭配側邊控制面板、以及國際通用的綠（初級）／紅或藍（中級）／黑（高級）雪道配色，屬於功能性設計與滑雪業界標準慣例，不受商業外觀獨佔保護。',
      ],
      bullets: [
        '本專案的所有 UI 元件、CSS 樣式、GLSL Shader、品牌 Logo、SVG 圖示與互動邏輯皆為原創實作。',
        '並未使用任何商業競品的商標、專有名詞、美術素材、3D 模型或私有 API。',
      ],
    },
    {
      id: 'dual-license-appstore',
      category: 'legal',
      question: '既然 Apple App Store 條款跟 GPLv3 衝突，那原作者自己可以上架嗎？或者我可以談商業授權（Dual License）嗎？',
      answer: [
        '可以。原創程式碼的著作權人本人持有完整著作權，不受 GPLv3 單一授權條款的限制，因此未來若有需要，作者本人可以合法上架 App Store，或與特定企業另簽雙重授權／商業授權協議。',
      ],
      bullets: [
        '需要特別注意的是：這項權利僅限原作者（以及已簽署 CLA 的所有貢獻者範圍內）。',
        '一般第三方若未取得原作者的額外商業授權，直接拿 GPLv3 程式碼封裝上架至採用標準 DRM 條款的 Apple App Store，就會產生授權合規風險。',
      ],
    },
    {
      id: 'different-firebase',
      category: 'firebase',
      question: '不同人各自連線自己的 Firebase 專案並打包成不同的 APP，可以看到對方位置嗎？',
      answer: [
        '不行。每一個 Firebase 專案都是彼此完全隔離的雲端資料庫，擁有獨立的 Firestore、Realtime Database（RTDB）網址、登入驗證（Auth）使用者池與安全規則。',
        '因此，如果 A 用自己的 Firebase 專案打包、B 用另一個 Firebase 專案打包，雙方就算輸入一樣的小隊代碼，實際上是在兩個不同的雲端房間裡，無法看到彼此的即時位置。',
      ],
      bullets: [
        '想看到彼此位置，所有人必須連線到「同一個」Firebase 專案。',
        'Android 作法：把你用同一份 google-services.json 打包出來的同一個 APK 傳給隊友安裝。',
        'iOS 作法：可在「設定 → Firebase RTDB」直接貼上與隊友相同的 RTDB 資料庫網址，即可免重打包直接跨平台（Android ↔ iOS）互看位置。',
        '網頁平安回報連結：也必須使用綁定同一個 VITE_FIREBASE_RTDB_URL 的 Vercel 網址，親友才能看到即時追蹤畫面。',
      ],
      relatedFeatureId: 'firebase-setup',
      relatedFeatureLabel: '查看「進階設定 - Firebase 連線」教學 →',
    },
    {
      id: 'fork-compatibility',
      category: 'firebase',
      question: '如果有人把開源程式碼拿去改版，不同版本的 APP 可以互相分享位置嗎？',
      answer: [
        '可以，但有前提條件：兩個改版 APP 必須「連向同一個 Firebase 專案」，且「維持相容的資料結構、路徑、認證方式與安全規則」。',
        '相反地，只要以下任一條件改變，不同版本之間就無法互通即時位置：',
      ],
      bullets: [
        '換成了不同的 Firebase 專案 / RTDB 網址（資料庫完全隔離）。',
        '修改了 RTDB / Firestore 的資料路徑或 JSON 欄位格式（對方讀不懂新格式）。',
        '更改了 firebase/database.rules.json 或 firestore.rules 的權限／認證規則導致寫入或讀取被拒絕。',
        '補充（BLE 安全繩）：近距離離線 BLE 藍牙安全繩不依賴 Firebase，但跨改版互通同樣需要保留相同的 BLE Service UUID 與廣播封包格式。',
      ],
      relatedFeatureId: 'team-ble',
      relatedFeatureLabel: '查看「小隊即時定位與 BLE 安全繩」說明 →',
    },
    {
      id: 'firebase-key-security',
      category: 'firebase',
      question: '把 google-services.json 或 VITE_FIREBASE_RTDB_URL 放進公開網頁或 APK，不會被駭客偷走、刷爆帳單嗎？',
      answer: [
        '這是工程師最常擔心的問題，但對 Firebase 來說「不會」。Firebase 的 API Key、Project ID 與 RTDB 網址本質上是公開的「專案識別碼」，本來就會出現在前端程式碼或 APK 中，並不是後端最高權限密鑰。',
      ],
      bullets: [
        '真正的資安防線是 Security Rules：只要依照教學正確發布 firebase/firestore.rules、database.rules.json 與 storage.rules，未經授權的人就無法隨意讀寫或清空別人的小隊資料。',
        '零帳單保證：只要維持在免費的 Spark 方案且「不綁定信用卡」，即使真的遭到惡意請求打爆每日免費額度，Firebase 也只會暫停當日服務，絕對不會產生天價帳單。',
        '進階防護：你也可以在 Google Cloud Console 設定 HTTP Referrer 網域限制（限自己的 Vercel 網址）與 App 套件名稱＋SHA-1 限制。',
      ],
      relatedFeatureId: 'firebase-setup',
      relatedFeatureLabel: '查看「進階設定 - Firebase 連線」教學 →',
    },
    {
      id: 'watch-link-leak',
      category: 'firebase',
      question: '平安回報連結如果外流，陌生人是不是就能一直追蹤我的即時行蹤？',
      answer: [
        '不會「永遠」被追蹤。平安回報只在你主動開啟平安回報期間才會持續回傳最新座標，一旦你結束平安回報或關閉紀錄，App 就會停止寫入新位置。',
      ],
      bullets: [
        '所有追蹤資料都只存放在你自己的 Firebase 專案裡，不經過任何第三方或開發者伺服器。',
        '若懷疑連結外流，你隨時可以結束該場次、重新建立新連結，或直接登入 Firebase 控制台刪除對應的 RTDB 節點，原本外流的連結就會立刻失效。',
      ],
      relatedFeatureId: 'safety-ar',
      relatedFeatureLabel: '查看「平安回報、SOS 與 AR 找山頭」說明 →',
    },
    {
      id: 'sideload-and-resign',
      category: 'usage',
      question: '為什麼沒有上架 Google Play / Apple App Store？側載安全嗎？iOS 每 7 天續簽資料會不見嗎？',
      answer: [
        '目前採用 GitHub Releases 免費提供安裝檔，主要考量包含商店年費與審核政策、以及 GNU GPL v3.0 與 Apple App Store 條款的相容性議題。',
        '由於所有原始碼與打包流程（含 GitHub Actions）皆完全公開透明，使用者可自行檢視程式碼、直接從官方 GitHub Releases 下載，或 Fork 後自行打包安裝。',
      ],
      bullets: [
        'Android：開啟允許安裝未知應用程式即可直接安裝 APK，無簽章到期問題。',
        'iOS 免費側載（Sideloadly / SideStore / AltStore）：免費 Apple ID 簽章每 7 天需續簽一次。續簽只會更新憑證，已下載的離線 3D 雪場圖資與錄製的滑行軌跡皆會完整保留，不會消失。',
      ],
    },
    {
      id: 'offline-capabilities',
      category: 'usage',
      question: '上山完全沒有手機訊號（離線狀態）時，哪些功能還能用？哪些不能用？',
      answer: [
        '只要在出發前透過 Wi-Fi 將要去的雪場 3D 圖資包（單場約 7~10 MB）下載到 App，上山後即使完全無訊號也能穩定使用絕大多數核心功能。',
      ],
      bullets: [
        '✅ 完全離線可用：已下載的 81 座 3D 雪場地圖、手機 GPS 定位、背景軌跡錄製、坡度／坡向／雪崩地形分析、離線 3D 路徑規劃與導航、末班纜車倒數、AR 找山頭、3D Replay 軌跡回放、BLE 近距離安全繩。',
        '⚠️ 需網路連線：尚未快取的 MapLibre 全日本線上底圖、超過 2 小時快取的天氣預報更新、Firebase 雲端小隊即時定位，以及透過網頁分享的平安回報即時追蹤連結。',
      ],
    },
    {
      id: 'battery-cold-weather',
      category: 'usage',
      question: '在零下低溫雪場開著 GPS 錄製軌跡會很耗電嗎？有什麼省電建議？',
      answer: [
        '低溫環境本身會加速鋰電池壓降與掉電，加上持續開啟高亮度螢幕渲染 3D 場景會顯著增加耗電。建議搭配以下做法：',
      ],
      bullets: [
        '把手機放在貼身內袋保暖，避免直接暴露在寒風或外層口袋。',
        '滑行時使用「背景 GPS 錄製」，需要看路線或查雪道時再打開螢幕。',
        '若不需要雲端小隊即時同步，可開啟飛航模式（現代手機仍可保留 GPS 衛星接收），大幅降低搜尋弱訊號的耗電。',
        '全日滑行或野雪行程建議隨身攜帶行動電源，並將線材保持在保暖口袋內。',
      ],
    },
    {
      id: 'safety-disclaimer',
      category: 'usage',
      question: '雪道圖、坡度分析、雪崩地形與天氣資料準確嗎？可以完全依賴導航嗎？',
      answer: [
        '本專案的 3D 地形、雪道與氣象資訊係由公開衛星 DEM、OpenStreetMap 與數值氣象模式（Open-Meteo ECMWF）重建，僅供路線規劃、地形認識與輔助參考，不能取代現場安全判斷。',
      ],
      bullets: [
        '無法即時反映當日雪道封閉、壓雪狀況、隱藏裂隙、樹井、懸崖或最新雪崩管制。',
        '在雪場內請務必遵守現場警示牌、圍欄與巡邏隊（Patrol）指示。',
        '進入 BC / 野雪區前，請務必確認當地官方雪崩預警、結伴同行，並完整攜帶雪崩三寶（信標機 Beacon、探針 Probe、雪鏟 Shovel）。',
      ],
    },
    {
      id: 'ble-range-vs-beacon',
      category: 'usage',
      question: 'BLE 安全繩說免網路，實際在雪場隔一座山頭收得到嗎？可以當雪崩信標機（Beacon）嗎？iOS 鎖屏會不會被殺掉？',
      answer: [
        '隔一座山頭收不到，也絕對不能拿來取代雪崩信標機（457 kHz Avalanche Transceiver）或無線電對講機！',
      ],
      bullets: [
        '實際傳輸距離：BLE 藍牙在無遮蔽雪道空曠處約數十公尺，一旦隔著樹林、山脊、厚雪衣或人體阻隔就會大幅衰減或斷線。',
        '定位與用途：它的設計目的是「滑行時近距離防隊友走散預警」（超出距離即告警提醒大家停下集合），並非遠距救援通訊器材。',
        '系統背景限制：iOS 與部分 Android 廠牌（如省電模式）在鎖屏久置時會降低 BLE 掃描頻率甚至暫停背景行程，建議搭配將 App 設為「不受電池最佳化限制」並保持與隊友的目視／無線電聯繫。',
      ],
      relatedFeatureId: 'team-ble',
      relatedFeatureLabel: '查看「小隊即時定位與 BLE 安全繩」說明 →',
    },
    {
      id: 'pack-size-quality',
      category: 'usage',
      question: '你把每個 3D 雪場都壓在 10 MB 以下，地形精度和畫質是不是被大幅閹割了？',
      answer: [
        '沒有閹割，而是透過資料壓縮與烘焙管線在「高解析細節」與「手機流暢離線載入」之間取得最佳平衡（81 座合計 573 MiB，單包嚴格 ≤ 10 MiB）。',
      ],
      bullets: [
        '地形高程：使用日本國土地理院 DEM5A/DEM10B 高解析資料量化壓縮成緊湊二進位網格，完整保留雪道坡度變化與稜線細節。',
        '森林植生：捨棄極占空間的逐棵 3D 模型，改採 Meta 1m 林冠高度與 Sentinel-2 NDVI/NDSI 向量化為輕量 grove.bin 與 InstancedMesh 渲染，兼顧真實林線與 60 FPS。',
        '遠山背景：預先將 64 km × 64 km 航照圖烘焙成最佳化貼圖，既省空間又消除視野外格紋雜訊。',
      ],
      relatedFeatureId: '3d-resort',
      relatedFeatureLabel: '查看「3D 滑雪場與 BC 野雪區地圖」說明 →',
    },
    {
      id: 'gps-stats-difference',
      category: 'usage',
      question: '我同時開 Slopes / Strava / Apple Watch 錄製，為什麼最高速、里程或垂直落差跟這個 App 不一樣？',
      answer: [
        '這是所有運動追蹤 App 都會出現的正常現象，差異通常落在 5%～15% 之間，並不代表系統計算錯誤。主要原因包含：',
      ],
      bullets: [
        '「搭纜車 vs. 滑行」判定邏輯不同：各家演算法對低速停等、橫切、纜車起步與下車處的狀態切換門檻不同，會影響總里程與滑行趟數。',
        'GPS 漂移平滑方式：雪場山谷、樹林與纜車柱會造成多路徑反射雜訊，不同的卡爾曼／移動平均濾波會直接影響「瞬間最高速」。',
        '高程來源差異：Apple Watch / Garmin 常結合硬體氣壓計，而純手機 App 多採 GPS 橢球高程或對齊 DEM 地形高程，兩者在氣壓變化劇烈的冷鋒天氣下會有明顯落差。',
      ],
    },
    {
      id: 'liability-as-is',
      category: 'usage',
      question: '如果有人照著路線或雪崩坡度分析滑進野雪區迷路或受傷，開發者要負法律責任嗎？',
      answer: [
        '依據本專案 GNU GPL v3.0 授權第 15、16 條之規定，本軟體與所有圖資、分析功能皆以「依現狀提供（AS-IS）」，開發者與貢獻者不提供任何明示或默示的適銷性、特定用途適用性或安全性擔保，亦不承擔因使用本軟體所生之任何直接或間接損害責任。',
      ],
      bullets: [
        '所有坡度、坡向、雪崩潛勢地形著色與天氣資訊皆僅供行前功課與輔助參考，不構成專業登山／滑雪嚮導建議。',
        '實際行動決策、風險評估與人身安全仍須由使用者自行負責。',
      ],
    },
    {
      id: 'privacy-data',
      category: 'privacy',
      question: '我的滑行軌跡、GPS 位置和個人資料會上傳到開發者的伺服器嗎？',
      answer: [
        '不會。本專案沒有集中式後端伺服器，也不會收集、追蹤或上傳使用者的滑行軌跡、GPX 檔案或個人位置資料。',
      ],
      bullets: [
        '網頁版：你規劃的路線、匯入的 GPX 與設定僅保存在你的瀏覽器 localStorage / 本機記憶體。',
        '手機 App 版：滑行紀錄、離線圖資與軌跡檔案預設完全保存在手機本機。',
        '只有當你主動啟用並連線「自己建立的 Firebase 專案」使用小隊定位或平安回報時，相關位置資料才會寫入你自己的 Firebase 資料庫，開發者完全無法存取。',
      ],
    },
    {
      id: 'contribute-resorts',
      category: 'privacy',
      question: '想新增還沒收錄的滑雪場／野雪區，或發現雪道有誤，該怎麼回報或貢獻？',
      answer: [
        '歡迎透過開源社群共同維護與擴充雪場圖資！依據你遇到的狀況可以採取以下方式：',
      ],
      bullets: [
        '雪道名稱、難度、纜車位置有誤：由於雪道與纜車資料源自 OpenStreetMap，你可以直接前往 openstreetmap.org 修正，下次圖資重建後就會同步更新（並造福全球所有地圖應用）。',
        '想新增雪場／BC 區或回報程式錯誤：歡迎到 GitHub 倉庫提交 Issue 或 Pull Request。',
        '自行建置自訂離線 3D 包：專案內建開源 Python 建置管線（scripts/build_resort_pack.py），可依 README 教學自行產生新雪場的離線圖資包。',
      ],
    },
    {
      id: 'project-sustainability',
      category: 'privacy',
      question: '這是免費開源個人專案，如果明年作者不維護了，或 Open-Meteo / Vercel 倒了，這 App 會變磚頭嗎？',
      answer: [
        '不會變磚頭！而且「這正是本專案選擇採用 GNU GPL v3.0 授權的最核心原因」。',
        '我希望未來能有眾多具備工程與技術背景的雪友一起加入共同開發、隨時能接手維護，讓台灣滑雪界永遠都擁有一套完全免費、持續進化且強大的雪場安全軟體。',
      ],
      bullets: [
        'GNU GPL v3.0 保障永續開源：所有程式碼與圖資建置管線皆完全公開並具備強傳染（Copyleft）保護，任何開發者與雪友社群隨時可以 Fork 接手更新雪場與功能，確保這套工具不會因為單一作者停更或轉為閉源而消失。',
        '核心離線功能永久可用：只要手機裡已經下載好 3D 雪場圖資包，即使沒有任何外部伺服器，3D 地圖、GPS 定位、軌跡錄製、路徑導航、末班纜車、AR 找山頭、3D 回放與 BLE 安全繩都能繼續正常運作。',
        '不受單一服務綁架：即使哪天 Vercel、GitHub Pages 或 Open-Meteo 停止服務，社群也能立刻部署到其他靜態主機或抽換天氣 API。',
      ],
    },
    {
      id: 'why-free-no-ads',
      category: 'privacy',
      question: '完全免費又開源，作者到底圖什麼？裡面有沒有偷偷塞廣告、追蹤器或挖礦程式？',
      answer: [
        '沒有任何廣告、付費牆、第三方追蹤 SDK、行為分析或挖礦程式。',
      ],
      bullets: [
        '開發初衷：希望能協助推廣近期大家日益注重的「雪地安全意識」，並結合對單板滑雪與工程技術的熱情，打造一套門檻最低、離線可靠且沒有商業干擾的雪場安全與導航工具。',
        '完全透明可驗證：網頁、Android 與 iOS 三端原始碼與建置腳本全部公開在 GitHub，任何人都能自行檢視相依套件、審查程式碼，或從零自行編譯安裝。',
      ],
    },
  ],
  feedbackTitle: '找不到答案？歡迎回報問題或功能許願',
  feedbackSubtitle: '無論是雪道資料勘誤、App / 網頁使用異常，或是想新增的雪場與新功能點子，都歡迎直接來信告訴我們。',
  feedbackBugLabel: '🐛 問題回報',
  feedbackBugSubject: '[3D Ski Resort Map] 問題回報',
  feedbackBugBody: '【使用平台】Web / Android / iOS\n【裝置與系統版本】\n【發生問題的雪場或頁面】\n【問題描述與重現步驟】\n',
  feedbackFeatureLabel: '✨ 功能許願',
  feedbackFeatureSubject: '[3D Ski Resort Map] 功能許願',
  feedbackFeatureBody: '【許願功能或想新增的雪場／BC 區】\n【使用情境與期待效果】\n',
  feedbackEmailHint: '收件信箱：',
  feedbackCopyEmailLabel: '複製信箱',
  feedbackCopiedLabel: '已複製',
  features: [
    {
      id: '3d-resort',
      icon: '🏔️',
      platform: 'both',
      firebaseDependency: 'none',
      title: '3D 滑雪場與 BC 野雪區地圖',
      shortTitle: '3D 雪場地圖',
      tagline: '81 座日本滑雪場與 BC 野雪區的高解析 Three.js 互動地形。',
      summary:
        '收錄 59 座主要滑雪場與 22 座 BC／野雪區（含 5 座纜車型 BC 與 17 座指標名峰），透過真實衛星森林林冠、無格紋遠景貼圖與抗鋸齒道路烘焙，精準呈現雪道難度、纜車、登山步道與地形起伏。',
      platformNote:
        'Web 與 App 皆可完整操作 3D 場景、圖層開關與雪道點選。Web 版由瀏覽器即時串流載入圖資；App 版可將單場圖資（約 7~10 MB）下載至手機，在無網路山區流暢使用。',
      highlights: ['81 座日本雪場 / BC', '真實森林與航照地形', '獨立圖層開關', '縣市與多語搜尋'],
      steps: [
        { title: '挑選雪場或 BC 野雪區', detail: '在「3D 雪場」首頁依都道府縣展開列表，或輸入中文／日文／英文及「BC」關鍵字快速篩選，也能點擊定位圖示自動開啟最近雪場。' },
        { title: '自由旋轉與切換視角', detail: '單指／滑鼠左鍵拖曳旋轉、雙指／滾輪縮放、右鍵平移；點選視角預設按鈕可快速飛至山頂、山麓或全景角度。' },
        { title: '開關圖層保持畫面清爽', detail: '展開圖層選單可獨立切換雪道、纜車、登山步道、道路與住宿標記（登山步道、道路與住宿預設關閉）。' },
        { title: '點選雪道與纜車查規格', detail: '直接點擊場景上的雪道或纜車，即可查看難度分級、長度、垂直落差與連線資訊。' },
      ],
      tips: [
        'BC 野雪區在卡片右上角會顯示「BC / 野雪區」標章，支援直接搜尋 backcountry 或野雪。',
        '右上方下拉選單可隨時跨縣市切換不同雪場，不必回到列表頁。',
      ],
      cta: { label: '立即體驗二世谷 3D 地圖', action: 'resort', resortId: 'niseko-united' },
    },
    {
      id: 'terrain-analysis',
      icon: '📐',
      platform: 'both',
      firebaseDependency: 'none',
      title: '3D 地形分析與雪況評估',
      shortTitle: '地形分析',
      tagline: '坡度、坡向、雪崩風險區、即時日照陰影與 0°C 凍結線疊層。',
      summary:
        '直接在 3D 地形上以 GPU Shader 計算即時坡度著色、八方位坡向（判斷日照融雪與粉雪保存面）、30°–45° 雪崩高風險坡帶、太陽軌跡動畫陰影，以及連動 ECMWF 預報的 0°C 凍結線高度。',
      platformNote:
        'Web 與 App 皆內建完整著色器分析功能。凍結線高度會優先讀取快取的 ECMWF 預報數據，亦可手動拉動滑桿模擬降溫或回暖情境。',
      highlights: ['坡度 / 坡向著色', '30°–45° 雪崩風險帶', '日照陰影動畫', 'ECMWF 凍結線'],
      steps: [
        { title: '開啟地形分析面板', detail: '進入任一 3D 雪場後，點擊畫面上的「地形分析」按鈕展開控制面板。' },
        { title: '選擇疊層分析模式', detail: '切換「坡度」、「坡向」、「雪崩風險（30°–45°）」或「平緩區」，即時在 3D 山體辨識地形特徵。' },
        { title: '模擬全日時段日照陰影', detail: '勾選「日照分析」並選擇日期與時間滑桿，或點擊播放動畫觀察上午至傍晚背陽面與向陽面的變化。' },
        { title: '檢視 0°C 凍結線高度', detail: '啟用凍結線功能後可一鍵套用 ECMWF 預報高度，判斷山頂到山麓哪一段較容易維持乾粉雪或轉為濕重雪。' },
      ],
      tips: [
        'BC 野雪行程建議同時觀察「30°–45° 雪崩帶」與「坡向」，避免午後直曬的陡峭向陽坡。',
        '若同時開啟多個分析項，隨時可點「重設全部」回到純淨雪場畫面。',
      ],
      cta: { label: '前往白馬八方尾根實測', action: 'resort', resortId: 'hakuba-happo-one' },
    },
    {
      id: 'route-navigation',
      icon: '🧭',
      platform: 'both',
      firebaseDependency: 'none',
      title: '3D 路徑規劃、導航與末班纜車',
      shortTitle: '路徑與末班車',
      tagline: '自動串接雪道纜車、手繪軌跡、GPS 導航與末班纜車倒數提醒。',
      summary:
        '整合「路線｜雪道｜纜車｜規劃路徑」四分頁：可依難度自動規劃雪場內移動路線並進行 3D 飛行預覽，或手繪／點選建立導航航點。搭配末班纜車（Last Lift）倒數計時，即時評估返程時間並一鍵啟動回山麓導航。',
      platformNote:
        'Web 版可進行完整路線規劃、GPX 匯入匯出、末班纜車模擬與瀏覽器 GPS 導航（需 HTTPS 與定位權限）。App 版額外支援鎖屏背景定位與離線語音／震動偏航提醒。',
      highlights: ['依難度自動路由', '手繪軌跡與 3D 飛行', '即時 GPS 導航 HUD', '末班纜車返程倒數'],
      steps: [
        { title: '在「路線」分頁自動規劃', detail: '選擇起點與終點（可設難度條件：不限／避開高級／僅初級），系統會計算纜車＋雪道最佳組合與預估耗時。' },
        { title: '一鍵轉為導航路線或自訂繪製', detail: '點擊「轉為導航路線」或在「規劃路徑」分頁切換「點選加點」／「手繪軌跡」，並可拖曳調整航點順序與檢視內嵌高度剖面。' },
        { title: '開啟 GPS 即時導航', detail: '按下開始導航後，3D 畫面會以已通過（灰）／待前往（綠）雙色帶指引方向，並在偏離超過 50 公尺時發出警示。' },
        { title: '啟用末班纜車提醒', detail: '在「末班纜車」面板設定關場時間與返程山麓點，系統會即時顯示剩餘餘裕，並在接近截止前提示立即返程。' },
      ],
      tips: [
        'Web 版在瀏覽器內使用即時定位時，若距離雪場過遠會顯示距離提示，適合在雪場現地開啟。',
        '所有自訂路線皆支援匯出標準 GPX 1.1 檔案，方便匯入 Garmin 等穿戴裝置。',
      ],
      cta: { label: '打開 3D 雪場規劃路線', action: 'resort', resortId: 'niseko-united' },
    },
    {
      id: 'explore-planner',
      icon: '🗺️',
      platform: 'both',
      firebaseDependency: 'none',
      title: '全日本探索地圖與登山行程規劃',
      shortTitle: '探索・登山規劃',
      tagline: 'MapLibre 全日本地形圖、即時等高線、BRouter 沿步道規劃與多日排程。',
      summary:
        '結合 AWS Terrarium 3D DEM、即時 Marching Squares 等高線圖層與多套底圖（OSM、國土地理院標準／淡色／航照），支援沿步道與直線混合路由、過夜露營切分多日行程、NOAA 日出日落計算、配速調整與沿途 ECMWF 天氣。',
      platformNote:
        'Web 與 App 皆提供完整探索地圖與規劃器。Web 版採動態載入（Lazy-loaded），點擊任一雪場標記即可透過「進入 3D 離線雪場」無縫切換至 Three.js 引擎。',
      highlights: ['OSM / GSI 航照切換', '即時 Terrarium 等高線', '多日行程與日落警示', 'GPX 1.1 雙向匯入匯出'],
      steps: [
        { title: '搜尋地點與切換底圖', detail: '在頂部切換至「探索・登山規劃」，可搜尋 81 座雪場／BC、日本百岳、山屋與登山口，並自由切換 OSM／GSI 底圖與等高線開關。' },
        { title: '點擊規劃步道或直線路段', detail: '開啟點選加點模式，預設使用 BRouter 沿山徑自動規劃；拖曳編號標記可僅重算相鄰路段，或單段改為直線。' },
        { title: '設定過夜點、配速與出發時間', detail: '將中間途經點標記為「過夜（⛺）」自動拆分多日卡片，調整 50%–200% 配速以檢視抵達時間與日落警示。' },
        { title: '儲存草稿或一鍵切換 3D 雪場', detail: '路線會自動保存於瀏覽器路線庫並可匯出 GPX 1.1；點擊地圖上的雪場卡片可直接進入對應的 3D 離線雪場。' },
      ],
      tips: [
        '開啟「等高線」圖層後會隨縮放自動調整間距（10m/50m 至 500m/1000m），並依淺色／航照底圖切換配色。',
        '若您擁有 OpenRouteService API Key，也可在設定中填入以切換至 ORS 步道路由引擎。',
      ],
      cta: { label: '前往全日本探索地圖', action: 'explore' },
    },
    {
      id: 'weather-forecast',
      icon: '🌨️',
      platform: 'both',
      firebaseDependency: 'none',
      title: '14 天雪況與氣象預報',
      shortTitle: '雪況與氣象',
      tagline: '內嵌 ECMWF 14 天預報、三段海拔氣溫校正與 Windy／snow-forecast 聯動。',
      summary:
        '每座 3D 雪場底部皆整合 Open-Meteo ECMWF IFS（ecmwf_ifs025）14 天預報列，支援山頂（Top）、中段（Mid）、山麓（Bot）海拔遞減率氣溫校正、逐 3 小時降雪與風速明細，並附 2 小時本機快取。',
      platformNote:
        'Web 與 App 皆支援查詢 14 天預報與 2 小時離線快取；外部連結（Windy 新降雪圖層、snow-forecast.com）需在有網路環境下開啟。',
      highlights: ['ECMWF 14 天預報', '山頂 / 中段 / 山麓校正', '逐 3 小時風雪明細', 'Windy / snow-forecast 連結'],
      steps: [
        { title: '進入任一 3D 雪場展開預報列', detail: '點擊畫面底部的氣象預報條，即可瀏覽未來 14 天每日高／低溫、累計降雪與天氣圖示。' },
        { title: '切換海拔高度檢視溫差', detail: '點選「山頂」、「中段」或「山麓」，系統會依據標準大氣遞減率重新換算各海拔氣溫。' },
        { title: '點開日期看逐 3 小時明細', detail: '選擇任意一天可查看該日逐 3 小時的降雪量、風速、陣風與風向，方便決定出發時段與裝備。' },
        { title: '一鍵開啟專業氣象網站', detail: '點擊 Windy 按鈕自動定位至雪場並開啟 snowAccu 降雪累積圖層，或依目前海拔跳轉 snow-forecast.com。' },
      ],
      tips: [
        '剛查詢過的雪場預報會快取於本機 2 小時，上山收訊不穩時仍可參考最新數據。',
        '複合式大型雪場（如志賀高原、妙高）會同時提供多個對應測站的 snow-forecast 快捷按鈕。',
      ],
      cta: { label: '查看二世谷即時預報', action: 'resort', resortId: 'niseko-united' },
    },
    {
      id: 'relive-season',
      icon: '🎬',
      platform: 'both',
      firebaseDependency: 'none',
      title: '3D Replay 軌跡回放與雪季熱力圖',
      shortTitle: '軌跡回放與熱力圖',
      tagline: '電影感 3D 飛行回放、MP4 影片匯出、照片錨點與整季滑行熱力統計。',
      summary:
        '將單日滑行 GPX 或實走紀錄轉換為流暢的 3D 運鏡回放影片，支援速度／坡度雙色軌跡、跳過纜車段、隱私遮罩、照片與 BGM 插入，以及匯出 MP4；同時提供雪季熱力圖、雪道收集進度（Run Bagging）與年度回顧海報。',
      platformNote:
        'Web 版可匯入 GPX 製作 3D 回放、瀏覽分享連結並直接匯出 MP4 / 海報；App 版可將手機背景錄製的滑行紀錄直接一鍵送入回放與雪季統計。',
      highlights: ['3D 運鏡與 MP4 匯出', '照片錨點與 BGM 混音', '雪季滑行熱力圖', '滑過的雪道與年度海報'],
      steps: [
        { title: '匯入 GPX 或載入示範雪季', detail: '在 3D 雪場開啟「3D Replay 軌跡回放」或「雪季熱力圖」面板，匯入一或多份 GPX 軌跡（亦可點擊載入示範資料體驗）。' },
        { title: '調整鏡頭、配色與媒體素材', detail: '切換速度或坡度著色、勾選跳過纜車與隱私遮罩，並可加入照片／短片錨點與背景音樂調整音量。' },
        { title: '匯出 MP4 影片或分享連結', detail: '選擇畫面比例後點擊「匯出 MP4」，或產生分享連結讓雪友直接在瀏覽器觀看 3D 軌跡回放。' },
        { title: '檢視雪季熱力圖與回顧海報', detail: '切換至「雪季熱力圖」分頁可疊加整季滑行密度、查看已完成雪道比例並下載社群海報圖檔。' },
      ],
      tips: [
        '啟用「隱私遮罩」會自動隱藏起終點周邊座標，分享住宿位置周邊軌跡時更安心。',
        '若裝置瀏覽器不支援特定 MP4 編碼，匯出器會自動降級提醒並完成相容輸出。',
      ],
      cta: { label: '前往雪場體驗回放與熱力圖', action: 'resort', resortId: 'niseko-united' },
    },
    {
      id: 'offline-recording',
      icon: '📥',
      platform: 'app',
      firebaseDependency: 'none',
      title: '離線圖資管理與 GPS 滑行紀錄',
      shortTitle: '離線與滑行紀錄',
      tagline: '按需下載 7~10 MB 單場 3D 離線包，無訊號背景錄製趟數、極速與落差。',
      summary:
        '手機 App 採用輕量版安裝設計，開啟後可自由挑選目標雪場下載離線 3D 圖資包。上山滑行時透過前景服務在背景持續記錄 GPS 軌跡，自動切分「滑行」與「纜車」段落，即時統計趟數、垂直落差、最高時速並存為本機資料庫與 GPX。',
      platformNote:
        '此為 Android / iOS App 專屬功能。受限於瀏覽器背景執行與儲存配額限制，網頁版僅支援前景即時定位檢視，無法在鎖屏下長時間記錄滑行軌跡。',
      highlights: ['單場 7~10 MB 離線包', '鎖屏背景 GPS 紀錄', '自動辨識趟數與纜車', '本機資料庫 / GPX 匯出'],
      steps: [
        { title: '下載預計前往的雪場離線包', detail: '在 App 的雪場列表點擊目標雪場旁的下載按鈕（單場約 7~10 MB），完成後即可於飛航模式離線開啟 3D 地圖。' },
        { title: '出發前按下開始紀錄', detail: '切換至「紀錄」分頁並點擊開始，App 會啟用背景定位權限，鎖屏放在口袋內也能持續採樣。' },
        { title: '隨時查看統計與高度速度圖', detail: 'App 會自動區分滑行與纜車搭乘，即時更新滑行趟數、累計落差、距離與最高速度，並繪製時間序列圖表。' },
        { title: '結束儲存並一鍵回放或匯出', detail: '滑行結束按停止即可保存至本機，之後可直接開啟 3D Replay 回放、納入雪季熱力圖或匯出 GPX 檔案。' },
      ],
      tips: [
        '建議出發前在飯店 Wi-Fi 先下載好雪場 3D 圖資包與最新 14 天氣象預報快取。',
        'Android 與 iOS 版本皆支援在 App 內直接管理與刪除不再需要的離線圖資，節省手機容量。',
      ],
      cta: { label: '前往下載 Android / iOS App', action: 'download' },
    },
    {
      id: 'team-ble',
      icon: '📡',
      platform: 'app',
      firebaseDependency: 'partial',
      firebaseNote:
        '「小隊即時定位／路線發布／多人軌跡合併／推播」需要 Firebase 連線（Auth、Firestore、Realtime Database、Storage 與 FCM）。若未設定 Firebase，小隊頁會降級為「離線展示模式（Offline Demo）」，僅顯示模擬隊友；而「BLE 藍牙安全繩」不需網路與 Firebase，仍可正常使用。',
      title: '小隊即時定位與 BLE 藍牙安全繩',
      shortTitle: '小隊與安全繩',
      tagline: '掃碼組隊在 3D 地圖共享隊友位置，無網路環境透過 BLE 低功耗藍牙防走散。',
      summary:
        '專為多人同行與樹林／野雪環境設計：聯網時可透過 QR Code 快速建立小隊，在 3D 地形上即時顯示所有隊友座標與方向並整合軌跡；當進入無訊號山區時，可開啟「BLE 藍牙安全繩」即時偵測 RSSI 距離，超距自動發出斷線警報。',
      platformNote:
        '此為 Android / iOS App 專屬功能，需使用手機原生藍牙低功耗（BLE）廣播與掃描 API 及背景小隊定位服務，網頁瀏覽器無法提供。',
      highlights: ['QR Code 快速組隊', '3D 地圖即時隊友標記', 'BLE 無網路距離偵測', '超距斷線警報'],
      steps: [
        { title: '建立或加入雪友小隊', detail: '在 App 的「小隊」分頁建立房間產生 QR Code，隊友掃描即可加入並在 3D 地圖與探索地圖同步看到彼此位置。' },
        { title: '無訊號時啟用 BLE 安全繩', detail: '在樹林滑行或能見度差的區域開啟 BLE 安全繩配對卡片，系統會持續量測隊友手機的藍牙訊號強度。' },
        { title: '設定距離警戒閾值', detail: '當訊號減弱或超過設定距離時，狀態機會由「安全連線」切換為「警告」與「超距斷線」，即時震動與提示音提醒。' },
        { title: '集合後合併團隊軌跡', detail: '滑行結束後可將多位隊友的當日軌跡合併比較，一起回顧整隊的滑行路線。' },
      ],
      tips: [
        'BLE 安全繩不需行動網路即可在近距離運作，特別適合能見度極低的粉雪林道與親子同行。',
        '若裝置系統顯示省電模式限制，請將本 App 設為不受電池最佳化限制以確保背景穩定連線。',
      ],
      cta: { label: '下載 App 體驗小隊與安全繩', action: 'download' },
    },
    {
      id: 'safety-ar',
      icon: '🛟',
      platform: 'hybrid',
      firebaseDependency: 'partial',
      firebaseNote:
        '「平安回報（讓親友開網頁即時追蹤）」需要 Firebase Realtime Database（VITE_FIREBASE_RTDB_URL）與匿名驗證。若未設定 Firebase，Web 追蹤頁會無法連線並顯示未設定提示，僅保留本機倒數提醒；而「一鍵 SOS 求救簡訊」與「AR 相機找山頭」完全不需 Firebase。',
      title: '平安回報、緊急 SOS 與 AR 找山頭',
      shortTitle: '平安回報與 AR',
      tagline: '親友免安裝開 Web 追蹤頁、一鍵產生 SOS 求救資訊與 AR 相機辨識周圍山峰。',
      summary:
        '結合平安回報與戶外辨識：在 App 啟動「平安回報」後會產生專屬追蹤連結，山下親友不需安裝 App，打開 Web 瀏覽器就能即時監控狀態（正常／離線／逾時／SOS）；另提供一鍵 SOS 座標簡訊與相機 AR 辨識日本百岳與周圍名峰。',
      platformNote:
        '平安回報發送端、一鍵 SOS 求救資訊與 AR 找山頭為 App 專屬功能（需相機與磁力計／陀螺儀）；而「親友追蹤畫面」可在任何手機或電腦的 Web 瀏覽器直接開啟觀看。',
      highlights: ['Web 免安裝即時追蹤', '逾時與 SOS 狀態告警', '一鍵座標求救訊息', 'AR 相機辨識名峰'],
      steps: [
        { title: '在 App 啟動平安回報', detail: '設定預計返程時間與聯絡人，產生一次性平安回報連結分享給山下親友或飯店櫃檯。' },
        { title: '親友透過 Web 即時查看', detail: '親友點擊連結後直接在本網站的 3D 雪場或探索地圖開啟追蹤橫幅，顯示最後回報位置、海拔與狀態燈號。' },
        { title: '遇險時使用 SOS 求救卡', detail: '快速複製包含精確經緯度、海拔、雪場急難聯絡電話的結構化求救簡訊，減少緊張時的溝通誤差。' },
        { title: '開啟 AR 找山頭辨識周圍峰群', detail: '在 App 舉起相機對準遠方山脈，畫面會依 GPS 與羅盤方位即時疊加山峰名稱、標高與直線距離。' },
      ],
      tips: [
        '安全返回後記得在 App 標記「已安全返程」，Web 追蹤頁狀態會同步轉為灰色已結案。',
        '使用 AR 找山頭前建議在空曠處將手機做 8 字形校準，以獲得更精準的磁北方位。',
      ],
      cta: { label: '下載 App 啟用完整安全與 AR', action: 'download' },
    },
    {
      id: 'firebase-setup',
      icon: '🔥',
      platform: 'both',
      firebaseDependency: 'required',
      firebaseNote:
        '本頁為「小隊即時定位」與「平安回報即時 Web 追蹤」的免費自建設定教學。依照步驟使用自己的免費 GitHub、Vercel 與 Firebase（Spark 方案）帳號後，即可開啟完整連線功能，免付月費也不用綁定信用卡。',
      title: '進階設定 - Firebase 連線',
      shortTitle: '進階：Firebase 連線',
      tagline: '零程式基礎也能自建 Vercel 網頁 + Firebase 雲端 + Android / iOS App，免費享近乎無限的 Premium Plan。',
      summary:
        '一般商業滑雪 App 之所以需要收取月費或年費，是因為 Vercel 與 Firebase 的免費額度在「上萬人共用同一個帳號」時很快就會用完，開發者必須付費升級雲端主機。現在只要花 20～30 分鐘建立自己的免費帳號，個人或幾位雪友小隊自用只會用掉不到 1% 的免費額度——等於 $0／月永久享有近乎無限的 Premium Plan！',
      platformNote:
        'Web 版透過 Vercel 環境變數（VITE_FIREBASE_RTDB_URL）連線；Android App 透過放入 app/google-services.json 並重新打包 APK 自動啟用「Firebase Live」；iOS App 可直接在「設定」貼上 RTDB 網址即時啟用，或用 GitHub Actions 免費雲端打包自己的 IPA。',
      highlights: ['Vercel + Firebase $0 免費自用', '免寫程式新手步驟', 'GitHub → Vercel → Firebase', 'APK / IPA 打包安裝'],
      steps: [
        { title: '了解為何自建等於免費無限 Premium Plan', detail: '免費方案的限制在於「所有人共用」，自己開專屬帳號給自己與幾位朋友使用，幾乎永遠碰不到上限。' },
        { title: '建立 GitHub 帳號與自己的 Repo 並上傳程式碼', detail: '免費註冊 GitHub 後，一鍵 Fork 或建立新倉庫上傳本專案程式碼（免打指令）。' },
        { title: '建立免費 Firebase（Spark 方案）專案', detail: '免綁信用卡開啟 Authentication、Firestore、Realtime Database、Storage 並貼上安全規則。' },
        { title: '部署自己的 Vercel 網頁並綁定 Firebase', detail: '用 GitHub 登入 Vercel 匯入倉庫，填入 VITE_FIREBASE_RTDB_URL 即可取得專屬網址。' },
        { title: '加入 Firebase 設定並打包自己的 App', detail: 'Android 放入 google-services.json 打包 APK；iOS 可免 Mac 透過 GitHub Actions 打包 IPA 或直接於設定填入網址。' },
        { title: '安裝到 Android / iOS 手機並開始使用', detail: 'Android 直接安裝 APK；iOS 使用免費 Sideloadly 或 SideStore 側載，並於隊友間共享同一組 Firebase。' },
      ],
      guideSections: [
        {
          id: 'why-self-host',
          badge: '觀念篇',
          title: '為什麼一般這類功能要收費？自己設定為何等於免費無限 Premium Plan？',
          lead: 'Vercel（網站代管）與 Firebase（即時資料庫與登入）都非常佛心地提供永久免費方案，但限制是「以帳號計算總額度」。',
          bullets: [
            '公開商業 App（共用一個帳號）：如果 10,000 位雪友都連到同一個免費 Vercel 與 Firebase 帳號，每月的網頁流量（100 GB）、即時資料庫下載量（10 GB／月）與同時在線人數（100 人）會瞬間爆表。開發者被迫升級付費主機，所以只好收訂閱費。',
            '自己設定自用（一人／一隊一個帳號）：你和 3～10 位雪友共用「你自己申請的免費帳號」，滑一整個月雪可能只會用掉不到 1% 的免費額度，而且完全不需要綁定信用卡，不用擔心被扣款。',
            '小提醒：免費額度雖然對個人自用近乎無限，但若把自己的 Vercel 網址或 APK 公開散播給上千位陌生人一起連線，一樣會耗盡你的個人免費額度，請僅分享給同行的親友。',
          ],
          callout: '結論：公開版只能提供離線展示模式；自己照本教學花 20 分鐘複製一份，就能 0 元永久享受原本要付費訂閱的即時小隊定位與平安回報功能。',
        },
        {
          id: 'step-github',
          badge: '步驟 1',
          title: '建立 GitHub 帳號、自己的 Repo（倉庫）並上傳程式碼',
          lead: '你可以把 GitHub 想像成「免費的程式碼雲端硬碟」，之後 Vercel 和 iOS 打包機器人都會自動從這裡拿檔案。',
          steps: [
            {
              title: '註冊免費 GitHub 帳號',
              detail: '打開 github.com，點右上角「Sign up」，輸入 Email、密碼與使用者名稱（全英文＋數字），完成信箱驗證即可。',
            },
            {
              title: '方式 A（最推薦・一鍵複製 Fork）',
              detail: '登入 GitHub 後，分別打開本專案的網頁版、Android 版與 iOS 版倉庫，點右上角的「Fork」按鈕，系統就會自動把整份程式碼複製到你的帳號下變成你自己的 Repo（免下載免上傳！）。',
              code: 'Web: https://github.com/cheanlee0321/3d_ski_resort_map_web\nAndroid: https://github.com/cheanlee0321/3d_ski_resort_map_android\niOS: https://github.com/cheanlee0321/3d_ski_resort_map_ios',
            },
            {
              title: '方式 B（手動建立新 Repo 並上傳檔案）',
              detail: '如果你想自己開全新空白倉庫：點右上角「+ → New repository」→ Repository name 填「my-ski-map-web」→ 選 Public（或 Private）→ 點「Create repository」。接著從原專案點綠色「<> Code → Download ZIP」並解壓縮，安裝免費的 GitHub Desktop 軟體把解壓後的資料夾直接拖進去按「Publish / Push」即可，完全不需要打程式指令（不建議直接用網頁拖曳大量檔案，因為有 100 檔限制）。',
            },
          ],
          callout: '安全提醒：之後步驟產生的個人 Firebase 金鑰檔 google-services.json 已經列在 .gitignore 中，請勿手動強制上傳到公開 Repo。',
        },
        {
          id: 'step-firebase',
          badge: '步驟 2',
          title: '建立免費 Firebase 專案（Spark $0 方案）',
          lead: 'Firebase 是 Google 提供的免費後端服務，負責幫你同步隊友位置與平安回報連結。確認全程保持在「Spark 免費方案」，不需綁信用卡。',
          steps: [
            {
              title: '建立新專案',
              detail: '前往 console.firebase.google.com，使用 Google 帳號登入後點「新增專案（Create a project）」，取名例如「my-ski-team」，Google Analytics 可選關閉（較單純），完成建立。',
            },
            {
              title: '開啟 Authentication（登入驗證）',
              detail: '左側選單「Build → Authentication → 開始使用」→ 在「Sign-in method」分頁同時啟用「Google（小隊登入用）」與「Anonymous 匿名（平安回報網頁追蹤用）」，按儲存。',
            },
            {
              title: '開啟 Cloud Firestore（小隊資料與路線）',
              detail: '左側「Build → Firestore Database → 建立資料庫」→ 選「正式版模式（Production mode）」、區域選離日本/台灣最近的 asia-northeast1（東京）。建立後切到「Rules（規則）」分頁，把 Android 專案內 firebase/firestore.rules 的內容整段複製貼上，按「Publish（發布）」。',
            },
            {
              title: '開啟 Realtime Database（即時位置與平安回報）',
              detail: '左側「Build → Realtime Database → 建立資料庫」→ 區域選 asia-southeast1（新加坡）→ 完成後把畫面最上方那串資料庫網址複製存到記事本，等一下 Vercel 和 iOS 都要用到！接著同樣切到「Rules」分頁，貼上 firebase/database.rules.json 內容並按「Publish」。',
              code: 'https://<你的專案代號>-default-rtdb.asia-southeast1.firebasedatabase.app',
            },
            {
              title: '開啟 Storage（多人軌跡合併）',
              detail: '左側「Build → Storage → 開始使用」，完成後切到「Rules」分頁貼上 firebase/storage.rules 內容並按「Publish」。',
            },
          ],
          callout: '這個資料庫網址（VITE_FIREBASE_RTDB_URL）一定要存好，你可以在本頁右側的互動工具先模擬組出正確格式！',
        },
        {
          id: 'step-vercel',
          badge: '步驟 3',
          title: '建立自己的 Vercel 網頁並綁定 Firebase',
          lead: 'Vercel 可以免費幫你把 GitHub 上的網頁版程式碼變成一個全球都能打開的專屬網址（https://xxx.vercel.app）。',
          steps: [
            {
              title: '用 GitHub 登入 Vercel',
              detail: '前往 vercel.com，點右上角「Sign Up」，選擇「Continue with GitHub」，授權讀取你的倉庫即可完成註冊（免費 Hobby 方案，免綁卡）。',
            },
            {
              title: '匯入你的網頁版 Repo',
              detail: '進到控制台後點「Add New… → Project」，找到你剛剛 Fork 或上傳的 3d_ski_resort_map_web，點旁邊的「Import」。',
            },
            {
              title: '填入環境變數 VITE_FIREBASE_RTDB_URL',
              detail: '在部署設定頁展開「Environment Variables」，新增一筆：Name 欄位填「VITE_FIREBASE_RTDB_URL」，Value 欄位貼上步驟 2 複製的 Firebase Realtime Database 網址，按「Add」。',
              code: 'Name:  VITE_FIREBASE_RTDB_URL\nValue: https://<你的專案代號>-default-rtdb.asia-southeast1.firebasedatabase.app',
            },
            {
              title: '按下 Deploy 正式上線',
              detail: '點藍色「Deploy」按鈕，等待約 1～2 分鐘出現撒花畫面，你就擁有自己的專屬 3D 滑雪地圖網站了！以後平安回報連結打開你的 Vercel 網址就能即時追蹤。',
            },
          ],
        },
        {
          id: 'step-build-app',
          badge: '步驟 4',
          title: '加上 Firebase 設定並打包自己的 Android / iOS App',
          lead: '網頁版完成後，接著讓手機 App 也連到同一個 Firebase 專案。兩種系統的做法如下：',
          steps: [
            {
              title: 'Android（1/3）：下載 google-services.json',
              detail: '回到 Firebase 控制台 → 點左上角齒輪「專案設定」→ 往下捲到「您的應用程式」→ 點 Android 圖示 → Android 套件名稱務必填入「app.skiresort3d」→ 註冊後下載 google-services.json。把它放進 3d_ski_resort_map_android 資料夾內的 app/google-services.json。',
            },
            {
              title: 'Android（2/3）：登記 SHA-1 指紋（Google 登入必備）',
              detail: '用免費的 Android Studio 打開 3d_ski_resort_map_android 資料夾，等同步完成後在右側 Gradle 面板或終端機執行 signingReport，把印出的 SHA-1 字串貼回 Firebase 專案設定的「新增指紋」，然後重新下載一次最新的 google-services.json 覆蓋原檔。',
              code: '.\\gradlew.bat signingReport',
            },
            {
              title: 'Android（3/3）：同步網頁資源並打包 APK',
              detail: '先確認 Python 可執行後，在 Android 專案資料夾執行資源同步，再於 Android Studio 選單點「Build → Build Bundle(s) / APK(s) → Build APK(s)」，完成後就能拿到連上自己 Firebase 的 app-debug.apk 或 app-release.apk（小隊頁會自動顯示 Firebase Live）。',
              code: 'python scripts/sync_web_assets.py --mode thin\n.\\gradlew.bat assembleRelease -PpackBundle=thin',
            },
            {
              title: 'iOS 懶人法（免打包！直接設定網址）',
              detail: 'iOS App 已內建跨平台 RTDB 網址設定欄位：你可以直接安裝下載頁的標準 IPA，打開 App 後進入「設定 → Firebase RTDB (Cross-Platform Team)」，把步驟 2 的資料庫網址貼進去即可同步小隊位置！',
            },
            {
              title: 'iOS 進階法（免買 Mac！用 GitHub Actions 免費雲端打包）',
              detail: '打開你 Fork 的 3d_ski_resort_map_ios 倉庫 → 點「Settings → Secrets and variables → Actions」→ 新增 Secret「WEB_REPO_TOKEN」（在 GitHub 頭像 Settings → Developer settings → Personal access tokens 產生）。接著點「Actions → Build and Release iOS → Run workflow」，signing_mode 選「unsigned」、publish_release 取消勾選，等約 10 分鐘完成後即可在頁面下方 Artifacts 下載 SkiResort3D-unsigned.ipa。',
            },
          ],
          callout: '組隊連線關鍵：如果你想和朋友在 App 裡互看即時位置，請把你打包好的同一個 APK 傳給朋友安裝（或讓 iOS 朋友貼上同一個 Firebase RTDB 網址），這樣大家才會連到同一個「房間資料庫」。',
        },
        {
          id: 'step-install',
          badge: '步驟 5',
          title: '安裝到 Android / iOS 手機',
          lead: '拿到自己打包好的安裝檔後，依照手機系統進行安裝即可：',
          steps: [
            {
              title: 'Android 手機安裝 APK',
              detail: '用傳輸線或 Google 雲端硬碟把 .apk 傳到手機 → 點開檔案 → 系統提示「允許安裝未知應用程式」請選允許，Play Protect 提示時點「仍要安裝」。開啟 App 後即可自行挑選想去的雪場下載離線 3D 圖資包（單場約 7～10 MB）。',
            },
            {
              title: 'iOS（iPhone / iPad）免費側載安裝 IPA（免 $99/年開發者費）',
              detail: '方式 A（電腦 + 傳輸線）：在 Windows 或 Mac 電腦下載免費的 Sideloadly，用傳輸線連上 iPhone，把 SkiResort3D-unsigned.ipa 拖入視窗，輸入你的 Apple ID 按「Start」。\n方式 B（手機 Wi-Fi 續簽）：先安裝 SideStore 或 AltStore，再把 .ipa 分享進去安裝。',
            },
            {
              title: 'iOS 首次開啟必做 2 個設定',
              detail: '①「設定 → 一般 → VPN 與裝置管理」點擊你的 Apple ID 開發者憑證按「信任」。\n②「設定 → 隱私權與安全性 → 開發者模式」開啟並重新開機。',
            },
            {
              title: '7 天續簽提醒（資料不會不見）',
              detail: '免費 Apple ID 簽章每 7 天會到期一次，到期前用 Sideloadly 重傳或用 SideStore 一鍵 Refresh 即可繼續使用，原本錄製的滑行軌跡與下載好的離線 3D 雪場圖資都會完整保留！',
            },
          ],
        },
      ],
      tips: [
        '只要 Firebase 維持在 Spark 免費方案且未綁定信用卡，絕對不會產生任何意外帳單。',
        '務必確認小隊每一位成員安裝的都是連向「同一個 Firebase 專案」的版本，彼此才看得到即時位置。',
        '如果遇到步驟卡關，可先用右側「互動工具」檢查 RTDB 網址格式與設定清單進度。',
      ],
      cta: { label: '前往下載 App 頁面（參考側載步驟）', action: 'download' },
    },
  ],
};

const JA_CONTENT: FeaturesGuideContent = {
  heroEyebrow: 'WEB & MOBILE GUIDE',
  heroTitle: '機能紹介',
  heroSubtitle:
    '3D Ski Resort Map の Web 版およびモバイルアプリ版（Android / iOS）で利用できる 9 つの主要機能と、1 つの「詳細設定 - Firebase 接続」初心者向けガイドをまとめています。',
  overviewTab: '一覧',
  filterAll: 'すべて (9)',
  filterWeb: 'Web 対応',
  filterApp: 'App 対応',
  filterAppOnly: 'App 限定 (2)',
  searchPlaceholder: '機能やキーワードで検索（GPX・Firebase・Vercel・BLE など）…',
  searchEmpty: '「{{query}}」に一致する機能が見つかりません。',
  resetFiltersLabel: 'フィルターをリセット',
  keyboardHint: 'ヒント：← / → キーで前後の機能へ移動できます',
  platformLabels: {
    both: 'Web + App 両対応',
    web: 'Web 限定',
    app: 'App 限定（Android / iOS）',
    hybrid: 'Web 閲覧 / App 全機能',
  },
  platformSummary: {
    both: 'Web とアプリの両方で利用可能。自宅では Web で計画し、ゲレンデではアプリでオフライン活用できます。',
    web: 'Web ブラウザ専用の機能です。大画面での閲覧や共有に適しています。',
    app: '端末センサー（バックグラウンド GPS・BLE・ローカル保存）が必要なため、Android / iOS アプリ限定です。',
    hybrid: 'AR ピークファインダーや SOS 送信はアプリ限定ですが、下山報告リンクは Web ブラウザからそのまま確認できます。',
  },
  firebaseLabels: {
    none: 'Firebase 不要',
    partial: '一部 Firebase 必須（未設定時は機能制限）',
    required: 'Firebase 接続必須（未設定時は制限／不可）',
  },
  firebaseRequirementTitle: 'Firebase 接続要件・制限事項',
  firebaseOpenSetupLabel: '「詳細設定 - Firebase 接続」ガイドを開く →',
  firebaseSectionTitle: 'Firebase 接続が必要な機能（未設定時は機能制限／利用不可）',
  firebaseSectionSubtitle:
    '3D マップ・地形分析・オフライン記録・天気予報などの主要機能は Firebase なしで完全動作します。以下の 2 機能のみクラウド同期に Firebase を使用し、未設定時はデモモードまたは一部利用不可になります。',
  firebaseRequiresLabel: '必要な Firebase サービス',
  firebaseWithoutLabel: 'Firebase がない場合の挙動',
  firebaseStillWorksLabel: 'オフラインで引き続き使える機能',
  firebaseSectionCtaLabel: '「詳細設定 - Firebase 接続」無料セルフホスト手順へ →',
  firebaseAffectedItems: [
    {
      featureId: 'team-ble',
      icon: '📡',
      title: 'チーム共有・BLE セーフティロープ',
      requires: 'Firebase Auth (Google)、Cloud Firestore、Realtime Database、Cloud Storage、FCM 通知。',
      withoutFirebase:
        '「オフラインデモモード」へ自動フォールバックします。QR コード／招待コードによるリアルタイム位置共有、ルート配信、クラウド軌跡統合、通知は利用できません。',
      stillWorks: 'BLE セーフティロープ（近距離Bluetooth離脱アラート）は Firebase・通信不要でそのまま使えます。',
    },
    {
      featureId: 'safety-ar',
      icon: '🛟',
      title: '下山報告・SOS・AR 山座同定',
      requires: 'Firebase Realtime Database（VITE_FIREBASE_RTDB_URL）と匿名認証。',
      withoutFirebase:
        '「下山報告リアルタイム Web 追跡」が利用できません。?watch=<token> を開くと未設定メッセージが表示され、アプリ内のローカルタイマーのみ動作します。',
      stillWorks: 'ワンタップ SOS 座標テキスト作成と AR カメラ山座同定は Firebase 不要でフル利用できます。',
    },
  ],
  openSubpageLabel: '使い方とデモを見る →',
  backToOverviewLabel: '← 機能一覧へ戻る',
  platformAvailabilityTitle: '対応プラットフォーム',
  usageStepsTitle: '使い方・操作手順',
  tipsTitle: '活用のヒント',
  demoTitle: 'インタラクティブデモ',
  demoBadge: 'LIVE DEMO',
  prevFeatureLabel: '← 前の機能',
  nextFeatureLabel: '次の機能 →',
  matrixTitle: 'Web / App 機能対応表',
  matrixSubtitle: '各機能が Web 版・アプリ版で利用できる範囲と Firebase 接続要件を一覧で確認できます。',
  matrixColFeature: '機能カテゴリ',
  matrixColWeb: 'Web 版',
  matrixColApp: 'アプリ版 (Android / iOS)',
  matrixColFirebase: 'Firebase 接続要件',
  matrixRows: [
    { featureId: '3d-resort', label: '3D スキー場・BC マップ', web: '✓ オンライン読込（81箇所）', app: '✓ オフラインパック保存対応', firebase: '不要' },
    { featureId: 'terrain-analysis', label: '3D 地形分析・雪況評価', web: '✓ フル対応', app: '✓ フル対応', firebase: '不要' },
    { featureId: 'route-navigation', label: 'ルート計画・ナビ・最終リフト', web: '✓ 計画＋ブラウザ GPS ナビ', app: '✓ オフライン計画＋バックグラウンドナビ', firebase: '不要' },
    { featureId: 'explore-planner', label: '全国マップ・登山計画', web: '✓ フル対応', app: '✓ フル対応', firebase: '不要' },
    { featureId: 'weather-forecast', label: '14日間天気・積雪予報', web: '✓ フル対応（2時間キャッシュ）', app: '✓ フル対応（オンライン更新）', firebase: '不要' },
    { featureId: 'relive-season', label: '3D リプレイ・シーズンヒートマップ', web: '✓ GPX 読込 / MP4 出力', app: '✓ 端末ログから直接再生', firebase: '不要' },
    { featureId: 'offline-recording', label: 'オフライン管理・GPS 滑走記録', web: '— オンライン現在地のみ', app: '✓ App 限定フル機能', firebase: '不要' },
    { featureId: 'team-ble', label: 'チーム共有・BLE セーフティロープ', web: '— Bluetooth 非対応', app: '✓ App 限定フル機能', firebase: '一部必須（未設定時はデモ／BLE は不要）' },
    { featureId: 'safety-ar', label: '下山報告・SOS・AR 山座同定', web: '◐ 追跡画面を Web で閲覧可', app: '✓ 送信・SOS・AR 全対応', firebase: '一部必須（Web追跡不可／SOS・AR不要）' },
    { featureId: 'firebase-setup', label: '詳細設定 - Firebase 接続', web: '✓ Vercel 構築手順', app: '✓ APK / IPA ビルド手順', firebase: '設定ガイド（無料 Spark）' },
  ],
  faqTitle: 'よくある質問 (FAQ)',
  faqSubtitle: '著作権・ライセンス、商用利用、Firebase の互換性、フォーク版との連携、オフライン機能やプライバシーに関する質問をまとめました。',
  faqCategoryLabels: {
    all: 'すべて (23)',
    legal: '著作権・ライセンス',
    firebase: '接続・フォーク互換性',
    usage: 'オフライン・導入・実運用',
    privacy: 'プライバシー・貢献',
  },
  faqExpandAllLabel: 'すべて開く',
  faqCollapseAllLabel: 'すべて閉じる',
  faqItems: [
    {
      id: 'copyright-inspiration',
      category: 'legal',
      question: '複数の製品機能を参考にしていますが、著作権侵害や盗作の問題はありませんか？',
      answer: [
        '著作権が保護するのは「具体的な表現」（ソースコード、画像素材、UI アセット、独自データなど）であり、「一般的な機能アイデア」（3D 地形表示、ルート案内、滑走ログ、3D リプレイ、チーム共有など）そのものは保護対象外です。',
        '本プロジェクトの Web（Three.js + MapLibre GL JS）、Android（Kotlin）、iOS（Swift）の主要コードはクリーンルームで独自実装されており、他社製品の非公開コードやアセットは一切使用していません。',
      ],
      bullets: [
        '地形・航空写真・植生データは公開データを利用し、README に出典・ライセンスを明記しています（国土地理院 GSI、AWS Terrarium、Meta / WRI 1m Canopy Height、Sentinel-2 L2A）。',
        '地図・コース・リフト・検索には OpenStreetMap (ODbL-1.0)、BRouter、Open-Meteo ECMWF を、フォントには Archivo (SIL OFL 1.1) を利用しています。',
        'ソースコードとデータ生成パイプラインは完全公開されており、透明性を確認できます。',
      ],
    },
    {
      id: 'gpl-commercial',
      category: 'legal',
      question: 'GNU GPL v3.0 ライセンスとは何ですか？商用利用や自分のアプリとして有料販売できますか？',
      answer: [
        'GNU GPL v3.0（強いコピーレフト）は「無償」ではなく「自由」を保証するライセンスです。改変・再配布はもちろん、商用利用や有料販売も許可されています。',
        'ただし、改変版や派生物を外部へ配布（販売・公開など）する場合は、以下の義務を満たす必要があります。',
      ],
      bullets: [
        '同一ライセンスでの公開：派生物全体も GPLv3 でライセンスし、完全なソースコード（Corresponding Source）を提供する必要があります。',
        '表記の保持：著作権表示、変更点の通知、GPLv3 の LICENSE 本文を保持する必要があります。',
        '追加制限の禁止：利用者の改変・再配布を妨げる法的・技術的制限を加えることはできません（注：Apple App Store の標準 DRM 規約は GPLv3 と非互換とされることが多いため、公開時は別途ライセンス適合を確認してください）。',
        '外部配布しない社内利用のみであれば、原則としてソース公開義務は発生しません。',
        'OSM (ODbL-1.0) や国土地理院などの第三者データは、それぞれの利用規約に従う必要があります。',
      ],
    },
    {
      id: 'gnu-practical-use-coach',
      category: 'legal',
      question: 'GNU GPL v3.0 の制約がある中で、どのように活用できますか？スキーコーチや旅行会社が受講生向けのアプリとして配布できますか？',
      answer: [
        'はい、まったく問題ありません！GNU GPL v3.0 はレッスンやツアーなどの商用利用そのものを禁止するものではなく、「改変して外部へ配布したプログラムをオープンソースに保つ」ことを求めるライセンスです。',
        '個人ユーザーはもちろん、スキースクール、コーチ、旅行会社でも以下のような形で合法的に活用できます。',
      ],
      bullets: [
        '受講生・ツアー参加者専用の Firebase を構築して配布：「詳細設定 - Firebase 接続」ガイドに従って独自の Firebase プロジェクトと Vercel 下山報告サイトを作成し、ビルドした APK を配布（iOS は同じ RTDB URL を共有）できます。著作権表示・GPLv3 LICENSE を残し、ソースコードのリンク（GitHub 等）を案内すれば適合します。',
        'ブランドや指導向けカスタマイズ（ロゴ、集合地点、初期スキー場など）：有料レッスンやツアー特典として提供しても問題ありません。改変版を配布する場合は変更後のソースコードを GPLv3 で公開してください（秘密の Firebase 認証情報や受講生データは設定・データでありソースコードではないため公開しないでください）。',
        'コード変更なしのそのまま利用：Web 版で事前 3D ブリーフィングを行い、ゲレンデでは標準アプリでオフラインマップやログ記録、滑走後は 3D リプレイでフォームやラインの振り返りに活用できます。',
      ],
      relatedFeatureId: 'firebase-setup',
      relatedFeatureLabel: '「詳細設定 - Firebase 接続」ガイドを開く →',
    },
    {
      id: 'pack-data-license',
      category: 'legal',
      question: 'OSM や国土地理院 (GSI) から生成したオフライン 3D パックを商用利用・再配布できますか？',
      answer: [
        'GPLv3 は「ソースコード」に対するライセンスです。オフライン 3D パック（public/packs/）は公開データから作られた派生データであるため、コードに加えて元データの利用規約にも従う必要があります。',
      ],
      bullets: [
        'OpenStreetMap (ODbL-1.0)：コース・リフト・登山道・道路・建物データは ODbL-1.0 の対象であり、「© OpenStreetMap contributors」のクレジット表記および派生データベースの共有義務が適用されます。',
        '国土地理院 (GSI)：標高 DEM や航空写真は利用規約に従い出典（出典：国土地理院）を明記することで商用利用も可能です。',
        '商用製品へ転用・再配布する際は README のクレジット表記を保持し、最新の公式規約を確認してください。',
      ],
    },
    {
      id: 'saas-web-gpl',
      category: 'legal',
      question: 'アプリを配布せず、改変版を有料 Web サービス（SaaS）として公開するだけなら GPLv3 のソース公開は不要ですか？',
      answer: [
        'よくある GPLv3 と AGPLv3 の誤解です。純粋なサーバーサイド処理のみなら GPLv3 の公開義務は発生しませんが、本プロジェクトの中核機能はユーザーのブラウザ上で動作するフロントエンド JS/TS です。',
      ],
      bullets: [
        'FSF の解釈では、Web サイトを通じて改変したフロントエンド JavaScript / WebAssembly をブラウザへ配信・実行させる行為は「配布（Convey）」に該当します。',
        'そのため、無料・有料を問わず改変版 Web サイトを公開する場合は、対応するフロントエンドのソースコードを GPLv3 で提供する必要があります。',
        '完全にサーバー側のみで完結し、利用者端末へ送信されない独立したバックエンド処理（決済基盤など）のみ対象外です。',
      ],
    },
    {
      id: 'trade-dress-ui',
      category: 'legal',
      question: '画面構成が市販のスキーアプリや 3D 地図サイトに似ていますが、トレードドレス侵害や特許の問題はありませんか？',
      answer: [
        'レイアウトが似ているだけでは侵害になりません。3D 地形ビュー＋サイドバー、国際的なコース色分け（緑／赤・青／黒）は機能的・業界標準の表現であり、特定事業者の独占対象外です。',
      ],
      bullets: [
        'すべての UI コンポーネント、CSS、GLSL シェーダー、ロゴ、アイコン、ロジックは独自に実装されています。',
        '他社製品の商標、独自アセット、3D モデル、非公開 API は一切使用していません。',
      ],
    },
    {
      id: 'dual-license-appstore',
      category: 'legal',
      question: 'App Store の規約と GPLv3 が競合するとのことですが、作者本人の公開や商用デュアルライセンスは可能ですか？',
      answer: [
        'はい。著作権者本人は GPLv3 の単一制約を受けないため、必要に応じて App Store で配信したり、企業と個別の商用ライセンス（デュアルライセンス）を締結したりできます。',
      ],
      bullets: [
        'ただしこれは著作権者本人（および必要な権限を持つ範囲）に限られた権利です。',
        '第三者が別途許諾を得ずに GPLv3 コードを標準 DRM 付き App Store へ直接公開すると、ライセンス違反リスクが生じます。',
      ],
    },
    {
      id: 'different-firebase',
      category: 'firebase',
      question: '別々の人が各自の Firebase プロジェクトで別アプリを作った場合、お互いの位置は見えますか？',
      answer: [
        '見えません。Firebase プロジェクトごとに Firestore、Realtime Database（RTDB）URL、認証ユーザー空間、セキュリティルールは完全に分離されています。',
        'そのため、異なる Firebase に接続されたアプリ同士では同じチームコードを入力しても別のデータベースを参照するため、互いの現在地は共有されません。',
      ],
      bullets: [
        '位置を共有するには、チーム全員が「同じ Firebase プロジェクト」に接続する必要があります。',
        'Android：同じ google-services.json でビルドした同一の APK をメンバーで共有してインストールします。',
        'iOS：「設定 → Firebase RTDB」に同じ RTDB URL を貼り付ければ、再ビルドなしで Android ↔ iOS 間の位置共有ができます。',
        '下山報告 Web リンクも、同じ VITE_FIREBASE_RTDB_URL を設定した Vercel サイトを使用してください。',
      ],
      relatedFeatureId: 'firebase-setup',
      relatedFeatureLabel: '「詳細設定 - Firebase 接続」ガイドを開く →',
    },
    {
      id: 'fork-compatibility',
      category: 'firebase',
      question: '誰かがコードを改変（フォーク）した場合、異なるバージョンのアプリ間で位置を共有できますか？',
      answer: [
        'はい、次の条件を満たす限り共有できます：「同じ Firebase プロジェクトに接続していること」および「互換性のあるデータ構造・パス・認証・ルールを維持していること」。',
        '逆に、以下のいずれかが変更されている場合は互換性が失われます。',
      ],
      bullets: [
        '別の Firebase プロジェクト / RTDB URL に切り替えた場合。',
        'RTDB / Firestore のパス構造や JSON フィールド名を変更した場合。',
        'database.rules.json や firestore.rules の認証・アクセス権を変更し、読み書きが拒否される場合。',
        '補足（BLE セーフティロープ）：近距離オフライン BLE 連携は Firebase 不要ですが、同じ BLE Service UUID とパケット形式を維持する必要があります。',
      ],
      relatedFeatureId: 'team-ble',
      relatedFeatureLabel: '「チーム共有・BLE セーフティロープ」を見る →',
    },
    {
      id: 'firebase-key-security',
      category: 'firebase',
      question: 'google-services.json や VITE_FIREBASE_RTDB_URL を公開 Web や APK に含めると、悪用や高額請求の危険はありませんか？',
      answer: [
        'Firebase の API キーや RTDB URL は「公開識別子」であり、もともとフロントエンドや APK に含まれる想定の仕様です。それ単体で危険になるわけではありません。',
      ],
      bullets: [
        '本来の防御は Security Rules です。ガイドに従って firestore.rules / database.rules.json / storage.rules を正しく適用すれば、無権限の読み書きはブロックされます。',
        '高額請求の防止：無料の Spark プランでクレジットカードを登録しなければ、万が一枠を超過しても一時停止になるだけで請求は一切発生しません。',
        '追加対策として Google Cloud Console で HTTP リファラー制限やアプリ SHA-1 制限も設定できます。',
      ],
      relatedFeatureId: 'firebase-setup',
      relatedFeatureLabel: '「詳細設定 - Firebase 接続」ガイドを開く →',
    },
    {
      id: 'watch-link-leak',
      category: 'firebase',
      question: '下山報告リンクが漏洩した場合、第三者にずっと追跡されてしまいますか？',
      answer: [
        '永続的に追跡されることはありません。位置情報の書き込みは下山報告が有効な間だけ行われ、停止すれば更新も止まります。',
      ],
      bullets: [
        'データはすべてあなた自身の Firebase プロジェクトにのみ保存されます。',
        '漏洩の疑いがある場合はセッションを終了し、Firebase コンソールから該当ノードを削除すれば古いリンクは即座に無効化できます。',
      ],
      relatedFeatureId: 'safety-ar',
      relatedFeatureLabel: '「下山報告・SOS・AR 山座同定」を見る →',
    },
    {
      id: 'sideload-and-resign',
      category: 'usage',
      question: 'なぜ Google Play / App Store で配信していないのですか？iOS の 7 日ごとの再署名でデータは消えますか？',
      answer: [
        'ストア維持費や審査要件に加え、GNU GPL v3.0 と Apple App Store 規約の互換性上の懸念があるため、現在は GitHub Releases からオープンソースとして無料配布しています。',
        'すべてのソースコードとビルド手順は公開されているため、ご自身で検証・ビルドすることも可能です。',
      ],
      bullets: [
        'Android：提供 APK を直接インストールでき、署名の有効期限はありません。',
        'iOS（Sideloadly / SideStore / AltStore）：無料 Apple ID 署名は 7 日ごとの更新が必要ですが、更新されるのは証明書のみで、ダウンロード済み 3D パックや滑走ログはすべて保持されます。',
      ],
    },
    {
      id: 'offline-capabilities',
      category: 'usage',
      question: '山で電波がまったくないオフライン状態では、どの機能が使えますか？',
      answer: [
        '事前に Wi-Fi で 3D スキー場パック（1 箇所あたり約 7〜10 MB）をダウンロードしておけば、圏外でも主要機能のほとんどがそのまま動作します。',
      ],
      bullets: [
        '✅ オフライン対応：ダウンロード済み 81 箇所の 3D マップ、GPS 測位、バックグラウンド記録、斜度・方位・雪崩地形分析、ルート計画とナビ、最終リフト計算、AR 山座同定、3D リプレイ、BLE セーフティロープ。',
        '⚠️ オンライン必須：未キャッシュの全国オンライン地図タイル、2 時間キャッシュを超えた天気更新、Firebase クラウドチーム共有、Web 下山報告リンク。',
      ],
    },
    {
      id: 'battery-cold-weather',
      category: 'usage',
      question: '氷点下のゲレンデで GPS 記録を使うと電池消耗は激しいですか？節約のコツはありますか？',
      answer: [
        '低温ではバッテリー電圧が低下しやすく、3D 画面を点灯し続けると消費電力が増えます。以下の運用をおすすめします。',
      ],
      bullets: [
        '端末は外側のポケットではなく、体温に近い内ポケットに入れて保温する。',
        '滑走中はバックグラウンド記録を利用し、必要なときだけ画面を確認する。',
        'クラウド共有が不要なら機内モード＋GPS を併用し、微弱電波探索による消費を抑える。',
        '終日やバックカントリーではモバイルバッテリーを携行し、保温ポケット内に収納する。',
      ],
    },
    {
      id: 'safety-disclaimer',
      category: 'usage',
      question: 'コース図や斜度・雪崩地形分析、天気予報は完全に正確ですか？',
      answer: [
        '本アプリの 3D 地形・コース・気象データは公開の衛星 DEM、OpenStreetMap、Open-Meteo ECMWF モデルから再構成された計画・参考用の情報です。',
      ],
      bullets: [
        '当日のコース閉鎖、圧雪状況、隠れた障害物、最新の雪崩リスクは反映されません。',
        'スキー場内では現地の標識・ロープ・パトロールの指示を最優先してください。',
        'バックカントリーでは公的雪崩情報を確認し、ビーコン・プローブ・ショベルを必ず携行してください。',
      ],
    },
    {
      id: 'ble-range-vs-beacon',
      category: 'usage',
      question: 'BLE セーフティロープは尾根を越えて届きますか？雪崩ビーコンの代わりになりますか？iOS 画面ロックでも動きますか？',
      answer: [
        '尾根を越えることはできず、457 kHz の雪崩ビーコンや無線機の代わりには絶対になりません。',
      ],
      bullets: [
        '実測距離：見通しの良い開けた場所で数十メートル程度です。樹木、尾根、厚手のウェアなどで大きく減衰します。',
        '想定用途：滑走中に仲間が離れすぎたことを知らせる「近距離のはぐれ防止アラート」であり、遭難捜索用の機器ではありません。',
        'OS の省電力制御：画面ロック中や省電力モードではスキャン頻度が低下する場合があります。電池最適化の除外設定と、無線・目視での連絡併用をおすすめします。',
      ],
      relatedFeatureId: 'team-ble',
      relatedFeatureLabel: '「チーム共有・BLE セーフティロープ」を見る →',
    },
    {
      id: 'pack-size-quality',
      category: 'usage',
      question: '各 3D スキー場パックを 10 MB 以下に圧縮していますが、地形精度や画質は大きく劣化していませんか？',
      answer: [
        '大きく犠牲にすることなく、圧縮・ベイク設計によって精細さとスマホでの軽快さを両立しています（全 81 箇所で合計 573 MiB、1 箇所あたり最大 10 MiB 以下）。',
      ],
      bullets: [
        '標高データ：国土地理院 DEM5A/DEM10B を高密度バイナリへ量子化圧縮し、斜度変化や尾根線を保持しています。',
        '森林分布：重い個別 3D モデルの代わりに Meta 1m 樹冠高と Sentinel-2 NDVI/NDSI から軽量な grove.bin を生成し、InstancedMesh で高速描画します。',
        '遠景テクスチャ：64 km 四方の航空写真を最適ベイクすることで、容量を抑えつつタイルの縞模様ノイズを排除しています。',
      ],
      relatedFeatureId: '3d-resort',
      relatedFeatureLabel: '「3D スキー場・BC マップ」を見る →',
    },
    {
      id: 'gps-stats-difference',
      category: 'usage',
      question: 'Slopes / Strava / Apple Watch と同時計測すると、最高速度・距離・獲得標高がズレるのはなぜですか？',
      answer: [
        '異なるアプリ間で 5%〜15% 程度の差が出るのは正常な範囲です。主な要因は以下の通りです。',
      ],
      bullets: [
        'リフト／滑走判定のアルゴリズム差：低速移動や停止、乗車・降車の境界判定がアプリごとに異なります。',
        'GPS ノイズ平滑化：山間部や樹林帯でのマルチパス誤差に対するフィルタ設計により最高速度が変わります。',
        '標高ソースの違い：気圧計を使う時計と、GPS 高度／DEM 標高を使うアプリでは気象変化時に差が生じやすくなります。',
      ],
    },
    {
      id: 'liability-as-is',
      category: 'usage',
      question: 'ルートや斜度分析を参考にしてバックカントリーで遭難・怪我をした場合、開発者に法的責任はありますか？',
      answer: [
        'GNU GPL v3.0 第 15・16 条に基づき、本ソフトウェアおよび付随データ・分析機能は「現状有姿（AS-IS）」で提供されます。開発者・貢献者は安全性や特定目的への適合性を一切保証せず、利用に起因するいかなる損害についても責任を負いません。',
      ],
      bullets: [
        '斜度・方位・雪崩地形色分け・天気予報は計画と状況把握の補助情報であり、プロガイドの判断を代替しません。',
        '実際のルート選択と安全管理はすべて利用者ご自身の責任で行ってください。',
      ],
    },
    {
      id: 'privacy-data',
      category: 'privacy',
      question: '滑走ログや GPS 位置情報は開発者のサーバーに送信されますか？',
      answer: [
        'いいえ。本プロジェクトには開発者が管理する中央サーバーはなく、ログや位置情報を収集・送信することはありません。',
      ],
      bullets: [
        'Web 版：ルートや GPX 設定はお使いのブラウザ内（localStorage 等）にのみ保存されます。',
        'アプリ版：滑走ログやオフラインパックは端末内にのみ保存されます。',
        'チーム共有や下山報告機能でご自身の Firebase を接続した場合のみ、データはあなたの Firebase プロジェクトに保存されます。',
      ],
    },
    {
      id: 'contribute-resorts',
      category: 'privacy',
      question: '未収録のスキー場／BC の追加や、コース情報の誤り修正はどうすればいいですか？',
      answer: [
        'オープンソースコミュニティからの報告・修正・追加を歓迎しています。',
      ],
      bullets: [
        'コース・リフトの誤り：元データの OpenStreetMap を openstreetmap.org で直接修正すると、次回のパック更新時に反映されます。',
        '新規ゲレンデの要望や不具合報告：GitHub の Issue / Pull Request からお知らせください。',
        '独自パックのビルド：公開の scripts/build_resort_pack.py を使ってご自身で 3D パックを生成することもできます。',
      ],
    },
    {
      id: 'project-sustainability',
      category: 'privacy',
      question: '個人開発の無料プロジェクトですが、作者が更新を止めたり Open-Meteo / Vercel が終了したら使えなくなりますか？',
      answer: [
        'いいえ、使えなくなることはありません。そして「これこそが本プロジェクトで GNU GPL v3.0 を選んだ最大の理由」です。',
        '将来、技術バックグラウンドを持つ多くのスキーヤー・スノーボーダーが共同開発に参加し、いつでも保守を引き継げるようにすることで、台湾のスキーコミュニティがこれからもずっと完全無料で強力なゲレンデ安全ソフトを持ち続けられることを願っています。',
      ],
      bullets: [
        'GNU GPL v3.0 による持続可能なオープンソース：すべてのコードとパック生成スクリプトがコピーレフト下で公開されているため、単一の作者が更新を止めても、コミュニティがフォークして保守・拡張を続けられます。',
        'オフライン機能は恒久的に動作：ダウンロード済みの 3D パックがあれば、外部サーバーが一切なくても地図表示・GPS 記録・ナビ・最終リフト・AR・3D リプレイ・BLE がそのまま動作します。',
        '単一サービスへの非依存：Web ホスティングや天気 API が終了しても別サービスへ差し替え可能です。',
      ],
    },
    {
      id: 'why-free-no-ads',
      category: 'privacy',
      question: '完全無料・オープンソースで作者に何のメリットがありますか？広告やトラッカー、マイニングは入っていませんか？',
      answer: [
        '広告、課金壁、サードパーティ追跡 SDK、マイニングコードは一切含まれていません。',
      ],
      bullets: [
        '開発の動機：近年ますます重視されている「雪山・ゲレンデの安全意識」の普及を後押しし、スノーボードと技術への情熱を活かして、誰でもオフラインで頼れる広告なしの安全ツールを届けるためです。',
        'Web・Android・iOS の全ソースコードとビルドスクリプトが GitHub で公開されており、誰でも監査・独自ビルドできます。',
      ],
    },
  ],
  feedbackTitle: '解決しませんか？不具合報告・機能リクエストをお送りください',
  feedbackSubtitle: 'コース情報の誤り、アプリや Web の不具合、追加してほしいスキー場や新機能のアイデアなど、お気軽にメールでお知らせください。',
  feedbackBugLabel: '🐛 不具合報告',
  feedbackBugSubject: '[3D Ski Resort Map] 不具合報告',
  feedbackBugBody: '【利用環境】Web / Android / iOS\n【端末・OS バージョン】\n【発生したスキー場／ページ】\n【不具合の内容と再現手順】\n',
  feedbackFeatureLabel: '✨ 機能リクエスト',
  feedbackFeatureSubject: '[3D Ski Resort Map] 機能リクエスト',
  feedbackFeatureBody: '【希望する機能または追加してほしいスキー場・BC】\n【利用シーン・期待する効果】\n',
  feedbackEmailHint: '送信先：',
  feedbackCopyEmailLabel: 'アドレスをコピー',
  feedbackCopiedLabel: 'コピーしました',
  features: [
    {
      id: '3d-resort',
      icon: '🏔️',
      platform: 'both',
      firebaseDependency: 'none',
      title: '3D スキー場・BC マップ',
      shortTitle: '3D マップ',
      tagline: '日本全国 81 箇所のスキー場・バックカントリーを高精細 Three.js で再現。',
      summary:
        '主要スキー場 59 箇所と BC エリア 22 箇所を収録。衛星由来の森林分布や航空写真テクスチャ、視認性の高いコース・リフト表示で地形の起伏を立体的に把握できます。',
      platformNote:
        'Web・App どちらでも 3D 操作やコース詳細表示が可能です。Web は随時読込、App は 1 箇所約 7〜10 MB でオフライン保存できます。',
      highlights: ['全国 81 箇所収録', '衛星森林・航空写真', 'レイヤー個別切替', '都道府県・多言語検索'],
      steps: [
        { title: 'スキー場または BC を選ぶ', detail: '都道府県リストから開くか、日本語・英語・中国語や「BC」キーワードで検索します。現在地ボタンで最寄りを自動表示できます。' },
        { title: 'カメラ操作とプリセット視点', detail: 'ドラッグで回転、ホイール／ピンチで拡大縮小。視点ボタンで山頂・麓・全景へすぐ移動できます。' },
        { title: 'レイヤー表示を調整する', detail: 'コース、リフト、登山道、道路、宿泊施設を個別にオン・オフできます（登山道・道路・宿泊は初期状態オフ）。' },
        { title: 'コース・リフトをタップして確認', detail: '気になるコースやリフトを選択すると、難易度・標高差・詳細スペックが表示されます。' },
      ],
      tips: [
        'BC エリアにはカード右上に「BC / 野雪区」バッジが表示されます。',
        'ヘッダー右側のドロップダウンから、一覧へ戻らず別のスキー場へ移動できます。',
      ],
      cta: { label: 'ニセコの 3D マップを開く', action: 'resort', resortId: 'niseko-united' },
    },
    {
      id: 'terrain-analysis',
      icon: '📐',
      platform: 'both',
      firebaseDependency: 'none',
      title: '3D 地形分析・雪況評価',
      shortTitle: '地形分析',
      tagline: '斜度・方位・雪崩帯（30°〜45°）・日照シミュレーション・0°C 凍結線。',
      summary:
        'GPU シェーダーで 3D 地形上に斜度や方位、雪崩発生リスクが高い 30°〜45° 帯をリアルタイム色分け。日時別の日照影アニメーションや ECMWF 連動の凍結線も表示します。',
      platformNote:
        'Web・App ともにフル対応。凍結線は ECMWF 予報値を自動取得しつつ、スライダーで手動シミュレーションもできます。',
      highlights: ['斜度 / 方位カラー表示', '雪崩帯 30°〜45°', '日照影アニメーション', 'ECMWF 凍結線'],
      steps: [
        { title: '地形分析パネルを開く', detail: '3D スキー場画面の「地形分析」ボタンを押して設定パネルを表示します。' },
        { title: 'オーバーレイモードを選択', detail: '「斜度」「方位」「雪崩帯」「緩斜面」を切り替えて地形特性を把握します。' },
        { title: '時間帯ごとの日照を確認', detail: '日照分析をオンにし、時刻スライダーまたは再生ボタンで陽当たりと日陰の移り変わりを確認します。' },
        { title: '0°C 凍結線を表示', detail: 'ECMWF 予報高度をワンタップで反映し、パウダーや湿雪の境界標高をチェックできます。' },
      ],
      tips: [
        'バックカントリーでは「雪崩帯」と「方位」を組み合わせて確認するのが効果的です。',
        '「リセット」ボタンでいつでも通常表示に戻せます。',
      ],
      cta: { label: '白馬八方尾根で試す', action: 'resort', resortId: 'hakuba-happo-one' },
    },
    {
      id: 'route-navigation',
      icon: '🧭',
      platform: 'both',
      firebaseDependency: 'none',
      title: 'ルート計画・ナビ・最終リフト',
      shortTitle: 'ルート・最終リフト',
      tagline: '難易度別自動ルート作成、手描きトラック、GPS ナビ、最終リフト逆算。',
      summary:
        '「ルート・コース・リフト・計画」の 4 タブ構成。難易度条件を指定した自動経路探索と 3D フライト、手描きルート編集、GPS リアルタイムナビ、最終リフトのカウントダウンを統合しています。',
      platformNote:
        'Web 版はルート計画・GPX 入出力・ブラウザ GPS ナビに対応。App 版はバックグラウンド位置情報とオフライン誘導に対応します。',
      highlights: ['難易度別自動探索', '手描き & 3D フライト', 'GPS ナビ HUD', '最終リフト逆算アラート'],
      steps: [
        { title: '自動ルート探索を実行', detail: '「ルート」タブで出発地と目的地を選び、難易度フィルターを指定すると最適なリフト＋コース経路を提案します。' },
        { title: 'ナビ用ルートへ変換・編集', detail: 'ワンタップでナビルートに変換するか、地図タップ・手描きでウェイポイントを自由に追加します。' },
        { title: 'GPS ナビを開始', detail: '通過済み（グレー）と残区間（グリーン）を 3D 帯で表示し、50m 以上逸脱すると警告を出します。' },
        { title: '最終リフトを設定', detail: '営業終了時刻と帰還ベースを指定すると、残り時間と帰還ルートをリアルタイム計算します。' },
      ],
      tips: [
        '作成したルートは GPX 1.1 で書き出して Garmin などのウォッチへ転送できます。',
        'Web で GPS ナビを使う場合は HTTPS 環境で位置情報の許可を有効にしてください。',
      ],
      cta: { label: '3D マップでルート計画を試す', action: 'resort', resortId: 'niseko-united' },
    },
    {
      id: 'explore-planner',
      icon: '🗺️',
      platform: 'both',
      firebaseDependency: 'none',
      title: '全国マップ・登山計画',
      shortTitle: '全国マップ',
      tagline: 'MapLibre 全国地形図、リアルタイム等高線、BRouter 登山道ルーティング。',
      summary:
        'OSM や国土地理院（標準・淡色・航空写真）と AWS Terrarium 3D DEM を組み合わせ、自動等高線生成・登山道／直線ハイブリッド経路・泊数分割・日の出日の入り計算・沿道天気予報に対応しています。',
      platformNote:
        'Web・App ともにフル対応。全国マップのスキー場ピンからワンタップで Three.js の 3D マップへシームレスに切り替えられます。',
      highlights: ['OSM / 地理院地図切替', 'リアルタイム等高線', '複数日行程・日没警告', 'GPX 1.1 入出力'],
      steps: [
        { title: '場所検索と背景地図切替', detail: '全国の雪場・百名山・山小屋・登山口を検索し、背景地図や等高線レイヤーを切り替えます。' },
        { title: '登山道または直線でルート作成', detail: '地図をタップしてポイントを追加。BRouter が登山道に沿って自動接続し、ドラッグで区間を再計算できます。' },
        { title: '宿泊地・ペース・出発時刻を設定', detail: '中間点に宿泊マークを付けると日程が分割され、50%〜200% のペース調整と日没警告が確認できます。' },
        { title: '保存・3D 雪場へ移動', detail: '下書きは自動保存され、GPX 書き出しが可能。雪場ピンをクリックすると 3D マップへ直行できます。' },
      ],
      tips: [
        '等高線の間隔はズーム倍率に応じて 10m/50m 〜 500m/1000m に自動最適化されます。',
        '任意の OpenRouteService API キーを設定から追加することもできます。',
      ],
      cta: { label: '全国マップを開く', action: 'explore' },
    },
    {
      id: 'weather-forecast',
      icon: '🌨️',
      platform: 'both',
      firebaseDependency: 'none',
      title: '14日間天気・積雪予報',
      shortTitle: '天気・積雪予報',
      tagline: 'ECMWF 14日間予報、標高別気温補正、Windy / snow-forecast 連携。',
      summary:
        '各 3D スキー場下部のバーから Open-Meteo ECMWF IFS の 14日間予報を表示。山頂・中腹・麓の標高減率補正、3時間ごとの降雪と風速、2時間のオフラインキャッシュに対応しています。',
      platformNote:
        'Web・App 両方で利用可能。一度読み込んだ予報は 2 時間ローカルキャッシュされ、電波が不安定な現地でも確認できます。',
      highlights: ['ECMWF 14日間予報', '山頂/中腹/麓の補正', '3時間別詳細テーブル', 'Windy / snow-forecast'],
      steps: [
        { title: 'スキー場下部の予報バーを開く', detail: '14日分の最高／最低気温、積雪量、天気アイコンが一覧表示されます。' },
        { title: '標高を切り替える', detail: '「山頂」「中腹」「麓」を切り替えると、大気減率に基づいて気温が自動再計算されます。' },
        { title: '日別カードで詳細を確認', detail: '任意の日付を選ぶと 3 時間ごとの降雪量・風速・突風・風向を確認できます。' },
        { title: '外部気象サイトへ遷移', detail: 'Windy の積雪レイヤーや、選択中の標高に合わせた snow-forecast.com をワンタップで開けます。' },
      ],
      tips: [
        '大型統合スキー場では複数エリア向けの snow-forecast ボタンが並んで表示されます。',
        '風速・突風を事前に確認してリフト運休リスクを判断するのに便利です。',
      ],
      cta: { label: 'ニセコの天気予報を見る', action: 'resort', resortId: 'niseko-united' },
    },
    {
      id: 'relive-season',
      icon: '🎬',
      platform: 'both',
      firebaseDependency: 'none',
      title: '3D リプレイ・シーズンヒートマップ',
      shortTitle: 'リプレイ・統計',
      tagline: 'シネマティックな 3D 飛行再生、MP4 書き出し、写真ピン、年間ヒートマップ。',
      summary:
        'GPX や滑走ログを立体 3D カメラで再生し、速度・斜度カラー、リフト区間スキップ、プライバシーマスク、写真・BGM 挿入、MP4 出力に対応。さらにシーズン全体のヒートマップやコース制覇率、まとめポスター作成も可能です。',
      platformNote:
        'Web 版は GPX 読込・共有リンク閲覧・MP4 出力に対応。App 版は記録済み滑走ログをそのままワンタップで再生・集計できます。',
      highlights: ['3D 飛行 & MP4 出力', '写真ピン・BGM 合成', 'シーズンヒートマップ', 'コース制覇率ポスター'],
      steps: [
        { title: 'GPX 読込またはデモデータを起動', detail: '3D スキー場内の「リプレイ」または「シーズン統計」パネルから軌跡を読み込みます。' },
        { title: '演出とプライバシー設定を調整', detail: 'カラーモード切替、リフトスキップ、開始・終了地点のプライバシーマスク、写真や BGM の追加を行えます。' },
        { title: 'MP4 動画や共有リンクを作成', detail: 'アスペクト比を選んで MP4 書き出し、またはブラウザ閲覧用の共有リンクを作成します。' },
        { title: 'ヒートマップとまとめポスター保存', detail: 'シーズンタブで滑走密度の可視化やコース制覇率の確認、SNS 用ポスター画像の保存ができます。' },
      ],
      tips: [
        'プライバシーマスクを有効にすると宿周辺の出発・到着座標が自動で隠れます。',
        'デモシーズンを読み込むと、GPX が手元になくても熱量マップを試せます。',
      ],
      cta: { label: '3D スキー場で体験する', action: 'resort', resortId: 'niseko-united' },
    },
    {
      id: 'offline-recording',
      icon: '📥',
      platform: 'app',
      firebaseDependency: 'none',
      title: 'オフライン管理・GPS 滑走記録',
      shortTitle: 'オフライン記録',
      tagline: '1 箇所 7〜10 MB の軽量オフラインパックとバックグラウンド GPS 記録。',
      summary:
        'アプリ本体は軽量で、必要なスキー場だけ個別にダウンロード可能。滑走時は画面ロック中でも GPS を記録し、滑走とリフトを自動判定して本数・標高差・最高速度を算出します。',
      platformNote:
        'Android / iOS アプリ限定機能です。ブラウザではバックグラウンドでの長時間 GPS 記録およびオフラインパック管理に対応していません。',
      highlights: ['単場 7〜10 MB 保存', 'バックグラウンド GPS', 'リフト・滑走自動判定', 'GPX 書き出し対応'],
      steps: [
        { title: '目的のスキー場を事前ダウンロード', detail: 'アプリの一覧画面から対象スキー場パック（約 7〜10 MB）を保存すると機内モードでも 3D 表示できます。' },
        { title: 'スタートボタンで記録開始', detail: '「記録」タブで開始を押すと、ポケットに入れたままバックグラウンドで軌跡を収集します。' },
        { title: '滑走データをリアルタイム確認', detail: '本数・累計標高差・最高速度・滑走距離とグラフを自動集計します。' },
        { title: '保存してリプレイや統計へ連携', detail: '停止して保存すれば 3D リプレイ、ヒートマップ、GPX 書き出しへ即座に活用できます。' },
      ],
      tips: [
        'ホテルの Wi-Fi で事前に 3D パックと天気予報キャッシュを取得しておくのがおすすめです。',
        '不要になったパックはアプリ内からいつでも削除して空き容量を確保できます。',
      ],
      cta: { label: 'Android / iOS アプリを入手', action: 'download' },
    },
    {
      id: 'team-ble',
      icon: '📡',
      platform: 'app',
      firebaseDependency: 'partial',
      firebaseNote:
        'チームリアルタイム位置共有・ルート配信・軌跡統合・通知には Firebase 接続が必要です。未設定時は「オフラインデモモード」になり模擬メンバーのみ表示されます。BLE セーフティロープは Firebase・通信不要で利用できます。',
      title: 'チーム共有・BLE セーフティロープ',
      shortTitle: 'チーム・安全ロープ',
      tagline: 'QR コードで即座に位置共有、圏外では BLE Bluetooth で離脱アラート。',
      summary:
        'グループ滑走向けに、オンライン時は QR コードで参加して 3D 地図上に仲間を表示。電波の届かないツリーランやバックカントリーでは BLE 信号強度で距離を監視し、離れすぎた際にアラートを出します。',
      platformNote:
        'Android / iOS アプリ限定機能です。端末ネイティブの Bluetooth LE 通信とバックグラウンド位置共有が必要です。',
      highlights: ['QR コードで簡単参加', '3D 上で仲間を表示', '圏外 BLE 距離監視', '離脱アラート通知'],
      steps: [
        { title: 'チームルームを作成・参加', detail: '「チーム」タブで QR コードを表示し、メンバーが読み取ると互いの現在地が 3D マップ上に反映されます。' },
        { title: 'BLE セーフティロープを有効化', detail: '圏外エリアでは BLE カードで仲間とペアリングし、常時 RSSI 信号を確認します。' },
        { title: '距離アラートを受け取る', detail: '設定距離を超えると「安全」から「警告」「切断」へ状態が遷移し、音と振動で知らせます。' },
        { title: '滑走後にログを統合', detail: 'メンバーの記録をまとめて比較・確認できます。' },
      ],
      tips: [
        'BLE セーフティロープは携帯電波がゼロの場所でも動作し、吹雪や親子滑走に役立ちます。',
        '安定したバックグラウンド動作のため省電力最適化の除外設定を推奨します。',
      ],
      cta: { label: 'アプリをダウンロード', action: 'download' },
    },
    {
      id: 'safety-ar',
      icon: '🛟',
      platform: 'hybrid',
      firebaseDependency: 'partial',
      firebaseNote:
        '下山報告のリアルタイム Web 追跡には Firebase Realtime Database（VITE_FIREBASE_RTDB_URL）が必要です。未設定時は Web 追跡ページが未設定エラーとなり、アプリ内のローカルタイマーのみ動作します。SOS テキスト作成と AR 山座同定は Firebase 不要です。',
      title: '下山報告・SOS・AR 山座同定',
      shortTitle: '下山報告・AR',
      tagline: 'インストール不要の Web 追跡ページ、SOS 座標送信、AR カメラ山名表示。',
      summary:
        'アプリで「下山報告」を開始すると共有リンクが発行され、家族や友人は Web ブラウザだけで位置とステータス（通常／未更新／超過／SOS）を確認可能。SOS メッセージ作成や AR 山名ファインダーも搭載しています。',
      platformNote:
        '下山報告送信・SOS 作成・AR カメラ山座同定はアプリ限定ですが、発行された下山報告リンクの閲覧画面は Web ブラウザでそのまま利用できます。',
      highlights: ['Web 不要インストール追跡', '超過・SOS 警告表示', 'SOS 座標テキスト生成', 'AR 山座ファインダー'],
      steps: [
        { title: 'アプリで下山報告を開始', detail: '帰還予定時刻を設定し、生成された専用リンクを家族や同行者へ送ります。' },
        { title: '家族側が Web で状態確認', detail: 'リンクを開くと本サイトの 3D マップ／全国マップ上に追跡バナーと現在地ピンが表示されます。' },
        { title: '緊急時は SOS シートを開く', detail: '緯度経度・標高・スキー場連絡先を含む定型 SOS メッセージをワンタップでコピー・送信できます。' },
        { title: 'AR で周囲の山名を調べる', detail: 'アプリからカメラを向けると、方位と標高に基づいて周囲のピーク名と距離を重ねて表示します。' },
      ],
      tips: [
        '下山後はアプリで「帰還完了」を押すと Web 画面のステータスも終了状態に更新されます。',
        'AR 精度を高めるため、利用前にスマホを 8 の字に動かしてコンパスを補正してください。',
      ],
      cta: { label: 'アプリをダウンロード', action: 'download' },
    },
    {
      id: 'firebase-setup',
      icon: '🔥',
      platform: 'both',
      firebaseDependency: 'required',
      firebaseNote:
        'このページでは、自分の無料 GitHub・Vercel・Firebase（Spark プラン）を使って「チーム共有」と「下山報告 Web 追跡」を 0 円で有効化する手順を初心者向けに解説します。',
      title: '詳細設定 - Firebase 接続',
      shortTitle: '詳細：Firebase 接続',
      tagline: 'プログラミング未経験でも自分専用の Vercel + Firebase + アプリを構築し、無料でほぼ無制限に利用できます。',
      summary:
        '通常の有料スキーアプリが月額課金を行う理由は、Vercel や Firebase の無料枠を「全員で共有」するとすぐ上限に達するためです。自分と少人数の仲間専用に無料アカウントを作成すれば、消費量は無料枠の 1% 未満。クレジットカード不要・月額 $0 で実質プレミアムプランと同等に利用できます。',
      platformNote:
        'Web は Vercel 環境変数（VITE_FIREBASE_RTDB_URL）、Android は app/google-services.json を配置して APK をビルド、iOS はアプリ設定画面へ RTDB URL を貼るか GitHub Actions で独自 IPA を作成できます。',
      highlights: ['Vercel + Firebase 無料枠', 'プログラミング知識不要', 'GitHub → Vercel → Firebase', 'APK / IPA インストール手順'],
      steps: [
        { title: '無料セルフホストがお得な理由を知る', detail: '個人や少人数グループ専用なら無料枠の上限にほぼ到達しません。' },
        { title: 'GitHub アカウントと独自 Repo を作成', detail: 'Fork ボタンまたは GitHub Desktop でコードを自分のアカウントへコピーします。' },
        { title: '無料 Firebase（Spark プラン）を作成', detail: 'Authentication・Firestore・Realtime Database・Storage を有効化しルールを公開します。' },
        { title: 'Vercel で Web ページを公開', detail: 'GitHub からインポートし、VITE_FIREBASE_RTDB_URL を設定して Deploy します。' },
        { title: 'アプリへ Firebase 設定を組み込みビルド', detail: 'Android は google-services.json 配置、iOS は設定画面入力または GitHub Actions で IPA 作成。' },
        { title: 'Android / iOS 端末へインストール', detail: 'APK の直接インストールまたは Sideloadly / SideStore による無料サイドロードを行います。' },
      ],
      guideSections: [
        {
          id: 'why-self-host',
          badge: '基礎知識',
          title: 'なぜ通常は有料？自分専用にすると無料でほぼ無制限になる理由',
          lead: 'Vercel と Firebase には優秀な無料枠がありますが、上限は「1 アカウントあたり」で計算されます。',
          bullets: [
            '公開サービス（全員共有）：1 万人が同じアカウントに接続すると、月間通信量や同時接続数（Spark は 100 接続）がすぐ上限を超え、有料課金が必須になります。',
            '自分専用（個人／仲間内）：自分と数人の仲間だけなら無料枠の 1% 未満しか消費しません。クレジットカード登録も不要で $0/月のまま快適に運用できます。',
          ],
          callout: '注意：作成した自分専用の URL や APK を不特定多数に公開すると自分の無料枠を使い切ってしまうため、同行する仲間内だけで共有してください。',
        },
        {
          id: 'step-github',
          badge: 'ステップ 1',
          title: 'GitHub アカウント作成・Repo 作成・コード配置',
          lead: 'GitHub は無料のコード保管庫です。Vercel や iOS ビルド自動化がここからファイルを取得します。',
          steps: [
            { title: 'GitHub に無料登録', detail: 'github.com の「Sign up」からメールアドレスとパスワードでアカウントを作成します。' },
            {
              title: '方法 A（一番簡単・Fork）',
              detail: '下記の各リポジトリを開き、右上の「Fork」を押すだけで自分のアカウントへ丸ごとコピーできます。',
              code: 'Web: https://github.com/cheanlee0321/3d_ski_resort_map_web\nAndroid: https://github.com/cheanlee0321/3d_ski_resort_map_android\niOS: https://github.com/cheanlee0321/3d_ski_resort_map_ios',
            },
            {
              title: '方法 B（新規 Repo にアップロード）',
              detail: '「+ → New repository」で新しいリポジトリを作成し、元リポジトリの「Code → Download ZIP」を展開して GitHub Desktop アプリからプッシュします（コマンド入力不要）。',
            },
          ],
        },
        {
          id: 'step-firebase',
          badge: 'ステップ 2',
          title: 'Firebase プロジェクト作成（無料 Spark プラン）',
          lead: 'console.firebase.google.com でプロジェクトを作成し、Spark プランのまま以下の 4 サービスを有効にします。',
          steps: [
            { title: 'Authentication', detail: 'Sign-in method で「Google」と「匿名（Anonymous）」を有効にします。' },
            { title: 'Cloud Firestore', detail: '本番モード（東京 asia-northeast1）で作成し、firebase/firestore.rules を Rules タブへ貼り付けて Publish。' },
            {
              title: 'Realtime Database',
              detail: 'asia-southeast1 で作成し、表示された URL をメモします。firebase/database.rules.json を Rules タブへ貼り付けて Publish。',
              code: 'https://<project-id>-default-rtdb.asia-southeast1.firebasedatabase.app',
            },
            { title: 'Storage', detail: '初期設定後、firebase/storage.rules を Rules タブへ貼り付けて Publish。' },
          ],
        },
        {
          id: 'step-vercel',
          badge: 'ステップ 3',
          title: 'Vercel で自分の Web サイトを公開',
          lead: 'vercel.com に「Continue with GitHub」でログインし、自分の Web リポジトリをインポートします。',
          steps: [
            { title: 'Add New → Project', detail: 'Fork した 3d_ski_resort_map_web を選択して Import。' },
            {
              title: 'Environment Variables に追加',
              detail: 'Name に VITE_FIREBASE_RTDB_URL、Value にステップ 2 の Realtime Database URL を設定します。',
              code: 'Name:  VITE_FIREBASE_RTDB_URL\nValue: https://<project-id>-default-rtdb.asia-southeast1.firebasedatabase.app',
            },
            { title: 'Deploy', detail: '1〜2 分待つと自分専用の https://xxx.vercel.app が公開されます。' },
          ],
        },
        {
          id: 'step-build-app',
          badge: 'ステップ 4',
          title: 'Firebase 設定を追加して Android / iOS アプリをビルド',
          steps: [
            { title: 'Android：google-services.json を配置', detail: 'Firebase プロジェクト設定で Android アプリ（app.skiresort3d）を追加し、SHA-1 指紋を登録後に google-services.json を app/google-services.json へ保存します。' },
            {
              title: 'Android：Web アセット同期と APK ビルド',
              detail: 'Android Studio からビルドするか、下記のコマンドを実行します。',
              code: 'python scripts/sync_web_assets.py --mode thin\n.\\gradlew.bat assembleRelease -PpackBundle=thin',
            },
            { title: 'iOS（簡単）：設定画面に URL を入力', detail: '標準 IPA を入れ、「設定 → Firebase RTDB」に自分のデータベース URL を貼るだけでもチーム位置同期が有効になります。' },
            { title: 'iOS（独自ビルド）：GitHub Actions', detail: 'Fork した iOS リポジトリに WEB_REPO_TOKEN シークレットを設定し、「Actions → Build and Release iOS → Run workflow」（unsigned / publish_release: false）で Mac 不要の IPA 生成が可能です。' },
          ],
        },
        {
          id: 'step-install',
          badge: 'ステップ 5',
          title: 'Android / iOS スマホへインストール',
          steps: [
            { title: 'Android', detail: '生成した .apk を端末へ転送し、「不明なアプリのインストール」を許可して導入します。' },
            { title: 'iOS', detail: 'Sideloadly または SideStore / AltStore で .ipa を無料 Apple ID 署名し、証明書を信頼＆デベロッパモードを有効にします（7日ごとに再署名が必要・データは保持されます）。' },
          ],
        },
      ],
      tips: [
        'Spark プランのままならクレジットカード未登録のため課金される心配はありません。',
        'チームメンバーは必ず同じ Firebase プロジェクトを参照するアプリ／URL を利用してください。',
      ],
      cta: { label: 'アプリダウンロード画面で手順を確認', action: 'download' },
    },
  ],
};

const EN_CONTENT: FeaturesGuideContent = {
  heroEyebrow: 'WEB & MOBILE GUIDE',
  heroTitle: 'Features Guide',
  heroSubtitle:
    'Explore all 9 core capabilities across the Web app and Android / iOS mobile apps, plus 1 step-by-step "Advanced Setup - Firebase Connection" guide for beginners.',
  overviewTab: 'Overview',
  filterAll: 'All (9)',
  filterWeb: 'On Web',
  filterApp: 'On App',
  filterAppOnly: 'App Only (2)',
  searchPlaceholder: 'Search features or keywords (GPX, Firebase, Vercel, BLE)…',
  searchEmpty: 'No features match "{{query}}". Try another keyword or reset filters.',
  resetFiltersLabel: 'Reset Filters',
  keyboardHint: 'Tip: Use ← / → keys to switch feature subpages',
  platformLabels: {
    both: 'Web & App',
    web: 'Web Only',
    app: 'App Only (Android / iOS)',
    hybrid: 'Web Viewer / Full App',
  },
  platformSummary: {
    both: 'Available on both platforms — plan on a big screen in Web and carry it offline in the App.',
    web: 'Designed specifically for desktop and mobile web browsers.',
    app: 'Requires native hardware capabilities (background GPS, BLE, offline pack storage) — Android & iOS only.',
    hybrid: 'Broadcasting, SOS drafting, and AR camera require the App; friends can watch live sessions directly in any Web browser.',
  },
  firebaseLabels: {
    none: 'No Firebase needed',
    partial: 'Partial Firebase (degrades without)',
    required: 'Requires Firebase (degrades / unavailable without)',
  },
  firebaseRequirementTitle: 'Firebase Requirement & Fallback Behavior',
  firebaseOpenSetupLabel: 'Open "Advanced Setup - Firebase Connection" Guide →',
  firebaseSectionTitle: 'Which Features Require Firebase? (Fallback / Unavailable Without It)',
  firebaseSectionSubtitle:
    'All 3D maps, terrain shaders, offline logging, and forecasts work 100% without Firebase. Only the 2 real-time cloud features below rely on Firebase and gracefully degrade or pause if unconfigured.',
  firebaseRequiresLabel: 'Firebase Services Needed',
  firebaseWithoutLabel: 'Without Firebase',
  firebaseStillWorksLabel: 'Still Works Offline',
  firebaseSectionCtaLabel: 'Open "Advanced Setup - Firebase Connection" Free Self-Host Guide →',
  firebaseAffectedItems: [
    {
      featureId: 'team-ble',
      icon: '📡',
      title: 'Team Sync & BLE Safety Rope',
      requires: 'Firebase Auth (Google), Cloud Firestore, Realtime Database, Cloud Storage, and FCM.',
      withoutFirebase:
        'Falls back to Offline Demo Mode — live teammate location sharing via QR/invite code, leader route publishing, cloud track merging, and push alerts are disabled (mock teammates only).',
      stillWorks: 'BLE Safety Rope (short-range Bluetooth separation alert) works completely offline with zero Firebase needed.',
    },
    {
      featureId: 'safety-ar',
      icon: '🛟',
      title: 'Safe return, SOS & AR Peaks',
      requires: 'Firebase Realtime Database (VITE_FIREBASE_RTDB_URL) and Anonymous Auth.',
      withoutFirebase:
        'Live Safe return web tracking is unavailable — opening ?watch=<token> displays an unconfigured database notice; only local countdown reminders stay active on device.',
      stillWorks: 'One-tap SOS coordinate message drafting and the AR Peak Finder camera work completely offline without Firebase.',
    },
  ],
  openSubpageLabel: 'Guide & Demo →',
  backToOverviewLabel: '← Back to Overview',
  platformAvailabilityTitle: 'Platform Availability',
  usageStepsTitle: 'How to Use',
  tipsTitle: 'Helpful Tips',
  demoTitle: 'Interactive Demo',
  demoBadge: 'LIVE DEMO',
  prevFeatureLabel: '← Previous',
  nextFeatureLabel: 'Next →',
  matrixTitle: 'Web vs. App Feature Matrix',
  matrixSubtitle: 'Quickly compare platform support and Firebase requirements across every major feature.',
  matrixColFeature: 'Feature',
  matrixColWeb: 'Web Browser',
  matrixColApp: 'Mobile App (Android / iOS)',
  matrixColFirebase: 'Firebase Requirement',
  matrixRows: [
    { featureId: '3d-resort', label: '3D Ski Resort & BC Maps', web: '✓ Streamed online (81 sites)', app: '✓ Offline pack downloads', firebase: 'Not required' },
    { featureId: 'terrain-analysis', label: '3D Terrain & Snow Analysis', web: '✓ Full support', app: '✓ Full support', firebase: 'Not required' },
    { featureId: 'route-navigation', label: 'Routing, Nav & Last Lift', web: '✓ Planning + browser GPS nav', app: '✓ Offline + background nav', firebase: 'Not required' },
    { featureId: 'explore-planner', label: 'Japan Map & Hike Planner', web: '✓ Full support', app: '✓ Full support', firebase: 'Not required' },
    { featureId: 'weather-forecast', label: '14-Day Weather & Snow Forecast', web: '✓ Full support (2h cache)', app: '✓ Full support (cached)', firebase: 'Not required' },
    { featureId: 'relive-season', label: '3D Replay & Season Heatmap', web: '✓ GPX import / MP4 export', app: '✓ Direct local track replay', firebase: 'Not required' },
    { featureId: 'offline-recording', label: 'Offline Packs & GPS Recording', web: '— Live location view only', app: '✓ App-exclusive full suite', firebase: 'Not required' },
    { featureId: 'team-ble', label: 'Team Sync & BLE Safety Rope', web: '— No browser BLE radio', app: '✓ App-exclusive full suite', firebase: 'Partial (Demo fallback; BLE offline)' },
    { featureId: 'safety-ar', label: 'Safe return, SOS & AR Peaks', web: '◐ Browser watcher view', app: '✓ Broadcast, SOS & AR', firebase: 'Partial (No Web watch; SOS/AR offline)' },
    { featureId: 'firebase-setup', label: 'Advanced Setup - Firebase Connection', web: '✓ Vercel deploy guide', app: '✓ APK / IPA build guide', firebase: 'Setup guide (Free Spark tier)' },
  ],
  faqTitle: 'Frequently Asked Questions (FAQ)',
  faqSubtitle: 'Answers about copyright & licensing, commercial use, Firebase multi-project isolation, forked-version compatibility, offline behavior, and privacy.',
  faqCategoryLabels: {
    all: 'All (23)',
    legal: 'Copyright & License',
    firebase: 'Firebase & Forks',
    usage: 'Offline, Install & Field Use',
    privacy: 'Privacy & Contributing',
  },
  faqExpandAllLabel: 'Expand All',
  faqCollapseAllLabel: 'Collapse All',
  faqItems: [
    {
      id: 'copyright-inspiration',
      category: 'legal',
      question: 'This web app and mobile app take inspiration from several products. Are there copyright or plagiarism risks?',
      answer: [
        'Copyright protects specific expressions (source code, artwork, proprietary assets, UI graphics, and closed data), not general functional concepts such as 3D terrain viewing, piste routing, track recording, 3D replay, or team location sharing.',
        'All core code across Web (Three.js + MapLibre GL JS), Android (Kotlin), and iOS (Swift) is written clean-room from scratch without copying proprietary code, assets, or private APIs from commercial products.',
      ],
      bullets: [
        'All terrain, aerial imagery, and vegetation layers come from openly licensed datasets credited in the README: Japan GSI, AWS Terrain Tiles (Terrarium), Meta / WRI 1m Global Canopy Height, and Copernicus Sentinel-2 L2A.',
        'Base maps, pistes, lifts, trails, and search use OpenStreetMap (ODbL-1.0), BRouter, and Open-Meteo ECMWF forecasts; typography uses Archivo (SIL OFL 1.1).',
        'Because the repositories and pack build scripts are open-source, anyone can audit the implementation and data provenance directly.',
      ],
    },
    {
      id: 'gpl-commercial',
      category: 'legal',
      question: 'What is the GNU GPL v3.0 license? Can I use it commercially or sell my own app?',
      answer: [
        'GNU GPL v3.0 is a strong copyleft license centered on user freedom—not price. You are allowed to use, modify, distribute, and even charge money for commercial use.',
        'However, whenever you distribute a modified or derivative version to others (such as selling or publishing an APK/IPA), you must comply with GPLv3 obligations:',
      ],
      bullets: [
        'Share-alike (Copyleft): Your distributed derivative must also be licensed under GPLv3, with the complete corresponding source code made available to recipients.',
        'Keep notices intact: Preserve original copyright notices, modification notices, and the full GPLv3 LICENSE text.',
        'No extra restrictions: You may not impose legal or technical restrictions that prevent users from exercising GPLv3 freedoms (note: Apple App Store standard DRM terms are widely considered incompatible with GPLv3, so evaluate compliance before publishing there).',
        'Internal private use without distribution generally does not trigger source-disclosure obligations.',
        'Third-party open data (e.g., OSM ODbL-1.0, Japan GSI) still requires following its own attribution rules.',
      ],
    },
    {
      id: 'gnu-practical-use-coach',
      category: 'legal',
      question: 'With GNU GPL v3.0 obligations in place, how can I still use it? Can ski instructors or tour agencies package a teaching app for students?',
      answer: [
        'Yes—absolutely! GNU GPL v3.0 does not block practical or commercial use for coaching and tours; it simply ensures that redistributed software modifications stay open-source.',
        'Whether you are a rider, ski school, instructor, or tour agency, you can legally use the project in these ways:',
      ],
      bullets: [
        'Dedicated Firebase + team APK/IPA for students or guests: Follow the Firebase setup guide to create your own Firebase project and Vercel safe return page, then distribute the built APK (or share the RTDB URL for iOS). Just keep the copyright notice, GPLv3 LICENSE, and provide a link to the corresponding source code (e.g., your GitHub repo).',
        'Custom branding and teaching tweaks (logo, meeting points, preset resorts): Allowed even as part of a paid lesson or tour package, as long as redistributed modified source code is also published under GPLv3 (note: private Firebase credentials and student data are configuration/data, not source code, and should never be published).',
        'Zero-code usage: Use the Web app for pre-lesson 3D briefings and the standard mobile app for offline 3D maps, GPS recording, and post-ride 3D replay coaching.',
      ],
      relatedFeatureId: 'firebase-setup',
      relatedFeatureLabel: 'Open Advanced Setup - Firebase Connection →',
    },
    {
      id: 'pack-data-license',
      category: 'legal',
      question: 'Can I commercially use or redistribute the offline 3D resort packs built from OSM and Japan GSI data?',
      answer: [
        'GPLv3 covers the source code, while the offline 3D packs (public/packs/) are derivative datasets that also carry obligations from their upstream open-data licenses:',
      ],
      bullets: [
        'OpenStreetMap (ODbL-1.0): Pistes, lifts, trails, roads, and buildings require attribution ("© OpenStreetMap contributors") and share-alike terms for derivative databases.',
        'Japan GSI (Geospatial Information Authority): DEM and aerial imagery may be used commercially under GSI terms provided the source is clearly attributed.',
        'Always retain the README attribution credits or regenerate packs directly from upstream sources while verifying their latest license terms.',
      ],
    },
    {
      id: 'saas-web-gpl',
      category: 'legal',
      question: 'If I modify and host this as a paid website (SaaS) without offering app downloads, do I still need to open-source under GPLv3?',
      answer: [
        'This is a classic GPLv3 vs. AGPLv3 distinction. Pure server-side modifications that are never distributed do not trigger GPLv3—however, this project’s core engine runs on the client in the browser.',
      ],
      bullets: [
        'Under the FSF’s interpretation of GPLv3, serving modified frontend JavaScript / WebAssembly to users’ browsers counts as conveying/distribution.',
        'Therefore, publicly hosting a modified web frontend (free or paid) still requires providing the corresponding modified frontend source code under GPLv3.',
        'Only separate server-only backend code that is never sent to user devices (such as a billing service) stays outside GPLv3.',
      ],
    },
    {
      id: 'trade-dress-ui',
      category: 'legal',
      question: 'The layout resembles some commercial ski apps and 3D map sites. Could there be Trade Dress or software patent risks?',
      answer: [
        'Similar layouts alone do not constitute infringement. Combining a 3D terrain viewport, control sidebar, and standard green/red/black piste colors reflects functional design and industry convention rather than exclusive trade dress.',
      ],
      bullets: [
        'All UI components, CSS, GLSL shaders, logos, SVG icons, and logic are originally written.',
        'No third-party trademarks, proprietary artwork, 3D models, or private APIs are used.',
      ],
    },
    {
      id: 'dual-license-appstore',
      category: 'legal',
      question: 'Since Apple App Store terms conflict with GPLv3, can the original author publish it or grant a separate commercial/dual license?',
      answer: [
        'Yes. The copyright holder is not bound by GPLv3 alone and may publish on the App Store or negotiate a separate commercial/dual license if desired.',
      ],
      bullets: [
        'This applies only to the original copyright holder (and covered contributor rights).',
        'Third parties who redistribute GPLv3 code directly on the standard DRM-restricted App Store without a separate license face compliance risks.',
      ],
    },
    {
      id: 'different-firebase',
      category: 'firebase',
      question: 'If different people connect their own Firebase projects and build separate apps, can they see each other’s location?',
      answer: [
        'No. Each Firebase project is an isolated cloud environment with its own Firestore database, Realtime Database (RTDB) URL, authentication pool, and security rules.',
        'Even if two users enter the same team code, apps pointing to different Firebase projects are talking to completely separate databases and will never see each other.',
      ],
      bullets: [
        'To share live locations, everyone in the group must connect to the same Firebase project.',
        'Android: Share the exact same APK built with the same google-services.json across teammates.',
        'iOS: Paste the same RTDB URL under Settings → Firebase RTDB to join Android or iOS teammates without rebuilding.',
        'Safe return web links: Open a Vercel site configured with the same VITE_FIREBASE_RTDB_URL.',
      ],
      relatedFeatureId: 'firebase-setup',
      relatedFeatureLabel: 'Open Advanced Setup - Firebase Connection →',
    },
    {
      id: 'fork-compatibility',
      category: 'firebase',
      question: 'If someone forks and modifies the app, can different versions still share locations with each other?',
      answer: [
        'Yes—if and only if both versions connect to the same Firebase project AND preserve compatible database paths, JSON schema, authentication method, and security rules.',
        'Compatibility breaks whenever any of the following changes:',
      ],
      bullets: [
        'Switching to a different Firebase project or RTDB URL.',
        'Changing RTDB / Firestore paths or JSON payload field names.',
        'Altering firebase/database.rules.json or firestore.rules so reads or writes are denied.',
        'BLE Safety Rope note: Close-range offline BLE detection does not use Firebase, but cross-fork interoperability requires keeping the same BLE Service UUID and packet format.',
      ],
      relatedFeatureId: 'team-ble',
      relatedFeatureLabel: 'View Team Sync & BLE Safety Rope →',
    },
    {
      id: 'firebase-key-security',
      category: 'firebase',
      question: 'Won’t putting google-services.json or VITE_FIREBASE_RTDB_URL in a public site or APK let hackers steal it and run up my bill?',
      answer: [
        'No—Firebase API keys and RTDB URLs are public project identifiers designed to live inside frontend bundles and APKs, not secret admin credentials.',
      ],
      bullets: [
        'Real protection comes from Security Rules: publishing firebase/firestore.rules, database.rules.json, and storage.rules blocks unauthorized reads and writes.',
        'Zero-bill guarantee: Keeping Firebase on the free Spark plan with no credit card attached means hitting quota only pauses service—it can never generate a surprise bill.',
        'For extra hardening, you can add HTTP referrer restrictions (your Vercel domain) and Android package + SHA-1 restrictions in Google Cloud Console.',
      ],
      relatedFeatureId: 'firebase-setup',
      relatedFeatureLabel: 'Open Advanced Setup - Firebase Connection →',
    },
    {
      id: 'watch-link-leak',
      category: 'firebase',
      question: 'If a Safe return link leaks, can strangers track my location forever?',
      answer: [
        'No. Live updates are written only while Safe return is actively enabled; stopping Safe return immediately halts location publishing.',
      ],
      bullets: [
        'All tracking data lives strictly inside your own Firebase project, never on a developer server.',
        'If you suspect a leak, stop the session, start a new one, or delete the RTDB node in your Firebase Console to invalidate the old link immediately.',
      ],
      relatedFeatureId: 'safety-ar',
      relatedFeatureLabel: 'View Safe return, SOS & AR Peaks →',
    },
    {
      id: 'sideload-and-resign',
      category: 'usage',
      question: 'Why is the app not on Google Play or the App Store? Does 7-day iOS re-signing wipe my data?',
      answer: [
        'The project is distributed free via GitHub Releases due to store fees/review policies and well-known compatibility concerns between GNU GPL v3.0 and Apple App Store terms.',
        'All source code and GitHub Actions build workflows are public, so you can verify everything or build your own copy.',
      ],
      bullets: [
        'Android: Install the APK directly with no certificate expiration.',
        'iOS (Sideloadly / SideStore / AltStore): Free Apple ID signing expires every 7 days. Re-signing only refreshes the certificate; downloaded 3D resort packs and recorded ski tracks stay completely intact.',
      ],
    },
    {
      id: 'offline-capabilities',
      category: 'usage',
      question: 'When there is no cell signal on the mountain, which features still work offline?',
      answer: [
        'Once you download a resort’s 3D pack over Wi-Fi (~7–10 MB per resort), almost every core mountain feature works completely offline.',
      ],
      bullets: [
        '✅ Fully offline: Downloaded 81 3D resort maps, GPS positioning, background track recording, slope/aspect/avalanche terrain analysis, offline 3D route planning & navigation, last-lift countdown, AR peak finder, 3D Replay, and BLE Safety Rope.',
        '⚠️ Requires internet: Uncached MapLibre base map tiles, weather forecast refreshes beyond the 2-hour cache, Firebase cloud team sync, and live Safe return web links.',
      ],
    },
    {
      id: 'battery-cold-weather',
      category: 'usage',
      question: 'Does GPS tracking drain battery quickly in freezing weather? Any power-saving tips?',
      answer: [
        'Cold temperatures reduce lithium battery performance, and keeping a bright 3D viewport awake accelerates drain. A few habits help a lot:',
      ],
      bullets: [
        'Store your phone in an inner warm pocket rather than an outer shell pocket.',
        'Use background GPS recording while riding and wake the screen only when checking the map.',
        'Enable Airplane Mode while keeping GPS active if you do not need cloud team sync, avoiding cellular search drain.',
        'Carry a power bank kept inside an insulated pocket for full-day or backcountry trips.',
      ],
    },
    {
      id: 'safety-disclaimer',
      category: 'usage',
      question: 'How accurate are the trails, slope/avalanche overlays, and weather forecasts?',
      answer: [
        'All 3D terrain, trail, and weather layers are reconstructed from public satellite DEMs, OpenStreetMap, and Open-Meteo ECMWF forecasts for planning and situational awareness only.',
      ],
      bullets: [
        'They cannot reflect real-time closures, grooming status, hidden hazards, tree wells, or live avalanche risk.',
        'Inside resorts, always obey posted signage, ropes, and patrol instructions.',
        'In backcountry terrain, check official avalanche bulletins and carry a beacon, probe, and shovel.',
      ],
    },
    {
      id: 'ble-range-vs-beacon',
      category: 'usage',
      question: 'How far does BLE Safety Rope really reach? Can it replace an avalanche beacon? Will iOS kill it when locked?',
      answer: [
        'It cannot cross ridges, and it must NEVER replace a 457 kHz avalanche transceiver or two-way radio.',
      ],
      bullets: [
        'Practical range: Tens of meters in open line-of-sight; trees, ridges, jackets, and terrain attenuate signals quickly.',
        'Intended purpose: A close-range anti-separation alert to warn teammates before drifting too far apart—not a rescue beacon.',
        'Background throttling: iOS and aggressive Android battery savers can reduce BLE scan frequency when locked. Disable battery optimization where possible and keep radio/visual contact.',
      ],
      relatedFeatureId: 'team-ble',
      relatedFeatureLabel: 'View Team Sync & BLE Safety Rope →',
    },
    {
      id: 'pack-size-quality',
      category: 'usage',
      question: 'Are terrain detail and visual quality heavily downgraded to keep every 3D resort pack under 10 MB?',
      answer: [
        'No—compression and baking pipelines balance high terrain fidelity with fast offline loading (all 81 packs total 573 MiB, each strictly ≤ 10 MiB).',
      ],
      bullets: [
        'Terrain elevation: Japan GSI DEM5A/DEM10B heights are quantized into compact binary grids preserving slope transitions and ridgelines.',
        'Forest canopy: Instead of heavy individual tree meshes, Meta 1m canopy heights and Sentinel-2 NDVI/NDSI are vectorized into lightweight grove.bin files rendered with InstancedMesh.',
        'Distant terrain: A 64 km × 64 km aerial backdrop is pre-baked to save space and eliminate tiling artifacts.',
      ],
      relatedFeatureId: '3d-resort',
      relatedFeatureLabel: 'View 3D Ski Resort & BC Maps →',
    },
    {
      id: 'gps-stats-difference',
      category: 'usage',
      question: 'Why do max speed, distance, or vertical drop differ from Slopes, Strava, or Apple Watch when recording simultaneously?',
      answer: [
        'A 5%–15% variance across tracking apps is completely normal even on the same device. The main factors are:',
      ],
      bullets: [
        'Lift vs. run detection: Each app uses different thresholds for stops, traverses, and lift boarding/unloading.',
        'GPS smoothing filters: Canyon/tree multipath noise is smoothed differently, which directly affects peak speed.',
        'Elevation sources: Smartwatches often fuse barometers, while phones rely on GPS altitude or DEM snapping, which can diverge during weather shifts.',
      ],
    },
    {
      id: 'liability-as-is',
      category: 'usage',
      question: 'If someone follows a route or avalanche slope overlay into backcountry and gets lost or injured, is the developer liable?',
      answer: [
        'Under Sections 15 and 16 of GNU GPL v3.0, this software, its packs, and all analysis tools are provided "AS IS" without warranty of any kind. Neither the author nor contributors assume liability for any direct or indirect damages arising from its use.',
      ],
      bullets: [
        'Slope, aspect, avalanche terrain shading, and forecasts are planning aids only—not professional guiding advice.',
        'Every routing decision and safety responsibility remains strictly with the user.',
      ],
    },
    {
      id: 'privacy-data',
      category: 'privacy',
      question: 'Are my ski tracks, GPS coordinates, or personal data uploaded to the developer’s server?',
      answer: [
        'No. There is no centralized developer backend, and the app does not collect, track, or upload your tracks or location.',
      ],
      bullets: [
        'Web: Planned routes, imported GPX files, and settings stay in your browser storage.',
        'Mobile App: Recorded tracks and downloaded 3D packs stay locally on your device.',
        'Only if you explicitly connect your own Firebase project for team sync or Safe return is location data written—and only to your own Firebase database.',
      ],
    },
    {
      id: 'contribute-resorts',
      category: 'privacy',
      question: 'How can I request a missing resort/BC zone or report inaccurate trail data?',
      answer: [
        'Contributions and bug reports from the community are always welcome.',
      ],
      bullets: [
        'Incorrect pistes or lifts: Because trail data comes from OpenStreetMap, edit it directly at openstreetmap.org so future pack builds include the fix.',
        'New resorts or bugs: Open an Issue or Pull Request on GitHub.',
        'Custom offline packs: Use the open-source scripts/build_resort_pack.py pipeline to build your own 3D packs.',
      ],
    },
    {
      id: 'project-sustainability',
      category: 'privacy',
      question: 'What if the author stops maintaining it next season, or Open-Meteo / Vercel shuts down—will the app become a brick?',
      answer: [
        'No—and this is the exact reason the project is licensed under GNU GPL v3.0.',
        'The hope is that skiers and snowboarders with engineering backgrounds will join in co-developing and can step in to maintain it at any time, so the Taiwanese skiing community will forever have a completely free, powerful ski resort safety app.',
      ],
      bullets: [
        'GNU GPL v3.0 ensures lasting openness: Because all code and pack build scripts remain open under copyleft, the community can fork, update resorts, and carry the project forward even if the original author steps away.',
        'Offline core works indefinitely: Downloaded 3D resort packs, GPS navigation, recording, last-lift countdown, AR peaks, 3D replay, and BLE Safety Rope require no external server.',
        'No vendor lock-in: Static web hosting and weather endpoints can be swapped out at any time.',
      ],
    },
    {
      id: 'why-free-no-ads',
      category: 'privacy',
      question: 'Why is it completely free and open-source? Are there hidden ads, trackers, or crypto miners?',
      answer: [
        'There are zero ads, paywalls, third-party tracking SDKs, telemetry, or crypto miners.',
      ],
      bullets: [
        'Why it exists: To help promote the increasingly vital awareness of snow and mountain safety, combining a passion for snowboarding and engineering to provide a free, reliable, ad-free safety and navigation tool.',
        '100% auditable: Web, Android, and iOS source code and build scripts are completely open on GitHub.',
      ],
    },
  ],
  feedbackTitle: 'Still have questions? Report a bug or request a feature',
  feedbackSubtitle: 'Found a trail error, hit an app/web bug, or have an idea for a new resort or feature? Email us directly.',
  feedbackBugLabel: '🐛 Report a Bug',
  feedbackBugSubject: '[3D Ski Resort Map] Bug Report',
  feedbackBugBody: '[Platform] Web / Android / iOS\n[Device & OS Version]\n[Resort or Page]\n[Issue Description & Steps to Reproduce]\n',
  feedbackFeatureLabel: '✨ Feature Request',
  feedbackFeatureSubject: '[3D Ski Resort Map] Feature Request',
  feedbackFeatureBody: '[Requested Feature or Resort / BC Zone]\n[Use Case & Expected Behavior]\n',
  feedbackEmailHint: 'Email:',
  feedbackCopyEmailLabel: 'Copy Email',
  feedbackCopiedLabel: 'Copied',
  features: [
    {
      id: '3d-resort',
      icon: '🏔️',
      platform: 'both',
      firebaseDependency: 'none',
      title: '3D Ski Resort & BC Maps',
      shortTitle: '3D Maps',
      tagline: 'Interactive Three.js terrain for 81 Japanese ski resorts and backcountry zones.',
      summary:
        'Covers 59 ski resorts and 22 backcountry zones with satellite-derived canopy heights, aerial distant terrain, anti-aliased roads, and color-coded runs and lifts.',
      platformNote:
        'Full 3D interaction works on both Web and App. Web streams packs on demand; the App downloads individual packs (~7–10 MB) for offline mountain use.',
      highlights: ['81 Japan resorts & BC', 'Real canopy & aerials', 'Independent layer toggles', 'Multi-language search'],
      steps: [
        { title: 'Pick a resort or BC zone', detail: 'Browse by prefecture or search in English, Japanese, Chinese, or by typing "BC". Tap the GPS button to open the nearest resort.' },
        { title: 'Orbit, zoom & jump presets', detail: 'Drag to orbit, scroll/pinch to zoom, and use camera preset pills to fly straight to summit, base, or overview angles.' },
        { title: 'Toggle map layers', detail: 'Independently show or hide pistes, lifts, hiking trails, roads, and lodging markers (trails, roads, and lodging default to off).' },
        { title: 'Inspect runs & lifts', detail: 'Click any trail or lift directly on the 3D terrain to view its difficulty, vertical drop, and specifications.' },
      ],
      tips: [
        'Backcountry zones display a "BC" badge on their card and match queries for "backcountry".',
        'Use the top-right switcher dropdown to jump between resorts without returning to the portal.',
      ],
      cta: { label: 'Open Niseko 3D Map', action: 'resort', resortId: 'niseko-united' },
    },
    {
      id: 'terrain-analysis',
      icon: '📐',
      platform: 'both',
      firebaseDependency: 'none',
      title: '3D Terrain & Snow Analysis',
      shortTitle: 'Terrain Analysis',
      tagline: 'Slope angle, aspect, 30°–45° avalanche band, sun shadows & 0°C freezing level.',
      summary:
        'GPU shaders render real-time slope classification, compass aspect, avalanche-prone 30°–45° bands, animated solar shadows, and ECMWF-linked freezing level elevation directly on the 3D mountain.',
      platformNote:
        'Fully supported on both Web and App. The freezing line syncs automatically with cached ECMWF forecasts or can be scrubbed manually.',
      highlights: ['Slope & aspect shading', '30°–45° avalanche band', 'Solar shadow animation', 'ECMWF freezing level'],
      steps: [
        { title: 'Open Terrain Analysis', detail: 'Inside any 3D resort view, tap the Terrain Analysis button to expand the overlay controls.' },
        { title: 'Choose an overlay mode', detail: 'Switch between Slope, Aspect, Avalanche (30°–45°), and Flat zones to evaluate terrain steepness and exposure.' },
        { title: 'Scrub or animate sunlight', detail: 'Enable Sun Shadows and drag the time slider (or press play) to inspect shaded powder aspects across the day.' },
        { title: 'Check the 0°C freezing line', detail: 'Apply the forecast freezing level to estimate where dry snow transitions to heavier wet snow.' },
      ],
      tips: [
        'Combine Aspect with the 30°–45° avalanche band when planning backcountry descents.',
        'Use Reset All at any time to restore the clean resort view.',
      ],
      cta: { label: 'Try on Hakuba Happo-One', action: 'resort', resortId: 'hakuba-happo-one' },
    },
    {
      id: 'route-navigation',
      icon: '🧭',
      platform: 'both',
      firebaseDependency: 'none',
      title: 'Routing, Nav & Last Lift',
      shortTitle: 'Routing & Last Lift',
      tagline: 'Difficulty-aware routing, freehand drawing, live GPS HUD & Last-Lift countdown.',
      summary:
        'Combines four tabs (Routes | Runs | Lifts | Plan Route) for automatic lift-and-run routing with 3D fly-throughs, tap/draw waypoint planning, live GPS guidance, and a closing-time Last Lift return calculator.',
      platformNote:
        'Web supports full planning, GPX I/O, Last Lift simulation, and foreground browser GPS nav (HTTPS required). The App adds background tracking and lock-screen off-route alerts.',
      highlights: ['Difficulty-filtered routing', 'Freehand & 3D fly-through', 'Dual-color GPS nav ribbon', 'Last-Lift return timer'],
      steps: [
        { title: 'Generate a resort route', detail: 'In the Routes tab, pick start and end points with a difficulty filter (Any / No Black / Green Only) to compute optimal steps.' },
        { title: 'Convert or draw custom paths', detail: 'Send the route to navigation with one tap, or add/drag waypoints in Plan Route with a live elevation profile.' },
        { title: 'Start live GPS guidance', detail: 'Completed segments render grey and upcoming segments green, with an off-route alert if you drift over 50 m.' },
        { title: 'Monitor Last Lift countdown', detail: 'Set resort closing time and base destination to get remaining buffer time and a one-tap return route.' },
      ],
      tips: [
        'Export any planned route as GPX 1.1 for Garmin watches and handheld GPS devices.',
        'Outside a resort, Web GPS shows your distance to the nearest slope rather than failing silently.',
      ],
      cta: { label: 'Plan Routes in 3D', action: 'resort', resortId: 'niseko-united' },
    },
    {
      id: 'explore-planner',
      icon: '🗺️',
      platform: 'both',
      firebaseDependency: 'none',
      title: 'Japan Map & Hike Planner',
      shortTitle: 'Explore & Plan',
      tagline: 'MapLibre Japan terrain, live contours, BRouter trail routing & multi-day schedules.',
      summary:
        'Pairs OSM and GSI basemaps with AWS Terrarium 3D DEM and real-time Marching Squares contours. Mix trail-following and straight-line segments, split multi-day trips with overnight pins, check NOAA sunrise/sunset warnings, and preview route weather.',
      platformNote:
        'Fully supported on both Web and App. Selecting any resort pin on the Japan map lets you jump straight into its Three.js 3D view.',
      highlights: ['OSM / GSI aerial maps', 'Live DEM contour layer', 'Multi-day & sunset alerts', 'GPX 1.1 import / export'],
      steps: [
        { title: 'Search places & switch basemap', detail: 'Search 81 resorts/BC zones, major peaks, huts, and trailheads. Toggle OSM, GSI standard/pale/aerial, and contours.' },
        { title: 'Tap to build trail routes', detail: 'BRouter automatically snaps segments to hiking trails; drag numbered pins to reroute adjacent legs only.' },
        { title: 'Configure camps, pace & start time', detail: 'Mark intermediate waypoints as Overnight (⛺) to split days, and adjust pace (50%–200%) for sunset checks.' },
        { title: 'Save drafts or open 3D resort', detail: 'Routes auto-save to local storage with GPX 1.1 export. Click any resort card to enter its 3D map.' },
      ],
      tips: [
        'Contour intervals adapt automatically to zoom level (10m/50m up to 500m/1000m) and basemap brightness.',
        'Optionally supply an OpenRouteService API key in settings to prefer ORS hiking routing.',
      ],
      cta: { label: 'Open Japan Explore Map', action: 'explore' },
    },
    {
      id: 'weather-forecast',
      icon: '🌨️',
      platform: 'both',
      firebaseDependency: 'none',
      title: '14-Day Weather & Snow Forecast',
      shortTitle: 'Weather & Snow',
      tagline: 'Embedded ECMWF 14-day forecasts, lapse-rate elevation adjustment & Windy links.',
      summary:
        'Every 3D resort includes an Open-Meteo ECMWF IFS (ecmwf_ifs025) forecast bar with Top / Mid / Base elevation temperature scaling, 3-hour snow and wind breakdowns, and a 2-hour local cache.',
      platformNote:
        'Available on both Web and App with 2-hour offline caching once fetched.',
      highlights: ['ECMWF 14-day forecast', 'Top / Mid / Base lapse rate', '3-hourly wind & snow', 'Windy & snow-forecast'],
      steps: [
        { title: 'Expand the bottom forecast bar', detail: 'Open any 3D resort and expand the weather bar for 14-day highs, lows, and daily snowfall totals.' },
        { title: 'Switch elevation bands', detail: 'Toggle Summit, Mid, or Base to adjust temperatures dynamically using the standard lapse rate.' },
        { title: 'Inspect 3-hour details', detail: 'Select any day to view 3-hour intervals of snowfall, wind speed, gusts, and wind direction.' },
        { title: 'Open Windy or snow-forecast', detail: 'Launch Windy centered on the snow accumulation layer or jump to the matched snow-forecast.com elevation page.' },
      ],
      tips: [
        'Cached forecasts stay readable for 2 hours even when mountain cell coverage drops.',
        'Large linked resort complexes surface multiple snow-forecast station links.',
      ],
      cta: { label: 'View Niseko Forecast', action: 'resort', resortId: 'niseko-united' },
    },
    {
      id: 'relive-season',
      icon: '🎬',
      platform: 'both',
      firebaseDependency: 'none',
      title: '3D Replay & Season Heatmap',
      shortTitle: '3D Replay & Heatmap',
      tagline: 'Cinematic 3D track fly-throughs, MP4 export, photo pins & season-long heatmaps.',
      summary:
        'Turn GPX files or recorded ski days into 3D fly-through videos with speed/slope coloring, lift skipping, privacy masking, photo & BGM tracks, and MP4 export. Track your entire season with heatmaps, run bagging, and shareable posters.',
      platformNote:
        'Web handles GPX imports, shared replay links, and MP4 export. The App feeds recorded sessions straight into replay and season stats.',
      highlights: ['3D fly-through & MP4', 'Photo pins & BGM audio', 'Season density heatmap', 'Run bagging & posters'],
      steps: [
        { title: 'Import GPX or load a demo season', detail: 'Open 3D Replay or Season Heatmap inside a 3D resort and load one or more GPX tracks.' },
        { title: 'Customize camera, colors & media', detail: 'Choose speed or slope coloring, skip lifts, enable privacy masking, and attach photos or background audio.' },
        { title: 'Export MP4 or share a link', detail: 'Pick an aspect ratio to render an MP4 video locally, or share a replay link playable in any browser.' },
        { title: 'Explore season heatmap & poster', detail: 'View multi-day trail density, completed run percentages, and export a wrapped season poster image.' },
      ],
      tips: [
        'Privacy masking obscures start/end coordinates to protect lodging or home locations.',
        'Try Load Demo Season to test heatmaps before importing your own GPX files.',
      ],
      cta: { label: 'Explore 3D Replay', action: 'resort', resortId: 'niseko-united' },
    },
    {
      id: 'offline-recording',
      icon: '📥',
      platform: 'app',
      firebaseDependency: 'none',
      title: 'Offline Packs & GPS Recording',
      shortTitle: 'Offline & Logging',
      tagline: 'Download 7–10 MB 3D resort packs and log runs in the background with zero signal.',
      summary:
        'Lightweight mobile installs let you download only the 3D resort packs you need. Background GPS recording automatically segments runs vs. lifts and tracks vertical drop, distance, run count, and top speed.',
      platformNote:
        'App-exclusive (Android / iOS). Mobile browsers cannot sustain reliable lock-screen GPS logging or manage offline 3D pack archives.',
      highlights: ['7–10 MB per resort', 'Background GPS logging', 'Auto run / lift split', 'Local DB & GPX export'],
      steps: [
        { title: 'Download your target resort pack', detail: 'Tap Download next to any resort in the App (~7–10 MB each) to use 3D maps in airplane mode.' },
        { title: 'Start logging before your first run', detail: 'Open the Records tab and press Start; GPS keeps logging cleanly with the screen locked.' },
        { title: 'Review live stats & charts', detail: 'Monitor runs, vertical drop, top speed, and time-series elevation/speed charts throughout the day.' },
        { title: 'Save, replay or export GPX', detail: 'Stop to persist to the local database, then jump into 3D Replay, season heatmaps, or GPX export.' },
      ],
      tips: [
        'Download packs and forecast caches over hotel Wi-Fi before heading up the mountain.',
        'Remove old packs anytime inside the App to free up storage space.',
      ],
      cta: { label: 'Download Android / iOS App', action: 'download' },
    },
    {
      id: 'team-ble',
      icon: '📡',
      platform: 'app',
      firebaseDependency: 'partial',
      firebaseNote:
        'Live team positioning, leader route publishing, cloud track merging, and push notifications require Firebase (Auth, Firestore, RTDB, Storage, FCM). Without Firebase, Team Mode falls back to Offline Demo Mode (mock teammates only). BLE Safety Rope works completely offline.',
      title: 'Team Sync & BLE Safety Rope',
      shortTitle: 'Team & BLE Rope',
      tagline: 'QR code group tracking in 3D plus offline Bluetooth proximity alerts.',
      summary:
        'Create or join a ski group via QR code to see teammates live on the 3D terrain when online. In zero-signal tree runs or fog, switch on BLE Safety Rope to monitor peer signal strength and trigger separation alerts.',
      platformNote:
        'App-exclusive (Android / iOS). Requires native Bluetooth Low Energy (BLE) scanning/advertising and background location services.',
      highlights: ['QR code team join', 'Live 3D teammate pins', 'Offline BLE distance', 'Separation alert siren'],
      steps: [
        { title: 'Create or join a team room', detail: 'Generate a QR code in the Team tab so friends can join and appear on each other’s 3D maps.' },
        { title: 'Enable BLE Safety Rope', detail: 'In low-visibility or no-signal terrain, pair nearby devices on the BLE card to monitor RSSI distance.' },
        { title: 'Act on proximity alerts', detail: 'The state machine transitions from Connected to Caution and Disconnected with sound/vibration alerts.' },
        { title: 'Merge group tracks afterward', detail: 'Combine recorded team tracks at the end of the day to compare everyone’s lines.' },
      ],
      tips: [
        'BLE Safety Rope works with zero cellular signal—ideal for tree runs, storm days, and families.',
        'Exempt the App from aggressive battery optimization for uninterrupted background alerts.',
      ],
      cta: { label: 'Get the Mobile App', action: 'download' },
    },
    {
      id: 'safety-ar',
      icon: '🛟',
      platform: 'hybrid',
      firebaseDependency: 'partial',
      firebaseNote:
        'Live Safe return web tracking requires Firebase Realtime Database (VITE_FIREBASE_RTDB_URL) and Anonymous Auth. Without Firebase, ?watch=<token> displays an unconfigured database notice and only local countdown reminders stay active. One-tap SOS drafting and AR Peak Finder require no Firebase.',
      title: 'Safe return, SOS & AR Peaks',
      shortTitle: 'Safety & AR',
      tagline: 'Zero-install Web watcher links, structured SOS cards & AR camera peak finder.',
      summary:
        'Start Safe return in the App to share a live tracking link anyone can monitor in a Web browser (normal / stale / overdue / SOS). Includes one-tap emergency SOS coordinate text and an AR camera peak finder.',
      platformNote:
        'Safe return broadcasting, SOS drafting, and AR camera peak detection require the mobile App. Friends watching the shared link only need a Web browser.',
      highlights: ['Zero-install Web tracking', 'Overdue & SOS banners', 'One-tap SOS coordinates', 'AR peak viewfinder'],
      steps: [
        { title: 'Start Safe return in the App', detail: 'Set your expected return time and share the generated tracking link with family or resort contacts.' },
        { title: 'Friends monitor live on Web', detail: 'Opening the link shows your last known location, elevation, and live status banner right inside the 3D/Japan map.' },
        { title: 'Use the SOS card in emergencies', detail: 'Copy a pre-formatted message containing exact coordinates, elevation, and resort emergency numbers.' },
        { title: 'Identify peaks with AR camera', detail: 'Point your phone toward the skyline to overlay nearby peak names, elevations, and straight-line distances.' },
      ],
      tips: [
        'Tap Safe Return inside the App after getting back so the Web tracker updates to closed.',
        'Perform a quick figure-8 compass calibration before using AR peak labels.',
      ],
      cta: { label: 'Download App for Full Safety & AR', action: 'download' },
    },
    {
      id: 'firebase-setup',
      icon: '🔥',
      platform: 'both',
      firebaseDependency: 'required',
      firebaseNote:
        'Step-by-step zero-coding guide to connect your own free GitHub, Vercel, and Firebase (Spark $0) accounts so Team Sync and Safe return work without monthly fees.',
      title: 'Advanced Setup - Firebase Connection',
      shortTitle: 'Advanced: Firebase',
      tagline: 'Self-host your own Vercel site + Firebase cloud + Android / iOS apps for a free, virtually unlimited Premium Plan.',
      summary:
        'Commercial ski apps charge subscriptions because Vercel and Firebase free tiers have shared account-level quotas that break once thousands of users connect at once. Setting up your own free accounts for personal or small-group use typically consumes under 1% of the free quota—effectively giving you a $0/month Premium Plan with no credit card required.',
      platformNote:
        'Web connects via Vercel env var (VITE_FIREBASE_RTDB_URL). Android automatically switches to Firebase Live when app/google-services.json is bundled. iOS lets you paste your RTDB URL right inside Settings or build a custom IPA via GitHub Actions.',
      highlights: ['Free Vercel + Firebase Spark', 'Zero-coding beginner guide', 'GitHub → Vercel → Firebase', 'Android APK / iOS IPA install'],
      steps: [
        { title: 'Understand why self-hosting is free & unlimited', detail: 'Personal/group accounts use under 1% of Vercel Hobby and Firebase Spark free quotas.' },
        { title: 'Create a GitHub account & repo', detail: 'Fork the repos with one click or upload files using GitHub Desktop.' },
        { title: 'Create a free Firebase Spark project', detail: 'Enable Auth, Firestore, Realtime Database, and Storage, then publish security rules.' },
        { title: 'Deploy your Vercel web page', detail: 'Import your repo on Vercel and add VITE_FIREBASE_RTDB_URL.' },
        { title: 'Configure Firebase & build your apps', detail: 'Bundle google-services.json for Android APK; paste URL or run GitHub Actions for iOS IPA.' },
        { title: 'Install on Android / iOS', detail: 'Install the APK directly or sideload the IPA for free with Sideloadly or SideStore.' },
      ],
      guideSections: [
        {
          id: 'why-self-host',
          badge: 'Concept',
          title: 'Why Do Apps Charge Fees—and Why Is Self-Hosting Practically Unlimited?',
          lead: 'Vercel and Firebase give generous free tiers, but limits apply per account.',
          bullets: [
            'Shared public app: When 10,000+ skiers share one free account, bandwidth (100 GB/mo) and RTDB concurrent connections (100) are quickly exhausted, forcing paid plans and subscriptions.',
            'Your own private setup: 1–10 friends on your own free Spark/Hobby account typically use less than 1% of the free allowance—$0/month forever with no credit card.',
          ],
          callout: 'Keep your personal URL and APK within your own ski group so strangers do not exhaust your free quota.',
        },
        {
          id: 'step-github',
          badge: 'Step 1',
          title: 'Create a GitHub Account, Your Repo & Upload Code',
          lead: 'GitHub acts as your free cloud code drive for Vercel and iOS automated builds.',
          steps: [
            { title: 'Sign up at github.com', detail: 'Create a free account and verify your email address.' },
            {
              title: 'Option A (Easiest — One-Click Fork)',
              detail: 'Open each source repo below and click Fork in the top-right corner to copy it into your own account.',
              code: 'Web: https://github.com/cheanlee0321/3d_ski_resort_map_web\nAndroid: https://github.com/cheanlee0321/3d_ski_resort_map_android\niOS: https://github.com/cheanlee0321/3d_ski_resort_map_ios',
            },
            {
              title: 'Option B (New Repo + GitHub Desktop)',
              detail: 'Create a new repository (+ → New repository), download the source ZIP (Code → Download ZIP), unzip, and push with the free GitHub Desktop app (no command line needed).',
            },
          ],
        },
        {
          id: 'step-firebase',
          badge: 'Step 2',
          title: 'Create a Free Firebase Project (Spark Plan)',
          lead: 'Go to console.firebase.google.com, create a project on the free Spark plan, and enable 4 services.',
          steps: [
            { title: 'Authentication', detail: 'Enable both Google sign-in and Anonymous sign-in.' },
            { title: 'Cloud Firestore', detail: 'Create in Production mode (asia-northeast1), paste firebase/firestore.rules in Rules, and click Publish.' },
            {
              title: 'Realtime Database',
              detail: 'Create in asia-southeast1, copy the database URL, paste firebase/database.rules.json in Rules, and click Publish.',
              code: 'https://<project-id>-default-rtdb.asia-southeast1.firebasedatabase.app',
            },
            { title: 'Storage', detail: 'Initialize the default bucket, paste firebase/storage.rules in Rules, and click Publish.' },
          ],
        },
        {
          id: 'step-vercel',
          badge: 'Step 3',
          title: 'Deploy Your Own Vercel Site',
          steps: [
            { title: 'Sign in with GitHub', detail: 'Go to vercel.com and click Continue with GitHub.' },
            { title: 'Import & configure env var', detail: 'Add New → Project → import your 3d_ski_resort_map_web repo and set VITE_FIREBASE_RTDB_URL to your Step 2 RTDB URL.' },
            { title: 'Deploy', detail: 'Wait 1–2 minutes to receive your personal https://xxx.vercel.app site.' },
          ],
        },
        {
          id: 'step-build-app',
          badge: 'Step 4',
          title: 'Add Firebase Config & Package Your Android / iOS App',
          steps: [
            { title: 'Android: Add google-services.json', detail: 'Register Android package app.skiresort3d in Firebase, add your SHA-1 fingerprint, and save google-services.json into app/google-services.json.' },
            {
              title: 'Android: Sync & Build APK',
              detail: 'Sync web assets and build the APK via Android Studio or Gradle.',
              code: 'python scripts/sync_web_assets.py --mode thin\n.\\gradlew.bat assembleRelease -PpackBundle=thin',
            },
            { title: 'iOS (Quick): Paste URL in Settings', detail: 'Install the standard IPA and paste your Firebase RTDB URL under Settings → Firebase RTDB.' },
            { title: 'iOS (Self-Build without a Mac)', detail: 'Add WEB_REPO_TOKEN under Settings → Secrets → Actions in your forked iOS repo, then run Build and Release iOS (unsigned, publish_release: false) to download the IPA artifact.' },
          ],
        },
        {
          id: 'step-install',
          badge: 'Step 5',
          title: 'Install on Android & iOS Phones',
          steps: [
            { title: 'Android', detail: 'Copy the .apk to your phone, allow Install unknown apps, confirm Play Protect, and download 3D resort packs inside the app.' },
            { title: 'iOS (Free Sideload)', detail: 'Use Sideloadly (USB + PC) or SideStore / AltStore (wireless). Trust the developer certificate in VPN & Device Management and enable Developer Mode. Re-sign every 7 days while keeping all data intact.' },
          ],
        },
      ],
      tips: [
        'Stay on the Firebase Spark plan with no credit card attached to guarantee zero surprise bills.',
        'Everyone in your ski group must use the same Firebase project/build to see each other live.',
      ],
      cta: { label: 'Open App Download Page', action: 'download' },
    },
  ],
};

/** The guide is only on the website and has no French yet, so French gets English. */
const CONTENT_BY_LOCALE: Record<SupportedLocale, FeaturesGuideContent> = {
  fr: EN_CONTENT,
  'zh-TW': ZH_TW_CONTENT,
  ja: JA_CONTENT,
  en: EN_CONTENT,
};

export function getFeaturesGuideContent(locale: SupportedLocale): FeaturesGuideContent {
  return CONTENT_BY_LOCALE[locale] ?? ZH_TW_CONTENT;
}
