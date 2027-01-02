import XCTest
@testable import SkiResort3D

/// Shaped like the files of a fēnix 8: only "enhanced" altitude and speed, fields of apps on the watch, short times.
enum WatchFile {
    static let start: UInt32 = 1_140_000_000 // FIT seconds
    static let startMs = (Int64(start) + 631_065_600) * 1000

    static func fit(points: Int = 4) -> Data {
        var body = Data()
        func u32(_ value: UInt32) { withUnsafeBytes(of: value.littleEndian) { body.append(contentsOf: $0) } }
        func semicircles(_ degrees: Double) { u32(UInt32(bitPattern: Int32(degrees * 2_147_483_648 / 180))) }
        func values(_ i: Int) {
            semicircles(45.570 - Double(i) * 0.001)
            semicircles(6.800)
            u32(UInt32((2600 - Double(i) * 20 + 500) * 5))
            u32(UInt32(12_500))
            body.append(contentsOf: [7, 7]) // the app's own field
        }
        // Message 20 with a developer field, full times.
        body.append(contentsOf: [0x60, 0, 0, 20, 0, 5, 253, 4, 0x86, 0, 4, 0x85, 1, 4, 0x85, 78, 4, 0x86, 73, 4, 0x86, 1, 0, 2, 0])
        // The same without a time, for short times.
        body.append(contentsOf: [0x61, 0, 0, 20, 0, 4, 0, 4, 0x85, 1, 4, 0x85, 78, 4, 0x86, 73, 4, 0x86, 1, 0, 2, 0])
        for i in 0..<points {
            let time = start + UInt32(i * 10)
            if i % 2 == 0 {
                body.append(0x00)
                u32(time)
            } else {
                body.append(0x80 | 1 << 5 | UInt8(time & 0x1F))
            }
            values(i)
        }
        var file = Data([14, 0x20, 0, 0])
        withUnsafeBytes(of: UInt32(body.count).littleEndian) { file.append(contentsOf: $0) }
        file.append(contentsOf: Array(".FIT".utf8) + [0, 0])
        return file + body + Data([0, 0])
    }
}

private final class FakeGarmin: GarminApi, @unchecked Sendable {
    var validKey = "good"
    var tokens = 0
    var expired: Set<String> = []
    var list: [GarminActivity] = []
    var problem: GarminProblem?
    var downloads: [Int64] = []

    func token(key: String) async throws -> String {
        if let problem { throw problem }
        guard key == validKey else { throw GarminProblem.badKey }
        tokens += 1
        return "token\(tokens)"
    }

    func activities(token: String, from: String, to: String, start: Int, limit: Int) async throws -> (activities: [GarminActivity], count: Int) {
        if expired.contains(token) { throw GarminProblem.badKey }
        if let problem { throw problem }
        let page = Array(list.dropFirst(start).prefix(limit))
        return (page, page.count)
    }

    func download(token: String, id: Int64) async throws -> Data {
        downloads.append(id)
        return Data()
    }
}

private final class FakeImporter: GarminImporting, @unchecked Sendable {
    var recordingSince: Int64?
    var outcome = GarminImportOutcome.added
    var broken: Set<Int64> = []
    var added: [Int64] = []

    func mustWait(_ span: ClosedRange<Int64>) -> Bool { recordingSince.map { $0 <= span.upperBound } ?? false }

    func add(_ zip: Data, of activity: GarminActivity) async throws -> GarminImportOutcome {
        if broken.contains(activity.activityId) { throw GarminProblem.unexpected }
        added.append(activity.activityId)
        return outcome
    }
}

/// The simulator's Keychain keeps nothing for an app that is not signed, as in the checks on GitHub.
private final class MemoryKey: GarminKeyStorage {
    var data: Data?
}

@MainActor
final class GarminTests: XCTestCase {
    private let api = FakeGarmin()
    private let importer = FakeImporter()
    private let keychain = MemoryKey()
    private let defaults = UserDefaults(suiteName: "garmin-\(UUID().uuidString)")!

    private func connect() -> GarminConnect {
        GarminConnect(api: api, importer: importer, defaults: defaults, keychain: keychain)
    }

    private func activity(_ id: Int64, _ type: String = "resort_skiing", start: String = "2027-02-14 08:00:00") -> GarminActivity {
        GarminActivity(activityId: id, activityName: "Les Arcs", activityType: .init(typeKey: type), startTimeGMT: start, duration: 3600, elapsedDuration: nil)
    }

    func testReadsTheFileOfARecentWatch() {
        let points = TrackFileImporter.parseFit(data: WatchFile.fit(), trackId: "t")
        XCTAssertEqual(points.map(\.timestampMs), (0..<4).map { WatchFile.startMs + Int64($0) * 10_000 })
        XCTAssertEqual(points.map { $0.rawGpsEleM ?? 0 }, [2600, 2580, 2560, 2540])
        XCTAssertEqual(points.last?.speedMps, 12.5)
        XCTAssertEqual(points.last?.lat ?? 0, 45.567, accuracy: 0.00001)
    }

    func testACutOffFileKeepsWhatIsThere() {
        let whole = WatchFile.fit(points: 6)
        for length in 0..<whole.count {
            XCTAssertLessThanOrEqual(TrackFileImporter.parseFit(data: whole.prefix(length), trackId: "t").count, 6)
        }
    }

    func testFindsSkiingInWhatGarminAnswers() throws {
        let answer = """
        [{"activityId": 21345678901, "activityName": "Tignes Ski", "startTimeGMT": "2027-02-14 08:12:00", "duration": 60.5,
          "elapsedDuration": 120.0, "activityType": {"typeId": 172, "typeKey": "resort_skiing"}, "distance": 1.5},
         {"activityId": 2, "activityType": {"typeKey": "running"}},
         {"odd": true}]
        """
        let page = try GarminActivity.page(from: Data(answer.utf8))
        XCTAssertEqual(page.count, 3)
        XCTAssertEqual(page.activities.filter(\.isSkiing).map(\.activityId), [21_345_678_901])
        let start = Int64(1_802_592_720_000)
        XCTAssertEqual(page.activities[0].span, start...(start + 120_000))
        XCTAssertThrowsError(try GarminActivity.page(from: Data("<html>".utf8)))

        let kinds = ["resort_snowboarding", "backcountry_skiing", "resort_skiing_snowboarding_ws", "cross_country_skiing_ws", "skate_skiing_ws", "water_skiing"]
        XCTAssertEqual(kinds.map { activity(1, $0).isSkiing }, [true, true, true, false, false, false])
    }

    func testBringsEachDayInOnce() async {
        api.list = [activity(2, start: "2027-02-15 08:00:00"), activity(3, "running"), activity(1)]
        let garmin = connect()
        await garmin.connect(key: " good\n")
        XCTAssertTrue(garmin.isConnected)
        XCTAssertEqual(importer.added, [1, 2])
        XCTAssertEqual(garmin.lastResult, .init(added: 2))

        await garmin.sync()
        XCTAssertEqual(garmin.lastResult, .init())
        // Also after a restart.
        await connect().sync()
        XCTAssertEqual(importer.added, [1, 2])
    }

    func testReadsMoreThanOnePage() async {
        api.list = (1...205).map { activity($0, $0 == 205 ? "resort_skiing" : "running") }
        await connect().connect(key: "good")
        XCTAssertEqual(importer.added, [205])
    }

    func testWhatThePhoneRecordedTooIsSettledOnceAndStaysAway() async {
        api.list = [activity(1)]
        for (outcome, result) in [
            (GarminImportOutcome.alreadyRecorded, GarminConnect.Result(alreadyRecorded: 1)), (.filledIn, .init(filledIn: 1)),
        ] {
            importer.outcome = outcome
            defaults.removeObject(forKey: "garmin.v1.done")
            let garmin = connect()
            await garmin.connect(key: "good")
            XCTAssertEqual(garmin.lastResult, result)
            // Also when the phone's recording has been deleted since.
            importer.outcome = .added
            await garmin.sync()
            XCTAssertEqual(garmin.lastResult, .init())
        }
        XCTAssertEqual(importer.added, [1, 1])
    }

    func testWaitsForTheRecordingThatIsStillRunning() async {
        api.list = [activity(1), activity(2, start: "2027-02-14 06:00:00")]
        importer.recordingSince = activity(1).span!.lowerBound + 60_000
        let garmin = connect()
        await garmin.connect(key: "good")
        XCTAssertEqual(importer.added, [2])
        XCTAssertEqual(garmin.lastResult, .init(added: 1, waiting: 1))
        importer.recordingSince = nil
        await garmin.sync()
        XCTAssertEqual(importer.added, [2, 1])
    }

    func testABrokenFileDoesNotHoldUpTheOthers() async {
        api.list = [activity(1), activity(2)]
        importer.broken = [1]
        let garmin = connect()
        await garmin.connect(key: "good")
        XCTAssertEqual(garmin.lastResult, .init(added: 1, unreadable: 1))
        XCTAssertNil(garmin.problem)
    }

    func testKeepsOnlyAKeyThatWorks() async {
        let garmin = connect()
        await garmin.connect(key: "wrong")
        XCTAssertEqual(garmin.problem, .badKey)
        XCTAssertFalse(garmin.isConnected)
        XCTAssertNil(keychain.data)

        await garmin.connect(key: "good")
        XCTAssertNil(garmin.problem)
        garmin.disconnect()
        XCTAssertFalse(garmin.isConnected)
        XCTAssertNil(keychain.data)
        XCTAssertFalse(connect().isConnected)
    }

    func testAsksForANewTokenWhenTheOldOneRanOut() async {
        let garmin = connect()
        await garmin.connect(key: "good")
        api.expired = ["token1"]
        await garmin.sync()
        XCTAssertNil(garmin.problem)
        XCTAssertEqual(api.tokens, 2)
        // The key itself ran out: stay connected and say so.
        api.expired = ["token2"]
        api.validKey = "new"
        await garmin.sync()
        XCTAssertEqual(garmin.problem, .badKey)
        XCTAssertTrue(garmin.isConnected)
        await garmin.connect(key: "new")
        XCTAssertNil(garmin.problem)
    }

    func testOfflineKeepsTheAccount() async {
        let garmin = connect()
        await garmin.connect(key: "good")
        api.problem = .offline
        await garmin.sync()
        XCTAssertEqual(garmin.problem, .offline)
        XCTAssertTrue(garmin.isConnected)
    }

    func testASeasonStartsInSeptember() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "UTC")!
        func season(_ text: String) -> String {
            let (from, to) = GarminConnect.season(ISO8601DateFormatter().date(from: text + "T12:00:00Z")!, calendar: calendar)
            return "\(from) \(to)"
        }
        XCTAssertEqual(season("2027-02-28"), "2026-09-01 2027-03-01")
        XCTAssertEqual(season("2026-12-31"), "2026-09-01 2027-01-01")
        XCTAssertEqual(season("2026-08-31"), "2025-09-01 2026-09-01")
    }
}
