import XCTest
@testable import SkiResort3D

final class HelpCardTests: XCTestCase {
    private let topics = [
        "resorts", "recording", "routes", "day", "run", "sos", "ar", "team", "rope-ios", "ski-plan", "gps",
    ]

    func testEveryButtonHasACardInEveryLanguage() throws {
        let library = try XCTUnwrap(HelpLibrary.bundled, "WebAssets/help/cards.json is not in the app")
        for topic in topics {
            for language in ["zh-TW", "ja", "en"] {
                let card = try XCTUnwrap(library.card(topic, languageCode: language), "\(topic) \(language)")
                XCTAssertFalse(card.title.isEmpty || card.what.isEmpty || card.how.isEmpty || card.know.isEmpty, topic)
            }
        }
        XCTAssertNil(library.card("no-such-feature", languageCode: "en"))
        XCTAssertEqual(library.card("sos", languageCode: "zh-TW")?.title, "SOS 求救")
    }
}
