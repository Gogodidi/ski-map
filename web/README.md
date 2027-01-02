<div align="center">
  <img src="Logo.webp" alt="3D Ski Resort Map Logo" width="240" />
  <h1>3D Ski Resort Map (Web)</h1>
  <p>
    Dual-engine 3D ski, backcountry & hiking map viewer for Japan: offline Three.js 3D scenes for <strong>81 major ski resorts & BC zones</strong> paired with a lazy-loaded MapLibre GL JS Japan-wide map and hiking route planner.
  </p>

  <p>
    <strong>English</strong> · <a href="README.zh-TW.md">繁體中文</a>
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
    <img src="https://img.shields.io/badge/Resorts%20%26%20BC-81%20in%20Japan-0EA5E9" alt="81 Resorts & BC Zones" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-22C55E" alt="GNU GPL v3.0 License" /></a>
  </p>

  <p>
    <strong>🌐 Live Demo:</strong> <a href="https://3dskiresortmapweb.vercel.app/">https://3dskiresortmapweb.vercel.app/</a>
  </p>
</div>

---

## Preview

| Niseko United | Hakuba Happo-One |
| :---: | :---: |
| ![Niseko United](public/resorts/3d/niseko-united-overview.webp) | ![Hakuba Happo-One](public/resorts/3d/hakuba-happo-one-overview.webp) |
| **Naeba / Kagura / Tashiro** | **Shiga Kogen** |
| ![Naeba](public/resorts/3d/naeba-overview.webp) | ![Shiga Kogen](public/resorts/3d/shiga-kogen-overview.webp) |

---

## Features

### Offline 3D Ski Resorts & Backcountry Zones (Three.js)
- **81 High-Resolution Offline 3D Terrain Packs**: Covers **59 ski resorts** and **22 Backcountry (BC) zones** (5 lift-served BC areas + 17 iconic non-resort peaks) across Japan (`public/packs/`, **573.35 MiB** total, every pack strictly **≤ 10 MiB**, ranging `5.65–9.10 MiB`).
- **Real Satellite Vegetation & High-Res Baking (Plan C)**:
  - **Real Forest Canopy (`scripts/real_vegetation.py`)**: Streams free **Meta / WRI 1m Global Canopy Height COG**, **AWS Earth Search Sentinel-2 L2A 10m** summer/winter NDVI & NDSI (with snow rescue), and **GSI `seamlessphoto`** imagery to generate physically accurate tree heights, conifer/birch/broadleaf species, and winter forest patches (`grove.bin`, `winter-patches.bin`) with Hokkaido treeline calibration (`1350 m`).
  - **Aerial-Baked Distant Mountains & Grid-Free Shader**: 64 km × 64 km **GSI `seamlessphoto` z=12** far-terrain textures paired with a sin-free 3-octave rotated $C^2$ fBm GLSL shader and `fwidth` band-pass attenuation to eliminate waffle/grid artifacts.
  - **4K Sub-Pixel Anti-Aliased Roads & Backcountry Layers**: All 81 packs include OSM roads (`#2563eb` blue lines + 16× `cv2.LINE_AA` 4K plowed-road baking) and hiking trails (`#e07b00` orange dashed lines preserving ungroomed snow and forest).
  - **Independent Layer Controls**: Hiking trails (`trails`), roads (`roads`), and lodging (`lodging`) are split into dedicated toggles and **default OFF** (hiding lines, labels, and hit-testing) to keep piste reading uncluttered.
- **Interactive Pistes, Lifts, Custom Path Planning & Live GPS Navigation**:
  - Inspect any piste or lift (difficulty, vertical drop/climb, lift specs), run difficulty-filtered auto-routing (*Any* / *Avoid Advanced* / *Beginner Only*), and preview via **3D Aerial Fly-through**.
  - **Integrated 4th Tab `(Route | Pistes | Lifts | Plan)`**: Supports `browse`, `tap` (add waypoint), and `draw` (freehand 3D terrain sketching with 3D Douglas-Peucker simplification), drag/insert waypoints, undo/reverse/clear, local route library, and **GPX 1.1** import/export.
  - **One-Click Auto-Route Conversion**: Click **`Convert to Navigation Route`** from an auto-routed piste/lift plan (`exportPlanWaypoints`, up to 30 waypoints preserving trail/lift names) to edit or navigate immediately.
  - **Inline Collapsible Elevation Profile**: Embedded inside the planning panel with live 3D terrain hover synchronization.
  - **Live GPS Navigation & Collapsible HUD**: Driven by `webNavigationEngine.ts` (`Geolocation` + compass heading), rendering dual-color passed/remaining 3D ribbons, 20 m arrival auto-advance, > 50 m off-route warnings, and a collapsible single-row top HUD capsule.
- **Google Maps-Style Live GPS Positioning**: Floating `my_location` button in both Three.js 3D scenes and the MapLibre Japan map (`watchPosition` pulsing blue dot, smooth focus/re-center, one-tap stop GPS, out-of-bounds distance notice, and trilingual HTTPS/permission error handling).
- **Prefecture Grouping, BC Badges & Cross-Region Search**: Browse all **81 locations** grouped across **16 Japanese prefectures** from **North to South** (Hokkaido → Tohoku → Kanto-Koshinetsu → Chubu → Kansai → Chugoku) with collapsible sections, `BC / Backcountry` badges (searchable via `BC` / `野雪` / `backcountry`), and instant trilingual search.
- **Integrated 14-Day Weather Forecast Bar**:
  - **Embedded Open-Meteo ECMWF IFS (`ecmwf_ifs025`) 14-day forecast drawer** with **Top / Mid / Base** elevation lapse-rate correction, 3-hour breakdowns (temp, snowfall, wind, gusts, wind direction), and 2-hour `localStorage` offline caching.
  - **[Windy](https://www.windy.com/) snow accumulation map link** (`snowAccu`) centered on each resort's coordinates.
  - Verified **[snow-forecast.com](https://www.snow-forecast.com/)** links (including multi-area links for merged resorts) synchronized with the elevation selector and locale (`www` / `ja`).
- **3D Replay, Season Heatmap, Terrain Analysis & Last-Lift Countdown**:
  - Dual-engine **3D Replay** fly-through with speed/slope coloring, lift skipping, privacy masking, 4 switchable media display modes, and `WebCodecs` MP4 export.
  - Multi-day **Season Heatmap**, run bagging progress, shareable season posters, GPU terrain analysis (slope / avalanche 30°+ / aspect / flat warning, solar shadow & `0°C` freezing level), and **Last-Lift** return countdown.

### Dual-Engine Japan Map & Hiking Route Planner (MapLibre GL JS)
- **Lazy-Loaded Japan-Wide Terrain Map**: Starts in **2D flat view** by default (`pitch = 0`) with a one-tap `2D`/`3D` terrain toggle, explicit MapLibre v6 worker loading, **OpenStreetMap** default basemap, **GSI Standard / Pale / Aerial Photo** switcher, and **AWS Terrarium** 3D DEM terrain + hillshade.
- **Real-Time Client-Side Contour Lines (`contour://`)**: Zero-server Marching Squares contour overlay reusing cached AWS Terrarium DEM tiles (`512×512`), featuring zoom-adaptive intervals (`10m/50m` to `500m/1000m`), upright elevation labels, automatic light/dark basemap color adaptation, and synchronized toolbar/layer controls.
- **Explicit Engine Switching (No Surprise Zoom Handoffs)**: All **81 resorts & BC zones** appear as clickable pins with on-demand ECMWF snow summary cards and an explicit **`Enter Offline 3D Resort ▸`** button, paired with **`← Back to Japan Map`** and clear status capsules (`Offline 3D Ready` / `Online Tiles`).
- **Snap-to-Trail & Off-Trail Mixed Routing**:
  - Keyless **BRouter `hiking-mountain`** trail routing by default (with optional **OpenRouteService** API key to prefer `foot-hiking`), seamlessly mixable with off-trail **straight-line segments** subdivided at `max(50 m, distance / 2000)` and sampled from Terrarium DEM.
  - Click to add waypoints, drag numbered pins to re-route adjacent legs only, toggle per-leg trail/straight mode, undo, **Out & Back**, **Loop**, or launch **Google Maps** trailhead directions.
- **Multi-Day Itinerary, Pace, Elevation & Route Weather**:
  - Mark intermediate waypoints as **Overnight (⛺)** for multi-day cards with per-day start time, rest durations, and astronomical **NOAA sunrise / sunset** calculations (with after-sunset ETA warnings).
  - **3D terrain distance**, **3 m hysteresis** cumulative ascent/descent, **50%–200% pace selector**, interactive SVG elevation profile, and batched hourly **Open-Meteo ECMWF** route weather.
- **Search, Local Library, GPX 1.1 & Android Integration**:
  - Instant search across the 81 resorts/BC zones, offline Japanese peaks/huts/trailheads index, **OSM Nominatim**, and viewport **Overpass** POIs.
  - Auto-saved draft & saved routes library in `localStorage`, plus standard **GPX 1.1** export/import.
  - Full **English (`en`)**, **Japanese (`ja`)**, and **Traditional Chinese (`zh-TW`)** UI, **`/download`** companion Android APK page with QR code, and `window.SkiResortBridge` + `?embed=android` for 100% WebView reuse in the Android app.

---

## Included Resorts & Backcountry Zones (81 across 16 Prefectures)

Ordered geographically from North to South:

| Prefecture | Count | Resorts & Backcountry (BC) Zones |
| :--- | :---: | :--- |
| **Hokkaido** | 20 | Niseko United, Furano Ski Resort, Rusutsu Resort, Kiroro Resort, Hoshino Resorts Tomamu, Sapporo Teine, Sapporo Kokusai, Kamui Ski Links, Santa Present Park, Otaru Tenguyama, Mount Racey, Tokachi Sahoro Resort, Daisetsuzan Sounkyo Kurodake (BC), Mt. Sandanyama (BC), Daisetsuzan Asahidake (BC), Mt. Yotei (BC), Niseko Goshiki Onsen (BC), Mt. Shiribetsu (BC), Nissho Pass / Mt. Pekerebetsu (BC), Mt. Rishiri (BC) |
| **Aomori** | 3 | Aomori Spring Ski Resort, Hakkoda Ski Area (BC), Mt. Iwaki (BC) |
| **Iwate** | 4 | Appi Kogen, Geto Kogen, Shizukuishi Ski Resort, Hachimantai (BC) |
| **Akita** | 2 | Tazawako Ski Resort, Mt. Akita-Komagatake (BC) |
| **Yamagata** | 3 | Zao Onsen, Gassan Ski Resort (BC), Mt. Chokai (BC) |
| **Fukushima** | 3 | Inawashiro Ski Resort, Nekoma Mountain, Azuma / Jododaira (BC) |
| **Tochigi** | 1 | Hunter Mountain Shiobara |
| **Gunma** | 5 | Kawaba Ski Resort, Marunuma Kogen, White World Oze Iwakura, Tanigawadake Tenjindaira (Mt.T), Mt. Shibutsu (Oze BC) |
| **Niigata** | 14 | Naeba / Kagura / Tashiro, Ishiuchi Maruyama / GALA Yuzawa / Yuzawa Kogen, Myoko Kogen (Suginohara / Ikenotaira / Akakura), Joetsu Kokusai, Iwappara, Muikamachi Hakkaisan, Kandatsu Snow Resort, NASPA Ski Garden, Nakazato Snow Wood, Yuzawa Park, Maiko Snow Resort, Lotte Arai Resort, Yuzawa Nakazato, Charmant Hiuchi |
| **Nagano** | 19 | Hakuba Happo-One, Nozawa Onsen, Hakuba Goryu & Hakuba47, Tsugaike Mountain Resort, Hakuba Iwatake, Ryuoo Ski Park, Shiga Kogen (Yakebitaiyama / Okushiga / Central), Madarao Mountain Resort, Karuizawa Prince Hotel Ski Resort, Shiga Kogen Yokoteyama & Shibutoge, Hakuba Norikura Onsen, Hakuba Cortina, Kashimayari Ski Resort, Jiigatake Ski Resort, Hakuba Sanosaka, Sugadaira Kogen Snow Resort, Mt. Shirouma / Daisekkei (BC), Mt. Norikura (BC), Mt. Kisokoma / Senjojiki (BC) |
| **Toyama** | 1 | Tateyama Murodo (BC) |
| **Shizuoka** | 1 | Mt. Fuji (BC) |
| **Gifu** | 2 | Takasu Snow Park & Dynaland, Meiho Ski Resort |
| **Shiga** | 1 | Gransnow Okuibuki |
| **Hyogo** | 1 | Hachi Kita & Hachi Kogen |
| **Tottori** | 1 | Mt. Daisen (BC) |

---

## Roadmap (Planned)

- **Wearable & Garmin Integration (`Spec.md §17`)**:
  - Per-day multi-day GPX splitting, Garmin `Up Ahead` `<sym>`/`<type>` semantic mapping, `<bounds>` metadata, optional Douglas-Peucker track simplification, 3D ski plan GPX enrichment, and optional `.FIT` Course export.
  - Recorded track import for 3D Fly-through replay (speed/slope coloring) and planned-vs-actual elevation profile comparison with `pacePct` calibration.

---

## Quick Start

### Prerequisites
- [Node.js](https://nodejs.org/) 18+ and `npm`

### Installation & Development

```bash
git clone https://github.com/cheanlee0321/3d_ski_resort_map_web.git
cd 3d_ski_resort_map_web
npm install
npm run dev
```

The dev server starts at `http://127.0.0.1:5173` (on Windows, you can also run `start.bat` in the project root).

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the local Vite development server (`127.0.0.1:5173`) |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run build` | Type-check and build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run Vitest regression test suite (19 files / 147 tests) |

### URL Parameters

- Open the Japan-wide Explore & Hiking Planner: `/?view=explore` (or `/explore`, `/plan`)
- Open the Android companion APK download page: `/?view=download` (or `/download`)
- Open a specific resort directly: `/?resort=niseko-united` or `/resorts/niseko-united`
- Open a resort with return-to-map context: `/?resort=niseko-united&from=explore`
- Override UI language: `/?lang=en`, `/?lang=ja`, or `/?lang=zh-TW`
- Hide the web header for Android WebView embedding: `/?embed=android`
- Clean full-bleed mode for headless 3D thumbnail capture: `/?resort=<id>&thumbCapture=1`

---

## Architecture

```text
3d_ski_resort_map_web/
├── index.html                        # SPA entry point
├── src/
│   ├── main.tsx                      # Root React app, dual-engine routing, header tabs, locale & bridge init
│   ├── portal.css                    # Header, prefecture accordion, card grid & weather bar styles
│   ├── planner.css                   # Responsive styles for MapLibre Explore & hiking planner
│   ├── core/
│   │   ├── androidBridge.ts          # window.SkiResortBridge API for Android WebView integration
│   │   └── projection.ts / heightSampler.ts # Projection & DEM sampling utilities
│   ├── types/
│   │   ├── pack.ts                   # TypeScript definitions for ski3d-pack-v1 packs
│   │   └── route.ts                  # Shared route/waypoint/schedule/weather schema
│   ├── data/
│   │   ├── resortsCatalog.json       # 81-resort/BC catalog, camera presets & sample routes
│   │   ├── resortLocations.json      # Generated lat/lon & bot/mid/top elevation index (81 sites)
│   │   ├── resortMetadata.ts         # North-to-South prefecture order, BC set, i18n names & weather slugs
│   │   ├── resortContentI18n.ts      # Localized region, route, view & spot descriptions
│   │   ├── ecmwfWeather.ts           # Open-Meteo ECMWF 14-day resort forecast client + 2h cache
│   │   └── japanPeaksIndex.ts        # Offline index of major Japanese peaks, huts & trailheads
│   ├── planner/
│   │   ├── contourTiles.ts           # Real-time Marching Squares contour:// protocol over Terrarium DEM
│   │   ├── webNavigationEngine.ts    # Browser Geolocation + compass navigation engine
│   │   ├── routeMath.ts              # 3D distance, 3m hysteresis, straight subdivision, pace & multi-day schedule
│   │   ├── solarCalc.ts              # NOAA astronomical sunrise / sunset calculation
│   │   ├── terrariumDem.ts           # AWS Terrarium DEM decoder, bilinear sampler & LRU cache
│   │   ├── trailRouter.ts            # BRouter hiking-mountain + optional ORS + straight fallback
│   │   ├── routeWeather.ts           # Batched Open-Meteo ECMWF hourly route weather client
│   │   ├── gpx.ts                    # GPX 1.1 multi-day export & import parser
│   │   ├── placeSearch.ts            # Local index + Nominatim search + Overpass viewport POIs
│   │   └── routeStorage.ts           # localStorage draft, saved routes library & optional ORS key
│   ├── ui/
│   │   ├── PortalPage.tsx            # Prefecture-grouped resort/BC browser & cross-region search
│   │   ├── WeatherForecastBar.tsx    # Bottom 14-day ECMWF drawer + Windy + snow-forecast links
│   │   ├── ExplorePlannerPage.tsx    # Lazy-loaded MapLibre GL JS Japan map & hiking planner
│   │   ├── DownloadAppPage.tsx       # Companion Android APK download page & QR code
│   │   ├── ResortGpsControl.tsx      # Google Maps-style live GPS control for 3D resort view
│   │   ├── planner/                  # ElevationProfile.tsx (SVG) & RouteWeatherPanel.tsx
│   │   ├── resort/                   # Resort3dViewClean.tsx, SkiResortPlannerOverlay.tsx & semantic styles
│   │   └── i18n.tsx / locales.ts     # Trilingual Context provider & message dictionaries
│   ├── engine/
│   │   ├── skiPlanOverlay.ts         # 3D ski plan drawing, waypoint pins & dual-color navigation ribbon
│   │   ├── teamOverlay.ts            # Real-time team member marker overlay for Android WebView
│   │   └── imageChannelWorker.ts     # Web Worker for image channel extraction
│   └── scene/                        # Clean-room Three.js 3D engine (cleanEngine.ts, terrain.ts, etc.)
├── public/
│   ├── packs/<resort-id>/            # 81 offline 3D packs (573.35 MiB total, all ≤ 10 MiB)
│   ├── pistes/<slug>.json            # Piste & lift GeoJSON bundles
│   └── resorts/3d/                   # 90 front-facing 3D overview thumbnails (1280×694 WebP)
├── scripts/
│   ├── build_resort_pack.py          # GSI DEM + OSM Overpass + 4K AA roads + aerial far-texture pack builder
│   ├── real_vegetation.py            # Plan C real vegetation pipeline (Meta 1m CHM + Sentinel-2 + GSI)
│   ├── rebuild_all_packs.py          # Batch pack rebuilder with --skip-thumbs & size/audit reporting
│   ├── capture_resort_thumbs.mjs     # Headless Chrome CDP 3D thumbnail capture (?thumbCapture=1)
│   ├── generate_resort_locations.mjs # Generates src/data/resortLocations.json from pack manifests
│   └── resorts_config.json           # Resort & BC definitions for batch pack generation
└── docs/
    └── DATA_SCHEMA.md                # Binary DEM, forest grid & JSON schema specification (ski3d-pack-v1)
```

> For detailed module responsibilities, data flow, and Android WebView bridge design, see [architecture.md](architecture.md), [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md), and [Spec.md](Spec.md).

---

## Offline 3D Pack GIS Pipeline

To add new ski resorts / BC zones or regenerate offline packs, use `scripts/build_resort_pack.py` and `scripts/rebuild_all_packs.py`.

### Python Dependencies
```bash
pip install numpy scipy opencv-python Pillow rasterio
```

### Usage
```bash
# Build a single resort with Plan C real vegetation (Meta CHM + Sentinel-2 + GSI)
python scripts/build_resort_pack.py --resort joetsu-kokusai --real-veg

# A French area: OpenStreetMap extracts stand in for Overpass, then a finer forest grid, because the packs are wide
python scripts/osm_extract_to_overpass.py --resort chamonix haute_savoie-latest.osm.pbf valais-latest.osm.pbf valle_aosta-latest.osm.pbf
python scripts/build_resort_pack.py --resort chamonix --real-veg
python scripts/densify_forest.py chamonix

# Batch-rebuild all configured packs while preserving front-facing 3D thumbnails
python scripts/rebuild_all_packs.py --real-veg --skip-thumbs

# Re-capture 1280x694 front-facing 3D overview thumbnails via headless Chrome CDP
node scripts/capture_resort_thumbs.mjs

# Refresh the lightweight coordinate/elevation index for MapLibre
node scripts/generate_resort_locations.mjs
```

The pipeline fetches official GSI DEM5A/DEM10B elevation tiles and `seamlessphoto` aerial imagery, streams Meta 1m Global Canopy Height COG and AWS Sentinel-2 L2A summer/winter bands (`--real-veg`), queries OSM Overpass for pistes, lifts, roads, hiking trails, buildings, POIs, and peaks, bakes 4K anti-aliased roads and aerial far-mountain textures, enforces the **≤ 10 MiB** per-pack ceiling, and registers metadata in `src/data/resortsCatalog.json`.

---

## Data Attribution

All 3D terrain models, trails, and lift layouts are reconstructed from public open datasets for visualization and trip-planning reference only. Always check official resort notices and avalanche bulletins for live snow conditions and openings.

- **Elevation & Aerial Imagery**: [Geospatial Information Authority of Japan (GSI)](https://www.gsi.go.jp/) and AWS Terrain Tiles (Terrarium DEM)
- **Forest Canopy & Satellite Vegetation**: [Meta / WRI Global Canopy Height (1m)](https://registry.opendata.aws/dataforgood-fb-forests/), [Copernicus Sentinel-2 L2A](https://registry.opendata.aws/sentinel-2-l2a-cogs/) (AWS Earth Search), and Ministry of the Environment, Japan
- **Base Maps, Pistes, Lifts, Roads, Trails, Buildings, POIs & Search**: [OpenStreetMap](https://www.openstreetmap.org/) contributors ([ODbL-1.0](https://opendatacommons.org/licenses/odbl/)), Nominatim & Overpass API
- **Extra Lodging**: [Overture Maps](https://overturemaps.org/) places, release 2026-12-16.0, from Meta, Microsoft and others ([CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/)) and Foursquare Open Source Places ([Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)). Built by `scripts/build_lodging.py`.
- **Restaurants**: OpenStreetMap and the same Overture Maps places, merged by `scripts/build_dining.py`. The merged file `src/data/dining.json` is under the ODbL.
- **Trail Routing**: [BRouter](https://brouter.de/) (`hiking-mountain`) and optional [OpenRouteService](https://openrouteservice.org/)
- **Weather Forecast Data**: [Open-Meteo](https://open-meteo.com/) (ECMWF IFS), [Windy](https://www.windy.com/) & [snow-forecast.com](https://www.snow-forecast.com/)
- **Multilingual Place Names**: [Wikidata](https://www.wikidata.org/) (CC0)
- **Typography**: [Archivo](https://github.com/Omnibus-Type/Archivo) by Omnibus-Type via [@fontsource-variable/archivo](https://fontsource.org/fonts/archivo) ([SIL Open Font License 1.1](https://openfontlicense.org/))

---

## License

Original code in this project is licensed under the [GNU General Public License v3.0 (GPL-3.0)](LICENSE). Third-party open datasets and fonts are subject to their respective licenses listed in [Data Attribution](#data-attribution).
© 2026 Che-An Lee
