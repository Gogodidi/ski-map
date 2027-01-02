import XCTest
@testable import SkiResort3D

final class GarminImportTests: XCTestCase {
    func testTheWatchFileBecomesARecord() async throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("garmin-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let database = SkiResortDatabase(databaseURL: folder.appendingPathComponent("tracks.sqlite"))
        let importer = GarminImporter(database: database, repository: .shared)
        let zip = ZipAndUpdateTests.buildSingleEntryStoredZip(entryName: "21345_ACTIVITY.fit", content: WatchFile.fit(points: 30))
        let activity = GarminActivity(activityId: 1, activityName: "Les Arcs Ski", activityType: nil, startTimeGMT: nil, duration: nil, elapsedDuration: nil)

        let first = try await importer.add(zip, of: activity)
        XCTAssertEqual(first, .added)
        let tracks = await database.fetchTracks()
        XCTAssertEqual(tracks.map(\.title), ["Les Arcs Ski"])
        XCTAssertEqual(tracks.first?.startTimeMs, WatchFile.startMs)
        let points = await database.fetchPoints(trackId: try XCTUnwrap(tracks.first).id)
        XCTAssertEqual(points.count, 30)

        let again = try await importer.add(zip, of: activity)
        XCTAssertEqual(again, .alreadyRecorded)
        let empty = ZipAndUpdateTests.buildSingleEntryStoredZip(entryName: "readme.txt", content: Data("x".utf8))
        let nothing = try await importer.add(empty, of: activity)
        XCTAssertEqual(nothing, .nothingToShow)

        // The same archive, picked by hand.
        let file = folder.appendingPathComponent("activity.zip")
        try zip.write(to: file)
        XCTAssertEqual(try TrackFileImporter.importFile(at: file).points.count, 30)
    }
}

/// A day that the phone and the watch recorded, in the order in which each of them comes in.
final class WatchAndPhoneTests: XCTestCase {
    private let folder = FileManager.default.temporaryDirectory.appendingPathComponent("fill-\(UUID().uuidString)")
    private lazy var database = SkiResortDatabase(databaseURL: folder.appendingPathComponent("tracks.sqlite"))
    private let watch = SkiDay.points(0, 60)

    override func setUpWithError() throws { try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true) }
    override func tearDown() { try? FileManager.default.removeItem(at: folder) }

    private func save(_ id: String, _ points: [TrackPoint]) async {
        let own = WatchFill.filled(points, with: [], trackId: id)
        let computed = TrackAnalysisService.compute(track: SkiDay.track(id, own), points: own, repository: .shared)
        await database.insertTrack(computed.updatedTrack, points: own, segments: computed.segments)
    }

    /// What the trip, the season and the friends' leaderboard add up.
    private func runs() async -> Int {
        TripDayRecord.byDay(await database.fetchTracks()).values.reduce(0) { $0 + $1.runs }
    }

    func testTheSameDayCountsOnceWhicheverComesFirst() async {
        await save("garmin-7", watch)
        let whole = await runs()
        XCTAssertGreaterThan(whole, 2)
        await save("phone", SkiDay.points(12, 42))
        let twice = await runs()
        XCTAssertGreaterThan(twice, whole)
        await GarminImporter.joinWatchDays(database: database, repository: .shared)
        let once = await runs()
        XCTAssertEqual(once, whole)
        let tracks = await database.fetchTracks()
        XCTAssertEqual(tracks.map(\.id), ["phone"])
        XCTAssertEqual(tracks.first?.startTimeMs, watch.first?.timestampMs)
        XCTAssertEqual(tracks.first?.endTimeMs, watch.last?.timestampMs)
        let points = await database.fetchPoints(trackId: "phone")
        XCTAssertEqual(points.map(\.timestampMs), watch.map(\.timestampMs))

        // The same activity once more.
        let again = await GarminImporter.fillIn(watch, database: database, repository: .shared)
        XCTAssertEqual(again.map(\.gotMore), [false])
    }

    func testAnotherPlaceStaysARecordOfItsOwn() async {
        await save("phone", SkiDay.points(0, 60, north: 0.05))
        let filled = await GarminImporter.fillIn(watch, database: database, repository: .shared)
        XCTAssertTrue(filled.isEmpty)
    }
}
