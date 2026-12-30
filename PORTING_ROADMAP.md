# Android → iOS Porting Roadmap

Tracks feature parity between `3d_ski_resort_map_android` (Kotlin + Jetpack Compose) and `3d_ski_resort_map_ios` (Swift + SwiftUI).

---

## Phase 1 — Core App & Release Pipeline (Implemented)

- [x] XcodeGen project spec (`project.yml`, iOS 16+, Swift 5.9, zero external dependencies)
- [x] `Info.plist` permissions (Location WhenInUse / Always, Motion/Barometer, background location, `skiresort3d://` URL scheme)
- [x] `scripts/sync_web_assets.py` (thin / dev / full sync from `3d_ski_resort_map_web`, generates `ios_resorts_catalog.json` for 81 resorts & 16 prefectures)
- [x] Dual-engine `WKWebView` pool (`Explore` MapLibre + `Resort` Three.js 3D)
- [x] `WKURLSchemeHandler` (`skiresort://app/...`) serving local downloaded packs first, then bundled `WebAssets/`
- [x] `WKUserScript` shim mapping `window.AndroidHost` to `window.webkit.messageHandlers.iosHost`
- [x] On-demand offline pack manager (`PackDownloadManager` reusing Android `maps-manifest` / `maps-v1`)
- [x] Pure Swift ZIP extractor (`Compression` framework) with SHA-256 verification & zip-slip guard
- [x] Pack update detection (`.sha256` marker) & pack deletion to reclaim storage
- [x] Nearest resort GPS shortcut & prefecture-grouped search across 81 resorts / BC zones
- [x] `CoreLocation` + `CMAltimeter` dual-mode (`ski` / `hike`) background GPS recording
- [x] Actor-isolated `SQLite3` database (`tracks`, `track_points`, `track_segments`)
- [x] Pure Swift `ResortDemGrid` (`uint16` LE bilinear heightmap sampler) & `TrackStatsCalculator`
- [x] GPX 1.1 export via iOS `ShareLink`
- [x] 3D track replay (`ride-replay-v1`) with play/pause & speed controls
- [x] Trilingual (`zh-TW` / `ja` / `en`) & Metric/Imperial settings
- [x] Update checker (`ios_version.json` on `cheanlee0321/3d_ski_resort_map_ios-releases`)
- [x] Unit tests (`GeoAndDemTests`, `TrackStatsAndGpxTests`, `ZipAndUpdateTests`)
- [x] macOS build script (`scripts/build_ios.sh`), GitHub Actions CI (`.github/workflows/build-and-release-ios.yml`), Windows trigger script (`scripts/publish_ios.py`)

---

## Phase 2 — Advanced Features (Planned)

- [ ] **Navigation Engine**: Turn-by-turn / waypoint route following overlay (`SkiPlanPanel` + collapsible `NavigationHud` + off-route haptic alerts)
- [ ] **Track Charts & File Import**: Swift Charts elevation/speed profiles, GPX / FIT / TCX file importer
- [ ] **Relive Video Export Bridge**: Native media picker (`PhotosUI`), project SQLite table, streaming chunk export
- [ ] **Team Sharing & Live Location**: Firebase iOS SDK (Auth / Firestore / RTDB / Storage / Messaging), Sign in with Apple / Google, 6-char invite code & QR scanner (`AVFoundation`), multi-user replay merger
- [ ] **AR Peak Finder**: `ARKit` + `CoreMotion` horizon peak overlay
- [ ] **BLE Safety Rope**: `CoreBluetooth` peer discovery & proximity alert state machine
- [ ] **Emergency SOS & Watch Session**: Resort emergency directory, SMS/coordinate composer, overdue reminder `UNUserNotificationCenter` local notifications
- [ ] **App Store / TestFlight Signing Automation**: CI certificate & provisioning profile secrets + `ExportOptions.plist`
