import XCTest
@testable import SkiResort3D

final class WhatsNewTests: XCTestCase {
    private var defaults: UserDefaults!
    private var suite = ""

    override func setUp() {
        super.setUp()
        suite = "whats-new-\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: suite)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suite)
        super.tearDown()
    }

    func testShownOnceAfterAnUpdate() {
        XCTAssertTrue(WhatsNewHistory.recordLaunch(version: "1.2.0", hasEarlierData: true, defaults: defaults))
        XCTAssertFalse(WhatsNewHistory.recordLaunch(version: "1.2.0", hasEarlierData: true, defaults: defaults))
        XCTAssertTrue(WhatsNewHistory.recordLaunch(version: "1.2.1", hasEarlierData: true, defaults: defaults))
    }

    func testNotShownOnANewInstall() {
        XCTAssertFalse(WhatsNewHistory.recordLaunch(version: "1.2.0", hasEarlierData: false, defaults: defaults))
        XCTAssertFalse(WhatsNewHistory.recordLaunch(version: "1.2.0", hasEarlierData: true, defaults: defaults))
    }

    /// Every release needs its notes in three languages and its art; without them the app shows nothing.
    func testThisVersionHasNotesAndArt() throws {
        let release = try XCTUnwrap(WhatsNewRelease.current, "Add Resources/WhatsNew/<version>.json, -art.jpg and -art-dark.jpg")
        let counts = try ["zh-TW", "ja", "en"].map { code -> Int in
            XCTAssertNotNil(release.notes[code])
            return try XCTUnwrap(release.points(languageCode: code)).count
        }
        XCTAssertGreaterThan(counts[0], 0)
        XCTAssertEqual(Set(counts).count, 1)
        XCTAssertNotNil(release.art(dark: false))
        XCTAssertNotNil(release.art(dark: true))
    }

    /// Both apps must say the same; `scripts/sync_whats_new.py` copies the text from android/.
    func testNotesMatchAndroid() throws {
        let release = try XCTUnwrap(WhatsNewRelease.current)
        let android = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("android/release-notes/\(release.version).json")
        guard let data = try? Data(contentsOf: android) else {
            throw XCTSkip("Needs the whole repository next to ios/")
        }
        XCTAssertEqual(try JSONDecoder().decode([String: String].self, from: data), release.notes)
    }
}
