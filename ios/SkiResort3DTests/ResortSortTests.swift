import XCTest
@testable import SkiResort3D

final class ResortSortTests: XCTestCase {
    private func resort(_ id: String, region: String, bottom: Double, top: Double, lat: Double) -> ResortItem {
        ResortItem(
            id: id, nameZh: id, nameJa: id, nameEn: id, subtitle: "", regionName: region, imagePath: "",
            routeCount: 0, aboutResorts: [], isBackcountry: false, packUrl: "", packBundled: false,
            lat: lat, lon: 0, botEle: bottom, midEle: 0, topEle: top, snowForecastSlugs: []
        )
    }

    private var catalog: IOSResortCatalog {
        func region(_ name: String, _ order: Int) -> PrefectureItem {
            PrefectureItem(regionName: name, jaName: name, enName: name, areaGroup: "", jaAreaGroup: "", enAreaGroup: "", order: order)
        }
        return IOSResortCatalog(
            schemaVersion: 1, packBundleMode: "thin", totalResorts: 4, bundledPacks: 0,
            prefectures: [region("A", 0), region("B", 1)],
            resorts: [
                resort("rusutsu", region: "A", bottom: 400, top: 994, lat: 3),
                resort("Niseko", region: "A", bottom: 250, top: 1200, lat: 1),
                resort("hakuba", region: "B", bottom: 760, top: 1831, lat: 9),
                resort("appi", region: "B", bottom: 500, top: 1094, lat: 5),
            ]
        )
    }

    private func layout(_ sort: ResortSortContext, search: String = "", trip: String? = nil) -> ResortListLayout {
        ResortListLayout.build(
            catalog: catalog, searchText: search, tripResortId: trip,
            nearest: sort.origin == nil ? nil : (id: "Niseko", distanceKm: 1), sort: sort
        )
    }

    private func ids(_ layout: ResortListLayout) -> [[String]] {
        layout.sections.map { $0.resorts.map(\.id) }
    }

    func testRecentComesFirstNewestFirstAndOthersKeepRegionOrder() {
        let result = layout(ResortSortContext(mode: .recent, recentIds: ["hakuba", "removed-resort", "rusutsu"]))
        XCTAssertEqual(result.sections.map(\.kind), [.recent, .others])
        XCTAssertEqual(ids(result), [["hakuba", "rusutsu"], ["Niseko", "appi"]])
        XCTAssertEqual(layout(ResortSortContext(mode: .recent)).sections.map(\.kind), [.others])
    }

    func testOtherOrders() {
        let downloaded = layout(ResortSortContext(mode: .downloaded, offlineIds: ["Niseko", "appi"]))
        XCTAssertEqual(downloaded.sections.map(\.kind), [.downloaded, .notDownloaded])
        XCTAssertEqual(ids(downloaded), [["Niseko", "appi"], ["rusutsu", "hakuba"]])
        XCTAssertEqual(ids(layout(ResortSortContext(mode: .name))), [["appi", "hakuba", "Niseko", "rusutsu"]])
        // rusutsu and appi both drop 594 m and keep the region order.
        XCTAssertEqual(ids(layout(ResortSortContext(mode: .verticalDrop))), [["hakuba", "Niseko", "rusutsu", "appi"]])
    }

    func testNearestUsesTheLocationAndKeepsRegionOrderWithoutOne() {
        let located = layout(ResortSortContext(mode: .nearest, origin: (lat: 0, lon: 0)), trip: "hakuba")
        XCTAssertEqual(ids(located), [["Niseko", "rusutsu", "appi"]])
        XCTAssertFalse(located.showsNearestRow)
        XCTAssertEqual(located.tripDistanceKm ?? 0, 1000.75, accuracy: 1)
        XCTAssertEqual(ids(layout(ResortSortContext(mode: .nearest))), [["rusutsu", "Niseko", "hakuba", "appi"]])
    }

    func testSearchAndTripCardWorkInEveryOrder() {
        for mode in ResortSortMode.allCases {
            let all = layout(ResortSortContext(mode: mode, recentIds: ["appi"]), trip: "appi")
            XCTAssertEqual(all.tripResort?.id, "appi")
            XCTAssertEqual(Set(ids(all).flatMap { $0 }), ["rusutsu", "Niseko", "hakuba"])
            let found = layout(ResortSortContext(mode: mode, recentIds: ["appi"]), search: "app", trip: "appi")
            XCTAssertEqual(ids(found), [["appi"]])
        }
    }

    @MainActor
    func testStoreRemembersOrderAndRecentResorts() {
        let suite = "ResortSortTests"
        let defaults = UserDefaults(suiteName: suite)!
        defaults.removePersistentDomain(forName: suite)
        defer { defaults.removePersistentDomain(forName: suite) }

        let store = ResortSortStore(defaults: defaults)
        XCTAssertEqual(store.mode, .region)
        XCTAssertEqual(store.recentIds, [])
        store.mode = .recent
        ["a", "b", "a"].forEach(store.markViewed)

        let reopened = ResortSortStore(defaults: defaults)
        XCTAssertEqual(reopened.mode, .recent)
        XCTAssertEqual(reopened.recentIds, ["a", "b"])

        (0..<30).forEach { store.markViewed("r\($0)") }
        XCTAssertEqual(store.recentIds.count, ResortSortStore.recentLimit)
        XCTAssertEqual(store.recentIds.first, "r29")

        defaults.set("future", forKey: "skiresort3d.ios.resortSort.v1")
        XCTAssertEqual(ResortSortStore(defaults: defaults).mode, .region)
    }

    func testDistanceDropsDecimalsFromTenUp() {
        XCTAssertEqual(ResortFormat.distance(km: 0.85, units: .metric), "850 m")
        XCTAssertEqual(ResortFormat.distance(km: 1, units: .metric), "1.0 km")
        XCTAssertEqual(ResortFormat.distance(km: 9.44, units: .metric), "9.4 km")
        XCTAssertEqual(ResortFormat.distance(km: 9.97, units: .metric), "10 km")
        XCTAssertEqual(ResortFormat.distance(km: 9191.2, units: .metric), "9191 km")
        XCTAssertEqual(ResortFormat.distance(km: 9191.2, units: .imperial), "5711 mi")
        XCTAssertEqual(ResortFormat.distance(km: 0.2, units: .imperial), "656 ft")
    }

    /// Android saves the same names.
    func testRawValuesMatchAndroid() {
        XCTAssertEqual(
            ResortSortMode.allCases.map(\.rawValue),
            ["region", "recent", "nearest", "downloaded", "name", "verticalDrop"]
        )
    }
}
