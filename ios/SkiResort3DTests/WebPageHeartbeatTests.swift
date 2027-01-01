import WebKit
import XCTest
@testable import SkiResort3D

final class WebPageHeartbeatTests: XCTestCase {
    private let start = Date(timeIntervalSince1970: 1_000)

    func testSilentPageBecomesUnresponsiveAfterTimeout() {
        var beat = WebPageHeartbeat()
        XCTAssertNotNil(beat.tick(at: start))
        XCTAssertNil(beat.tick(at: start.addingTimeInterval(2)))
        XCTAssertTrue(beat.isResponsive)
        XCTAssertNil(beat.tick(at: start.addingTimeInterval(3)))
        XCTAssertFalse(beat.isResponsive)
    }

    func testAnswerRestoresThePage() throws {
        var beat = WebPageHeartbeat()
        let number = try XCTUnwrap(beat.tick(at: start))
        _ = beat.tick(at: start.addingTimeInterval(10))
        beat.answered(number)
        XCTAssertTrue(beat.isResponsive)
        XCTAssertNotNil(beat.tick(at: start.addingTimeInterval(11)))
    }

    func testTimeInTheBackgroundDoesNotCount() throws {
        var beat = WebPageHeartbeat()
        let old = try XCTUnwrap(beat.tick(at: start))
        beat.restart()
        XCTAssertNotNil(beat.tick(at: start.addingTimeInterval(600)))
        XCTAssertTrue(beat.isResponsive)
        beat.answered(old)
        XCTAssertNil(beat.tick(at: start.addingTimeInterval(601)), "a late answer must not close the new question")
    }

    /// The native top bar is gone, so the bundled page has to draw back and SOS itself.
    func testBundledPageSpeaksTheBridgeTheAppExpects() throws {
        guard ResortWebChrome.usesWebChrome else { return }
        let resources = try XCTUnwrap(Bundle(for: WebViewPool.self).resourceURL)
        let files = FileManager.default.enumerator(at: resources, includingPropertiesForKeys: nil)?
            .compactMap { $0 as? URL }.filter { $0.pathExtension == "js" } ?? []
        XCTAssertFalse(files.isEmpty)
        let found = files.contains { (try? String(contentsOf: $0, encoding: .utf8))?.contains("onChromeReady") == true }
        XCTAssertTrue(found, "web bundle is older than bridge v2")
    }
}
