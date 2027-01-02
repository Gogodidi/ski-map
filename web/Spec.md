# 規格書 (Spec)

> 狀態:第三輪審查定案版（已整合雙引擎混合架構、雙活動模式與個人自用零月費決策）。各項「實作時決定」為不影響規格方向的技術細節。

## 0. 全域決策

| 項目 | 決定 |
|---|---|
| 平台範圍 | 第 1、2、8(個人版導航)、10、11、15、16、17、18 項:網頁版 + Android 版;第 3–7、9 項:僅 Android |
| Android 技術路線 | 原生 Kotlin + Jetpack Compose 負責首頁、雪場列表(縣市分組)、設定、紀錄、GPS/錄製/統計/小隊/導航 HUD;地圖採**雙引擎混合架構且雙平台 100% 共用 Web 視圖**:透過 WebView + `WebViewAssetLoader` 同時重用網頁版的 **Three.js 單雪場離線 3D Pack** 與 **MapLibre GL JS 全日本地圖／登山規劃器**(原生 ↔ JS 橋接) |
| 成本定位 | 個人與親友私下自用、零月費(\$0):開源 Three.js / MapLibre GL JS + GSI/Terrarium/Cloudflare R2 免費額度 PMTiles + MapTiler Satellite Free Tier(100,000 tile requests/月，親友非商用免付費；共用 Key 僅內建於 Android App 與本機開發，公開網頁版預設 Esri 並開放自填 Key；超額或無 Key 自動降級 Esri) + Open-Meteo ECMWF 免費額度 + OpenRouteService/BRouter Web 免費步道路由 API + Firebase Spark 免費額度（註：Firebase Storage 現需 Blaze 方案並設預算警示，亦可改採 Cloudflare R2 免費 10 GB／零出口費免綁卡方案） |
| 計算位置 | 統計、分段、DEM 高度修正在原生 Kotlin 端計算(離線、省電);滑雪模式 DEM 由雪場 pack 讀取 |
| 分發與定位 | **個人與親友私下自用 APK**：採 GitHub Releases（`cheanlee0321/3d_ski_resort_map_android-releases`）+ Vercel `/download` 網頁與 QR Code 側載分發，並內建 `app_version.json` 自動偵測更新與 App 內下載安裝（`FileProvider` + `REQUEST_INSTALL_PACKAGES`）；不上 Google Play，免除公開法規網站負擔 |
| 雪場 pack | **全部內建於 APK**(離線使用)。全部 **81 座**（59 座滑雪場 + 22 座 BC／野雪區，含苗場擴充、妙高合併與石打丸山・GALA 湯澤・湯澤高原合併）；實作時透過 `PackRepository` 抽象讀取 `assets/packs/` |
| 後端 | Firebase(Spark 免費方案):Auth(Google 登入)、Firestore(隊伍/路線/紀錄 metadata)、Realtime Database(即時位置)、FCM；**物件儲存（§9 多人軌跡／§18 線上分享回顧連結）**：Firebase Storage 現需升級 Blaze 方案（綁卡、享免費額度並設預算警示）或改用 **Cloudflare R2**（10 GB 免費、零出口費、免綁卡） |
| App 名稱 / 套件 ID | 名稱:**3D Ski Resort**;套件 ID:`app.skiresort3d`(已確認) |
| 語言 | UI 支援:繁體中文 + 日文 + 英文,預設跟隨系統語言 |
| 單位 | 公制(公里/公尺/公里時速),設定可切英制 |
| 商業模式 | 個人與親友非商業自用、免費無廣告 |
| 持續定位觸發 | 僅「錄製中」或「小隊共享開啟中」才啟動前景服務持續定位(螢幕關閉仍運作,通知列顯示);首頁定位等其他情境僅 App 開啟時一次性定位 |
| 階段 | **MVP**:第 1–5、8(個人版雙模式導航)、10、11、12(自用精簡版)項;**第二階段**:第 15–17 項混合架構、登山路線規劃與穿戴裝置連動 + 第 6、7、9 項小隊模式(跨雪場與全日本支援) |
| 版本號規範 | 採語意化版本 `vMAJOR.MINOR.PATCH`（進位時低位歸零）：**MAJOR**（重大架構翻新或不相容變更）、**MINOR**（向下相容之功能新增、刪減或規格微調）、**PATCH**（純 Bugfix、效能優化與細部修正）；Android 端 `versionName` 對應 `vMAJOR.MINOR.PATCH`，並搭配單調遞增整數 `versionCode` |

---

## 一、資料與 UI(網頁版 + Android 版)

### 1. 雪場依日本都道府縣分類
- 位置:網頁版為雪場選擇列表(以現有 `PortalPage` 的區域分頁改為縣市分組);Android 版以 Compose 原生重做同樣的縣市分組列表
- 每個縣市一個大欄位,可摺疊/展開,預設全部展開,標題顯示雪場數量
- 縣市排序:由北到南地理順序(北海道 → 東北 → 關東甲信越 → 中部 …)
- 標題中日並列,例:長野縣 / 長野県
- 搜尋:跨縣市搜雪場名,搜尋時自動展開符合的縣市
- 資料:沿用 `resortsCatalog.json` 既有 `regionName` 欄位分組,並於 `resortMetadata.ts` 維護繁中/日文/英文縣名與地理排序（**網頁版已完成**）
- 驗收:全部 **81 座**雪場皆歸入正確縣市,無零散項目；其中 22 座 BC／野雪區卡片右上角顯示 `BC / 野雪區` 標章並支援 `BC` / `野雪` / `backcountry` 關鍵字搜尋（**網頁版已驗收完成**）

### 2. 雪場完整清單（共 81 座，含苗場・神樂・田代擴充、妙高合併、石打丸山・GALA 湯澤・湯澤高原合併與 22 座 BC／野雪區）
每座皆做完整 3D(地形 + 雪道 + 纜車),資料來源沿用國土地理院 DEM5A + OSM Overpass,以 scripts 自動產生 pack。

| # | 雪場 | ID | 縣市 |
|---|---|---|---|
| 1 | 二世谷 | `niseko-united` | 北海道 |
| 2 | 富良野 | `furano` | 北海道 |
| 3 | 大雪山旭岳 | `asahidake` | 北海道 |
| 4 | 留壽都 | `rusutsu` | 北海道 |
| 5 | 喜樂樂 | `kiroro` | 北海道 |
| 6 | 星野 TOMAMU | `hoshino-tomamu` | 北海道 |
| 7 | 札幌手稻 | `sapporo-teine` | 北海道 |
| 8 | 札幌國際 | `sapporo-kokusai` | 北海道 |
| 9 | 神居滑雪場 | `kamui-ski-links` | 北海道(旭川) |
| 10 | 聖誕禮物公園 | `santa-present-park` | 北海道(旭川) |
| 11 | 小樽天狗山 | `otaru-tenguyama` | 北海道(小樽) |
| 12 | Mount Racey 滑雪場 | `mount-racey` | 北海道(夕張) |
| 13 | 十勝 Sahoro 渡假村 | `sahoro` | 北海道(十勝) |
| 14 | 大雪山黑岳滑雪場 | `kurodake` | 北海道(層雲峽) |
| 15 | 三段山 | `sandanyama` | 北海道(十勝岳溫泉) |
| 16 | 青森スプリング | `aomori-spring` | 青森縣 |
| 17 | 八甲田滑雪場 | `hakkoda` | 青森縣 |
| 18 | 安比高原 | `appi-kogen` | 岩手縣 |
| 19 | 夏油高原滑雪場 | `geto-kogen` | 岩手縣(北上市) |
| 20 | 雫石滑雪場 | `shizukuishi` | 岩手縣 |
| 21 | 田澤湖滑雪場 | `tazawako` | 秋田縣 |
| 22 | 藏王溫泉 | `zao-onsen` | 山形縣 |
| 23 | 月山滑雪場 | `gassan` | 山形縣 |
| 24 | 豬苗代 | `inawashiro` | 福島縣 |
| 25 | 星野 Nekoma Mountain | `nekoma-mountain` | 福島縣(裏磐梯) |
| 26 | Hunter Mountain 塩原 | `hunter-mountain-shiobara` | 栃木縣 |
| 27 | 川場滑雪場 | `kawaba` | 群馬縣 |
| 28 | 丸沼高原滑雪場 | `marunuma-kogen` | 群馬縣 |
| 29 | 尾瀬岩鞍滑雪場 | `oze-iwakura` | 群馬縣(片品) |
| 30 | 谷川岳天神平 (Mt.T) | `tanigawadake-tenjindaira` | 群馬縣(水上) |
| 31 | 苗場・神樂・田代 | `naeba` | 新潟縣 |
| 32 | 石打丸山・GALA 湯澤・湯澤高原 | `yuzawa-snow-link` | 新潟縣 |
| 33 | 妙高高原（杉之原・池之平・赤倉） | `myoko` | 新潟縣 |
| 34 | 上越國際 | `joetsu-kokusai` | 新潟縣(湯澤) |
| 35 | 岩原 | `iwappara` | 新潟縣(湯澤) |
| 36 | 六日町八海山滑雪場 | `muikamachi-hakkaisan` | 新潟縣(南魚沼) |
| 37 | 神立高原滑雪場 | `kandatsu` | 新潟縣(湯澤) |
| 38 | NASPA 滑雪花園 | `naspa-ski-garden` | 新潟縣(湯澤) |
| 39 | 中里スノーウッド滑雪場 | `nakazato-snow-wood` | 新潟縣(湯澤) |
| 40 | 湯沢パーク滑雪場 | `yuzawa-park` | 新潟縣(湯澤) |
| 41 | 舞子滑雪渡假村 | `maiko` | 新潟縣(南魚沼) |
| 42 | Lotte Arai Resort | `lotte-arai` | 新潟縣(妙高) |
| 43 | 湯沢中里滑雪渡假村 | `yuzawa-nakazato` | 新潟縣(湯澤) |
| 44 | シャルマン火打 | `charmant-hiuchi` | 新潟縣(糸魚川) |
| 45 | 白馬八方尾根 | `hakuba-happo-one` | 長野縣 |
| 46 | 野澤溫泉 | `nozawa-onsen` | 長野縣 |
| 47 | 白馬五龍・47 | `hakuba-goryu-47` | 長野縣 |
| 48 | 白馬栂池 | `tsugaike` | 長野縣 |
| 49 | 白馬岩岳 | `hakuba-iwatake` | 長野縣 |
| 50 | 龍王 | `ryuoo` | 長野縣 |
| 51 | 志賀高原 燒額山・奧志賀・中央區域 | `shiga-kogen` | 長野縣 |
| 52 | 志賀高原 橫手山・澀峠 | `shiga-yokoteyama` | 長野縣 |
| 53 | 斑尾高原 | `madarao` | 長野縣 |
| 54 | 輕井澤王子 | `karuizawa-prince` | 長野縣 |
| 55 | 白馬乘鞍溫泉滑雪場 | `hakuba-norikura` | 長野縣 |
| 56 | 白馬 Cortina 滑雪場 | `hakuba-cortina` | 長野縣 |
| 57 | 白馬鹿島槍滑雪場 | `kashimayari` | 長野縣 |
| 58 | 爺岳滑雪場 | `jigatake` | 長野縣(白馬) |
| 59 | 白馬 Sanosaka | `hakuba-sanosaka` | 長野縣(白馬) |
| 60 | 菅平高原滑雪場 | `sugadaira-kogen` | 長野縣(上田) |
| 61 | 高鷲冰雪公園・Dynaland | `takasu-dynaland` | 岐阜縣 |
| 62 | 明寶滑雪場 | `meiho` | 岐阜縣 |
| 63 | グランスノー奥伊吹 | `okuibuki` | 滋賀縣 |
| 64 | ハチ北・ハチ高原 | `hachikita-hachikogen` | 兵庫縣 |
| 65 | 羊蹄山 | `mt-yotei` | 北海道 |
| 66 | 二世谷・五色溫泉周邊 | `niseko-goshiki` | 北海道 |
| 67 | 尻別岳 | `shiribetsudake` | 北海道 |
| 68 | 日勝峠（ペケレベツ岳） | `nissho-pass` | 北海道 |
| 69 | 利尻山 | `rishirizan` | 北海道 |
| 70 | 岩木山 | `mt-iwaki` | 青森縣 |
| 71 | 八幡平 | `hachimantai` | 岩手縣 |
| 72 | 秋田駒ヶ岳 | `akita-komagatake` | 秋田縣 |
| 73 | 鳥海山 | `mt-chokai` | 山形縣 |
| 74 | 吾妻連峰・浄土平 | `azuma-jododaira` | 福島縣 |
| 75 | 至仏山 | `mt-shibutsu` | 群馬縣 |
| 76 | 立山・室堂 | `tateyama-murodo` | 富山縣 |
| 77 | 白馬岳・白馬大雪渓 | `shiroumadake` | 長野縣 |
| 78 | 乘鞍岳 | `mt-norikura` | 長野縣 |
| 79 | 木曾駒ヶ岳・千疊敷冰斗 | `kisokomagatake` | 長野縣 |
| 80 | 富士山 | `mt-fuji` | 靜岡縣 |
| 81 | 大山 | `mt-daisen` | 鳥取縣 |

- 建置進度:全部 **81 座**雪場離線 3D pack 皆由 `scripts/build_resort_pack.py`（及客製管線 `scripts/build_asahidake_pack.py`）產出並寫入 `resortsCatalog.json` 與 `resortMetadata.ts`
- **BC / 野雪區圖層規格（`backcountryMode` / `pureBackcountry`）**:針對 22 座 BC 區（5 座纜車型 BC：`sandanyama`、`asahidake`、`kurodake`、`hakkoda`、`gassan`；17 座指標非雪場 BC：`mt-yotei`、`niseko-goshiki`、`shiribetsudake`、`nissho-pass`、`rishirizan`、`mt-iwaki`、`hachimantai`、`akita-komagatake`、`mt-chokai`、`azuma-jododaira`、`mt-shibutsu`、`tateyama-murodo`、`shiroumadake`、`mt-norikura`、`kisokomagatake`、`mt-fuji`、`mt-daisen`）額外擷取 OSM 道路與登山步道，裁切至 `nearRadius - 40 m` 範圍內：
  - **道路（`road`）**:3D 場景以藍色實線（`#2563eb`、縮圖附白框）繪製，同步於地形貼圖烘焙除雪柏油路面與路肩並清除道路範圍樹林（主道路 `10 m`、支線 `6 m`）。
  - **登山步道（`skitour` / `Trail`）**:3D 場景與縮圖皆以橘色虛線（`#e07b00`、標籤為 `登山步道` / `登山道` / `Trail`）繪製，保留原始森林覆蓋與未壓雪地形，不做雪道砍伐或壓雪紋理烘焙。
- 每座皆已附:日文/英文名、縣市、座標與海拔(`manifest.json`)、snow-forecast slug(見第 11 項)

---

## 二、Android:GPS 基礎

### 3. GPS 定位與首頁快速捷徑
- 權限:僅前景精確定位;首頁定位用一次性定位;請求前先顯示 Prominent Disclosure(用途說明)
- 首頁快速捷徑:點擊才定位一次,找最近雪場並開啟
- 判定規則:距最近雪場中心 ≤ 指定半徑(預設 5 km,可調)即自動開啟;超過則列出最近 3 座供選
- 定位後顯示:雪場列表顯示「距你 XX km」;位於雪場範圍內時,3D 地圖顯示使用者藍點(原生 → JS 橋接傳座標)
- 邊界情況:拒絕權限、GPS 關閉的提示、定位逾時、位於日本境外
- 注意:持續定位(錄製/共享)的前景服務規則見「全域決策」

---

## 三、Android:軌跡錄製

### 4. GPS 路徑與時間線錄製、匯入匯出
- 活動模式:區分 **「滑雪 (`ski`)」** 與 **「登山 (`hike`)」** 兩種模式(開始錄製時依 GPS 是否位於 81 座雪場範圍內自動預設,允許手動切換)
- 錄製控制:僅手動開始/暫停/結束(不自動開始、不自動暫停)
- 取樣:1 秒一點;設定可切省電模式(3–5 秒)
- 可靠性:Room/SQLite 每點即時寫入(防當機/掉電);錄製中強制前景服務 + 通知列(`foregroundServiceType=location`)
- 格式:匯出 GPX(選配 FIT);匯入 GPX / FIT / TCX(匯入時依座標是否落於雪場範圍自動標記 `ski` 或 `hike`,可手動改)
- 分享:Android Share Sheet;匯入:檔案選擇器 + 「開啟方式」直接以 App 開啟 GPX/FIT(Garmin 等裝置先匯出檔案再匯入,不做 USB/雲端串接)
- 匯入軌跡同樣套用第 5 項統計;DEM 高度修正只在有對應雪場 pack 時套用,否則用原始/氣壓計濾波高度
- 紀錄管理:列表(日期/活動模式/雪場或山域名稱/里程)、詳細頁(地圖軌跡 + 曲線圖)、重新命名、刪除
- 3D 回放(依模式分流,透過 WebView 橋接):`ski`(且位於雪場 pack 內)於 **Three.js 雪場地形**重播;`hike`(或雪場外軌跡)於 **MapLibre 全日本 3D 地形**重播
- 實作時決定:FIT 解析函式庫、匯入軌跡與雪場自動關聯、時區/時間戳處理、系統殺背景後的恢復機制

### 5. 錄製統計數據（依活動模式分流）
- **滑雪模式 (`ski`)**：
  - 自動分段:依垂直/水平速度判定「滑降 / 纜車上升 / 靜止 / 步行」,統計每趟滑降(run)
  - 總爬升:含纜車上升與步行,兩者分開顯示
  - 高度來源:GPS 高度低通濾波 + 雪場 pack DEM 地形高度修正;手機若有氣壓計則融合
- **登山模式 (`hike`)**：
  - 不做滑降趟數(run)與纜車判別;改依移動速度區分「移動 / 休息靜止」
  - 統計總里程、累計爬升/累計下降(套用 3 m 遲滯濾波抑制高度雜訊)、移動時間、總耗時、平均配速與最高/最低海拔
  - 高度來源:GPS 高度低通濾波 + 手機氣壓計融合(若匯入點自帶高程則保留並濾波)
- 計算位置:原生 Kotlin 端
- 錄製中即時顯示:目前速度(或配速)/ 海拔 / 里程 / 時間
- 結束後總結頁:依 `ski` / `hike` 顯示對應指標、時間軸與速度/海拔曲線
- 不做:與雪道資料匹配(辨識滑了哪條雪道)
- 實作時決定:分段閾值(速度、坡度、最短持續時間)、纜車/步行判別、濾波演算法(Kalman/滑動平均)與實測校正

---

## 四、滑雪計畫與導航（網頁版 + Android 版；MVP 為個人版，第二階段加入小隊分享）

### 10. 滑雪計畫(路線規劃)
- **四分頁整合與可收合介面**：
  - 網頁版直接整合進 3D 雪場既有可收合面板 **`(路線 | 雪道 | 纜車 | 規劃路徑)`** 的第四分頁（`Resort3dViewClean.tsx` + `SkiResortPlannerOverlay.tsx`；三語系標籤：`規劃路徑` / `ルート計画` / `Plan`），保留跨分頁與收合草稿狀態。
  - 網頁版採用獨立語意化樣式表 `src/ui/resort/skiResortPlanner.css`（`srp-*`），不依賴 Tailwind JIT 編譯，確保實心綠色 **`▶ 開始導航`** / 紅色 **`■ 停止導航`** 按鈕、自動路由轉換鈕、模式切換列與導航 HUD 皆正常渲染。
  - Android 內嵌模式（`?embed=android`）點擊第四分頁時，自動收合 WebView 底部面板並透過 `AndroidHost.onOpenSkiPlan()` 開啟或展開原生可收合 `SkiPlanToolbar`（`SkiPlanPanel.kt`；頂部「規劃」鍵亦改為展開／收合切換，收合為底部精簡膠囊且不清空草稿，僅按 `X` 關閉時清除）。
- **三種互動模式（`skiPlanOverlay.ts`）**：
  - `瀏覽 (browse)`：純瀏覽 3D 雪場，不攔截點擊。
  - `點選加點 (tap)`：輕點 3D 地形新增航點（移動 `< 6px` 且 `< 400ms`），保留自由旋轉／縮放手勢。
  - `手繪軌跡 (draw)`：在 3D 地形上手指滑動或拖曳繪製（射線投影取海拔），完成後以 3D Douglas-Peucker 自動簡化為路徑點，並支援拖曳既有航點與點擊線段插入點。
  - 收合面板後仍可繼續 `tap` / `draw` 操作，畫布上方會顯示精簡模式提示膠囊（含點數、一鍵切回 `瀏覽` 與 `展開` 按鈕）。
- **自動路由轉導航整合**：
  - 在 `路線` 分頁由雪道／纜車自動規劃出路徑後，點擊 **`轉為導航路線`**（`.srp-convert-btn`），透過 `cleanEngine.ts` 的 `exportPlanWaypoints(steps)` 抽樣（上限 30 點，保留起終點與轉接點之雪道／纜車名稱）轉為可編輯與可導航的航點序列。
  - 網頁版轉入後自動切換至 `規劃路徑` 分頁並保持面板展開；Android 端透過 `AndroidHost.onSkiPlanImported(title, json)` 帶入原生草稿並自動收合 WebView 面板。
- **內嵌可收合高度剖面圖**：
  - 合併於路線規劃面板內部（不另設獨立浮動 Dock），航點 ≥ 2 時出現。
  - 網頁版複用 `ElevationProfile.tsx`（`.srp-elev-inline`），滑鼠懸停時透過 `viewer.setPlanHoverPoint()` 連動 3D 地形對應藍點標記；Android 端以 Jetpack Compose `Canvas` 繪製迷你高度曲線圖（起終點圓點著色與極值標註）。
- **編輯、路線庫與 GPX**：
  - 支援撤銷（Undo）、反轉（`reverseSkiPlan`）、清空、逐點命名／備註／刪除；即時顯示航點數、3D 總距離、累計爬升（`+m`）、累計下降（`-m`）與預估時間（公式與第 8 項一致）。
  - 資料格式：路徑點序列（經緯度／海拔／名稱／備註）+ `activityType: "ski"` + 雪場 id + 建立者；內部 JSON，支援標準 **GPX 1.1** 匯入與匯出／分享。
  - 儲存：網頁版透過 `routeStorage.ts` 存於 `localStorage`（支援面板內路線庫載入與刪除）；Android 端存於本機 Room DB（支援底部面板載入已存雪場路線與匯入 GPX），小隊計畫於第二階段同步至 Firebase。
- 與雪道網絡關係：完全自由點，可獨立繪製或由 `路線` 分頁自動路由一鍵轉入；實作時決定事項：簡化演算法容差（Douglas-Peucker）、3D 射線取樣與地形遮擋、匯入 GPX 雪場不符時的處理。

### 8. 導航模式（支援滑雪與登山雙模式；網頁版 + Android 版；可收合 HUD）
- 選擇本機已儲存(第 10 項滑雪計畫 / 第 16 項事前規劃之登山路線)、已匯入(GPX/JSON)或(第二階段)小隊分享的路線開始導航;個人也可離線使用
- **雙平台引擎**：
  - Android 端由 `NavigationEngine.kt` + FusedLocation + 羅盤感測器驅動；網頁版由 `webNavigationEngine.ts` + `navigator.geolocation.watchPosition` + `deviceorientation`（fallback GPS `coords.heading`）驅動。
  - 兩端共用 `skiPlanOverlay.ts` 3D 視覺渲染：已通過路段（灰）與待前往路段（綠）雙色 Ribbon 加上當前目標航點光環與 DOM 編號 Pin。
- **可收合導航 HUD**：
  - 網頁版（`SkiResortPlannerMapOverlays`）與 Android 端（`NavigationHud.kt`，同時適用於滑雪與登山模式）皆支援一鍵展開／收合。
  - 展開顯示：旋轉方向箭頭、下一航點名稱與距離、進度（`idx/total`）、剩餘距離／ETA、跳過航點（Skip）、停止導航（Stop）與偏離路線紅色警示橫幅。
  - 收合縮為頂部單行深色膠囊（旋轉方向箭頭 + 下一航點距離 + 偏離紅點），點擊即可展開；啟動導航時自動收合規劃面板以最大化 3D 地圖視野。
- 抵達判定:半徑 20 m,自動切換下一點
- 偏離路線超過 50 m(可調)→ 震動(Android) + 畫面警示,不自動重新規劃
- **地圖顯示與剩餘時間依路線 `activityType` 自動分流**:
  - `ski`:在 **Three.js 離線雪場視圖**上同時顯示路線與自己位置(原生 → JS 橋接或網頁 Geolocation);剩餘時間以當前滑行平均速度估算,無資料時預設 **20 km/h**
  - `hike`:在 **MapLibre 全日本視圖**上同時顯示本機 GPX 路線與自己位置(山上無網路時即便底圖未完整快取,仍照常繪製路線向量軌跡、GPS 藍點與原生方向導引條);剩餘時間以當前步行移動均速估算,無資料時沿用第 16 項之步行坡度+配速模型(基準約 **3–4 km/h**)
- 導航中螢幕可永亮(Android 預設開);導航與錄製可同時進行
- 不做:語音播報、轉彎提示、山上離線偏離後自動重算步道路由

---

## 五、Android:小隊模式(第二階段)

### 6. 建立隊伍與位置共享
- 後端:Firebase Auth(Google 登入必填)+ **Realtime Database 存即時位置** + **Firestore 存隊伍/路線/紀錄** + FCM
  - 理由:20 人 × 5 秒的位置更新若用 Firestore 寫入次數過多;Realtime Database 以流量計費,較省
- 邀請:6 碼邀請碼 + 邀請連結（`skiresort3d://join/<CODE>` deep link，可經 LINE/WhatsApp 分享）+ **QR Code 面對面掃碼加入**（建立隊伍後可於小隊頁一鍵顯示內含邀請連結之 QR Code，其他隊員可於加入頁直接開啟 App 內掃碼器或系統相機掃描即自動加入）
- 隊伍人數上限:20 人;一人同時只能在一個小隊
- 小隊生命週期:永久小隊,直到隊長解散
- 隊長規則:可移交隊長給其他隊員;隊長離開前必須移交或解散;隊長可踢人/黑名單
- 位置共享:每位隊員自行開關(可設數小時後自動結束);即時位置 5 秒一次(可調);**共享資料只保留即時值,不存歷史**;共享結束或離開隊伍即刪除其位置資料
- **跨視圖顯示**:隊友即時位置同時支援在「雪場內 Three.js 視圖」與「全日本 MapLibre 視圖」渲染(不論在雪場內滑雪、滑出雪場邊界 Backcountry 或全日本登山皆可看到隊友)
- 離線:無訊號時本機照常運作,恢復連線後再更新;地圖顯示隊友「最後更新 X 分鐘前」
- 隱私:隊員可隨時暫停共享、離開隊伍;隊伍解散時清除所有共享資料
- 持續定位:共享開啟中啟動前景服務(見「全域決策」)
- 實作時決定:資料結構與安全規則、位置 TTL、隊友標示(頭像/顏色/航向)、App Links 設定、Firebase 費用估算

### 7. 小隊長路線分享
- 與 **第 10 項滑雪計畫** 及 **第 16 項登山路線規劃** 共用同一套路線資料(`activityType: "ski" | "hike"`)
- 權限:只有小隊長可建立並發布小隊路線(滑雪或登山皆可);隊員只能選用與導航
- 一個小隊可有多條路線,可指定「當前路線」
- 隊長修改已分享路線:通知隊員,導航中不強制切換,由使用者選擇「套用新版」
- 資料:本機 Room 為主,小隊路線同步至 Firestore

### 9. 多人 GPS 紀錄
- 兩種來源:① 各隊員各自錄製的高頻軌跡(第 4 項,1 秒一點);② 隊長手機代錄「已加入共同錄製」隊員的即時位置(5 秒一點,無訊號會缺資料)
- 控制:隊長開始/結束「共同錄製」,隊員收到邀請後選擇加入(需同意);未加入者的位置不會被代錄存檔
- 合併:結束後合併為一份小隊紀錄;以隊員自己的高頻軌跡為主,缺漏處用隊長代錄的低頻資料補
- 上傳與儲存:僅上傳已同意隊員的軌跡;連線恢復後補傳 1 秒高頻資料供合併。原始軌跡檔(GPX/壓縮檔)存 **Firebase Storage**(避開 Firestore 1 MB 單檔上限),Firestore 僅存紀錄 metadata 與檔案路徑
- 檢視:共同時間軸回放(依活動模式於 **Three.js 雪場地形** 或 **MapLibre 全日本地形** 上多個彩色點同步移動)+ 每人統計比較(距離/最高時速或配速/落差)
- 匯出與保存:匯出單人 GPX 或合併 GPX(多 track);保留期限可設定,可手動刪除
- 實作時決定:各人時鐘對齊(以 GPS 時間為準)、合併演算法、儲存成本、同意撤回後已上傳資料的處理

---

## 六、天氣預報(網頁版 + Android 版)

### 11. 雪場天氣預報（ECMWF 內嵌面板 + Windy 氣象圖 + snow-forecast.com 連結）
- **位置**：進入雪場 3D 地圖後，頁面底部顯示統一的天氣預報列（`WeatherForecastBar`），提供 **山頂（top）／中段（mid，預設）／山麓（bot）** 三段海拔切換器（自動從各雪場 pack 的 `manifest.json` 讀取 `origin (lat, lon)` 與對應海拔公尺，全 81 座雪場自動生效）。
- **11a. 內嵌 ECMWF 14 天即時預報面板（網頁版已實作）**：
  - **資料來源**：Open-Meteo API（`models=ecmwf_ifs025`，ECMWF IFS 全球數值模式，14 天 / 336 小時），依使用者所選 `top / mid / bot` 傳入 `elevation` 參數做氣溫高度遞減率校正，回傳 **氣溫（°C）、風速（m/s）、陣風（m/s）、風向（°）、降雪量（cm）**。
  - **收合摘要列**：即時顯示當前氣溫、風速、陣風、未來 24 小時降雪與 14 日總雪量，不遮擋 3D 地形操作。
  - **展開 14 天詳情抽屜**：橫向 14 天每日預報卡（降雪柱狀條、高低溫、最大陣風），點擊任一天顯示該日 **逐 3 小時明細表**（時間 JST、氣溫、降雪量、風速、陣風與旋轉風向箭頭），並提供手動重整與資料更新時間標示。
  - **離線與快取**：本機快取（網頁版 `localStorage`、Android 端 Room/SharedPreferences）TTL 2 小時；斷網時優雅降級顯示上次快取並標註「快取」，無快取則不影響離線 3D 地圖。
- **11b. Windy 氣象圖定位連結（網頁版已實作）**：
  - 依各雪場 `manifest.json` 的精確經緯度產生連結：`https://www.windy.com/{lat}/{lon}?snowAccu,{lat},{lon},12`。
  - 點擊後以外部瀏覽器（Android 用 Chrome Custom Tab）開啟，直接定位於該雪場中心（zoom 12）並切換至**新降雪累積（`snowAccu`）圖層**與該點預報欄。
- **11c. snow-forecast.com 外部預報連結**：
  - 開啟方式:外部瀏覽器(Android 用 Chrome Custom Tab);只做連結,不抓取其資料(避免違反條款)
  - 預設連結:`https://www.snow-forecast.com/resorts/{slug}/6day/mid`;與上方 `top / mid / bot` 海拔切換器連動;介面為日文時改用 `ja.snow-forecast.com`(依 App 語言切換網域)
  - 資料結構:每座雪場為 `slugs` 陣列(含顯示名稱),支援一座雪場多個天氣連結(例:苗場・神樂・田代、志賀高原)
  - slug 對照表（逐一驗證各雪場外部連結可用性）→ 存入 `src/data/resortMetadata.ts`

| 雪場 | slug | 狀態 |
|---|---|---|
| 二世谷 | `Niseko` | ✅(頁面標題 Niseko Grand Hirafu;另有 NisekoAnnpuriKokusai/NisekoHigashiyama/Niseko-Hanazono-Resort/Niseko-Moiwa 可選) |
| 富良野 | `Furano` | ✅ |
| 大雪山旭岳 | `Asahidake` | ✅ |
| 留壽都 | `RusutsuResort` | ✅ |
| 白馬八方尾根 | `Happo-One` | ✅ |
| 苗場・神樂・田代 | `Naeba` + `TashiroKaguraMitsumata` | ✅ 合併條目提供兩個天氣連結(苗場、神樂田代),按鈕以下拉/兩顆按鈕呈現 |
| 野澤溫泉 | `Nozawa-Onsen` | ✅ |
| 白馬五龍・47 | `Hakuba47`(另有 `HakubaGoryu`) | ✅ 預設用 Hakuba47(同你範例) |
| 喜樂樂 | `KiroroSnowWorld` | ✅ |
| 星野 TOMAMU | `AlphaResortTomamu` | ✅ |
| 藏王溫泉 | `Yamagata-Zao-Onsen` | ✅ |
| 安比高原 | `Appi-Kogen` | ✅ |
| 札幌手稻 | `TeineOlympia`(另有 `TeineHighland`) | ✅ 預設 Olympia |
| 白馬栂池 | `TsugaikeKogen` | ✅ |
| 白馬岩岳 | `HakubaIwatake` | ✅ |
| 石打丸山・GALA 湯澤・湯澤高原 | `IshiuchiMaruyama` + `Gala-Yuzawa` + `YuzawaKogen-Nunoba` | ✅ 合併條目提供三個天氣連結（石打丸山、GALA 湯澤、湯澤高原） |
| 龍王 | `KitaShigaRyuo` | ✅(Kita Shiga Ryuo,請確認為龍王滑雪公園) |
| 志賀高原 燒額山・奧志賀・中央 | `Shiga-Kogen-Yakebitaiyama` + `ShigaKogen-Maruike` | ✅ 兩個連結(燒額山、丸池),使用者已確認 |
| 妙高高原（杉之原・池之平・赤倉） | `MyokoSuginohara` + `AkakuraChampion` + `Akakura-Shin-Akakura` | ✅ 合併條目提供三個天氣連結（杉之原、赤倉溫泉、赤倉觀光） |
| 斑尾高原 | `MadaraoKogen` | ✅ |
| 輕井澤王子 | `KaruizawaPrinceHotel` | ✅ |
| 札幌國際 | `SapporoKokusai` | ✅ |
| 志賀高原 橫手山・澀峠 | `Yokoteyama` | ✅ |
| 高鷲冰雪公園・Dynaland | `Dynaland` | ✅ |
| 豬苗代 | `Inawashiro`(另有 `InawashiroResort`) | ✅ |
| 上越國際 | `JoetsuKokusai` | ✅ |
| 岩原 | `Iwappara` | ✅ |
| 青森スプリング | `Ajigasawa` | ✅ 青森スプリング位於鰺ヶ沢町(原 Naqua Shirakami),此即對應頁面 |
| 神居滑雪場 | `KamuiSkiLinks` | ✅ |
| 聖誕禮物公園 | `Saint-Present-Park` | ✅(頁面名 Santa Present Park) |
| 白馬乘鞍溫泉 | `HakubaNorikura` | ✅ |
| 白馬 Cortina | `HakubaCortinaKokusai` | ✅ |
| 白馬鹿島槍 | `SunAlpinaKashimayari` | ✅ |
| 爺岳 | `Jigatake` | ✅ |
| 六日町八海山 | `MuikamachiHakkaisan` | ✅ |
| 夏油高原 | `GetouKogen` | ✅ |
| 雫石 | `Shizukuishi` | ✅ |
| 八甲田 | `Hakkoda` | ✅ |
| 小樽天狗山 | `OtaruTenguyama` | ✅ |
| 神立高原 | `PineRidgeResortsKandatsu` | ✅ |
| NASPA 滑雪花園 | `NASPASkiGarden` | ✅ |
| 中里スノーウッド | `YuzawaNakazato` | ✅ |
| 湯沢パーク | `YuzawaPark` | ✅ |
| 舞子スノーリゾート | `MaikoKorakuen` | ✅ |
| Mount Racey 滑雪場 | `YuubariMtRaceyResort` | ✅ |
| Lotte Arai Resort | `ARAIMountainandSpa` | ✅ |
| 星野 Nekoma Mountain | `AltsBandai` + `UrabandaiNekoma` | ✅ |
| 湯沢中里滑雪渡假村 | `YuzawaNakazato` | ✅ |
| 白馬 Sanosaka | `SunAlpinaHakubaSanosaka` | ✅ |
| 川場滑雪場 | `Kawaba` | ✅ |
| 丸沼高原滑雪場 | `MarunumaKogen` | ✅ |
| Hunter Mountain 塩原 | `HunterMountainShiobara` | ✅ |
| 田澤湖滑雪場 | `Tazawako` | ✅ |
| 明寶滑雪場 | `Meihou` | ✅ |
| ハチ北・ハチ高原 | `HachiKitaKogen` + `HachiKogen` | ✅ |
| 十勝 Sahoro | `SahoroResort` | ✅ |
| 月山滑雪場 | `Gassan-Glacier` | ✅ |
| グランスノー奥伊吹 | `Okuibuki` | ✅ |
| 尾瀬岩鞍滑雪場 | `OzeIwakuraSkiResort` | ✅ |
| 菅平高原滑雪場 | `Sugadaira` | ✅ |
| 谷川岳天神平 (Mt.T) | `TanigawadakeTenjindaira` | ✅ |
| シャルマン火打 | `CharmantHiuchi` | ✅ |
| 大雪山黑岳滑雪場 | `DaisetsuzanKurodake` | ✅ |
| 三段山 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 羊蹄山 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 二世谷・五色溫泉周邊 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 尻別岳 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 日勝峠 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 利尻山 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 岩木山 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 八幡平 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 秋田駒ヶ岳 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 鳥海山 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 吾妻連峰・浄土平 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 至仏山 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 立山・室堂 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 白馬岳・白馬大雪渓 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 乘鞍岳 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 木曾駒ヶ岳・千疊敷冰斗 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 富士山 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
| 大山 | （無 snow-forecast 專頁） | ⚪ 純 BC 野雪區，自動提供 ECMWF 14 天預報與 Windy 降雪圖 |
- slug 缺失/失效時的後備:實作時決定(隱藏按鈕或導到搜尋頁)

---

## 七、隱私、資料控制與分發（個人自用版）

### 12. 權限提示與個人資料控制（自用精簡版）
- 因定位為**個人與親友私下自用 APK（不上架公開商店）**，**不做／延後**公開三語隱私權政策網站與台/日個資法、GDPR 法規同意流程（若未來改為公開上架，再併入第 13 項補齊）
- 保留基本良好實踐：
  - Android 請求定位權限前顯示簡潔用途提示
  - 使用者可隨時查看、匯出（GPX）與刪除本機及自己上傳至 Firebase 的資料
  - 隊伍解散或結束位置共享時，立即清除 Realtime Database 上的即時位置資料

### 13. Google Play 政策（**不做／無限期延後**：個人與親友私下側載 APK）
- 若未來改變主意要公開上架 Google Play，再補做：個人開發者帳號封閉測試、公開隱私權政策網站、Data safety 表單、Prominent Disclosure、Play Asset Delivery 拆分、以及商業授權之天氣/路由 API 評估

### 14. 資料儲存與分發架構
- MVP:僅存本機(Room / GPX),可匯出分享
- 小隊模式:Firebase(見「全域決策」)、HTTPS、安全規則限制本人/隊員
- 取樣與上傳:本機錄製 1 秒一點;小隊即時位置 5 秒覆寫最新值(Realtime DB,不留歷史);共同錄製的 1 秒高頻軌跡由本機緩衝,結束/恢復連線後批次上傳至 Firebase Storage
- APK 分發與 App 內更新：
  - 透過公開發佈倉庫 GitHub Releases（`cheanlee0321/3d_ski_resort_map_android-releases`）搭配 Vercel `/download` 網頁與 QR Code 分發簽章瘦身版 APK（固定 `latest` 直連 `releases/latest/download/app-release.apk`），離線雪場圖資則按需由 `maps-v*` release 下載（亦保留 Firebase App Distribution 或本機編譯側載彈性）。
  - **版本偵測與 App 內安裝（方案 B）**：每次發佈 APK 一併上傳 `app_version.json`（含 `schemaVersion`、`tag`、`versionCode`、`versionName`、`apkUrl`、`sizeBytes`、`sha256`、`releaseNotes`），避免 GitHub REST API 60 次/小時/IP 限流。
  - **檢查與互動流程**：App 啟動時於背景靜默檢查（每 **24 小時**冷卻一次、短逾時離線不彈錯），使用者亦可於「設定」查看目前版本號並手動觸發「檢查更新」；偵測到較高 `versionCode` 且未被略過時，彈出更新對話框提供「立即更新 / 稍後再說 / 略過此版本」。
  - **安全下載與安裝**：確認更新後會驗證 `apkUrl` 來源白名單（僅限上述 Releases 倉庫前綴）、於 App 內串流下載至 `cacheDir/updates/` 並顯示進度條、進行 **SHA-256 完整性校驗**，通過後透過 `FileProvider` 與 `REQUEST_INSTALL_PACKAGES` 直接喚起系統安裝器（首次更新引導開啟「允許安裝未知應用程式」權限，返回後自動續開安裝畫面），並於升級後自動清理舊版快取 APK。
- 匿名統計:本階段不做
- 實作時決定:Firebase 免費額度與費用評估

---

## 八、雙引擎混合架構與登山路線規劃（網頁版 + Android 版，參考 Tabide `/plan/`）

### 15. 雙引擎混合架構與 UX 分流規範（Three.js 離線雪場 3D + MapLibre 全日本地圖）
- **雙引擎職責分工**：
  - **引擎 A — Three.js 離線 Pack 視圖（單雪場精細 3D 模式）**：
    - Android 端透過 WebView + `WebViewAssetLoader` 載入 `assets/packs/<resort-id>/`。
    - 負責 **81 座**雪場／BC 野雪區的 5 m GSI DEM5A 精細 3D 地形、建築、真實遙測森林、雪道/纜車互動、第 10 項雪場內自由繪製、3D 軌跡回放與 **100% 零網路離線使用**。
    - **全部 81 座 Pack 統一規格**：
      - 全面納入 OSM **道路（`road`，含 4K 子像素抗鋸齒除雪路面烘焙與藍線）** 與 **登山步道（`skitour`，橘色虛線）**：道路烘焙改於 `4096×4096` `near.webp` 空間以 `bake_aa_roads_4k`（16× 子像素 `cv2.LINE_AA, shift=4` 搭配 Gaussian 羽化柔邊 `sigma=0.75–0.8`，並以 `INTER_AREA` 降採樣至 `overview.webp`）取代原 2K `distanceTransform`，徹底消除斜向與髮夾彎道路的格子鋸齒／串珠狀紋理。
      - **近景真實植生管線（方案 C，`scripts/real_vegetation.py`）**：串流免費公開之 **Meta / WRI 1m Global Canopy Height COG**（精準還原樹冠覆蓋率與真實樹高，自然留空雪碗、雪道與雪崩槽）、**AWS Earth Search Sentinel-2 L2A 10m 夏／冬雙季多光譜影像**（以冬季 NDVI／NDSI 實體區分常綠針葉林 vs 冬季落葉白樺／闊葉林）與 **GSI `seamlessphoto` 空照圖**，生成 `grove.bin` 與 `winter-patches.bin`（北海道預設林線校正為 `1350m`）。
      - **遠景航照烘焙（`far.webp`）與無格紋 GLSL Shader**：以 64 km × 64 km **GSI `seamlessphoto` z=12** 空照圖磚與 `dem_png` z=12 烘焙遠山真實林相與雪原對比，搭配 `cleanEngine.ts` 無 `sin()` 3-octave 旋轉 $C^2$ 連續 fBm Shader（`farHash` + `farNoise` + `fwidth` 帶通距離衰減 `smoothstep(.4, 2.2, fw) * (1. - smoothstep(10., 37., fw))`）與近景邊界羽化無縫銜接，徹底消除原 `floor(land * .33)` 造成之視野外格子／華夫餅狀雜訊。
      - **單包體積上限與批次建置保護**：嚴格控制每座 Pack **≤ 10 MiB**（超標時自動縮小 `nearRadius` 範圍、依距離裁切外圍城鎮建築並最佳化 WebP 壓縮品質；81 座總體積 **`573.35 MiB`**，範圍 `5.65–9.10 MiB`）；`build_resort_pack.py` 與 `rebuild_all_packs.py` 支援 `--skip-thumbs` 保護首頁正面 3D 縮圖不被 2D 裁切覆寫，並全面以 `_safe_write_bytes`／`_safe_write_text` 重試退避機制防護 Windows OneDrive 寫入鎖檔。
      - **首頁正面 3D 縮圖**：透過 `?thumbCapture=1` 全版無 HUD 模式與 headless Chrome CDP（`scripts/capture_resort_thumbs.mjs`）統一重截 `1280×694` WebP 正面 3D 視角縮圖。
    - **3D 地圖獨立圖層開關**：圖層選單將「登山步道（`trails`）」與「道路（`roads`）」自「雪道（`pistes`）」獨立拆出，且「登山步道（`trails`）」、「道路（`roads`）」與「住宿（`lodging`）」三者**預設皆為關閉（不顯示）**；關閉時同步隱藏 3D 線條與名稱標籤並停用點擊選取，避免干擾雪道閱讀與誤點。
  - **引擎 B — MapLibre GL JS 全日本視圖（全域探索與登山規劃模式，雙平台共用）**：
    - 網頁版使用 `MapLibre GL JS`（lazy-loaded chunk）；**Android 端同樣透過 WebView（`WebViewAssetLoader` + JS Bridge）直接重用網頁版 MapLibre GL JS 全日本地圖與登山規劃器**，寫一次雙平台 100% 共用 UI，免除雙端重複開發。
    - 負責全日本無縫 3D 地形漫遊、81 座雪場全域標記、第 16 項登山路線規劃、沿途天氣檢視，以及登山/跨區軌跡回放、導航與小隊位置顯示。
- **純自用零月費（\$0）圖資與路由技術選型**：
  - **底圖與高程 DEM**：優先串接日本國土地理院（GSI）公開瓦片 + AWS Terrarium DEM；即時等高線由前端透過 MapLibre 自訂協議 `contour://` 直接複用既有 Terrarium DEM 快取繪製（零額外圖磚伺服器成本）；若需自編全日本向量底圖（OSM 步道／雪道 + GSI 等高線），以 Planetiler 編譯為單一 `.pmtiles` 放 **Cloudflare R2 免費額度**（10 GB 儲存、零出口流量費，透過 `pmtiles://` HTTP Range Request 讀取，免維運 Tile Server）。
  - **步道路由（出發前連線規劃、上山離線導航）**：免租 VPS、免內嵌大型本機路由引擎——於出發前有網路時呼叫 **OpenRouteService（`foot-hiking`，免費每日 2,000 次、含高程）** 或 **BRouter Web API** 完成沿步道規劃，儲存為本機 Room / GPX 1.1 後，上山無網路即可離線檢視軌跡與執行第 8 項導航。
  - **天氣預報**：採 **Open-Meteo ECMWF IFS**（`models=ecmwf_ifs025`，免費非商業額度，支援海拔高度校正；已實作於網頁版 `WeatherForecastBar.tsx`，並共用作為第 16 項沿途天氣資料源）。
- **統一資料契約（Single Source of Truth）**：
  - 滑雪計畫（第 10 項）、登山路線（第 16 項）與 GPS 軌跡（第 4 項）於 Android Room DB 與網頁端共用同一套資料模型（內部 JSON + 標準 **GPX 1.1**，以 `activityType: "ski" | "hike"` 區分）。
  - GPS 定位、前景錄製、第 8 項導航 HUD 與小隊同步均由原生 Kotlin 層統一提供，兩套地圖引擎僅作為渲染視圖訂閱同一份狀態。
- **避免使用者混亂的 UX 規範**：
  1. **依使用情境切分 4 個底部導覽分頁**（非依引擎命名）：`雪場 3D`（都道府縣清單 → Three.js 離線 3D）、`探索／規劃`（MapLibre 全日本地圖與登山規劃）、`紀錄`（滑雪 + 登山路線與軌跡統一管理）、`小隊`（位置共享與路線同步）。
  2. **嚴禁縮放時自動無預警切換引擎**：在 MapLibre 全日本地圖標出 81 座雪場圖釘，點擊後彈出摘要卡（雪場名 + ECMWF 降雪摘要 + 明確按鈕 **`進入 3D 離線雪場 ▸`**），點擊才以全螢幕進入 Three.js 視圖，左上角固定提供 **`← 返回全日本地圖`**。
  3. **統一手勢與 HUD 視覺語言**：兩邊對齊手勢（單指平移、雙指縮放與旋轉、雙指上下滑調整 Pitch），右上角固定同一組控制鍵（指北針、2D/3D、等高線切換、定位、圖層），導航模式共用同一套頂部導引條。
  4. **明確標示離線狀態膠囊**：Three.js 雪場頁顯示 `離線 3D 就緒`；MapLibre 全日本頁顯示 `線上圖資`（若已下載該路線區域瓦片則顯示 `路線已離線快取`）。

### 15a. 網頁／手機瀏覽器 3D 地圖 GPS 即時定位（Google Maps 風格按鈕）
- **適用範圍**：同時支援 **Three.js 單雪場 3D 視圖** 與 **MapLibre GL JS 全日本 3D 地圖**（手機與桌面瀏覽器皆可使用，並與 Android WebView `SkiResortBridge.setUserLocation()` 共用同一藍點圖層）。
- **控制按鈕與狀態**：右側浮動控制列加入圓形 **Google Maps 風格 `my_location` 定位圖示按鈕**（準星 + 中心圓點），狀態包含：
  - **待機（Idle）**：白底深色圖示。
  - **定位中（Locating）**：藍色脈動動畫（`navigator.geolocation.watchPosition({ enableHighAccuracy: true })`）。
  - **即時追蹤中（Active）**：Google 藍（`#1a73e8`）圖示 + 地形／地圖上之脈動藍點（含白色外框與半透明光暈）；再點一次立即重新置中至使用者位置，並提供一鍵「停止 GPS」膠囊以節省手機電量。
- **Three.js 雪場 3D 視圖定位行為**：將 GPS `(lat, lon)` 投影至雪場切平面座標 `(x, surface(x, z) + 2.5, z)`；若位於雪場範圍內即平滑飛移鏡頭至使用者位置並顯示海拔與誤差提示；若位於雪場範圍外則以 Haversine 顯示距離提示（不飛入空白區域）並自動結束追蹤。
- **錯誤處理**：於非 HTTPS 連線（`!window.isSecureContext`）、權限拒絕、GPS 無訊號／逾時與不支援環境，皆以三語系（`zh-TW` / `ja` / `en`）顯示明確提示。

### 15b. 離線 3D 地形、方案 C 真實植生與高畫質烘焙管線
> 以全免費、零 API Key 的公開衛星遙測與國土地理院（GSI）圖資，取代早期規則式／隨機林相與低解析道路烘焙，使離線 3D 雪場地形在近景林木分布、遠山林相紋理與道路邊緣達到航照級還原，同時維持全 81 座單包 **≤ 10 MiB**。

#### 1. 方案 C 真實植生管線（`scripts/real_vegetation.py`，`--real-veg`）
- **三源遙測融合（零月費、零 API Key）**：
  1. **Meta / WRI 1m Global Canopy Height COG**（AWS Open Data S3 `/vsicurl/dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/<quadkey_z9>.tif`）：以 `rasterio` HTTP Range 串流雪場範圍並聚合成 `1024×1024` 格網之 `chm_p90`（90 百分位樹高）、`chm_mean` 與 `canopy_frac`（樹高 ≥ 2.0 m 之子像素占比），自然留空雪碗、雪道、雪崩槽與矮竹稜線（無需依賴不完整之 OSM `natural=wood`）。快取於 `reference/canopy_cache/<id>_chm_<nearR>_1024.npz`。
  2. **Sentinel-2 L2A 10m 夏／冬雙季多光譜 COG**（AWS Earth Search STAC `earth-search.aws.element84.com/v1/search`）：取夏季（7–9 月）與冬季積雪期（1–3 月）中位數合成 `ndvi_summer`、`ndvi_winter`、`ndsi_winter`。針對北海道冬季積雪常被 `SCL` 誤判為雲層的問題，實作 **NDSI 積雪救援機制**（`true_cloud = (~valid_px) | (cloud & (ndsi < 0.32))`，且放寬 MGRS 跨圖幅拼接之有效覆蓋率門檻至 `vfrac >= 0.40`）。快取於 `reference/sentinel2_cache/<id>_s2_<nearR>_1024.npz`。
  3. **GSI `seamlessphoto` 正射空照圖 + DEM5A 高程／坡度**：以空照暗綠冷色調線索 `photo_conifer_cue` 輔助補強常綠針葉與落葉林區分；北海道區域預設林線校正為 `1350 m`（本州維持區域預設）。
- **植生放置、樹高與樹種物理分類**：
  - **放置條件**：`canopy_frac >= 0.08`、`chm_p90 >= 2.2 m`、避開硬清除遮罩（建築／道路）與雪道中心 `10 m` 安全帶，並於陡崖（`> 48°`）柔化衰減。
  - **真實樹高**：`round(chm_p90 * 0.85 + U(-1, 1))` 裁切至 `3..21 m`（修正 Meta CHM 於陡坡約 `1.15×` 偏高特性）。
  - **樹種評分**：以 `conifer_score = 0.55 * s2_conifer_ndvi + 0.20 * s2_conifer_ndsi + 0.25 * photo_conifer_cue` 經 `sigma = 1.2`（~10 m）高斯平滑形成連貫林班；`conifer_score >= 0.46` 判為常綠針葉林，其餘依亞高山高程分位（`elev_p60..elev_p85`）與稀疏稜線度（`birch_score >= 0.48`）判為岳樺／白樺（`birch`）或闊葉林（`broadleaf`）。
- **二進位輸出格式（與 Clean 3D 引擎位元佈局完全相容）**：
  - `grove.bin`（`1024×1024 uint8`）：`bits 0..4` 為樹高（`0..31 m`，`0` 表示無樹）；`bits 6..7`（`>> 6`）為樹種編碼：`3`（`0xC0`）常綠針葉、`2`（`0x80`）白樺／岳樺、`1`（`0x40`）次要闊葉、`0`（`0x00`）主要闊葉。
  - `winter-patches.bin`（`uint32[]`）：`(intensity_u8 << 24) | (kind_u4 << 20) | cell_idx_20bit`，以物理林班取代舊版隨機補丁（`kind=1` 密白樺、`kind=2` 疏白樺／稜線、`kind=4` 高海拔風衝裸枝）。
  - `vegetation.json`：記錄 `source: "meta-chm-1m+sentinel2-ndvi+gsi-photo"` 與樹數、覆蓋率、三類樹種比例、中位樹高統計。

#### 2. 遠景航照烘焙（`far.webp`）與無格紋 GLSL Shader（`src/scene/cleanEngine.ts`）
- **遠景烘焙**：於 `scripts/build_resort_pack.py` 同步抓取 64 km × 64 km **GSI `seamlessphoto` z=12** 空照圖磚，連同 `dem_png` z=12 傳入 `compute_baked_winter_texture`，將遠山真實林地深藍灰 vs 裸地／雪坡亮白斑紋直接烤入 `2048×2048` `far.webp`，與近景林地同源色階並搭配近景外緣羽化無縫融合。
- **遠景去格紋 Shader**：取代早期離散網格 `floor(land * .33)` 與 `sin()` 雜湊（近看時易於視野外浮現規則方格／華夫餅紋路），於 `et.far.material.onBeforeCompile` 改用**無 `sin()` 3-octave 旋轉 $C^2$ 連續價值雜訊 fBm**（`farHash` + `farNoise`，五次 Hermite 內插 `u*u*u*(u*(u*6.-15.)+10.)`，逐層旋轉 `mat2(0.8, -0.6, 0.6, 0.8)` 打破軸向對齊），並以 `fwidth(land)` 帶通衰減 `smoothstep(.4, 2.2, fw) * (1. - smoothstep(10., 37., fw))` 控制僅於中遠距離呈現自然微粒質感，近看與極遠皆無格紋或摩爾紋。

#### 3. 4K 子像素抗鋸齒道路烘焙（`bake_aa_roads_4k`）
- **問題根因**：早期於 2K（`2048×2048`，~4 m/px）以二元 `distanceTransform` 烘焙寬度 `3.8 m` 道路，斜向與髮夾彎路段因像素中心跨越臨界值而產生嚴重鋸齒與串珠（beaded）格子紋理。
- **4K 抗鋸齒管線**：於 `scripts/build_resort_pack.py` 停用 2K 道路烘焙，改於 `4096×4096` `near_rgb_4k` 空間呼叫 `bake_aa_roads_4k`（`_rasterize_aa_road_mask` 以 `cv2.polylines(..., lineType=cv2.LINE_AA, shift=4)` 進行 16× 子像素光柵化，再以 `Gaussian sigma=0.75–0.8` 羽化路肩與柏油核心），最後以 `cv2.INTER_AREA` 降採樣生成 `overview.webp` 同步保有平滑道路。

#### 4. 批次重建保護與稽核規格（`scripts/rebuild_all_packs.py`）
- **縮圖保護（`--skip-thumbs`）**：批次重烤地形／貼圖時可跳過 2D 裁切縮圖覆寫，完整保留透過 `?thumbCapture=1` + headless Chrome CDP（`scripts/capture_resort_thumbs.mjs`）產出之 **81 張** `1280×694` 正面 3D 縮圖（`90.7–262.3 KiB`）。
- **Windows OneDrive 寫入防護**：所有 `.bin`、`.webp` 與 `.json` 輸出皆經 `_safe_write_bytes`／`_safe_write_text`（6 次指數退避重試），防止同步工具鎖檔引發 `[Errno 22]`。
- **全 81 座最終稽核指標**：81/81 全部通過 `meta-chm-1m+sentinel2-ndvi+gsi-photo` 驗證、總體積 **`573.35 MiB`**（`5.65 MiB` `mt-fuji` ～ `9.10 MiB` `otaru-tenguyama`）、**0 座超過 10 MiB**。

### 16. 登山／戶外路線規劃（沿步道與多日行程）
> 對標 `https://tabide.com/zh-TW/plan/`，補足既有第 10 項（雪場內自由繪製）以外的**全日本登山步道自動規劃、多日行程排程、海拔剖面與沿途天氣**能力。

- **地圖與路網基礎**：
  - 建構於第 15 項之 **MapLibre 全日本視圖**（向量瓦片 + Terrain-RGB / Terrarium DEM）；進入「探索・登山規劃」時**預設為 2D 平面視角**（`is3d = false`、`pitch = 0`），點擊右上角 `2D`/`3D` 控制鍵可即時切換 3D 地形。
  - **即時等高線圖層（Contour Lines Overlay）**：
    - 零額外依賴前端圖磚渲染（`src/planner/contourTiles.ts`）：透過 MapLibre `addProtocol('contour', ...)` 註冊 `contour://{z}/{x}/{y}?theme=light|dark`，直接複用瀏覽器已快取之 AWS Terrarium DEM 圖磚，以 Marching Squares（含鞍點消歧義與邊緣線性插值）輸出 `512×512` 無接縫等高線疊層，同步貼合 2D／3D 地形起伏。
    - 縮放自適應間距（副曲線／主曲線）：`z≤7`（`500m / 1000m`）、`z=8`（`200m / 1000m`）、`z=9`（`100m / 500m`）、`z=10`（`50m / 250m`）、`z=11–12`（`20m / 100m`）、`z≥13`（`10m / 50m`）；`z≥10` 時於主曲線繪製轉正角度（`[-π/2, π/2]`）且避讓間距之高程標註（每張圖磚最多 4 筆、邊界留白 `44px`、彼此最小間距 `120px`）。
    - 自動底圖配色適配：淺色底圖（OSM／GSI 標準／GSI 淡色）使用棕色等高線配白色光暈（`light`）；國土地理院航照底圖（`gsi-photo`）自動切換為亮黃色等高線配深色光暈（`dark`）。
    - 控制與狀態：預設關閉（零初始載入負擔），透過右上角獨立等高線切換按鈕開關，並與圖層面板「疊加圖層 → 等高線」勾選框雙向同步；切換底圖時保留顯示狀態，並完整支援繁中／日文／英文三語系。
- **規劃模式（出發前連線規劃，支援單一路線內混用；儲存後可上山離線看軌跡與導航）**：
  - **沿步道模式（Snap-to-Trail）**：串接免費公開步道路由 API（**OpenRouteService `foot-hiking`** 或 **BRouter Web API**，免維護伺服器、不做熱門度權重），回傳步道幾何、高程、距離與基礎步行時間。
  - **直線模式（Off-trail）**：關閉沿步道時，於相鄰途經點間依 `max(50 m, 總距 / 2000)` 細分並取樣 DEM 高程，並可與沿步道路段無縫拼接。
- **途經點管理與快速操作**：
  - 加入途經點方式：點擊地圖任意座標、點擊地圖 POI（山頂／登山口／山屋／指標）彈窗「加入路線」、或「使用我的位置」設為起點。
  - 編輯控制：單點刪除、撤銷（Undo）、全部清除、以及快速動作 **「沿原路返回（Out-and-back）」** 與 **「連回起點（Loop）」**。
  - 地圖呈現：路線線段含外框描邊（casing）與固定間距之方向箭頭圖示。
- **多日行程與時間排程**：
  - 可編輯路線標題；任意中間途經點可標記為 **「過夜（⛺）」**，自動切分為 `第 1 天`、`第 2 天`… 多日行程卡片。
  - 每日可設定 **出發日期與時間**，並依路線座標與日期以天文公式自動計算顯示 **日出（☀）／日落（☾）時間**。
  - 各路段可設定 **休息時間（小時／分鐘）**，即時順延後續所有途經點預估抵達時間與沿途天氣時間戳。
- **距離、爬升與配速演算法**：
  - **3D 地形實際距離**：逐段以 `sqrt(horizontalDistance^2 + deltaElevation^2)` 計算。
  - **累計爬升／累計下降**：套用 **3 公尺遲滯濾波（hysteresis threshold）** 過濾 DEM 高頻雜訊，同步顯示最高點與最低點海拔。
  - **配速（Pace）調整**：預設在基礎步道時間上乘以標準健行係數（如 `1.3x`），並提供 **`50%`～`200%`**（每 `10%` 一階，如 70% 慢速／100% 標準／130% 快速）下拉選單即時縮放耗時；直線路段套用坡度修正速度模型（基準 `4 km/h` + 上坡與陡下坡係數）。
- **海拔剖面圖（Elevation Profile）**：
  - 互動式 SVG 海拔曲線圖（橫軸為累計距離、縱軸為海拔），支援滑鼠／觸控檢視各點海拔與對應地圖位置。
- **沿途天氣預報（Route Weather）**：
  - 依行程排程推算每小時（含過夜點）之 `(lat, lon, elevation, timestamp)`，查詢 **Open-Meteo ECMWF API（`models=ecmwf_ifs025`）**，列表呈現逐時距離、氣溫、降水、降雪、積雪深度、風速、陣風與風向。
- **搜尋、匯出與外部導航**：
  - 地點搜尋：支援關鍵字搜尋山頂、登山口、地標並快速定位或加入途經點。
  - **GPX 1.1 匯出與本機儲存**：前端產生標準 GPX 檔下載（含 `<metadata>`、`<wpt>` 途經點、按天切分之 `<trk><trkseg>` 與含 `<ele>` / `<time>` 之 `<trkpt>`），Android 端可直接存入本機 Room 供山上無網路離線檢視、第 8 項導航及第 7 項小隊分享使用。
  - 起點導航捷徑：提供一鍵開啟 Google Maps 導航至起點（登山口）座標。
- **實作時決定**：OpenRouteService 與 BRouter Web API 主備切換策略、日本山岳 POI 搜尋資料源（OSM Nominatim / 自建靜態山名索引 JSON）、Android WebView 瓦片本機快取配額。

---

## 九、可攜式穿戴裝置與 Garmin 連動（網頁版 + Android 版）

### 17. Garmin 與戶外穿戴裝置相容匯出、一鍵分享與實走軌跡 3D 回放
> 提升 Garmin（以及 Suunto / COROS / Wear OS 等）可攜式 GPS 裝置使用者在「規劃 → 匯出手錶 → 現場導航 → 賽後檢視」流程的順暢度與相容性。本項涵蓋 **17a（匯出格式強化）** 與 **17b（Android 一鍵拋轉＋實走紀錄 3D 回放與計畫對比）**；雲端 OAuth 直推（Garmin Connect Courses API）與 Connect IQ 小工具列為後續選配，暫不納入本階段。

#### 17a. 穿戴裝置相容匯出強化（網頁版 + Android 版）
- **多日路線「單日拆檔匯出」**（`src/planner/gpx.ts`）：
  - 既有匯出維持「單一合併檔（多 `<trkseg>`）」模式；新增**「按天拆檔匯出」**選項（依 `DaySchedule` 產出 `<title>_Day1.gpx`、`<title>_Day2.gpx`…，或打包為單一檔案下載），避免 Garmin Connect / Explore 匯入 Course 時將多日行程合併成單一超長路線或混淆各日抵達時間。
- **Garmin `Up Ahead`（前方航點）標準語義對應**：
  - 擴充 GPX `<wpt>` 的 `<sym>` 與 `<type>` 輸出規則，使途經點與 Overpass 山岳 POI 匯入手錶後能正確對應圖示與分類：
    - 過夜點 / 山屋 / 避難小屋：`Campground` / `Lodge` / `Shelter`
    - 起點 / 終點：`Flag, Green` / `Flag, Red`
    - 山頂 / 三角點：`Summit`
    - 水源：`Drinking Water` / `Water`
    - 危險 / 警示：`Danger` / `Hazard`
    - 補給 / 餐飲：`Food` / `Restaurant`
    - 醫療 / 救護：`First Aid`
    - 一般航點：`Waypoint`
- **GPX `<bounds>` 與軌跡簡化（Douglas-Peucker）**：
  - 於 `<metadata>` 自動輸出 `<bounds minlat minlon maxlat maxlon/>`，協助裝置快速框定視野與圖資範圍。
  - 提供匯出精度選項：**完整精度**（原點數）vs. **手錶相容精簡**（套用 Douglas-Peucker 簡化，建議上限 `500–1000` 點，同時保留所有途經點、轉折點與起終點），避免舊款穿戴裝置或 Garmin Explore 載入長路線時卡頓或截斷。
- **3D 滑雪場路線同步支援 GPX 匯出**：
  - `SkiResortPlannerOverlay.tsx`（第 10 項規劃路徑）與雪道／纜車自動路由轉入的航點序列，共用強化後的 GPX 1.1 匯出管線；`<desc>` 寫入雪道難度／雪道名稱與纜車規格，纜車起訖點自動標註對應 `<wpt>` 與 `<sym>`，讓滑雪者可直接匯出至手錶使用。
- **匯出 `.FIT` Course（選配進階）**：
  - 預留介面支援純前端二進位 **`.FIT` Course** 編碼（含 `course_point` 轉彎／航點提示與經 3 m 遲滯濾波之 `total_ascent` / `total_descent`），提升 Garmin ClimbPro 與 Turn-by-Turn 導航相容度。

#### 17b. Android 一鍵拋轉與實走紀錄 3D 疊加回放
- **Android 系統層一鍵分享至 Garmin Connect / Explore**：
  - 透過 `FileProvider` 與 `Intent.ACTION_SEND` / `Intent.ACTION_VIEW`（MIME `application/gpx+xml` 或 `.fit`），於 WebView 匯出或原生路線詳情頁提供 **「傳送到手錶 App」** 捷徑，直接喚起系統分享選單拋轉至 Garmin Connect / Garmin Explore，免除手動存檔再開啟檔案總管的步驟。
- **實走紀錄匯入與 3D Fly-through 回放**：
  - 擴充 `parseGpxToRoute`（網頁端）與原生匯入管線（Android 端），支援解析 Garmin 匯出之 `.GPX`（及選配 `.FIT` 含心率、速度、氣壓海拔），保留原始時間戳、速度與高程資訊。
  - 透過既有 **3D 飛行預覽（Fly-through）** 引擎回放真實軌跡（`ski` 且於雪場 pack 內走 Three.js；`hike` 或雪場外走 MapLibre），支援依**速度或坡度對軌跡分段著色**。
- **計畫 vs. 實際對比與配速校準**：
  - 將「規劃路線（預估時間與 DEM 海拔）」與「實走紀錄（實際時間與 GPS／氣壓海拔）」疊加顯示於同一張互動式海拔剖面圖（網頁版 `ElevationProfile.tsx` / Android `Canvas`）。
  - 計算並顯示累積時間差、總爬升／下降差異，並於登山模式反推實測均速與標準時間比值，**自動建議下次規劃的 `pacePct` 配速百分比**（使用者確認後才套用）。
- **實作時決定**：多日拆檔於瀏覽器端是否採循序下載或輕量 ZIP 封裝、Douglas-Peucker 預設容差（公尺）、`.FIT` 編碼／解碼函式庫選型與體積評估、軌跡著色級距閾值。

---

## 十、全球衛星底圖與 3D Replay 軌跡回顧影片（網頁版 + Android 版）

### 18. MapTiler Satellite 全球統一衛星底圖與 3D Replay 飛行回顧
> 目標為打造全球通用 3D 滑雪／登山回顧體驗（3D Replay）：底圖採用 **MapTiler Satellite**（全球無雲調色、遠近色調一致），搭配既有 AWS Terrarium DEM 與 MapLibre GL JS v6 `sky`／`fog` 大氣霧效；親友私下非商用完全落於免費額度內（`\$0`），並內建自動降級與快取機制避免額度耗盡。

#### 18a. MapTiler Satellite 全球衛星底圖整合（統一色調、512px 省額度與自動降級）
- **圖磚來源與 512px 省額度設定**：
  - 使用 MapTiler Satellite v2 端點：`https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${key}`。
  - 強制設定 **`tileSize: 512`**（`maxzoom: 22`），單一視窗圖磚請求數降為 `256px` 的 **1/4**；Free Tier 每月 `100,000` 次請求可支撐約 `700–1,500+` 次完整地圖瀏覽／回顧播放，並依賴瀏覽器 HTTP Cache 與 Android WebView Cache 重複利用已載入圖磚，避免回放重播重複耗費額度。
  - 必要版權標示（attribution）：`© MapTiler © OpenStreetMap contributors`。**MapTiler Free Plan 強制要求保留 MapTiler Logo**（不可隱藏或遮蔽；只有付費商業方案才允許移除）。
- **API Key 管理與分發策略（定案）**：
  - 內建共用 `VITE_MAPTILER_KEY`（置於不進版控的 `.env.local`）**僅供 Android App（Origin: `https://appassets.androidplatform.net`）與本機開發（`http://localhost:*`）使用**。
  - **公開網頁版預設使用 Esri World Imagery**，避免訪客消耗同一份免費額度；設定頁提供選填欄位讓使用者自行填入個人 MapTiler Key（存於 `localStorage`）。
  - 於 MapTiler Cloud 後台設定 **Allowed HTTP Origins** 白名單，限定授權上述 Origin，防止前端 Key 外流被盜刷。
- **自動降級機制（Graceful Fallback）**：
  - 超額時 MapTiler Free Plan 會暫停服務至下月（**不會產生超額帳單**）。若未設定 Key、處於離線無快取狀態，或 MapTiler 回傳 `401` / `403` / `429`，自動無縫切換底圖 source 至 **Esri World Imagery**（`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}`，`tileSize: 256`、`maxzoom: 19`），並顯示一次性非干擾 Toast 提示目前使用備援衛星圖資。
- **底圖切換與既有底圖共存**：
  - 擴充 `BaseMapId` 新增 `'maptiler-sat'`，於 `src/ui/locales.ts` 補齊三語系標籤：`全球衛星` / `衛星写真` / `Satellite`。
  - 與既有 `osm`、`gsi-std`、`gsi-pale` 及 `gsi-photo` 並存；`gsi-photo` 保留作為日本區高解析航照選項（維持 `minzoom: 14` + Esri `z0–13` fallback）。
  - `maptiler-sat` 與 `gsi-photo` 皆自動套用深色底圖用等高線主題（`contour://{z}/{x}/{y}?theme=dark`），維持黃色等高線與深色光暈之高可讀性。
- **渲染期統一色調與大氣霧效**：
  - 套用 MapLibre GL v6 `sky`／`fog`（`sky-color: '#88b8e6'`、`horizon-color: '#d8e6f3'`、`fog-color: '#d6e3ef'`、`fog-ground-blend: 0.42`、`horizon-fog-blend: 0.85`、`sky-horizon-blend: 0.65`），柔化遠景地平線並將不同緯度區塊收斂至一致冷暖氛圍。
  - 在 `basemap-layer` 適度微調 `raster-contrast`／`raster-saturation` 並搭配 `raster-fade-duration: 200`，上方疊加統一光源方向之 AWS Terrarium DEM `hillshade-layer`，壓低細微衛星批次色差。

#### 18b. 3D Replay 飛行回顧引擎（Camera Flythrough + 動態軌跡 + 數據 HUD）
- **適用範圍與入口**：
  - 支援全球任意座標之 GPX／FIT 匯入軌跡與 Android 實錄行程（`ski` 與 `hike` 雙模式）。
  - 入口整合於「紀錄詳情頁（§4）」與「探索・登山規劃（§16）」，渲染層直接複用 MapLibre GL v6 與既有 `ExplorePlannerPage.tsx`／`bridgeState.replayTrack` 橋接介面。
- **軌跡前處理管線（`src/planner/reliveTrackProcessor.ts`）**：
  - 弧長等距重採樣（arc-length resampling）確保運鏡速度與軌跡繪製平順。
  - 座標平滑化（Kalman 濾波或滑動平均）抑制 GPS 鋸齒抖動。
  - **DEM 高度貼合**：查詢 AWS Terrarium DEM 將軌跡點修正至貼合 3D 地形表面（消除 GPS 漂移造成的浮空或穿模）。
  - **活動分段**：複用 §5 規則辨識滑雪 `run`（滑降）／`lift`（纜車上升）／`stop` 與登山 `move`／`rest`。
  - **自動亮點偵測（Highlights）**：自動標記最高海拔點（Peak）、最高速度點（Top Speed）、單趟最大垂直落差（Best Run）與照片錨點（Photo Stops）。
- **電影感 3D 運鏡引擎（`src/planner/reliveCamera.ts`）**：
  - **開場 Intro（2–3 秒）**：高空俯瞰整條軌跡 bounds，平滑俯衝飛入起點。
  - **跟拍 Follow**：透過 `setFreeCameraOptions` 或逐幀插值 `jumpTo` 維持相機位於目標後方偏移位置；對 `bearing`（航向角）套用指數移動平均（EMA）低通濾波，避免滑雪連續 S-turn 轉彎時鏡頭劇烈甩動引發頭暈；`pitch`（`55°–68°`）與 `zoom` 依速度與坡度動態調整。
  - **亮點慢動作（Highlight Slow-Mo）**：經過最高點、最高速點與照片點時自動放慢至 `0.35x` 並搭配微幅環繞（orbit）。
  - **結尾 Outro（3 秒）**：鏡頭拉遠回全景視角，浮現總結數據動畫卡片（總距離、累計垂直落差、最高速度、滑降趟數或總耗時）。
- **視覺疊層與播放控制**：
  - **動態發光 3D 軌跡**：隨進度 `t` 即時延伸繪製，支援 `line-gradient` 依**速度**或**坡度**分段著色；`lift` 纜車段預設以半透明虛線呈現。
  - **動態指標與 HUD**：顯示目前座標標記與前進方向光錐（heading cone）；精簡 HUD 即時跳動當前海拔、速度、累計距離、垂直落差與時間軸進度條（Scrubber）。
  - **時長與倍速控制**：支援目標成片時長預設（`30s` / `60s` / `90s`）或手動倍速（`1x` / `2x` / `5x` / `10x`），並提供「**跳過／快轉纜車段**」開關。
- **隱私遮罩（Privacy Mask，定案）**：
  - 預設自動隱藏起點與終點周圍 **`200 m`** 內的軌跡點（使用者可自訂遮罩半徑或關閉），避免曝光住家或住宿位置。
  - 遮罩規則於 **MP4 影片匯出、附帶 GPX 匯出與線上分享連結上傳前** 即先行裁切，確保輸出檔案與公開頁面皆不含敏感起終點座標。
- **小隊多人同框回顧（定案，整合 §9）**：
  - 支援載入 §9 多人共同軌跡，於同一條時間軸上同步飛行與動態伸長多條不同顏色之軌跡線。
  - 提供主鏡頭焦點切換：**跟拍自己**／**指定隊員**／**自動全景包圍全部隊員**，並於 Composite Canvas 同步繪製各隊員姓名標牌與即時排名／累計落差數據。

#### 18c. 沿途照片／實拍短影片時間軸對齊、音訊混音與影片匯出（MP4 Share）
- **沿途照片與實拍短影片時間軸錨定（`src/planner/reliveMedia.ts`）**：
  - 支援多選匯入照片與實拍短影片片段（Web：`<input type="file" multiple accept="image/*,video/*">`；Android：系統 Photo Picker URI）。
  - **照片**：解析 EXIF `DateTimeOriginal` 與 GPS 座標；若缺少 GPS EXIF，則自動依拍攝時間戳在軌跡點之間線性內插座標。支援手動調整順序與錨定位置；飛行經過照片點時配合鏡頭放慢，彈出 3D 拍立得風格照片卡片（停留 `1.8–2.5` 秒後平滑淡出）。
  - **實拍短影片片段（Video Clips，定案）**：解析影片建立時間（MP4 `mvhd`／`creation_time` 或檔案時間戳），無時間資訊時支援在時間軸上手動拖曳對齊；內建 `3–6` 秒片段裁切（trim），到達錨點時依目前所選展示模式播放（保留原音並自動壓低 BGM 音量，右上角不顯示 BGM 百分比狀態標籤），播放完畢後平滑切回 3D 飛行。
  - **4 種可切換媒體展示模式（`ReliveMediaDisplayMode`，定案）**：控制列提供 `① ② ③ ④` 快速切換按鈕，媒體抽屜亦提供完整名稱選擇列；所選模式隨 `ReliveProjectSettings.mediaDisplayMode` 持久化保存（舊專案缺省自動相容預設 `'classic'`）：
    - **① 拍立得 + 全螢幕過場（`classic`，預設）**：照片彈出微傾斜拍立得卡片、影片無縫切入全螢幕 Cutaway 並自動壓低 BGM。
    - **② 3D 空間釘點相框（`spatial`）**：透過統一正規化 3D→2D 螢幕投影（`ProjectedMediaPin`，MapLibre `map.project` / Three.js `Vector3.project`），將照片與影片錨定於實際 GPS 座標上方（垂直錨線＋地面光暈＋縮圖相框），經過錨點時鏡頭平滑拉近並放大聚焦，支援點擊釘點直接跳轉；MP4 匯出時於 2D Composite Canvas 依深度排序同步繪製。
    - **③ 子母畫面 + 軌跡同步（`pip`）**：媒體滑入右下角毛玻璃懸浮小窗（`16:9` 與 `9:16` 匯出皆維持右下角懸浮小窗），全程保留 3D 地形與移動光點，不中斷空間連續性。
    - **④ 電影感運鏡聚焦（`cinematic`）**：接近錨點時雙引擎鏡頭平滑推進俯仰並微幅減速（最低 `0.62x`），搭配邊緣壓暗（Vignette）、毛玻璃資訊卡（即時海拔／速度）與照片 Ken Burns 慢速縮放。
- **決定性逐幀影片匯出（Deterministic Frame Stepping）**：
  - 採固定時間步長（`dt = 1 / 30s`）逐幀渲染；MapLibre 引擎每幀等待圖磚載入與 `render` 就緒（`idle`／圖磚完成訊號）後再擷取畫面；Three.js 離線 Pack 引擎則無需等待網路圖磚，可直接全速逐幀渲染。
  - **2D Composite Canvas 合成層（`src/planner/reliveHudCanvas.ts`）**：因 HTML DOM 疊層（HUD、雪道／地標標籤、照片卡片、隊員標牌）不會被 WebGL `<canvas>` 擷取，匯出時逐幀在離屏 Canvas 依序合成：WebGL 畫面 → Canvas 2D HUD（海拔、速度、垂直落差、滑降趟數、雪場／雪道浮水印）→ 依 `mediaDisplayMode`（`classic` / `spatial` / `pip` / `cinematic`）繪製對應媒體層（`classic` 拍立得／全螢幕 Cutaway、`spatial` 深度排序 3D 釘點縮圖、`pip` 右下角浮窗、`cinematic` Vignette + Ken Burns 毛玻璃卡；`16:9` 與 `9:16` 排版皆一致對齊，且不繪製右上角 BGM 標籤）與 Intro／Outro 總結數據卡。
  - **預設輸出規格與硬體降級（定案）**：預設 **`1080p`、`9:16` 直式、`30 fps`**（另支援 `16:9` 橫式）；匯出開始時暫時 resize 渲染器至目標比例（`1080×1920` / `1920×1080`），完成後自動還原視窗尺寸。啟動編碼前以 `VideoEncoder.isConfigSupported()` 探測明確 `avc1` profile/level（如 `avc1.4d002a` / `avc1.42001e`，`hardwareAcceleration: 'prefer-hardware'`），**裝置硬體編碼器不支援 `1080p` 時自動降級至 `720p`**。
  - **背景音樂（BGM）策略（定案）**：僅支援 **使用者自選本機 MP3／M4A** 或 **無背景音樂（只保留 Cutaway 短片原音）**，不內建免版稅曲庫；有 BGM 時於切入 Cutaway 實拍片段期間自動做 ducking（淡降音量）。
  - **統一編碼與 Android 傳輸架構（定案）**：**Web 與 Android 100% 共用同一套編碼管線**——於 Web／WebView 內以 **`WebCodecs` (`VideoEncoder`) + `mp4-muxer`** 編碼出完整 H.264 MP4（Android 端確保 `AndroidManifest` 開啟 `hardwareAccelerated="true"`；不支援 WebCodecs 之瀏覽器自動降級為 `MediaRecorder` WebM）。Android 端再透過 **`WebMessagePort` 以 `ArrayBuffer` 分塊傳輸** MP4 至原生 Kotlin 層寫入暫存檔並呼叫系統 Share Sheet（**不**另外實作原生 `MediaCodec`／`MediaMuxer` 逐幀傳圖管線）。
  - **附帶 GPX 一併分享（定案）**：匯出完成後提供「僅分享 MP4」與「**MP4 + 套用隱私遮罩後的 GPX 軌跡檔**」兩種分享選項（Android 透過 `FileProvider` 一併傳入 Share Sheet；Web 端支援同步下載）。
- **回顧專案持久化保存（定案）**：
  - 保存專案完整狀態（軌跡參考、照片／短片媒體引用、時間軸錨點、`3–6s` 裁切區間、運鏡選項、BGM 設定與隱私遮罩半徑），支援隨時重新開啟編輯與再次匯出。
  - Android 端存於本機 **Room DB**（相簿照片／影片透過 `takePersistableUriPermission` 保留讀取權限）；Web 端存於 **IndexedDB**。
- **可分享的互動網頁連結（定案）**：
  - 提供「產生線上互動回顧連結」（如 `/#/replay/<shareId>`）：將已套用 `200 m` 隱私遮罩的精簡軌跡 JSON、壓縮後照片／短片與專案設定上傳至 **Cloudflare R2**（10 GB 免費、零出口費、免綁卡）或 **Firebase Storage**（註：現需升級 Blaze 方案並設預算警示）。
  - 親友免安裝 App 即可於瀏覽器觀看完整 3D 互動回顧（支援自由旋轉與播放），並提供過期時間設定與一鍵撤銷刪除連結。

#### 18d. 3D 雪場地圖（Three.js 離線 Pack）3D Replay 補齊項目與雙引擎共用架構
- **既有基礎（已具備）**：
  - 全部 **81 座**離線 3D 雪場／BC 野雪區 Pack（含雪道、纜車、真實植生與高解析貼圖，零網路圖磚延遲）。
  - `toWorld`／`surface(wx, wz)` 精確貼地座標轉換與高程採樣。
  - `src/engine/teamOverlay.ts` 已具基礎多軌跡點插值與移動圓點回放能力；`SkiResortPlannerOverlay.tsx` 已支援 GPX 匯入。
- **尚缺並須補齊之 5 項核心缺口**：
  1. **Three.js 電影感跟拍相機（`src/engine/threeReliveCamera.ts`）**：實作開場 Intro 俯衝、EMA `bearing` 低通濾波跟拍、**地形防穿模保護**（每幀強制檢查相機高度 `camY >= surface(cx, cz) + minClearance`，避免陡坡或山谷視角穿入山體）、Highlight 慢動作微幅環繞，以及結尾 Outro 拉遠全景。
  2. **動態伸長 3D 軌跡與纜車區分（`src/engine/threeReliveTrail.ts`）**：取代既有靜態整條軌跡，改以 `BufferGeometry.setDrawRange` 隨播放進度 `t` 動態伸長，並依速度／坡度寫入頂點著色（vertex colors）；纜車段以半透明虛線區分並支援快轉／跳過。
  3. **照片／實拍短片 3D 錨點與 4 種展示模式**：共用 `src/planner/reliveMedia.ts` 時間軸與 `ProjectedMediaPin` 投影介面，支援 **`classic`（預設：拍立得 + 全螢幕 Cutaway）／`spatial`（3D 空間釘點相框）／`pip`（右下角子母畫面）／`cinematic`（電影感運鏡聚焦）** 4 種模式即時切換，結束後平滑切回 3D 跟拍。
  4. **Canvas 2D 合成層與離線高速匯出**：共用 `src/planner/reliveHudCanvas.ts` 在 Composite Canvas 疊繪 HUD、雪場／雪道標註與 Intro／Outro 總結卡（克服 HTML DOM 無法被 WebGL 直接錄製之限制）；因 81 座雪場皆為離線 Pack，不需等待網路圖磚，可全速進行決定性逐幀 MP4 匯出。
  5. **雙引擎同步開發、覆蓋率自動分流與模組共用（定案）**：Three.js 與 MapLibre 兩套引擎於 Phase 2–4 **同步開發**，共用 `reliveTrackProcessor.ts`、`reliveMedia.ts`、`reliveHudCanvas.ts`、`reliveExporter.ts` 與專案儲存層。引擎自動分流規則：**依軌跡點落於同一座雪場 Pack 精細範圍（`nearRadius`）之覆蓋率判定**——**`≥ 80%`** 時整支影片走 **Three.js 離線 3D 雪場引擎**（超出的零星軌跡點繪製於遠景低解析地形上）；**`< 80%`**（如跨多座雪場或雪場外）時整支走 **MapLibre + MapTiler Satellite** 引擎。**單支影片中途絕不切換引擎**（仍允許使用者於預覽前手動覆寫引擎）。

#### 18e. 分階段實作計畫（Phase 1 – Phase 4）與驗收標準

| 階段 | 核心項目 | 主要檔案／模組 | 交付成果與驗收標準 |
|---|---|---|---|
| **Phase 1** | **MapTiler Satellite 整合與自動降級** | `src/ui/ExplorePlannerPage.tsx`、`src/ui/locales.ts`、`.env.local`（範本 `.env.example`） | 新增 `'maptiler-sat'`（`tileSize: 512`、`maxzoom: 22`、保留 **MapTiler Logo**、`contour` 深色主題與霧效）；共用 Key 僅內建於 Android App 與本機開發，公開網頁版預設 Esri 並開放設定自填 Key；無 Key 或 `401/403/429` 自動降級 Esri 並跳 Toast |
| **Phase 2** | **雙引擎同步開發：軌跡前處理 + 3D 飛行引擎 + 多人同框 + 隱私遮罩** | `src/planner/reliveTrackProcessor.ts`、`src/planner/reliveCamera.ts`、`src/engine/threeReliveCamera.ts`、`src/engine/threeReliveTrail.ts`、`src/ui/planner/ReliveReplayOverlay.tsx` | 同場 Pack 覆蓋率 `≥ 80%` 走 Three.js（含地形防穿模與 `setDrawRange` 動態軌跡），否則整支走 MapLibre（中途不切引擎）；預設起終點 **`200 m` 隱私遮罩**；支援 §9 小隊多人彩色軌跡同框與焦點切換；EMA 航向濾波平順 |
| **Phase 3** | **照片／短片時間軸 + 4 種展示模式 + 自選 BGM + 專案保存** | `src/planner/reliveMedia.ts`、`src/planner/reliveProjectStore.ts`、Android Room + `takePersistableUriPermission`、Web IndexedDB | 支援照片（含／不含 GPS）與 `3–6s` 裁切短片，並可即時切換 **`classic`（預設）／`spatial`／`pip`／`cinematic`** 四種展示模式；支援自選本機 MP3／M4A 或無 BGM 與 auto-ducking；專案完整保存（含 `mediaDisplayMode`）可重開編輯與再匯出；Intro／Highlight／Outro 流程完整 |
| **Phase 4** | **WebCodecs 統一 MP4 匯出 + GPX 併享 + 互動分享連結** | `src/planner/reliveHudCanvas.ts`、`src/planner/reliveExporter.ts`（`mp4-muxer`）、Android `WebMessagePort` 接收與 Share Sheet、R2／Firebase Storage 上傳 | 預設 **`1080p`／`9:16`／`30 fps`**（`VideoEncoder.isConfigSupported()` 不支援自動降 `720p`）；Web／Android 共用 WebCodecs 編碼並以 `WebMessagePort` 分塊傳至原生 Kotlin 存檔；支援 MP4 併享已遮罩 GPX；產生 `/#/replay/<shareId>` 互動分享連結（支援過期與撤銷） |

- **實作時決定**：EMA `bearing` 濾波時間常數、Three.js 相機防穿模 `minClearance` 公尺數、`WebMessagePort` 分塊大小（建議 256 KB–1 MB）、`avc1` 1080p/720p 位元率階梯、以及線上互動分享連結預設過期天數。

---

## 十一、3D 進階地形分析圖層、即時日照陰影與 0°C 凍結高度線（網頁版 + Android 版）

### 19. 離線裝置端 GPU 地形分析引擎（坡度／雪崩／坡向／平路 + 日照陰影 + 0°C 雪線）
> 全數以既有 81 座離線 3D Pack 內之高解析 16-bit DEM 紋理（`uTopoMap`）於 GPU Fragment Shader 零流量即時運算，不依賴任何付費 API；Android WebView 透過既有 `dist/` 打包 100% 重用。

#### 19a. 地形著色分析模式（4 種互斥著色層 + 自動淡化樹林）
- **統一核心模組**：`src/engine/terrainAnalysis.ts` 定義 `TerrainOverlayMode`（`'none' | 'slope' | 'avalanche' | 'aspect' | 'flat'`）與 `OVERLAY_MODE_CODE`（`0..4`），透過 `viewer.setTerrainAnalysis(payload)` 更新 `src/scene/cleanEngine.ts` 全域 Uniforms（`uOverlayMode`、`uSlopeMix`、`uTreeDim`），同時支援 `near` 基礎地形與 8×8 高解析細節 Tile。
- **4 種著色模式規格**：
  1. **一般坡度（`slope`，代碼 `1`）**：保留既有全山 5 級坡度色帶（`<15°` 綠、`15–25°` 藍、`25–35°` 橘、`35–45°` 紅、`45°+` 紫），並與頂部工具列既有「斜度著色」按鈕及圖層勾選框維持雙向同步。
  2. **雪崩坡度 30°+（`avalanche`，代碼 `2`）**：對標 FATMAP / CalTopo 雪崩分析標準，僅對 `≥ 26.5°` 陡坡著色，平緩雪面維持原始清晰雪景；分級為 `27–30°` 淺黃（留意）、`30–35°` 橘（主要觸發帶）、`35–45°` 紅（核心板塊雪崩高風險帶）、`45–50°` 洋紅、`50°+` 深紫。
  3. **8 向坡向（`aspect`，代碼 `3`）**：於 Fragment Shader 對 `uTopoMap` 執行 4 點中央差分計算連續梯度 `(∂H/∂x, ∂H/∂z)`（對應 `cleanEngine.ts` `+X=東 / +Z=南` 座標系），以 `atan2(-∂H/∂x, ∂H/∂z)` 得出零接縫羅盤 8 方位平滑著色（`N` 深藍、`NE` 天藍、`E` 青綠、`SE` 草綠、`S` 琥珀黃、`SW` 橘紅、`W` 紅、`NW` 靛紫）；平地（`< 4°`）自動平滑淡出避免雜訊。
  4. **單板平路警示（`flat`，代碼 `4`）**：針對 Snowboarder 偵測易卡板區段，標示 `< 4°` 極平區（亮青 `#06b6d4`）與 `4–8°` 緩坡 Cat Track（琥珀黃 `#f59e0b`），`> 8.5°` 淡出回原始雪景。
- **林間可視性優化**：開啟任一地形著色模式時自動將 `uTreeDim` 調降為 `0.28`，便於檢視樹林內雪崩坡度、坡向與緩坡分布。

#### 19b. 即時日照與 GPU Heightmap Ray-Marched 山體自陰影
- **NOAA 天文太陽位置計算（`calculateSolarPosition`）**：依雪場 `manifest.json` 經緯度、所選日期與當地時間（JST，UTC+9）計算太陽仰角 `altitudeDeg`、羅盤方位角 `azimuthDeg`（`0°=N, 90°=E, 180°=S, 270°=W`）與 3D 世界空間單位光向量 `dirWorld`，並整合 `solarCalc.ts` 顯示當日精確日出／日落時間。
- **GPU Heightmap Ray-Marching（`applySunShadow` / `applySunFar`）**：
  - 於 `near` 地形與 8×8 細節 Tile 內，沿 `uSunDir` 執行 **24 步指數間距高度圖光線步進**（涵蓋近距 18 m 至遠距 ~3,500 m 山脊遮蔽），結合地表法向量 Lambertian 入射光 `dot(N, L)` 產生零 shadow acne、抗鋸齒的真實山體投影陰影。
  - 依太陽仰角自動切換物理色溫：背陰／遮蔽處呈現冷藍晴空散射光，低角度晨昏呈現暖金色向陽高光，日落後（`alt ≤ -2°`）平滑過渡為深藍暮光／夜色。
  - 遠山 `far` 層同步以螢幕空間偏導法向量（`cross(dFdx(wp), dFdy(wp))`）套用一致受光與色溫，避免近遠山斷層。
- **互動操作**：提供時間滑桿（`05:00–19:00`，步進 5 分鐘）、**一鍵播放／暫停全日日照動畫**、自訂日期選擇器及雪季快選（`冬至 12/21`、`隆冬 1/20`、`春雪 3/20`）。

#### 19c. 3D 0°C 凍結高度線（Freezing Level / Snowline）與 ECMWF 自動連動
- **凍結高度推算（`ecmwfWeather.ts` + `estimateFreezingLevelM`）**：於既有 Open-Meteo ECMWF 預報解析時，依標準大氣溫度遞減率（`6.5°C / 1,000 m`）為當前與各 3 小時預報時段附加 `freezingLevelM`（範圍 `0–5,000 m`）。
- **與天氣列即時連動**：`WeatherForecastBar.tsx` 於載入預報或切換日期時透過 `ski3d:ecmwf-updated` 事件廣播至 `TerrainAnalysisPanel.tsx`，自動同步雪場基準海拔（山麓 `Bot`／山頂 `Top`）與預報 `0°C` 高度，並提供手動滑桿覆寫（步進 `50 m`）與一鍵「套用 ECMWF」回復按鈕。
- **3D 視覺化（`applyFreezeLine`）**：於 `near`、8×8 細節 Tile 與 `far` 遠山同步以螢幕空間微分 `length(vec2(dFdx(el), dFdy(el)))` 繪製全距離像素銳利之亮冰青 `0°C` 等高主線（附深冰藍外光暈）；線下方（`> 0°C`）疊加輕量暖橘融雪／濕雪風險薄霧，線上方 35 m 加上淡冰白霜緣高光。
- **海拔相對狀態條**：面板顯示相對於該雪場 `山麓 Bot – 山頂 Top` 的雪線位置進度條與三態分類（`全山 0°C 以下`／`山腰雪線`／`全山 0°C 以上`）。

#### 19d. UI 整合、三語系與驗證規格
- **獨立模組整合**：以 `src/ui/resort/TerrainAnalysisPanel.tsx` + `terrainAnalysis.css` 實作毛玻璃浮動控制台與底部動態圖例（`TerrainAnalysisLegend`），透過 `Resort3dViewClean.tsx` 頂部工具列「地形分析」按鈕（顯示啟用項數徽章）展開／收合並支援一鍵重設。
- **三語系支援**：於 `src/ui/locales.ts` 完整補齊繁體中文（`zh-TW`）、日文（`ja`）與英文（`en`）所有 `tools.analysis` 與 `terrainAnalysis` 字典鍵。
- **自動化與實機驗證**：`tests/regression/terrainAnalysis.test.tsx` 驗證太陽天文公式、梯度／坡向映射、凍結高度推算、ECMWF 同步與 UI 狀態流；並於瀏覽器以白馬八方尾根實測所有 GPU Shader 模式與 WebGL 零錯誤。

---

## 十二、多日／整季 3D 累積熱力圖、雪道收集度（Run Bagging）與雪季年度回顧（網頁版 + Android 版）

### 20. 跨日／整季 3D 熱力圖、Run Bagging 與 Season Wrapped 分享海報
> 補足 §18 單趟 3D Replay 影片回放之外的「多天行程／整季累積」視角：支援批次匯入 GPX 1.1 / Garmin TCX 與本機 3D Replay 專案，透過共用 IndexedDB 持久化儲存，同時驅動 Three.js 單雪場發光 3D 熱力圖、MapLibre 全日本跨場足跡熱力圖、單雪場雪道收集度與社群海報 PNG 一鍵匯出。

#### 20a. 多日活動資料模型、GPX / TCX 解析與本機持久化（`src/planner/seasonRecap.ts`）
- **資料契約（`SeasonActivityRecord`）**：自動依 JST 日期計算北半球雪季代號 `seasonKey`（每年 10 月～隔年 9 月，如 `2026/27`），並以軌跡質心自動比對 `resortLocations.json`（半徑 `≤ 15 km`）歸屬至日本 81 座雪場／BC 區之一。
- **多來源匯入**：
  - 批次多選匯入 `.gpx`（GPX 1.1 `<trkpt>` / `<rtept>`）與 `.tcx`（Garmin / Strava `<Trackpoint>`），經 `processReliveTrack` 自動切分滑降／纜車段並計算總距離、累計垂直落差、最高速、滑降趟數與最佳單趟。
  - 一鍵匯入既有本機 3D Replay 專案軌跡（`importActivitiesFromReliveProjects`）。
  - 提供「載入 3 日範例行程預覽」（沿當前雪場真實官方雪道產生 3 日寫實滑行軌跡）方便無檔體驗，並支援單筆刪除與清空。
- **跨頁共用儲存**：以 IndexedDB（`ski3d_season_activities_v1`，含記憶體後備層）持久化保存，單雪場 Three.js 與全日本 MapLibre 探索頁共享同一份雪季紀錄。

#### 20b. 雙引擎 3D 發光熱力圖（Three.js SDF 雙 Pass + MapLibre 全日本足跡層）
- **空間網格密度計算（`computeHeatmapGrid`）**：將多日軌跡（預設排除纜車段，可透過「含纜車段」開關納入）投影至 `20 m × 20 m` 空間網格計算各格獨立通過次數，經 3×3 高斯平滑與對數正規化輸出 `heat ∈ [0, 1]`。
- **3 種著色模式**：
  1. **熱度密度（`density`，預設）**：低頻冰藍 `#38bdf8` → 翠綠 `#22c55e` → 琥珀黃 `#facc15` → 熾橘 `#f97316` → 炙紅／白熱 `#ef4444` / `#ffe8d6`。
  2. **滑行速度（`speed`）**：複用 `speedToColor` 速度漸層。
  3. **依日期（`day`）**：依不同滑雪日期套用高辨識度調色盤區分每天行程。
- **Three.js 渲染層（`src/engine/threeHeatmapOverlay.ts` + `cleanEngine.ts`）**：採 Screen-Space SDF 抗鋸齒雙 Pass Ribbon Shader（外層寬柔光 Halo + 內層銳利核心線，寬度隨 `heat` 動態加粗），透過 `polygonOffset`、`surface(x, z) + 3.6 m` 偏移與 `mesh.onBeforeRender` 即時視口同步，確保點擊雪道與「回到全景」切換視角時絕無 Z-fighting 或消失問題。
- **MapLibre 全日本圖層（`ExplorePlannerPage.tsx`）**：於圖層選單新增「整季足跡熱力圖（`showSeasonHeatmap`）」開關，讀取同一份 IndexedDB 紀錄以雙層發光 Line Layer（`season-heatmap-glow` + `season-heatmap-core`）呈現跨雪場整季足跡。

#### 20c. 單雪場雪道收集度（Run Bagging / Trail Completion）
- **官方雪道幾何匯出（`cleanEngine.ts` `pisteGeometries()`）**：僅收錄正式滑雪道（`kind === 'piste'` 且 `level ∈ {0, 1, 2, 3}`），嚴格排除 OSM 一般道路（`level = 5`）與登山步道（`level = 4`）。
- **空間雜湊比對演算法（`computeRunBagging`）**：以 `48 m` 格網將所有非纜車滑行軌跡點與雪道頂點比對，覆蓋率 `≥ 35%`（或至少 3 點且 `≥ 25%`）判定為「已解鎖」，同步統計各雪道滑行次數（`rideCount`）、個人最高速（`maxSpeedKmh`）與初／中／高級各分級完成度。
- **互動探索**：面板提供 `全部 / 已解鎖 / 未解鎖` 篩選清單，點擊任一雪道直接呼叫 `viewer.select({ kind: 'piste', id })` 飛移聚焦，方便規劃未滑過之新雪道。

#### 20d. 雪季年度回顧（Season Wrapped）與一鍵分享海報 PNG（`src/planner/seasonPosterCanvas.ts`）
- **雪季戰績總覽**：支援篩選特定雪季（如 `2026/27`）或「全部雪季」，彙總活躍天數、累計垂直落差、總距離、滑降趟數、最高速度、解鎖雪場數（對照 81 座日本雪場）與各雪場造訪排行（依語系顯示本地化雪場名）。
- **高解析分享海報匯出**：透過 `cleanEngine.ts` `captureCanvasDataUrl()` 強制同步重繪一幀擷取當下 3D 熱力圖畫面（克服 WebGL `preserveDrawingBuffer: false` 變黑問題），於離屏 Canvas 2D 合成 **`9:16`（1080×1920）** 或 **`1:1`（1080×1080）** 社群分享海報 PNG（含暗角漸層、6 格大字核心指標、雪道收集度進度條與品牌浮水印）並一鍵下載。
- **UI 與三語系整合**：以 `src/ui/resort/SeasonHeatmapPanel.tsx` + `seasonHeatmap.css` 實作三分頁毛玻璃面板（與「地形分析」面板互斥展開不重疊），完整補齊繁中／日文／英文三語系與左下動態圖例。

---

## 十三、Last Lift 末班纜車回程倒數導航與 Android 離線 AR 山峰辨識（網頁版 + Android 版）

> 第三梯隊之留守追蹤網頁（見守り `WatchOverlayBanner.tsx`／`watchSessionClient.ts`）與隊員失聯／BLE 安全繩警示（`BleSafetyRopeService`／`SosSafety`）已於前期完成，本章記錄本梯隊補齊之「末班纜車回程倒數」與「Android 原生離線 AR 山峰辨識」完整規格。

### 21. Last Lift 末班纜車回程倒數導航（Web + Android 雙端共用）
- **純運算核心（`src/planner/lastLift.ts`）**：
  - **返程基地候選（`extractReturnBaseCandidates`）**：自動提取當前雪場所有纜車山麓站並依海拔由低至高排序，並於未手動指定時**自動挑選第一個與出發位置實際可達之最低基地站**（避免選中地圖視野內相鄰未聯通雪場之纜車）。
  - **出發位置自動配對（`extractStartPointCandidates` / `findNearestStartCandidate`）**：排除一般道路與登山步道，支援自動對齊使用者目前 GPS 最近雪道／纜車（半徑 `≤ 4 km`），無 GPS 時預設取最高山頂站，並開放下拉手動指定任意點模擬計算。
  - **四段式即時倒數與緩衝分級（`computeLastLiftStatus`）**：依雪場當地時間與關門時間（`closingTimeFor`：回程會搭的纜車中最早關的官網時間；有纜車沒有官網時間時以 `16:00` 估計並標明；也可自己設定，快選 `15:30 / 16:00 / 16:30 / 17:00 / 20:30 夜滑` 或自訂）結合 `viewer.planRoute(...).durationS` 估算回程耗時與剩餘緩衝分鐘：
    - `safe`（綠）：緩衝 `≥ 25 min`
    - `caution`（琥珀）：`10 ≤ 緩衝 < 25 min`
    - `urgent`（紅）：`0 ≤ 緩衝 < 10 min`
    - `missed`（深紅）：已超過關門時間或緩衝 `< 0`
  - **設定持久化**：依 `resortId` 儲存基地、關門時間、難度限制（不限／避開高級／僅初級）與工具列固定倒數狀態至 `localStorage`（`ski3d.lastLift.v1.<resortId>`）。
- **UI 與一鍵導航銜接（`src/ui/resort/LastLiftPanel.tsx` + `lastLift.css` + `Resort3dViewClean.tsx`）**：
  - 頂部工具列新增「末班纜車」按鈕（與「地形分析」「熱力圖」互斥展開），勾選「於工具列顯示倒數」後即時顯示剩餘時間徽章（如 `末班纜車 42m`）。
  - 支援 **「顯示 3D 回程」**（呼叫 `viewer.setPlan` 於 3D 地形繪製回程路線）與 **「轉為導航路線」**（透過 `viewer.exportPlanWaypoints` 一鍵匯入 Web 規劃路徑分頁或透過 `AndroidHost.onSkiPlanImported` 交由 Android 原生即時導航）。
  - 完整補齊 `zh-TW` / `ja` / `en` 三語系（`locales.ts`）與回歸測試（`tests/regression/lastLift.test.tsx`）。

### 22. Android 離線 AR 山峰辨識（Offline AR Peak Finder）
- **零新增依賴之原生架構**：於 `3d_ski_resort_map_android` 以原生 **Camera2 + TextureView** 預覽、`SensorManager`（`TYPE_ROTATION_VECTOR` + 低通平滑與直立鏡頭座標重映射）與 **Jetpack Compose Canvas** 實作，無需新增 CameraX 等第三方相依套件；`AndroidManifest.xml` 宣告 `CAMERA` 權限與 `android:required="false"`。
- **純數學離線投影與地形遮蔽引擎（`data/ar/ArPeakMath.kt`）**：
  - **地球曲率與大氣折射校正仰角（`apparentAltitudeDeg`）**：套用標準大氣折射係數 `k = 0.13` 修正遠距山峰下沉量 `(1 - k) · d² / (2R)`。
  - **離線 DEM 視線遮蔽（`isOccludedByDem`）**：直接複用 `DemElevationSampler` 載入當前雪場 Pack `near.bin` + `far.bin`（32 km 半徑 `ResortDemGrid`），沿視線執行 28 步高度取樣判斷是否被前方山脊遮擋；遮蔽山峰以半透明虛線與「位於山脊後方」標記呈現（可一鍵隱藏）。
  - **360° 離線山脊輪廓線（`computeHorizonProfile`）**：跨當前水平 FOV（60°）以 44 條射線步進繪製青色 DEM 山脊地平線剪影，輔助使用者肉眼校準羅盤。
  - **防重疊 AR 標籤排版（`projectPeaks`）**：依可見性、標高與距離排序，自動垂直錯開鄰近山頭標牌避免重疊。
- **離線雙源山峰資料庫（`data/ar/ArPeakRepository.kt`）**：
  - 內建 45+ 座日本百岳與主要名峰離線索引（全境免下載 Pack 即可使用）。
  - 自動讀取已下載雪場 Pack 之 `manifest.json` 原點與 `landmarks.json`，將本地切平面 `(x, z)` 轉回 WGS84 `(lat, lon)` 並依距離 `350 m` 去重合併，提供高密度周邊山頭多語系名稱（`zh-TW` / `ja` / `en`）。
- **互動體驗與降級容錯（`ui/ar/ArPeakFinderScreen.kt` + `Resort3dScreen.kt` + `SkiResortApp.kt`）**：
  - 於 `Resort3dScreen` 頂部操作列提供精巧 `AR` 入口；自動優先讀取即時 GPS 座標與 DEM 精修海拔（無 GPS 時退回當前雪場中心座標）。
  - 未授權相機或無相機設備自動降級為「離線高山天空與 DEM 山脊剪影模式」，支援一鍵開啟相機、左右滑動即時微調羅盤偏角（附一鍵重設）、切換偵測距離（`30 km / 80 km / 150 km`）、顯示／隱藏遮蔽山峰及點擊山頭檢視詳細標高／距離／方位卡片。
  - 新增完整 JUnit 單元測試（`app/src/test/java/app/skiresort3d/ArPeakFinderTest.kt`）驗證方位角、曲率折射、Pack `landmarks.json` 解析、DEM 遮蔽判定、地平線輪廓線與標籤防重疊。

---

## 待辦清單與已完成里程碑

- [x] 試產 1 座新雪場 pack 驗證流程與大小（上越國際 `joetsu-kokusai`：總大小 10.06 MiB、手機 8.73 MiB，69 條雪道 / 19 條纜車，5A DEM 覆蓋率 99.4%）
- [x] 批次完成全部 60 座雪場離線 3D pack（實測共 `613.7 MiB`）與網頁版都道府縣分類清單（第 1、2 項網頁版完成）
- [x] 完成網頁版第 11 項雪場天氣預報列（內嵌 Open-Meteo ECMWF 14 天預報面板 + Windy 定位連結 + snow-forecast.com 連結）
- [x] 完成網頁版第 15 項雙引擎混合架構（Three.js 離線雪場 3D + lazy-loaded MapLibre GL JS 全日本 3D 地圖、60 座雪場標記與 ECMWF 摘要卡、明確切換返回與離線／線上狀態膠囊、`window.SkiResortBridge` 與 `?embed=android` 橋接就緒）
- [x] 完成網頁版第 16 項登山／戶外路線規劃（BRouter `hiking-mountain` 沿步道自動規劃 + 選填 ORS 金鑰 + 直線模式 Terrarium DEM 取樣、多日過夜排程與日出／日落計算、50%–200% 配速調整、互動式 SVG 海拔剖面圖、Open-Meteo ECMWF 沿途逐時天氣、GPX 1.1 匯出／匯入、本機路線庫與 Overpass/Nominatim 地點搜尋）
- [x] 完成網頁版 MapLibre 即時等高線圖層（`contour://` Marching Squares 繪製、縮放自適應間距、主曲線高程標註、淺色／航照雙配色、獨立按鈕與圖層面板同步切換）及 Google Maps 風格控制列圖示升級（雙色立體指北針、等高線、放大版 `my_location` 定位按鈕與藍點光暈／方向光錐、Material `layers` 圖層按鈕），並補上 `PlannerErrorBoundary` 與 `vite.config.ts` `optimizeDeps` 防護
- [x] 新增北海道三段山（`sandanyama`）3D 離線野雪地形包（總計 67 座），並將三段山、大雪山旭岳、大雪山黑岳、八甲田、月山標註為「BC / 野雪區」且疊加道路（藍線＋除雪路面烘焙）與登山步道（橘色虛線 Trail）
- [x] 新增日本 17 座指標非雪場 BC／野雪區離線 3D 地形包（總計 **84 座**，含 **22 座 BC／野雪區**，新增靜岡縣／鳥取縣分類）；同時縮小聖誕禮物公園、八甲田、湯沢パーク、シャルマン火打、白馬 Sanosaka 之 `nearRadius`，並修復札幌國際誤混入 Kiroro 雪道造成縮圖與初始視角偏移的問題
- [x] 3D 雪場地圖圖層拆分「登山步道（`trails`）」與「道路（`roads`）」獨立開關（預設關閉、不與雪道混雜），並同步支援繁中／日文／英文三語系與點擊／標籤過濾
- [x] 「探索・登山規劃」進入時改為預設 2D 平面視角（`is3d = false`、`pitch = 0`）
- [x] 完成全數 67 座雪場 3D Pack 重做（全面加入 OSM 道路與登山步道，零缺漏；總體積瘦身至 **`566.87 MiB`**，較先前 `678.3 MiB` 減少逾 111 MiB，全數 **≤ 10 MiB**；其中 `otaru-tenguyama` 與 `santa-present-park` 自動縮小 `nearRadius` 至 `2688m`）
- [x] 完成網頁／手機瀏覽器 3D 地圖 Google Maps 風格 GPS 即時定位按鈕（§15a）：Three.js 單雪場視圖與 MapLibre 全日本地圖皆支援 `watchPosition` 即時追蹤、Google 藍脈動藍點、`focusUserLocation` 飛移／重新置中、一鍵停止 GPS、場外距離提示與三語系 HTTPS／權限錯誤處理
- [x] 完成 3D 滑雪場路徑規劃與即時 GPS 導航（Web + Android 雙端，對齊探索登山規劃，§8／§10）：
  - 網頁版整合為 `(路線 | 雪道 | 纜車 | 規劃路徑)` 第四分頁（`SkiResortPlannerOverlay.tsx` + `skiResortPlanner.css` 專屬語意化樣式，移除未編譯 Tailwind class 依賴），支援 `browse | tap | draw` 三模式、復原／反轉／清空、路線庫、GPX 1.1 匯入匯出與 `webNavigationEngine.ts` 即時導航
  - 高度剖面圖合併至路線規劃面板內（可展開／收合，懸停連動 3D 地形藍點；Android 端以 Compose `Canvas` 繪製）
  - 既有雪道／纜車自動路由新增「轉為導航路線」按鈕（`exportPlanWaypoints`，上限 30 點並保留名稱），可一鍵帶入編輯與導航
  - Web 與 Android 皆支援可收合規劃面板／底部工具列與可收合導航 HUD（單行箭頭＋距離膠囊＋偏離紅點），並完成 `npm.cmd run build`、`sync_web_assets.py --mode dev` 與 Android `testDebugUnitTest assembleDebug` 驗證
- [x] 完成全數 **83 座**雪場／BC 野雪區離線 3D Pack 全面升級（`scripts/real_vegetation.py` 方案 C 真實植生：Meta 1m Global Canopy Height COG + Sentinel-2 夏／冬雙季 NDVI/NDSI + GSI 空照圖 + 北海道林線 1350m，83/83 全部套用；遠景 `far.webp` 全面改以 GSI `seamlessphoto z=12` 航照烘焙；總體積 **`596.82 MiB`**、**0 座超過 10 MiB**），並以 headless Chrome CDP（`scripts/capture_resort_thumbs.mjs`）完成全數 **83 張**首頁正面 3D 縮圖重新截圖（`90.7–262.3 KiB`，0 失敗），同步將 3D 圖層「住宿（`lodging`）」預設改為關閉
- [x] 修復 3D 視野外格子紋路與道路鋸齒並完成全數 **83 座** Pack 重烤：將遠景雜訊改寫為無 `sin()` 3-octave 旋轉 $C^2$ 連續 fBm + `fwidth` 帶通衰減消除視野外格紋（現於 `src/scene/cleanEngine.ts`）；將 `scripts/build_resort_pack.py` 道路烘焙移至 4K `near.webp` 層以 `bake_aa_roads_4k`（16× 子像素 `cv2.LINE_AA` + Gaussian 羽化）消除斜向與髮夾彎道路鋸齒，新增 `--skip-thumbs` 與 `_safe_write_bytes`／`_safe_write_text` 防護 OneDrive 鎖檔；83/83 全數重烤完成（0 失敗、總體積 **`589.21 MiB`**、`5.65–9.10 MiB`、0 座超過 10 MiB、83/83 保留真實植生與正面 3D 縮圖）
- [x] 合併 **石打丸山・GALA 湯澤・湯澤高原** 為單一離線 3D Pack `yuzawa-snow-link`（原點 `36.9524, 138.7864`、`nearR=4096m`、3 個區域、`32` 條纜車含 ランドー 與湯沢高原ロープウェイ、`851` 條雪道／道路／步道、方案 C 真實植生、**`7.78 MiB`**、保留 8 條精選路線與 3 組 snow-forecast 天氣連結）；移除舊有 3 座獨立圖資並同步更新目錄、i18n、Spec 與雙平台 README（總計 **81 座**：59 座滑雪場 + 22 座 BC／野雪區，總體積 **`573.35 MiB`**、範圍 `5.65–9.10 MiB`、0 座超過 10 MiB）
- [x] 改善 `gsi-photo` 國土地理院航照底圖遠景 `z13/z14` 藍綠跳色斷層：於 `ExplorePlannerPage.tsx` 設 `minzoom: 14` 並疊加 Esri World Imagery（`maxzoom: 13`）作為低 zoom fallback 底圖，同步啟用 MapLibre GL v6 `sky`／`fog` 大氣霧效淡化 3D 地平線
- [ ] 第 17a 項：強化 Garmin／戶外穿戴裝置 GPX 匯出（單日拆檔、`Up Ahead` `<sym>`/`<type>` 對應、`<bounds>`、Douglas-Peucker 精簡選項、3D 滑雪場路線同步支援，選配 `.FIT` Course）
- [ ] 第 17b 項：Android `FileProvider` 一鍵分享至 Garmin Connect / Explore、實走軌跡匯入 3D Fly-through 回放（速度／坡度著色）、計畫 vs. 實際海拔剖面圖對比與 `pacePct` 建議校準
- [x] 第 18a 項（Phase 1）：整合 **MapTiler Satellite** 全球統一衛星底圖（`tileSize: 512`、保留 MapTiler Logo；共用 Key 僅內建於 Android App 與本機開發，公開網頁版預設 Esri 並開放設定自填 Key；無 Key／`401`/`403`/`429` 自動降級 Esri、霧效與深色等高線主題）
- [x] 第 18b 項（Phase 2–3）：雙引擎同步實作 3D Replay 飛行回顧引擎（同場 Pack 覆蓋率 `≥ 80%` 走 Three.js、否則整支走 MapLibre；起終點預設 **`200 m` 隱私遮罩**；支援 §9 小隊多人彩色軌跡同框；照片 + `3–6s` 裁切短片；自選本機 MP3／M4A 或無 BGM 與 auto-ducking；Room／IndexedDB 專案保存）
- [x] 第 18c 項（Phase 4）：實作統一 `WebCodecs` + `mp4-muxer` MP4 匯出與分享（預設 **`1080p`／`9:16`／`30 fps`**，不支援自動降 `720p`；Android 透過 `WebMessagePort` 分塊傳輸 MP4 並以 Share Sheet 支援附帶已遮罩 GPX 一併分享；透過 Cloudflare R2／Firebase Storage 提供 `/#/replay/<shareId>` 互動分享連結）
- [x] 升級 3D Replay 路徑回放媒體展示為 4 種可即時切換模式（① 拍立得+全螢幕預設、② 3D 空間釘點相框、③ 右下角子母畫面、④ 電影感運鏡聚焦），完整支援 MapLibre / Three.js 雙引擎、MP4 匯出合成、專案持久化保存與三語系（不顯示右上角 BGM 百分比狀態標籤）。
- [x] 完成第 19 項 3D 進階地形分析第一梯隊（`src/engine/terrainAnalysis.ts`、`src/scene/cleanEngine.ts`、`src/ui/resort/TerrainAnalysisPanel.tsx`、`terrainAnalysis.css`、`ecmwfWeather.ts`、`WeatherForecastBar.tsx`、`Resort3dViewClean.tsx`、`locales.ts`）：實作 GPU 4 種地形著色模式（坡度／雪崩 30°+／8 向坡向／單板平路警示）、24 步 Heightmap Ray-Marched 即時日照與山體自陰影（含 NOAA 太陽位置公式、日期／雪季快選與全日動畫播放）及 3D `0°C` 凍結高度線（自動連動 ECMWF 預報並支援手動滑桿）；完成 `terrainAnalysis.test.tsx` 回歸測試（全套件 13 檔 103 測試通過）、`tsc --noEmit`、`vite build` 與白馬八方尾根真實瀏覽器 WebGL 零錯誤驗證。
- [x] 完成第 20 項多日／整季 3D 累積熱力圖、雪道收集度（Run Bagging）與雪季回顧分享海報第二梯隊（`src/planner/seasonRecap.ts`、`src/planner/seasonPosterCanvas.ts`、`src/engine/threeHeatmapOverlay.ts`、`src/ui/resort/SeasonHeatmapPanel.tsx`、`seasonHeatmap.css`、`cleanEngine.ts`、`Resort3dViewClean.tsx`、`ExplorePlannerPage.tsx`、`locales.ts`）：實作多檔 GPX/TCX 與 3D Replay 專案匯入、IndexedDB 跨頁持久化、20 m 網格高斯平滑熱度計算、Three.js SDF 雙 Pass 發光熱力圖（含 `onBeforeRender` 視口同步與全景持久穩定）、MapLibre 全日本整季足跡熱力圖層、官方雪道 Run Bagging 完成度比對與點擊飛移、Season Wrapped 戰績彙總與 `9:16`／`1:1` 分享海報 PNG 一鍵匯出；完成 `seasonHeatmap.test.tsx` 回歸測試（全套件 14 檔 109 測試通過）、`tsc --noEmit`、`vite build` 與白馬八方尾根實機瀏覽器零錯誤驗證。
- [x] 完成第 21、22 項第三梯隊（Last Lift 末班纜車回程倒數導航 Web+Android 共用 + Android 原生離線 AR 山峰辨識）：Web 端新增 `src/planner/lastLift.ts`、`src/ui/resort/LastLiftPanel.tsx`、`lastLift.css` 並整合至 `Resort3dViewClean.tsx` 與三語系（自動挑選可達最低基地纜車站、JST 關門倒數與四段緊急分級、3D 回程路線預覽與一鍵轉即時導航，全套件 15 檔 116 測試通過、`vite build` 與白馬八方尾根瀏覽器零錯誤驗證）；Android 端新增 `data/ar/ArPeakMath.kt`、`ArPeakRepository.kt`、`ui/ar/ArPeakFinderScreen.kt` 與 `ArPeakFinderTest.kt`（原生 Camera2 + `TYPE_ROTATION_VECTOR` 感測器、地球曲率／折射校正、離線 `ResortDemGrid` 視線遮蔽與地平線輪廓線、45+ 日本百岳與 Pack `landmarks.json` 多語系融合、無相機天空剪影自動降級），完成 Web assets 同步與 Android `testDebugUnitTest assembleDebug` 全部通過。
- [x] 完成三端授權統整與資產同步：全專案（Web / Android / iOS）統一採用 **GNU GPL v3.0** 授權並將使用者可見功能名稱統一為 `3D Replay`，通過 `tsc --noEmit`、`vite build` 與 Vitest 全套件回歸測試。
