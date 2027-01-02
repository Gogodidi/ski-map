import XCTest
@testable import SkiResort3D

final class PermissionTextTests: XCTestCase {
    /// The system shows these texts itself, so they have to follow the phone's language, not the app's own strings.
    func testEveryPermissionIsExplainedInEachLanguage() throws {
        let keys = try XCTUnwrap(Bundle.main.infoDictionary).keys.filter { $0.hasSuffix("UsageDescription") }
        XCTAssertFalse(keys.isEmpty)
        for language in ["zh-Hant", "ja", "en"] {
            let path = try XCTUnwrap(Bundle.main.path(forResource: "InfoPlist", ofType: "strings", inDirectory: nil, forLocalization: language), language)
            let texts = try XCTUnwrap(NSDictionary(contentsOfFile: path) as? [String: String], language)
            XCTAssertEqual(Set(texts.keys), Set(keys), language)
        }
    }
}
