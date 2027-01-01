<div align="center">
  <img src="Logo.webp" alt="3D Ski Resort Map Logo" width="240" />
  <h1>3D Ski Resort Map (Web)</h1>
  <p>
    雙引擎日本 3D 滑雪、野雪與登山探索 Web 應用：結合 <strong>81 座日本主要滑雪場與 BC 野雪區</strong>的 Three.js 高解析離線 3D 場景，以及動態載入（lazy-loaded）的 MapLibre GL JS 全日本地圖與登山路線規劃器。
  </p>

  <p>
    <a href="README.md">English</a> · <strong>繁體中文</strong>
  </p>

  <p>
    <a href="https://3dskiresortmapweb.vercel.app/">
      <img src="https://img.shields.io/badge/Live%20Demo-3dskiresortmapweb.vercel.app-000000?logo=vercel&logoColor=white" alt="Live Demo" />
    </a>
    <img src="https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=white" alt="React 18" />
    <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5.7" />
    <img src="https://img.shields.io/badge/Three.js-0.160-000000?logo=threedotjs&logoColor=white" alt="Three.js 0.160" />
    <img src="https://img.shields.io/badge/MapLibre%20GL%20JS-6.23-396CB2?logo=maplibre&logoColor=white" alt="MapLibre GL JS 6" />
    <img src="https://img.shields.io/badge/Vite-6.0-646CFF?logo=vite&logoColor=white" alt="Vite 6" />
    <img src="https://img.shields.io/badge/Resorts%20%26%20BC-81%20in%20Japan-0EA5E9" alt="81 Resorts & BC" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-22C55E" alt="GNU GPL v3.0 License" /></a>
  </p>

  <p>
    <strong>🌐 線上體驗：</strong> <a href="https://3dskiresortmapweb.vercel.app/">https://3dskiresortmapweb.vercel.app/</a>
  </p>
</div>

---

## 預覽

| 二世谷 (Niseko United) | 白馬八方尾根 (Hakuba Happo-One) |
| :---: | :---: |
| ![Niseko United](public/resorts/3d/niseko-united-overview.webp) | ![Hakuba Happo-One](public/resorts/3d/hakuba-happo-one-overview.webp) |
| **苗場・神樂・田代 (Naeba / Kagura / Tashiro)** | **志賀高原 (Shiga Kogen)** |
| ![Naeba](public/resorts/3d/naeba-overview.webp) | ![Shiga Kogen](public/resorts/3d/shiga-kogen-overview.webp) |

---

## 核心功能

### 離線 3D 滑雪場與 BC 野雪區（Three.js）
- **81 座高解析離線 3D 地形包**：收錄 **59 座滑雪場**與 **22 座 BC／野雪區**（5 座纜車型 BC + 17 座日本指標非雪場名峰 BC），位於 `public/packs/`，總體積 **`573.35 MiB`**，全數嚴格控制在單包 **≤ 10 MiB**（`5.65–9.10 MiB`）。
- **方案 C 真實衛星植生與高畫質烘焙管線**：
  - **真實森林林冠（`scripts/real_vegetation.py`）**：串流免費公開之 **Meta / WRI 1m Global Canopy Height COG**、**AWS Earth Search Sentinel-2 L2A 10m** 夏／冬雙季 NDVI 與 NDSI（含冬季積雪救援機制）及 **GSI `seamlessphoto`** 空照圖，物理還原樹高、常綠針葉／白樺／闊葉林班分布與北海道 `1350 m` 林線校正（`grove.bin`、`winter-patches.bin`）。
  - **遠景航照烘焙與無格紋 Shader**：64 km × 64 km **GSI `seamlessphoto` z=12** 遠山貼圖，搭配無 `sin()` 3-octave 旋轉 $C^2$ 連續 fBm GLSL Shader 與 `fwidth` 帶通距離衰減，徹底消除視野外格子／華夫餅狀雜訊。
  - **4K 子像素抗鋸齒道路與野雪圖層**：全部 81 座皆納入 OSM 道路（`#2563eb` 藍線＋16× `cv2.LINE_AA` 4K 除雪柏油路面烘焙）與登山步道（`#e07b00` 橘色虛線，保留原始林相與未壓雪地形）。
  - **獨立圖層開關**：圖層選單將「登山步道（`trails`）」、「道路（`roads`）」與「住宿（`lodging`）」獨立拆出且**預設皆關閉**（同步隱藏 3D 線條、標籤並停用點擊選取），維持雪道閱讀清爽。
- **雪道纜車檢視、3D 路徑規劃與即時 GPS 導航**：
  - 點選任一雪道或纜車查看難度、落差與規格；支援難度篩選自動路由（不限／避開高級／僅初級）與 **3D 空中飛行預覽 (Fly-through)**。
  - **四分頁整合 `(路線 | 雪道 | 纜車 | 規劃路徑)`**：支援 `瀏覽 (browse)`、`點選加點 (tap)`、`手繪軌跡 (draw)`（3D Douglas-Peucker 自動簡化）、拖曳與插入航點、撤銷／反轉／清空、本機路線庫與 **GPX 1.1** 匯入匯出。
  - **自動路由一鍵轉導航**：於 `路線` 分頁規劃完成後，點擊 **`轉為導航路線`**（`exportPlanWaypoints`，上限 30 點並保留雪道／纜車名稱），即可直接編輯或開始導航。
  - **內嵌可收合高度剖面圖**：合併於規劃面板內，滑鼠懸停即時連動 3D 地形藍點標記。
  - **即時 GPS 導航與可收合 HUD**：由 `webNavigationEngine.ts`（`Geolocation` + 羅盤方位）驅動，支援已通過（灰）／待前往（綠）雙色 3D 路線帶、20 m 自動切換下一航點、偏離 > 50 m 警示與頂部單行可收合導航膠囊。
- **Google Maps 風格即時 GPS 定位**：Three.js 3D 雪場與 MapLibre 全日本地圖皆內建圓形 `my_location` 按鈕，支援 `watchPosition` 脈動藍點、平滑飛移／重新置中、一鍵停止 GPS、場外距離提示與三語系 HTTPS／權限錯誤提示。
- **都道府縣地理分組、BC 標章與跨區搜尋**：首頁依日本 **16 個都道府縣**由北到南（北海道 → 東北 → 關東甲信越 → 中部 → 關西 → 中國）折疊分類；22 座野雪區顯示 `BC / 野雪區` 標章並支援 `BC` / `野雪` / `backcountry` 關鍵字與中／日／英跨縣市搜尋。
- **整合式 14 天天氣與降雪預報列**：
  - **內嵌 Open-Meteo ECMWF IFS（`ecmwf_ifs025`）14 天即時預報面板**：支援 **山頂 (Top)**／**中段 (Mid)**／**山麓 (Bot)** 海拔遞減率校正、逐 3 小時明細表（氣溫、降雪、風速、陣風、風向）與 2 小時 `localStorage` 離線快取。
  - **[Windy](https://www.windy.com/) 氣象圖連結**：自動定位至各雪場中心並開啟新降雪累積（`snowAccu`）圖層。
  - 經驗證的 **[snow-forecast.com](https://www.snow-forecast.com/) 外部連結**（支援複合雪場多目標按鈕），並隨海拔切換與語系自動切換網域（`www` / `ja`）。
- **3D Replay 軌跡回放、雪季熱力圖、地形分析與末班纜車倒數**：
  - 雙引擎 **3D Replay** 電影感飛行回放（速度／坡度著色、跳過纜車、隱私遮罩、4 種媒體展示模式與 `WebCodecs` MP4 匯出）。
  - 支援多日 **雪季熱力圖**、雪道收集度（Run Bagging）、年度回顧海報、GPU 進階地形分析（坡度／雪崩 30°+／坡向／平路警示、即時日照陰影與 `0°C` 凍結高度線）及 **末班纜車** 回程倒數。

### 雙引擎全日本地圖與登山路線規劃（MapLibre GL JS）
- **Lazy-loaded 全日本地形地圖**：進入預設為 **2D 平面視角**（`pitch = 0`）並提供一鍵 `2D`/`3D` 切換；預設底圖為 **OpenStreetMap**，可切換 **國土地理院標準／淡色／航照**，搭配 **AWS Terrarium** 3D DEM 地形與陰影暈渲。
- **前端即時等高線圖層（`contour://`）**：透過 MapLibre 自訂協議直接複用已快取之 AWS Terrarium DEM 圖磚，以 Marching Squares 輸出 `512×512` 無接縫等高線，具備縮放自適應間距（`10m/50m` ～ `500m/1000m`）、轉正高程標註、淺色／航照底圖雙配色自動適配與獨立工具列開關。
- **明確的雙引擎切換體驗**：地圖標出全部 **81 座雪場與 BC 野雪區**，點擊後顯示 ECMWF 降雪摘要卡與明確按鈕 **`進入 3D 離線雪場 ▸`**，進入後可透過 **`← 返回全日本地圖`** 返回探索頁；頁首狀態膠囊明確區分 **`離線 3D 就緒`** 與 **`線上圖資`**。
- **沿步道與直線混合路由**：
  - 預設採用免金鑰 **BRouter `hiking-mountain`** 沿步道自動規劃（亦可在設定中選填 **OpenRouteService API Key** 優先改用 `foot-hiking`），並可與**直線模式**（依 `max(50 m, 距離 / 2000)` 細分並取樣 Terrarium DEM 高程）無縫混用。
  - 支援點擊加點、拖曳編號標記僅重算相鄰路段、單段切換步道／直線、撤銷、**原路返回**、**連回起點**，以及一鍵開啟 **Google Maps 導航至起點**。
- **多日行程排程、配速、海拔與沿途天氣**：
  - 任意中間途經點可標記 **過夜（⛺）** 自動切分多日行程卡片，支援設定出發日期／時間、休息時間，並以 **NOAA 天文公式** 自動計算各日出／日落時間（含晚於日落抵達警示）。
  - 計算 **3D 地形實際距離**、**3 m 遲滯濾波**累計爬升／下降、提供 **`50%–200%` 配速調整**、互動式 SVG 海拔剖面圖與 **Open-Meteo ECMWF** 沿途逐時天氣預報。
- **搜尋、本機路線庫、GPX 1.1 與 Android 整合**：
  - 即時搜尋 81 座雪場／BC 區、離線主要百岳／山屋／登山口索引、**OSM Nominatim** 與區域 **Overpass** 山岳 POI。
  - 支援 `localStorage` 自動草稿與路線庫，以及標準 **GPX 1.1** 匯出與匯入。
  - 完整支援 **繁體中文 (`zh-TW`)**、**日本語 (`ja`)**、**English (`en`)**，內建 **`/download`** Android APK 下載與 QR Code 頁面，並提供 `window.SkiResortBridge` 與 `?embed=android` 供 Android App 100% 重用。

---

## 收錄雪場與野雪區清單（81 座 / 16 都道府縣）

依日本都道府縣由北到南排序：

| 都道府縣 | 數量 | 收錄雪場與 BC 野雪區 |
| :--- | :---: | :--- |
| **北海道 / 北海道** | 20 | 二世谷、富良野、留壽都、喜樂樂、星野 TOMAMU、札幌手稻、札幌國際、神居滑雪場、聖誕禮物公園、小樽天狗山、Mount Racey 滑雪場、十勝 Sahoro 渡假村、大雪山黑岳滑雪場 (BC)、三段山 (BC)、大雪山旭岳 (BC)、羊蹄山 (BC)、二世谷・五色溫泉周邊 (BC)、尻別岳 (BC)、日勝峠 (BC)、利尻山 (BC) |
| **青森縣 / 青森県** | 3 | 青森スプリング、八甲田滑雪場 (BC)、岩木山 (BC) |
| **岩手縣 / 岩手県** | 4 | 安比高原、夏油高原滑雪場、雫石滑雪場、八幡平 (BC) |
| **秋田縣 / 秋田県** | 2 | 田澤湖滑雪場、秋田駒ヶ岳 (BC) |
| **山形縣 / 山形県** | 3 | 藏王溫泉、月山滑雪場 (BC)、鳥海山 (BC) |
| **福島縣 / 福島県** | 3 | 豬苗代、星野 Nekoma Mountain、吾妻連峰・浄土平 (BC) |
| **栃木縣 / 栃木県** | 1 | Hunter Mountain 塩原 |
| **群馬縣 / 群馬県** | 5 | 川場滑雪場、丸沼高原滑雪場、尾瀬岩鞍滑雪場、谷川岳天神平 (Mt.T)、至仏山 (BC) |
| **新潟縣 / 新潟県** | 14 | 苗場・神樂・田代、石打丸山・GALA 湯澤・湯澤高原、妙高高原（杉之原・池之平・赤倉）、上越國際、岩原、六日町八海山滑雪場、神立高原滑雪場、NASPA 滑雪花園、中里スノーウッド滑雪場、湯沢パーク滑雪場、舞子滑雪渡假村、Lotte Arai Resort、湯沢中里滑雪渡假村、シャルマン火打 |
| **長野縣 / 長野県** | 19 | 白馬八方尾根、野澤溫泉、白馬五龍・47、白馬栂池、白馬岩岳、龍王、志賀高原 燒額山・奧志賀・中央區域、斑尾高原、輕井澤王子、志賀高原 橫手山・澀峠、白馬乘鞍溫泉滑雪場、白馬 Cortina 滑雪場、白馬鹿島槍滑雪場、爺岳滑雪場、白馬 Sanosaka、菅平高原滑雪場、白馬岳・白馬大雪渓 (BC)、乘鞍岳 (BC)、木曾駒ヶ岳・千疊敷冰斗 (BC) |
| **富山縣 / 富山県** | 1 | 立山・室堂 (BC) |
| **靜岡縣 / 静岡県** | 1 | 富士山 (BC) |
| **岐阜縣 / 岐阜県** | 2 | 高鷲冰雪公園・Dynaland、明寶滑雪場 |
| **滋賀縣 / 滋賀県** | 1 | グランスノー奥伊吹 |
| **兵庫縣 / 兵庫県** | 1 | ハチ北・ハチ高原 |
| **鳥取縣 / 鳥取県** | 1 | 大山 (BC) |

---

## 開發路線圖（規劃中）

- **穿戴裝置與 Garmin 連動（`Spec.md §17`）**：
  - 多日行程按天拆檔 GPX 匯出、Garmin `Up Ahead` `<sym>`/`<type>` 語義對應、`<bounds>` 邊界資訊、Douglas-Peucker 精簡選項、3D 滑雪路線強化匯出與選配 `.FIT` Course。
  - 實走軌跡匯入 3D Fly-through 回放（速度／坡度著色）、計畫 vs. 實際海拔剖面圖對比與 `pacePct` 配速校準建議。

---

## 快速開始

### 環境需求
- [Node.js](https://nodejs.org/) 18+ 與 `npm`

### 安裝與啟動

```bash
git clone https://github.com/cheanlee0321/3d_ski_resort_map_web.git
cd 3d_ski_resort_map_web
npm install
npm run dev
```

開發伺服器預設啟動於 `http://127.0.0.1:5173`（Windows 使用者亦可直接執行專案根目錄的 `start.bat`）。

### 常用指令

| 指令 | 說明 |
| :--- | :--- |
| `npm run dev` | 啟動本地 Vite 開發伺服器 (`127.0.0.1:5173`) |
| `npm run typecheck` | 執行 TypeScript 型別檢查 (`tsc --noEmit`) |
| `npm run build` | 型別檢查並建置正式版靜態檔案至 `dist/` |
| `npm run preview` | 本地預覽 `dist/` 建置結果 |
| `npm test` | 執行 Vitest 回歸測試套件（19 檔 / 147 項測試） |

### URL 參數

- 開啟全日本地圖與登山規劃器：`/?view=explore`（或 `/explore`、`/plan`）
- 開啟 Android App 下載與 QR Code 頁：`/?view=download`（或 `/download`）
- 指定開啟特定雪場：`/?resort=niseko-united` 或 `/resorts/niseko-united`
- 從全日本地圖進入雪場（顯示返回地圖按鈕）：`/?resort=niseko-united&from=explore`
- 指定介面語系：`/?lang=zh-TW`、`/?lang=ja`、`/?lang=en`
- 隱藏網頁頁首供 Android WebView 嵌入：`/?embed=android`
- 無 HUD 全版正面 3D 縮圖截圖模式：`/?resort=<id>&thumbCapture=1`

---

## 專案架構

```text
3d_ski_resort_map_web/
├── index.html                        # SPA 入口
├── src/
│   ├── main.tsx                      # React 根元件、雙引擎路由、頁首分頁、語系與橋接初始化
│   ├── portal.css                    # 頁首、縣市摺疊清單、卡片格線與天氣列樣式
│   ├── planner.css                   # 全日本探索地圖與登山規劃器響應式樣式
│   ├── core/
│   │   ├── androidBridge.ts          # window.SkiResortBridge Android WebView 雙向橋接
│   │   └── projection.ts / heightSampler.ts # 座標投影與 DEM 插值工具
│   ├── types/
│   │   ├── pack.ts                   # ski3d-pack-v1 資料格式型別定義
│   │   └── route.ts                  # 共用路線、途經點、排程與天氣資料契約
│   ├── data/
│   │   ├── resortsCatalog.json       # 81 座雪場／BC 目錄、預設視角與路線範例
│   │   ├── resortLocations.json      # 由 pack manifest 產生之 81 座座標與海拔索引
│   │   ├── resortMetadata.ts         # 都道府縣地理排序、BC 清單、多語系名稱與天氣 slugs
│   │   ├── resortContentI18n.ts      # 區域／路線／視角／景點多語系翻譯
│   │   ├── ecmwfWeather.ts           # Open-Meteo ECMWF 14 天雪場預報與 2 小時快取
│   │   └── japanPeaksIndex.ts        # 離線日本主要百岳、山屋與登山口索引
│   ├── planner/
│   │   ├── contourTiles.ts           # 基於 Terrarium DEM 之即時 Marching Squares 等高線協議
│   │   ├── webNavigationEngine.ts    # 瀏覽器 Geolocation + 羅盤即時導航引擎
│   │   ├── routeMath.ts              # 3D 距離、3 m 遲滯、直線細分、配速與多日排程
│   │   ├── solarCalc.ts              # NOAA 天文日出／日落計算
│   │   ├── terrariumDem.ts           # AWS Terrarium DEM 解碼、雙線性插值與 LRU 快取
│   │   ├── trailRouter.ts            # BRouter hiking-mountain + 選填 ORS + 直線後備
│   │   ├── routeWeather.ts           # Open-Meteo ECMWF 沿途逐時天氣批次查詢
│   │   ├── gpx.ts                    # GPX 1.1 多日匯出與匯入解析
│   │   ├── placeSearch.ts            # 本地索引 + Nominatim 搜尋 + Overpass 區域 POI
│   │   └── routeStorage.ts           # localStorage 草稿、路線庫與選填 ORS 金鑰
│   ├── ui/
│   │   ├── PortalPage.tsx            # 首頁縣市分組、BC 標章與跨縣市搜尋 UI
│   │   ├── WeatherForecastBar.tsx    # 底部 14 天 ECMWF 面板 + Windy + snow-forecast 連結
│   │   ├── ExplorePlannerPage.tsx    # Lazy-loaded MapLibre GL JS 全日本地圖與登山規劃頁
│   │   ├── DownloadAppPage.tsx       # Android APK 下載頁與動態 QR Code
│   │   ├── ResortGpsControl.tsx      # 3D 雪場 Google Maps 風格即時定位控制
│   │   ├── planner/                  # ElevationProfile.tsx (SVG) 與 RouteWeatherPanel.tsx
│   │   ├── resort/                   # Resort3dViewClean.tsx、SkiResortPlannerOverlay.tsx 與語意樣式
│   │   └── i18n.tsx / locales.ts     # 三語系 Context 與文案字典
│   ├── engine/
│   │   ├── skiPlanOverlay.ts         # 3D 滑雪路徑繪製、編號 Pin 與雙色導航路線帶
│   │   ├── teamOverlay.ts            # 小隊即時位置 3D 標記疊層
│   │   └── imageChannelWorker.ts     # Web Worker 影像通道萃取非同步運算
│   └── scene/                        # Clean-room Three.js 3D 引擎模組（cleanEngine.ts、terrain.ts 等）
├── public/
│   ├── packs/<resort-id>/            # 81 座雪場／BC 離線 3D pack（共 573.35 MiB，全數 ≤ 10 MiB）
│   ├── pistes/<slug>.json            # 雪道與纜車 GeoJSON
│   └── resorts/3d/                   # 81 張正面 3D 縮圖（1280×694 WebP）
├── scripts/
│   ├── build_resort_pack.py          # GSI DEM + OSM Overpass + 4K 抗鋸齒道路 + 遠景航照建置管線
│   ├── real_vegetation.py            # 方案 C 真實植生管線（Meta 1m CHM + Sentinel-2 + GSI）
│   ├── rebuild_all_packs.py          # 批次重建腳本（支援 --skip-thumbs 與體積稽核）
│   ├── capture_resort_thumbs.mjs     # Headless Chrome CDP 正面 3D 縮圖自動截圖
│   ├── generate_resort_locations.mjs # 由 pack manifest 產生 src/data/resortLocations.json
│   └── resorts_config.json           # 批次建置雪場與 BC 設定檔
└── docs/
    └── DATA_SCHEMA.md                # ski3d-pack-v1 二進位高程、森林網格與 JSON Schema 規格
```

> 更多模組職責、資料流與 Android WebView 橋接設計，請參閱 [architecture.md](architecture.md)、[docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md) 與 [Spec.md](Spec.md)。

---

## 離線 3D Pack 建置管線

若需新增雪場／BC 野雪區或重新產生離線圖資，可使用 `scripts/build_resort_pack.py` 與 `scripts/rebuild_all_packs.py`。

### Python 相依套件
```bash
pip install numpy scipy opencv-python Pillow rasterio
```

### 執行方式
```bash
# 建置單一雪場並啟用方案 C 真實植生（Meta CHM + Sentinel-2 + GSI）
python scripts/build_resort_pack.py --resort joetsu-kokusai --real-veg

# 批次重建全部已設定圖資並保留正面 3D 縮圖
python scripts/rebuild_all_packs.py --real-veg --skip-thumbs

# 透過 headless Chrome CDP 重新擷取 1280×694 正面 3D 縮圖
node scripts/capture_resort_thumbs.mjs

# 更新供 MapLibre 使用的輕量雪場座標與海拔索引
node scripts/generate_resort_locations.mjs
```

建置管線會自動抓取國土地理院 DEM5A/DEM10B 與 `seamlessphoto` 空照圖、串流 Meta 1m Global Canopy Height COG 與 AWS Sentinel-2 L2A 夏／冬多光譜影像（`--real-veg`）、查詢 OSM Overpass 取得雪道／纜車／道路／登山步道／建築／POI／山峰地標，烘焙 4K 抗鋸齒除雪路面與遠山航照貼圖，自動控管單包 **≤ 10 MiB**，並註冊至 `src/data/resortsCatalog.json`。

---

## 資料來源與致謝

本專案離線 3D 圖資與路線資訊由以下公開資料重建，畫面僅供路線規劃與地形參考，實際開放與雪況請以各滑雪場官方公告及雪崩預警為準：

- **地形高程與航空影像**：[日本國土地理院 (GSI)](https://www.gsi.go.jp/) 與 AWS Terrain Tiles (Terrarium DEM)
- **林冠高度與衛星植生**：[Meta / WRI Global Canopy Height (1m)](https://registry.opendata.aws/dataforgood-fb-forests/)、[Copernicus Sentinel-2 L2A](https://registry.opendata.aws/sentinel-2-l2a-cogs/)（AWS Earth Search）與日本環境省
- **底圖、雪道、纜車、道路、步道、建築、POI 與搜尋**：[OpenStreetMap](https://www.openstreetmap.org/) contributors ([ODbL-1.0](https://opendatacommons.org/licenses/odbl/))、Nominatim 與 Overpass API
- **步道路由**：[BRouter](https://brouter.de/) (`hiking-mountain`) 與選填 [OpenRouteService](https://openrouteservice.org/)
- **天氣預報資料與連結**：[Open-Meteo](https://open-meteo.com/) (ECMWF IFS)、[Windy](https://www.windy.com/) 與 [snow-forecast.com](https://www.snow-forecast.com/)
- **多語系地名**：[Wikidata](https://www.wikidata.org/) (CC0)
- **字型**：Omnibus-Type [Archivo](https://github.com/Omnibus-Type/Archivo)（透過 [@fontsource-variable/archivo](https://fontsource.org/fonts/archivo) 引入，[SIL Open Font License 1.1](https://openfontlicense.org/)）

---

## 授權條款

本專案原創程式碼採用 [GNU General Public License v3.0 (GPL-3.0)](LICENSE) 授權。所使用之第三方開放資料與字型均依 [資料來源與致謝](#資料來源與致謝) 所列各自授權條款規範。
© 2026 Che-An Lee
