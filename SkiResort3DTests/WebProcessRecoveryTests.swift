import XCTest
@testable import SkiResort3D

final class WebProcessRecoveryTests: XCTestCase {
    func testReloadsTwiceThenGivesUp() {
        var recovery = WebProcessRecovery()
        let start = Date(timeIntervalSince1970: 0)
        XCTAssertTrue(recovery.shouldReload(at: start))
        XCTAssertTrue(recovery.shouldReload(at: start.addingTimeInterval(5)))
        XCTAssertFalse(recovery.hasGivenUp)
        XCTAssertFalse(recovery.shouldReload(at: start.addingTimeInterval(10)))
        XCTAssertTrue(recovery.hasGivenUp)
    }

    func testOldReloadsStopCounting() {
        var recovery = WebProcessRecovery()
        let start = Date(timeIntervalSince1970: 0)
        _ = recovery.shouldReload(at: start)
        _ = recovery.shouldReload(at: start.addingTimeInterval(1))
        XCTAssertTrue(recovery.shouldReload(at: start.addingTimeInterval(200)))
    }

    func testFailurePageUsesTheMapLanguageAndLinksBack() throws {
        let url = try XCTUnwrap(URL(string: "skiresort://app/index.html?resort=paradiski&lang=en"))
        let html = WebProcessRecovery.failureHTML(retry: url)
        XCTAssertTrue(html.contains("Reload"))
        XCTAssertTrue(html.contains("resort=paradiski&amp;lang=en"))
    }
}
