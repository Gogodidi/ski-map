import XCTest
@testable import SkiResort3D

// Pure-logic tests for the resorts list (NATIVE-SCREENS section 1 rules, download state priority,
// VoiceOver download events, elevation and image sizing). Not run in this change (no xcodebuild).
final class ResortListModelTests: XCTestCase {
    private func resort(_ id: String, region: String, name: String? = nil) -> ResortItem {
        ResortItem(
            id: id,
            nameZh: name ?? id,
            nameJa: name ?? id,
            nameEn: name ?? id,
            subtitle: "",
            regionName: region,
            imagePath: "",
            routeCount: 0,
            aboutResorts: [],
            isBackcountry: false,
            packUrl: "",
            packBundled: false,
            lat: 0,
            lon: 0,
            botEle: 100,
            midEle: 200,
            topEle: 300,
            snowForecastSlugs: []
        )
    }

    private func prefecture(_ name: String, order: Int) -> PrefectureItem {
        PrefectureItem(
            regionName: name, jaName: name, enName: name,
            areaGroup: "", jaAreaGroup: "", enAreaGroup: "", order: order
        )
    }

    private var catalog: IOSResortCatalog {
        IOSResortCatalog(
            schemaVersion: 1,
            packBundleMode: "thin",
            totalResorts: 4,
            bundledPacks: 1,
            prefectures: [prefecture("法國薩瓦", order: 0), prefecture("北海道", order: 1), prefecture("長野縣", order: 2)],
            resorts: [
                resort("paradiski", region: "法國薩瓦", name: "Paradiski"),
                resort("niseko", region: "北海道", name: "Niseko United"),
                resort("rusutsu", region: "北海道", name: "Rusutsu"),
                resort("hakuba", region: "長野縣", name: "Hakuba"),
            ]
        )
    }

    // Rule 1
    func testNilTripIdHidesCard() {
        let layout = ResortListLayout.build(catalog: catalog, searchText: "", tripResortId: nil, nearest: nil)
        XCTAssertNil(layout.tripResort)
        XCTAssertEqual(layout.sections.map(\.id), ["法國薩瓦", "北海道", "長野縣"])
        XCTAssertNil(layout.missingTripId)
    }

    // Rule 2
    func testUnknownTripIdHidesCardAndReportsIt() {
        let layout = ResortListLayout.build(catalog: catalog, searchText: "", tripResortId: "nope", nearest: nil)
        XCTAssertNil(layout.tripResort)
        XCTAssertEqual(layout.missingTripId, "nope")
        XCTAssertEqual(layout.sections.flatMap(\.resorts).count, 4)
    }

    // Rule 3
    func testSearchHidesCardAndKeepsTripResortInResults() {
        let layout = ResortListLayout.build(catalog: catalog, searchText: "para", tripResortId: "paradiski", nearest: nil)
        XCTAssertNil(layout.tripResort)
        XCTAssertEqual(layout.sections.map(\.id), ["法國薩瓦"])
        XCTAssertEqual(layout.sections.first?.resorts.map(\.id), ["paradiski"])
    }

    // Rule 4: trip resort not repeated; empty region dropped; counts follow.
    func testTripResortRemovedFromRegions() {
        let layout = ResortListLayout.build(catalog: catalog, searchText: "", tripResortId: "paradiski", nearest: nil)
        XCTAssertEqual(layout.tripResort?.id, "paradiski")
        XCTAssertEqual(layout.sections.map(\.id), ["北海道", "長野縣"])
        XCTAssertFalse(layout.sections.flatMap(\.resorts).contains { $0.id == "paradiski" })

        let hokkaidoTrip = ResortListLayout.build(catalog: catalog, searchText: "", tripResortId: "niseko", nearest: nil)
        XCTAssertEqual(hokkaidoTrip.sections.first { $0.id == "北海道" }?.resorts.map(\.id), ["rusutsu"])
    }

    // Rule 6
    func testNearestSameAsTripMovesDistanceToCard() {
        let layout = ResortListLayout.build(
            catalog: catalog, searchText: "", tripResortId: "paradiski",
            nearest: (id: "paradiski", distanceKm: 3.2)
        )
        XCTAssertFalse(layout.showsNearestRow)
        XCTAssertEqual(layout.tripDistanceKm, 3.2)
    }

    func testNearestDifferentFromTripShowsRow() {
        let layout = ResortListLayout.build(
            catalog: catalog, searchText: "", tripResortId: "paradiski",
            nearest: (id: "niseko", distanceKm: 1)
        )
        XCTAssertTrue(layout.showsNearestRow)
        XCTAssertNil(layout.tripDistanceKm)
    }

    func testNearestHiddenWhileSearching() {
        let layout = ResortListLayout.build(
            catalog: catalog, searchText: "n", tripResortId: nil,
            nearest: (id: "niseko", distanceKm: 1)
        )
        XCTAssertFalse(layout.showsNearestRow)
    }

    func testNearestShownWhenTripNotConfigured() {
        let layout = ResortListLayout.build(
            catalog: catalog, searchText: "", tripResortId: nil,
            nearest: (id: "paradiski", distanceKm: 1)
        )
        XCTAssertTrue(layout.showsNearestRow)
    }

    func testNoMatchesGivesNoSections() {
        let layout = ResortListLayout.build(catalog: catalog, searchText: "zzz", tripResortId: "paradiski", nearest: nil)
        XCTAssertTrue(layout.sections.isEmpty)
        XCTAssertNil(layout.tripResort)
    }

    func testTripConfigIdExistsInBundledCatalog() {
        guard let id = TripConfig.currentTripResortId else { return }
        XCTAssertTrue(PackRepository().loadCatalog().resorts.contains { $0.id == id })
    }

    // Download state priority: downloading → extracting → failed → updatable → offline → not downloaded.
    func testPackStatePriority() {
        XCTAssertEqual(
            ResortPackState.resolve(status: .downloading(progress: 0.4, downloadedBytes: 4, totalBytes: 10), isUpdatable: true, isOffline: true),
            .downloading(progress: 0.4, downloadedBytes: 4, totalBytes: 10)
        )
        XCTAssertEqual(ResortPackState.resolve(status: .extracting, isUpdatable: true, isOffline: true), .extracting)
        XCTAssertEqual(ResortPackState.resolve(status: .error("x"), isUpdatable: true, isOffline: true), .failed(message: "x"))
        XCTAssertEqual(ResortPackState.resolve(status: .idle, isUpdatable: true, isOffline: true), .updatable)
        XCTAssertEqual(ResortPackState.resolve(status: .idle, isUpdatable: false, isOffline: true), .offline)
        XCTAssertEqual(ResortPackState.resolve(status: .idle, isUpdatable: false, isOffline: false), .notDownloaded)
    }

    func testPercentClampsAndTruncates() {
        XCTAssertEqual(ResortPackState.percent(0.429), 42)
        XCTAssertEqual(ResortPackState.percent(1.5), 100)
        XCTAssertEqual(ResortPackState.percent(-1), 0)
    }

    func testDownloadEvents() {
        XCTAssertEqual(
            ResortDownloadEvent.events(old: ["a": .extracting], new: ["a": .idle]),
            [.finished(resortId: "a")]
        )
        // Cancel is not a finished download.
        XCTAssertEqual(
            ResortDownloadEvent.events(old: ["a": .downloading(progress: 0.5, downloadedBytes: 1, totalBytes: 2)], new: ["a": .idle]),
            []
        )
        XCTAssertEqual(
            ResortDownloadEvent.events(old: ["a": .downloading(progress: 0.5, downloadedBytes: 1, totalBytes: 2)], new: ["a": .error("x")]),
            [.failed(resortId: "a")]
        )
        // An error that stays an error is announced once.
        XCTAssertEqual(ResortDownloadEvent.events(old: ["a": .error("x")], new: ["a": .error("y")]), [])
    }

    func testAvailabilitySnapshot() {
        let availability = ResortPackAvailability(
            resortIds: ["a", "b", "c"],
            isOffline: { $0 != "c" },
            isDownloaded: { $0 == "b" }
        )
        XCTAssertEqual(availability.offline, ["a", "b"])
        XCTAssertEqual(availability.downloaded, ["b"])
    }

    func testElevationRangeWritesUnitOnce() {
        XCTAssertEqual(ResortFormat.elevationRange(bottom: 129, top: 1306, units: .metric), "129–1306 m")
        XCTAssertEqual(ResortFormat.elevationRange(bottom: 100, top: 1000, units: .imperial), "328–3281 ft")
    }

    func testOverviewPixelSizeCoversFrameAndCaps() {
        // iPhone portrait card: 370 × 140 pt at 3x → width-bound, 1110 px.
        XCTAssertEqual(ResortOverviewImageLoader.maxPixelSize(width: 370, height: 140, scale: 3), 1110)
        // Landscape split: 270 × 200 pt at 3x → height-bound (200 × 1280/694 = 368.9 pt) → 1107 px.
        XCTAssertEqual(ResortOverviewImageLoader.maxPixelSize(width: 270, height: 200, scale: 3), 1107)
        // iPad 640 pt wide at 2x would need 1280; anything larger is capped at the source width.
        XCTAssertEqual(ResortOverviewImageLoader.maxPixelSize(width: 640, height: 140, scale: 3), 1280)
        // Download sheet thumbnail 240 × 130 pt at 2x.
        XCTAssertEqual(ResortOverviewImageLoader.maxPixelSize(width: 240, height: 130, scale: 2), 480)
        XCTAssertEqual(ResortOverviewImageLoader.maxPixelSize(width: 0, height: 140, scale: 3), 0)
    }

    func testOverviewPathFallsBackToId() {
        XCTAssertEqual(
            ResortOverviewImageLoader.relativePath(for: resort("niseko", region: "北海道")),
            "WebAssets/resorts/3d/niseko-overview.webp"
        )
    }
}
