import SwiftUI
import XCTest
@testable import SkiResort3D

/// SOS, safety watch and AR must open on top of the 3D map, which is itself a full-screen cover.
@MainActor
final class MapPresentationTests: XCTestCase {
    func testSosOpensOverTheMap() async throws {
        try await check { $0.showSosSheet = true }
    }

    func testWatchOpensOverTheMap() async throws {
        try await check { $0.showWatchSheet = true }
    }

    func testSosOpensFromTheTabs() async throws {
        try await check(openMap: false) { $0.showSosSheet = true }
    }

    private func check(openMap: Bool = true, _ trigger: (MainViewModel) -> Void) async throws {
        let suite = "map-presentation-tests"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let viewModel = MainViewModel(settingsStore: SettingsStore(defaults: defaults))
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene)
        window.rootViewController = UIHostingController(rootView: ContentView().environmentObject(viewModel))
        window.makeKeyAndVisible()
        defer { window.isHidden = true }

        try await Task.sleep(nanoseconds: 1_000_000_000)
        if openMap {
            viewModel.openResort(id: "paradiski", from: "list")
            try await waitForDepth(1, in: window)
        }
        trigger(viewModel)
        try await waitForDepth(openMap ? 2 : 1, in: window)
    }

    private func waitForDepth(_ expected: Int, in window: UIWindow) async throws {
        var depth = 0
        for _ in 0..<50 {
            depth = 0
            var top = window.rootViewController
            while let next = top?.presentedViewController { depth += 1; top = next }
            if depth == expected { return }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        XCTAssertEqual(depth, expected, "presented screens")
    }

    /// The plan panel left open on one map used to cover the next map and the replay.
    @MainActor
    func testOpeningAMapDropsThePlanOfTheOldPage() throws {
        let defaults = try XCTUnwrap(UserDefaults(suiteName: "plan-reset-\(UUID().uuidString)"))
        let viewModel = MainViewModel(settingsStore: SettingsStore(defaults: defaults))
        try XCTSkipUnless(viewModel.packRepository.isPackAvailableOffline(resortId: "paradiski"))
        let plan = [
            RouteWaypoint(id: "a", lat: 45.57, lon: 6.82, ele: 2100),
            RouteWaypoint(id: "b", lat: 45.56, lon: 6.83, ele: 2000),
        ]
        viewModel.skiPlanWaypoints = plan
        viewModel.showSkiPlanPanel = true
        viewModel.openResort(id: "paradiski")
        XCTAssertFalse(viewModel.showSkiPlanPanel)
        XCTAssertTrue(viewModel.skiPlanWaypoints.isEmpty)

        // The same map, still open, keeps the plan being drawn.
        viewModel.skiPlanWaypoints = plan
        viewModel.showSkiPlanPanel = true
        viewModel.openResort(id: "paradiski")
        XCTAssertTrue(viewModel.showSkiPlanPanel)
        XCTAssertEqual(viewModel.skiPlanWaypoints.count, 2)
    }
}
