import XCTest
@testable import SkiResort3D

final class ParadiskiTests: XCTestCase {
    func testFrenchEmergencyNumbersReplaceJapaneseOnes() {
        let phones = ResortEmergencyDirectory.contacts(for: "paradiski").map(\.phone)
        XCTAssertEqual(phones, ["+33479078566", "+33479096760", "112"])
        XCTAssertEqual(ResortEmergencyDirectory.contacts(for: "naeba").map(\.phone), ["110", "119"])
        XCTAssertEqual(ResortEmergencyDirectory.contacts(for: nil).first?.phone, "112")
    }

    func testEveryFrenchResortShows112AndNeverTheJapaneseNumbers() {
        let french = PackRepository().loadCatalog().resorts.filter { $0.regionName.hasPrefix("法國") }
        XCTAssertEqual(french.count, 9)
        for resort in french {
            let phones = ResortEmergencyDirectory.contacts(for: resort.id).map(\.phone)
            XCTAssertEqual(phones.last, "112", resort.id)
            XCTAssertTrue(phones.dropLast().allSatisfy { $0.hasPrefix("+33") && $0.count == 12 }, resort.id)
        }
    }

    func testFrenchResortsAreFoundWithoutAccentsOrApostrophes() {
        let resorts = PackRepository().loadCatalog().resorts
        for (typed, id) in [
            "val disere": "tignes-val-disere", "VAL D’ISÈRE": "tignes-val-disere", "meribel": "trois-vallees",
            "三峽谷": "trois-vallees", "霞慕尼": "chamonix", "alpe d'huez": "alpe-dhuez"
        ] {
            XCTAssertEqual(resorts.filter { $0.matchesSearch(typed) }.map(\.id), [id], typed)
        }
        XCTAssertNotEqual("ガーラ".searchKey, "カーラ".searchKey)
    }

    func testParadiskiPackIsBundled() {
        let repo = PackRepository()
        XCTAssertEqual(repo.loadCatalog().resorts.first { $0.id == "paradiski" }?.packBundled, true)
        XCTAssertNotNil(repo.readPackAsset(resortId: "paradiski", relativePath: "near.bin"))
    }
}
