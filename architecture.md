# 3D Ski Resort Web — 程式架構文件 (Architecture)

本文件記錄 `3d_ski_resort_map_web` 的目錄結構、模組職責、資料流與維護切入點，方便後續功能開發（例如新增雪場、修改 UI、與 Android WebView 橋接整合）時快速查找。

---

## 1. 技術棧與建置設定

- **框架 / 語言**：React 18 + TypeScript 5.7（`strict: true`）+ Vite 6
- **雙引擎渲染**：
  - **單雪場離線 3D**：Three.js `0.160.0`
  - **全日本 3D 地圖與登山規劃器**：MapLibre GL JS（`React.lazy` 動態分塊載入）+ GSI 瓦片 + AWS Terrarium DEM
- **入口設定**：
  - `index.html` → 掛載 `/src/main.tsx`（由模組化 CSS 與 `src/ui/resort/resort3dView.css` 提供樣式）
  - `vite.config.ts` → 開發伺服器固定 `http://127.0.0.1:5173`（`strictPort: true`），建置目標 `es2022`
- **常用指令**：
  - `npm run dev` — 啟動本地開發伺服器
  - `npm run typecheck` — 僅執行 `tsc --noEmit` 型別檢查
  - `npm run build` — 型別檢查並輸出至 `dist/`
  - `npm test` — 執行 Vitest 回歸測試套件（19 檔 / 147 項測試）
- **開源授權**：GNU GPL v3.0（見根目錄 `LICENSE`，100% Clean-room 實作）

---

## 2. 系統總覽與資料流

```mermaid
flowchart TD
    HTML["index.html"] --> MAIN["src/main.tsx (App)"]
    MAIN --> CAT["src/data/resortsCatalog.json\n(81 座雪場與 BC 區域目錄與 i18n 文案)"]
    MAIN --> META["src/data/resortMetadata.ts\n(縣市地理排序 / 中日標題 / snow-forecast slugs)"]
    MAIN --> I18N["src/ui/i18n.tsx (I18nProvider)"]

    MAIN -->|"無 ?resort / ?view=explore"| PORTAL["src/ui/PortalPage.tsx\n(縣市摺疊分組 + 跨縣市搜尋)"]
    MAIN -->|"?view=explore (lazy)"| EXPLORE["src/ui/ExplorePlannerPage.tsx\n(MapLibre GL JS 全日本 3D + 登山規劃)"]
    MAIN -->|"有 ?resort=<id>"| SHELL["resort-view-shell"]

    EXPLORE --> PLANNER["src/planner/*\n(BRouter / Terrarium DEM / 多日排程 / GPX / 天氣)"]
    EXPLORE -->|"點擊「進入 3D 離線雪場 ▸」"| SHELL
    MAIN <--> BRIDGE["src/core/androidBridge.ts\n(window.SkiResortBridge)"]

    SHELL --> VIEW3D["src/ui/resort/view/Resort3dViewClean.tsx\n(互動式 3D UI + 路線/雪道/纜車面板)"]
    SHELL --> WEATHER["src/ui/WeatherForecastBar.tsx\n(snow-forecast.com 6日天氣連結)"]

    VIEW3D --> ENGINE["src/scene/cleanEngine.ts\n(Clean-room 3D 場景渲染引擎)"]
    ENGINE --> WORKER["src/engine/imageChannelWorker.ts\n(Web Worker 影像通道萃取)"]
    ENGINE --> PACKS["public/packs/<resort-id>/\n(離線 DEM / WebP 貼圖 / 雪道 JSON)"]
```

---

## 3. 目錄與檔案職責索引

### 3.1 根目錄與腳本
| 路徑 | 職責 |
|---|---|
| `index.html` | SPA HTML 入口，掛載 `/src/main.tsx` |
| `Spec.md` | 完整產品規格書（含網頁版與 Android 版 14 項規格與 slug 對照表） |
| `start.bat` | 專案目錄內啟動腳本（桌面捷徑 `3D Ski Resort.bat` 會自動偵測 5173 埠口並開啟瀏覽器） |
| `docs/DATA_SCHEMA.md` | 離線 3D pack (`ski3d-pack-v1`) 二進位格式與 JSON Schema 規格 |
| `scripts/build_resort_pack.py` | 自研 GIS 管線：從國土地理院 DEM5A + OSM Overpass 批次產生離線 3D pack |
| `scripts/build_asahidake_pack.py` | 自研 GIS 管線範例（大雪山旭岳） |
| `scripts/build_shiga_central.py` | 志賀高原中央區域資料建置腳本 |

### 3.2 `src/` 主應用層（目前啟用）
| 檔案 | 職責 |
|---|---|
| `src/main.tsx` | React 根元件 `App`：雙引擎路由（`/`、`?view=explore`、`?resort=<id>&from=explore`、`?embed=android`）、頁首分頁（雪場 3D／探索・登山規劃）、離線／線上狀態膠囊與 `window.SkiResortBridge` 初始化 |
| `src/core/androidBridge.ts` | 原生 Android WebView ↔ JS 雙向橋接介面（`openView`、`setUserLocation`、`setTeammates`、`loadRouteJson`、`exportRouteJson`、`exportRouteGpx`） |
| `src/types/route.ts` | 統一路線資料契約（`SavedRoute`、`PlannerWaypoint`、`RouteLeg`、`DaySchedule`、`RouteWeatherSample`） |
| `src/data/resortLocations.json` | 由 `scripts/generate_resort_locations.mjs` 從 81 座雪場與 BC 區域 `manifest.json` 產生的經緯度與海拔索引 |
| `src/data/japanPeaksIndex.ts` | 離線日本主要山岳、山屋與登山口索引（支援即時搜尋與地圖標記） |
| `src/planner/` | 登山路線規劃純邏輯層：<br>• `solarCalc.ts` — NOAA 天文日出／日落計算<br>• `terrariumDem.ts` — AWS Terrarium DEM 瓦片解碼與雙線性插值<br>• `routeMath.ts` — 3D 距離、3 m 遲滯累計爬升、直線細分、配速與多日排程<br>• `trailRouter.ts` — BRouter `hiking-mountain` 主路由 + 選填 ORS + 直線 DEM 後備與反向幾何<br>• `routeWeather.ts` — Open-Meteo ECMWF 沿途逐時天氣批次查詢<br>• `gpx.ts` — GPX 1.1 多日 `<trkseg>` 匯出與匯入解析<br>• `placeSearch.ts` — 本地索引 + Nominatim 搜尋 + Overpass 區域山岳 POI<br>• `routeStorage.ts` — `localStorage` 草稿與路線庫持久化 |
| `src/ui/ExplorePlannerPage.tsx` | lazy-loaded MapLibre GL JS 全日本 3D 地圖與登山規劃頁面（含 81 座雪場與 BC 區域標記、ECMWF 摘要卡、底圖切換與圖層控制） |
| `src/ui/planner/ElevationProfile.tsx` | 互動式 SVG 海拔剖面圖（滑鼠／觸控連動地圖標記） |
| `src/ui/planner/RouteWeatherPanel.tsx` | 沿途逐時 ECMWF 天氣明細表 |
| `src/planner.css` | 探索與登山規劃頁響應式樣式（與 `portal.css` 視覺風格一致） |
| `src/portal.css` | 頁首、首頁縣市摺疊清單（`.prefecture-*`）、卡片格線（`.portal-grid`）、天氣預報列（`.weather-forecast-bar`）與 RWD 響應式樣式 |
| `src/data/resortsCatalog.json` | 81 座雪場與 BC 區域目錄資料（`id`, `name`, `regionName`, `image`, `routeCount`, `aboutResorts`, `props.packUrl`, `props.slugs`）及 `messages` 多語系字串 |
| `src/data/resortMetadata.ts` | **集中管理 UI 擴充中繼資料**（不污染 `resortsCatalog.json`）：<br>• `PREFECTURE_LIST`：日本都道府縣由北到南地理排序與中日名稱對照<br>• `formatPrefectureTitle()` / `comparePrefectures()`<br>• `RESORT_WEATHER_FORECASTS`：81 座雪場與 BC 區域的 `snow-forecast.com` slug 陣列（支援多連結）<br>• `buildSnowForecastUrl()`：依 `top`/`mid`/`bot` 與語系產生網址 |
| `src/ui/PortalPage.tsx` | 首頁雪場選擇器：依 `regionName` 分為都道府縣大欄位（預設全部展開）、全部展開／收合、跨縣市即時搜尋（搜尋時自動展開符合縣市） |
| `src/ui/WeatherForecastBar.tsx` | 3D 地圖頁底部天氣預報條：提供 `山頂 Top` / `中段 Mid`（預設）/ `山麓 Bot` 切換，支援單／多目標外部連結開啟 `snow-forecast.com` |
| `src/ui/FeaturesGuidePage.tsx` / `src/data/featuresGuideData.ts` | 互動式功能教學、離線／Firebase 權責矩陣與 GNU GPL v3.0 FAQ 頁面 |
| `src/ui/planner/ReliveReplayOverlay.tsx` | 雙引擎 3D Replay 飛行回顧覆蓋層（含 4 種媒體展示模式與 MP4 匯出控制） |
| `src/ui/resort/TerrainAnalysisPanel.tsx` / `SeasonHeatmapPanel.tsx` / `LastLiftPanel.tsx` | 3D 雪場進階分析（坡度／日照／凍結線）、整季熱力圖與末班纜車倒數面板 |
| `src/ui/i18n.tsx` | React Context 多語系層（`I18nProvider`, `useLocale`, `useMessages`, `useFormat`） |
| `src/ui/resort/view/Resort3dViewClean.tsx` | 3D 雪場主視圖元件（整合 3D 畫布、視角、圖層、路線／雪道／纜車側邊面板，搭配 `src/ui/resort/resort3dView.css`） |
| `src/ui/icons.tsx` / `cx.ts` / `pisteHelpers.ts` | UI 圖示、className 合併工具、雪道難度／纜車類型輔助函式 |

### 3.3 `src/scene/` 與 `src/engine/` 3D 渲染引擎層
| 檔案 | 職責 |
|---|---|
| `src/scene/cleanEngine.ts` | `Resort3dViewClean` 使用的核心 Clean-room 3D 地形、貼圖金字塔、建築、森林與路線渲染引擎 |
| `src/engine/imageChannelWorker.ts` | Web Worker，用於非同步影像通道萃取運算 |

### 3.4 Clean-Room 獨立 3D 引擎模組（參考／未來擴充與 Android 原生演算法對照）
> 以下檔案由 `src/main.ts`（非目前 `index.html` 入口）使用，結構乾淨、未壓縮，**特別適合未來撰寫 Android Kotlin 原生高程修正與座標投影時直接對照移植**：

| 檔案 | 職責 |
|---|---|
| `src/main.ts` | 獨立版 viewer 入口（以 `niseko-united` 為例） |
| `src/style.css` | 獨立版 HUD 玻璃擬態樣式（未由 `index.html` 載入） |
| `src/types/pack.ts` | `manifest.json`、DEM、POI、Piste 等 TypeScript 型別定義 |
| `src/core/projection.ts` | WGS84 `(lat, lon)` ↔ 本地切平面 `(x, z)` 座標投影轉換 |
| `src/core/heightSampler.ts` | 從 `near.bin` / `far.bin` (`uint16-dm`) 雙線性插值取樣海拔高度（對應 Android 第 5 項 DEM 高度修正） |
| `src/scene/viewer.ts` | Three.js `WebGLRenderer`、相機控制、raycasting 與視角管理 |
| `src/scene/terrain.ts` | `near` / `far` / `peak` 地形網格與 `tiles/` 貼圖載入 |
| `src/scene/pistesAndLifts.ts` | 雪道與纜車 3D 幾何建立與著色 |
| `src/scene/structuresAndForest.ts` | `buildings.json` 擠出建築與 `grove.bin` 森林 InstancedMesh |
| `src/scene/routePlanner.ts` | 路線規劃核心邏輯 |
| `src/ui/hud.ts` | 獨立版 HUD 控制器 |

### 3.5 `public/` 靜態資產與離線圖資
| 路徑 | 內容 |
|---|---|
| `public/packs/<resort-id>/` | 81 座雪場與 BC 區域離線 3D pack（共約 573.35 MiB，每座 ≤ 10 MiB，範圍 5.65–9.10 MiB），包含 `manifest.json`、`near.bin`、`far.bin`、`*.webp`、`grove.bin`、`buildings.json`、`pois.json`、`landmarks.json`、`pistes/*.json` |
| `public/brand/` | `logo.webp`、`logo.ico` 品牌圖示 |

---

## 4. 常見維護與擴充操作指南

### 新增一座雪場（對應 Spec 第 2 項）
1. 產生離線 3D pack 至 `public/packs/<new-resort-id>/`（參考 `scripts/build_asahidake_pack.py` 與 `docs/DATA_SCHEMA.md`）。
2. 在 `src/data/resortsCatalog.json` 的 `resorts[]` 新增該雪場項目（確保 `regionName` 與 `PREFECTURE_LIST` 一致，例如 `青森縣`、`岩手縣`、`北海道`、`新潟縣`、`長野縣`）。
3. 在 `src/data/resortMetadata.ts` 的 `RESORT_WEATHER_FORECASTS` 確認或補上對應的 `snow-forecast.com` slug（目前 Spec 第 2 項的 14 座新雪場已預先建好對照）。
4. 若為新的都道府縣，確認已列在 `PREFECTURE_LIST` 的北到南排序中。

### 修改或新增天氣預報連結（對應 Spec 第 11 項）
- 編輯 `src/data/resortMetadata.ts` 中的 `RESORT_WEATHER_FORECASTS[resortId]` 陣列即可；支援多筆 `{ slug, label }`，UI（`WeatherForecastBar.tsx`）會自動渲染多顆按鈕。

### 日後整合 Android WebView 橋接（對應 Spec 第 3、4、8、10、15、16 項）
- **WebView 載入來源**：Android 端以 `WebViewAssetLoader` 對應本專案 `dist/` 建置結果與 `assets/packs/`，並加上 `?embed=android` 隱藏網頁頁首。
- **已就緒之橋接介面**：`src/core/androidBridge.ts` 已在 `window.SkiResortBridge` 暴露 `openView`、`setUserLocation`、`setTeammates`、`loadRouteJson`、`exportRouteJson`、`exportRouteGpx` 與 `subscribe`。
- **統一資料契約**：雙平台共用 `src/types/route.ts` 與 GPX 1.1 格式（`activityType: "ski" | "hike"`）。
