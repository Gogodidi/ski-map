import XCTest
@testable import SkiResort3D

final class ParadiskiTests: XCTestCase {
    func testFrenchEmergencyNumbersReplaceJapaneseOnes() {
        let phones = ResortEmergencyDirectory.contacts(for: "paradiski").map(\.phone)
        XCTAssertEqual(phones, ["+33479078566", "+33479096760", "112"])
        XCTAssertEqual(ResortEmergencyDirectory.contacts(for: "naeba").map(\.phone), ["110", "119"])
        XCTAssertEqual(ResortEmergencyDirectory.contacts(for: nil).first?.phone, "112")
    }

    func testParadiskiPackIsBundled() {
        let repo = PackRepository()
        XCTAssertEqual(repo.loadCatalog().resorts.first { $0.id == "paradiski" }?.packBundled, true)
        XCTAssertNotNil(repo.readPackAsset(resortId: "paradiski", relativePath: "near.bin"))
    }
}
