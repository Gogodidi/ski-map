import XCTest
import WebKit
import JavaScriptCore
@testable import SkiResort3D

/// Bridge v2 (design/BRIDGE.md): onBack, onOpenAr, onChromeReady, the v2 layout object,
/// and the resort web view's chromeReady state.
@MainActor
final class WebChromeBridgeV2Tests: XCTestCase, WKNavigationDelegate {
    private var loadExpectation: XCTestExpectation?

    // MARK: shim

    func testShimDefinesV2Functions() {
        let shim = WebViewBridgeHandler.androidHostShimScript
        XCTAssertTrue(shim.contains("onBack: function() { post('onBack'); }"))
        XCTAssertTrue(shim.contains("onOpenAr: function() { post('onOpenAr'); }"))
        XCTAssertTrue(shim.contains("onChromeReady: function(ready) { post('onChromeReady', { ready: ready === true }); }"))
        // Existing functions stay.
        XCTAssertTrue(shim.contains("onOpenSos: function() { post('onOpenSos'); }"))
        XCTAssertTrue(shim.contains("onOpenSkiPlan: function() { post('onOpenSkiPlan'); }"))
    }

    func testShimIsValidJavaScript() throws {
        let context = try XCTUnwrap(JSContext())
        var exception: String?
        context.exceptionHandler = { _, value in exception = value?.toString() }
        context.evaluateScript("var window = {};")
        context.evaluateScript(WebViewBridgeHandler.androidHostShimScript)
        XCTAssertNil(exception)
        for name in ["onBack", "onOpenAr", "onOpenTeam", "onChromeReady", "onStayPicked", "onStayChanged", "onOpenSos", "onOpenSkiPlan"] {
            XCTAssertEqual(context.evaluateScript("typeof window.AndroidHost.\(name)")?.toString(), "function", name)
        }
        // Without webkit.messageHandlers the calls must not throw.
        context.evaluateScript("window.AndroidHost.onBack(); window.AndroidHost.onChromeReady(true);")
        XCTAssertNil(exception)
    }

    // MARK: messages → callbacks

    func testStayPickedGivesThePlaceOrNothing() {
        let bridge = WebViewBridgeHandler()
        var picked: [String] = []
        var changed: [String] = []
        bridge.callbacks = WebHostCallbacks(
            onStayPicked: { picked.append($0) },
            onStayChanged: { changed.append($0 + $1) }
        )
        bridge.handle(type: "onStayPicked", body: ["type": "onStayPicked", "json": "{\"name\":\"Yama Lodge\"}"])
        bridge.handle(type: "onStayPicked", body: ["type": "onStayPicked"])
        bridge.handle(type: "onStayChanged", body: ["type": "onStayChanged", "resortId": "madarao", "json": "{}"])
        XCTAssertEqual(changed, ["madarao{}"])
        XCTAssertEqual(picked, ["{\"name\":\"Yama Lodge\"}", ""])
    }

    func testV2MessagesFireCallbacks() {
        let bridge = WebViewBridgeHandler()
        var backCount = 0
        var arCount = 0
        var readyValues: [Bool] = []
        bridge.callbacks = WebHostCallbacks(
            onBack: { backCount += 1 },
            onOpenAr: { arCount += 1 },
            onChromeReady: { readyValues.append($0) }
        )

        bridge.handle(type: "onBack", body: ["type": "onBack"])
        bridge.handle(type: "onOpenAr", body: ["type": "onOpenAr"])
        // WebKit delivers JS booleans as NSNumber.
        bridge.handle(type: "onChromeReady", body: ["type": "onChromeReady", "ready": NSNumber(value: true)])
        bridge.handle(type: "onChromeReady", body: ["type": "onChromeReady", "ready": false])
        bridge.handle(type: "onChromeReady", body: ["type": "onChromeReady"])

        XCTAssertEqual(backCount, 1)
        XCTAssertEqual(arCount, 1)
        XCTAssertEqual(readyValues, [true, false, false])
    }

    func testV2MessagesRoundTripThroughWebView() async throws {
        let bridge = WebViewBridgeHandler()
        let back = expectation(description: "onBack")
        let ar = expectation(description: "onOpenAr")
        let ready = expectation(description: "onChromeReady(true)")
        var readyValue: Bool?
        bridge.callbacks = WebHostCallbacks(
            onBack: { back.fulfill() },
            onOpenAr: { ar.fulfill() },
            onChromeReady: { value in
                readyValue = value
                ready.fulfill()
            }
        )

        let controller = WKUserContentController()
        controller.addUserScript(WKUserScript(
            source: WebViewBridgeHandler.androidHostShimScript,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        controller.add(bridge, name: WebViewBridgeHandler.handlerName)
        let config = WKWebViewConfiguration()
        config.userContentController = controller
        let webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: config)
        webView.navigationDelegate = self

        loadExpectation = expectation(description: "page loaded")
        webView.loadHTMLString("<!doctype html><title>t</title>", baseURL: nil)
        // The app behind the tests is loading two 3D maps, so even an empty page took 3 to 7 s on GitHub's Macs.
        // Same as in WebViewBridgeRegressionTests: on a busy GitHub Mac, the web process alone has taken 28 s to start.
        await fulfillment(of: [loadExpectation!], timeout: 180)

        _ = try await webView.evaluateJavaScript(
            "window.AndroidHost.onBack(); window.AndroidHost.onOpenAr(); window.AndroidHost.onChromeReady(true); true;"
        )
        await fulfillment(of: [back, ar, ready], timeout: 5)
        XCTAssertEqual(readyValue, true)
    }

    // MARK: v2 layout

    func testChromeLayoutScriptCarriesV2AndLegacyFields() {
        let layout = ResortChromeLayout(top: 120.2, bottom: 88, sheet: .hidden, legacyContent: 128.2)
        XCTAssertEqual(
            WebViewBridgeHandler.chromeLayoutScript(layout),
            "window.skiResortApp = { v: 2, top: 121, bottom: 88, sheet: 'hidden', "
                + "row: 0, side: 0, content: 129, inline: false }; "
                + "window.dispatchEvent(new Event('skiresort:chrome'));"
        )
    }

    func testChromeLayoutDefaultsMatchBridgeSpec() throws {
        let app = try evaluateLayout(.none)
        XCTAssertEqual(app["v"] as? Int, 2)
        XCTAssertEqual(app["top"] as? Int, 0)
        XCTAssertEqual(app["bottom"] as? Int, 0)
        XCTAssertEqual(app["sheet"] as? String, "auto")
        XCTAssertEqual(app["event"] as? String, "skiresort:chrome")
    }

    func testChromeLayoutStaysReadableByOldPages() throws {
        // Old pages drop the object unless row, side and content are numbers in 0...300. They do not
        // read `top`, which must be able to pass 300: the navigation prompt reaches about 320.
        let layout = ResortChromeLayout(top: 900, bottom: 5000, sheet: .auto, legacyContent: -20)
        let app = try evaluateLayout(layout)
        XCTAssertEqual(app["top"] as? Int, 600)
        XCTAssertEqual(app["content"] as? Int, 0)
        XCTAssertEqual(app["row"] as? Int, 0)
        XCTAssertEqual(app["side"] as? Int, 0)
        XCTAssertEqual(app["inline"] as? Bool, false)
        XCTAssertEqual(app["bottom"] as? Int, 2000)
        XCTAssertEqual(app["legacyValid"] as? Bool, true)

        let nan = try evaluateLayout(ResortChromeLayout(top: .nan, bottom: .infinity, sheet: .auto, legacyContent: .nan))
        XCTAssertEqual(nan["top"] as? Int, 0)
        XCTAssertEqual(nan["bottom"] as? Int, 0)
        XCTAssertEqual(nan["content"] as? Int, 0)
    }

    func testPoolMergesLayoutParts() {
        let pool = WebViewPool()
        pool.updateResortLayout(top: 140)
        pool.updateResortLayout(bottom: 220, sheet: .hidden)
        XCTAssertEqual(pool.currentResortLayout, ResortChromeLayout(top: 140, bottom: 220, sheet: .hidden, legacyContent: 0))
        pool.updateResortLayout(bottom: 0, sheet: .auto)
        XCTAssertEqual(pool.currentResortLayout.top, 140)
        XCTAssertEqual(pool.currentResortLayout.sheet, .auto)

        // What Resort3DView sends when it closes.
        pool.updateResortLayout(top: 0, bottom: 0, sheet: .auto, legacyContent: 0)
        XCTAssertEqual(pool.currentResortLayout, .none)
    }

    // MARK: chromeReady state

    func testChromeReadyFollowsBridgeAndStillForwardsCallback() {
        let pool = WebViewPool()
        var forwarded: [Bool] = []
        _ = pool.acquire(slot: .resort, url: resortURL("niseko-united"), callbacks: WebHostCallbacks(
            onChromeReady: { forwarded.append($0) }
        ))
        drainMainQueue()
        XCTAssertFalse(pool.resortChromeReady)

        pool.resortBridge.handle(type: "onChromeReady", body: ["ready": true])
        XCTAssertTrue(pool.resortChromeReady)
        pool.resortBridge.handle(type: "onChromeReady", body: ["ready": false])
        XCTAssertFalse(pool.resortChromeReady)
        XCTAssertEqual(forwarded, [true, false])
    }

    func testChromeReadyResetsWhenProcessEnds() {
        let pool = WebViewPool()
        let webView = pool.acquire(slot: .resort, url: resortURL("niseko-united"), callbacks: WebHostCallbacks())
        drainMainQueue()
        // First two ends reload the page; the third shows the failure page. All must reset.
        for attempt in 1...3 {
            pool.setResortChromeReady(true)
            pool.webViewWebContentProcessDidTerminate(webView)
            XCTAssertFalse(pool.resortChromeReady, "attempt \(attempt)")
        }
    }

    func testChromeReadyResetsOnlyWhenANewPageLoads() {
        let pool = WebViewPool()
        let url = resortURL("niseko-united")
        _ = pool.acquire(slot: .resort, url: url, callbacks: WebHostCallbacks())
        drainMainQueue()
        pool.setResortChromeReady(true)

        // Reopening the same page reuses the web view; the page will not report again.
        _ = pool.acquire(slot: .resort, url: url, callbacks: WebHostCallbacks())
        XCTAssertTrue(pool.resortChromeReady)

        _ = pool.acquire(slot: .resort, url: resortURL("hakuba-happo-one"), callbacks: WebHostCallbacks())
        drainMainQueue()
        XCTAssertFalse(pool.resortChromeReady)
    }

    func testExploreWebViewDoesNotTouchResortChromeReady() {
        let pool = WebViewPool()
        _ = pool.acquire(slot: .resort, url: resortURL("niseko-united"), callbacks: WebHostCallbacks())
        drainMainQueue()
        pool.setResortChromeReady(true)
        let explore = pool.acquire(
            slot: .explore,
            url: PackRepository.buildWebAssetURL(view: .explore, localeCode: "zh-TW"),
            callbacks: WebHostCallbacks()
        )
        pool.webViewWebContentProcessDidTerminate(explore)
        XCTAssertTrue(pool.resortChromeReady)
    }

    // MARK: helpers

    /// Lets blocks already queued on the main queue (the pool's deferred reset) run.
    private func drainMainQueue() {
        let drained = expectation(description: "main queue drained")
        DispatchQueue.main.async { drained.fulfill() }
        wait(for: [drained], timeout: 2)
    }

    private func resortURL(_ id: String) -> URL {
        PackRepository.buildWebAssetURL(view: .resort, resortId: id, localeCode: "zh-TW")
    }

    /// Runs the layout script in JavaScriptCore with a stub window and returns what the page
    /// would read, plus whether the old page's validator (Resort3dViewClean.tsx) accepts it.
    private func evaluateLayout(_ layout: ResortChromeLayout) throws -> [String: Any] {
        let context = try XCTUnwrap(JSContext())
        var exception: String?
        context.exceptionHandler = { _, value in exception = value?.toString() }
        context.evaluateScript("""
        var window = { dispatchEvent: function(e) { window.lastEvent = e.type; } };
        function Event(type) { this.type = type; }
        """)
        context.evaluateScript(WebViewBridgeHandler.chromeLayoutScript(layout))
        let result = context.evaluateScript("""
        (function() {
          var t = window.skiResortApp;
          var ok = function(n) { return typeof n === 'number' && isFinite(n) && n >= 0 && n <= 300; };
          return {
            v: t.v, top: t.top, bottom: t.bottom, sheet: t.sheet,
            row: t.row, side: t.side, content: t.content, inline: t.inline,
            event: window.lastEvent,
            legacyValid: ok(t.row) && ok(t.side) && ok(t.content)
          };
        })()
        """)
        XCTAssertNil(exception)
        return try XCTUnwrap(result?.toDictionary() as? [String: Any])
    }

    nonisolated func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        Task { @MainActor in
            self.loadExpectation?.fulfill()
            self.loadExpectation = nil
        }
    }
}
