import XCTest
@testable import SkiResort3D

final class HelpCardTests: XCTestCase {
    private let topics = [
        "safe-return-ios", "resorts", "recording", "routes", "day", "run", "sos", "ar", "team", "rope-ios", "ski-plan", "gps", "leaderboard", "trips", "meetup", "garmin",
    ]

    func testEveryButtonHasACardInEveryLanguage() throws {
        let library = try XCTUnwrap(HelpLibrary.bundled, "WebAssets/help/cards.json is not in the app")
        for topic in topics {
            for language in ["zh-TW", "ja", "en", "fr"] {
                let card = try XCTUnwrap(library.card(topic, languageCode: language), "\(topic) \(language)")
                XCTAssertFalse(card.title.isEmpty || card.what.isEmpty || card.how.isEmpty || card.know.isEmpty, topic)
            }
        }
        XCTAssertNil(library.card("no-such-feature", languageCode: "en"))
        XCTAssertEqual(library.card("sos", languageCode: "zh-TW")?.title, "SOS 求救")
        // The card names the time after which family's page says "overdue"
        let safeReturn = try XCTUnwrap(library.card("safe-return-ios", languageCode: "en"))
        XCTAssertTrue(safeReturn.know.contains { $0.contains("\(FamilyWatchSharing.graceMinutes) minutes") })
    }
}
