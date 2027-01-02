import XCTest
@testable import SkiResort3D

final class NavigationAndImporterTests: XCTestCase {
    func testBearingAndRelativeTurnAngle() {
        let east = NavigationEngine.initialBearingDeg(lat1: 42.86, lon1: 140.69, lat2: 42.86, lon2: 140.70)
        XCTAssertEqual(east, 90.0, accuracy: 0.5)
        XCTAssertEqual(NavigationEngine.relativeTurnAngleDeg(bearingToTargetDeg: 10, userHeadingDeg: 350), 20.0, accuracy: 0.001)
        XCTAssertEqual(NavigationEngine.relativeTurnAngleDeg(bearingToTargetDeg: 350, userHeadingDeg: 10), -20.0, accuracy: 0.001)
    }

    func testNavigationAutoAdvanceAndOffRoute() {
        let wps = [
            RouteWaypoint(id: "w1", lat: 42.8600, lon: 140.7000, ele: 1000),
            RouteWaypoint(id: "w2", lat: 42.8650, lon: 140.7000, ele: 800),
        ]
        let route = RouteRecord(
            id: "r1",
            title: "Test Ski Run",
            activityType: "ski",
            resortId: "niseko-united",
            waypointsJson: RouteRecord.encodeWaypoints(wps),
            totalDistance3dM: 580,
            ascentM: 0,
            descentM: 200,
            verticalDropM: 200,
            estimatedDurationSec: 105,
            createdAtMs: 0
        )
        var state = NavigationEngine.start(route: route, waypoints: wps)
        // At w1 -> auto-advance to w2
        state = NavigationEngine.update(state: state, location: BridgeLocationPayload(lat: 42.8600, lon: 140.7000, ele: 1000, heading: 0, accuracy: 5))
        XCTAssertEqual(state.targetIndex, 1)
        XCTAssertFalse(state.isOffRoute)

        // 150m east -> off-route
        state = NavigationEngine.update(state: state, location: BridgeLocationPayload(lat: 42.8625, lon: 140.7020, ele: 900, heading: 0, accuracy: 5))
        XCTAssertTrue(state.isOffRoute)
        XCTAssertGreaterThan(state.offRouteDistanceM, 50.0)
    }

    func testGpxAndTcxImport() throws {
        let gpx = """
        <?xml version="1.0" encoding="UTF-8"?>
        <gpx version="1.1"><trk><trkseg>
          <trkpt lat="42.862" lon="140.699"><ele>1000</ele><time>2026-12-30T01:00:00Z</time></trkpt>
          <trkpt lat="42.861" lon="140.699"><ele>960</ele><time>2026-12-30T01:00:10Z</time></trkpt>
        </trkseg></trk></gpx>
        """.data(using: .utf8)!
        let importedGpx = try TrackFileImporter.importData(gpx, fileExtension: "gpx", title: "Sample", activityType: "ski")
        XCTAssertEqual(importedGpx.points.count, 2)
        XCTAssertGreaterThan(importedGpx.track.totalDistanceM, 100.0)

        let tcx = """
        <TrainingCenterDatabase><Activities><Activity><Lap><Track>
          <Trackpoint><Time>2026-12-30T01:00:00Z</Time><Position><LatitudeDegrees>36.7</LatitudeDegrees><LongitudeDegrees>137.8</LongitudeDegrees></Position><AltitudeMeters>1500</AltitudeMeters></Trackpoint>
          <Trackpoint><Time>2026-12-30T01:00:20Z</Time><Position><LatitudeDegrees>36.701</LatitudeDegrees><LongitudeDegrees>137.8</LongitudeDegrees></Position><AltitudeMeters>1510</AltitudeMeters></Trackpoint>
        </Track></Lap></Activity></Activities></TrainingCenterDatabase>
        """.data(using: .utf8)!
        let importedTcx = try TrackFileImporter.importData(tcx, fileExtension: "tcx", title: "Hike", activityType: "hike")
        XCTAssertEqual(importedTcx.points.count, 2)
    }

    /// The second copy of a day would double its totals.
    @MainActor
    func testImportingTheSameFileAgainAddsNothing() async throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("import-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        func file(_ name: String, middleLat: String) throws -> URL {
            let gpx = """
            <gpx version="1.1"><trk><trkseg>
              <trkpt lat="45.570" lon="6.800"></trkpt>
              <trkpt lat="\(middleLat)" lon="6.801"></trkpt>
              <trkpt lat="45.572" lon="6.802"></trkpt>
            </trkseg></trk></gpx>
            """
            let url = folder.appendingPathComponent(name)
            try Data(gpx.utf8).write(to: url)
            return url
        }
        let viewModel = MainViewModel(
            database: SkiResortDatabase(databaseURL: folder.appendingPathComponent("tracks.sqlite"))
        )
        let day = try file("day.gpx", middleLat: "45.571")

        await viewModel.importTrackFile(url: day).value
        XCTAssertEqual(viewModel.savedTracks.count, 1)
        XCTAssertNil(viewModel.alreadyImportedTitle)

        await viewModel.importTrackFile(url: day).value
        XCTAssertEqual(viewModel.savedTracks.count, 1)
        XCTAssertEqual(viewModel.alreadyImportedTitle, "day")

        await viewModel.importTrackFile(url: try file("other.gpx", middleLat: "45.5711")).value
        XCTAssertEqual(viewModel.savedTracks.count, 2)
    }

    func testRouteGpxSerialization() {
        let wps = [RouteWaypoint(id: "w1", lat: 42.86, lon: 140.70, ele: 900, name: "Top")]
        let route = RouteRecord(
            id: "r2",
            title: "Morning Run",
            activityType: "ski",
            resortId: "niseko-united",
            waypointsJson: RouteRecord.encodeWaypoints(wps),
            totalDistance3dM: 0, ascentM: 0, descentM: 0, verticalDropM: 0, estimatedDurationSec: 0, createdAtMs: 0
        )
        let xml = RouteGpxSerializer.serialize(route: route)
        XCTAssertTrue(xml.contains("<rtept lat=\"42.8600000\" lon=\"140.7000000\">"))
        XCTAssertTrue(xml.contains("<name>Top</name>"))
    }
}
