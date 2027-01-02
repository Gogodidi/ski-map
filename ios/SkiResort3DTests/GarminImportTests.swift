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
