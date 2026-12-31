# 3D Ski Resort (iOS)

Native **Swift + SwiftUI** iOS companion app (`app.skiresort3d.ios`) for **3D Ski Resort Map**, reusing 100% of the [3D Ski Resort Map Web](../3d_ski_resort_map_web) **Three.js offline 3D ski resort packs** and **MapLibre GL JS Japan-wide hiking planner** inside a dual-engine `WKWebView` (`WKURLSchemeHandler` + `window.AndroidHost` JS shim).

> Zero external SPM / CocoaPods dependencies in Phase 1 for fast, reliable GitHub Actions (`macos-latest`) CI builds.
> See [IOS_DISTRIBUTION_PLAN.md](IOS_DISTRIBUTION_PLAN.md) for release repo setup & sideload instructions, and [PORTING_ROADMAP.md](PORTING_ROADMAP.md) for Android → iOS feature parity tracking.

---

## Phase 1 Features

- **4 Bottom Tabs**:
  - **Resorts 3D**: Prefecture-grouped list of **81 Japanese ski resorts & BC backcountry zones** (16 prefectures, North to South), search, nearest-resort GPS shortcut, and on-demand offline 3D pack download / SHA-256 verification / update / delete (`PackDownloadManager`, sharing Android's `maps-manifest` packs).
  - **Explore**: Persistent `WKWebView` hosting the shared **MapLibre GL JS** Japan-wide planner with live GPS location injection and one-tap jump to offline 3D resort packs.
  - **Records**: Dual-mode (`ski` / `hike`) background GPS + barometer (`CMAltimeter`) recording, SQLite persistence (`SkiResortDatabase`), native Swift `TrackStatsCalculator` (DEM bilinear correction + run/lift/walk/idle & moving/rest segmentation), GPX 1.1 export (`ShareLink`), and 3D track replay (`ride-replay-v1`).
  - **Team**: Phase 2 roadmap summary placeholder.
- **Trilingual & Metric/Imperial UI**: Traditional Chinese (`zh-TW`), Japanese (`ja`), and English (`en`).
- **Update Checker**: Checks `cheanlee0321/3d_ski_resort_map_ios-releases/releases/latest/download/ios_version.json` with 24-hour cooldown and skip-build persistence.

---

## Project Structure

```text
3d_ski_resort_map_ios/
├── project.yml                                # XcodeGen spec (Swift 5.9, iOS 16+)
├── SkiResort3D/
│   ├── Info.plist
│   ├── Sources/
│   │   ├── App/           (SkiResort3DApp.swift, AppStrings.swift)
│   │   ├── Models/        (AppSettings, CatalogModels, TrackModels)
│   │   ├── Geo/           (GeoUtils, DemElevationSampler)
│   │   ├── Data/          (ZipExtractor, PackRepository, PackDownloadManager, AppUpdateManager, SkiResortDatabase)
│   │   ├── Tracking/      (TrackStatsCalculator, GpxSerializer, LocationRecordingManager)
│   │   ├── WebView/       (AssetSchemeHandler, WebViewBridge, SkiResortWebView)
│   │   ├── ViewModels/    (MainViewModel)
│   │   └── UI/            (ContentView, ResortsListView, Resort3DView, ExploreView, RecordsView, TeamPlaceholderView, SettingsView)
│   └── Resources/         (gitignored; populated by scripts/sync_web_assets.py)
│       ├── WebAssets/
│       └── Catalog/ios_resorts_catalog.json
├── SkiResort3DTests/      (GeoAndDemTests, TrackStatsAndGpxTests, ZipAndUpdateTests)
├── scripts/
│   ├── sync_web_assets.py # Sync web dist & generate ios_resorts_catalog.json
│   ├── build_ios.sh       # macOS / CI XcodeGen + xcodebuild + IPA + ios_version.json
│   └── publish_ios.py     # Windows-friendly web build, sync, version bump & CI trigger
└── .github/workflows/
    └── build-and-release-ios.yml
```

---

## Quick Start

### 1. Sync Web Assets (Windows or macOS)

```powershell
python scripts/sync_web_assets.py --mode thin
```

### 2. Build Locally on macOS

```bash
brew install xcodegen
./scripts/build_ios.sh --signing-mode unsigned --test
```

Outputs:
- `build/SkiResort3D-unsigned.ipa`
- `build/ios_version.json`

### 3. Build & Publish from Windows via GitHub Actions

```powershell
# Preview version bump & CI dispatch plan
python scripts/publish_ios.py --dry-run

# Sync web assets, bump project.yml, and trigger macos-latest workflow
python scripts/publish_ios.py --tag v1.0.0 --release-notes "Initial Phase 1 release"
```

---

## Tech Stack

- **UI & Architecture**: Swift 5.9, SwiftUI (iOS 16+), XcodeGen
- **Map Bridge**: `WKWebView`, `WKURLSchemeHandler` (`skiresort://app/...`), `WKUserScript` (`window.AndroidHost` shim)
- **Sensors & Geo**: `CoreLocation`, `CoreMotion` (`CMAltimeter`), custom `uint16` bilinear DEM sampler
- **Persistence & Security**: `SQLite3` (actor-isolated), `CryptoKit` (SHA-256), `Compression` (ZIP deflate extractor with zip-slip protection)

---

## License

Original code in this project is licensed under the [GNU General Public License v3.0 (GPL-3.0)](LICENSE).
© 2026 Che-An Lee
