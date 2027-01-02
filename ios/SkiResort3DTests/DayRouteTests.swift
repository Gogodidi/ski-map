import JavaScriptCore
import WebKit
import XCTest
@testable import SkiResort3D

@MainActor
final class DayRouteTests: XCTestCase {
    private func store(live: String) -> String {
        #"{"v":1,"savedAt":1000,"routes":[{"id":"r1","name":"藍線 \"一日\"\u2028"}],"live":\#(live)}"#
    }

    private let live = #"{"routeId":"r1","title":"藍線一日","resortId":"paradiski","stops":[],"start":null,"end":null,"at":0,"from":null,"startedAt":1,"until":2000,"now":"Transarc","next":"Arpette"}"#

    private func defaults() throws -> UserDefaults {
        let name = "DayRouteTests"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
        defaults.removePersistentDomain(forName: name)
        return defaults
    }

    func testStoreKeepsTheTextAndReadsTheLiveRoute() throws {
        let defaults = try defaults()
        let routes = DayRouteStore(defaults: defaults)
        XCTAssertNil(routes.live)
        let json = store(live: live)
        routes.save(json)
        XCTAssertEqual(routes.live?.resortId, "paradiski")

        let reopened = DayRouteStore(defaults: defaults)
        XCTAssertEqual(reopened.json, json)
        XCTAssertEqual(reopened.live, routes.live)

        reopened.save("not json")
        XCTAssertEqual(reopened.json, json)
        reopened.save(store(live: "null"))
        XCTAssertNil(reopened.live)
    }

    func testTheShortcutEndsWithTheDay() throws {
        let route = try XCTUnwrap(DayRouteStore.readLive(store(live: live)))
        XCTAssertTrue(route.isActive(at: Date(timeIntervalSince1970: 1.9)))
        XCTAssertFalse(route.isActive(at: Date(timeIntervalSince1970: 2)))
    }

    func testShortcutWords() {
        let strings = AppStrings(code: "en")
        XCTAssertEqual(strings.todayRouteStops(now: "Transarc", next: "Arpette", title: "Blue day"), "Transarc → Arpette")
        XCTAssertEqual(strings.todayRouteStops(now: "Arpette", next: "", title: "Blue day"), "Arpette")
        XCTAssertEqual(strings.todayRouteStops(now: "", next: "", title: "Blue day"), "Blue day")
    }

    func testPageReceivesExactlyTheSavedText() throws {
        let json = store(live: live)
        let context = try XCTUnwrap(JSContext())
        context.evaluateScript("var got = null; var window = { SkiResortBridge: { setDayRoutes: function(j) { got = j; } } };")
        context.evaluateScript(try XCTUnwrap(WebViewBridgeHandler.dayRoutesScript(json)))
        XCTAssertEqual(context.evaluateScript("got")?.toString(), json)
    }

    func testPageMessageReachesTheCallback() {
        XCTAssertTrue(WebViewBridgeHandler.androidHostShimScript.contains("onDayRoutesChanged: function(json)"))
        let bridge = WebViewBridgeHandler()
        var got: String?
        bridge.callbacks = WebHostCallbacks(onDayRoutesChanged: { got = $0 })
        bridge.handle(type: "onDayRoutesChanged", body: ["json": "{}"])
        XCTAssertEqual(got, "{}")
    }
}
