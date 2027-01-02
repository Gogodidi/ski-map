import XCTest
@testable import SkiResort3D

/// A simulated run: 24 known turns of 1 to 3.4 s, the phone askew in a moving trouser pocket, GPS once a second
/// with drift. It shows that the method works, not how well it does on snow. Same run as TurnDetectorTest.kt.
final class TurnDetectorTests: XCTestCase {
    private var startMs: Int64 = 0
    private var points: [TrackPoint] = []
    private var truth: [(isLeft: Bool, startMs: Double, angle: Double)] = []
    private var file = Data()

    override func setUpWithError() throws {
        let json = try XCTUnwrap(Bundle.forTurnTests.url(forResource: "simulated-turns", withExtension: "json"))
        let run = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: json)) as? [String: Any])
        startMs = try XCTUnwrap(run["startMs"] as? NSNumber).int64Value
        points = try XCTUnwrap(run["points"] as? [[NSNumber]]).enumerated().map { i, p in
            TrackPoint(
                id: Int64(i), trackId: "t", seq: i, timestampMs: startMs + p[0].int64Value, lat: p[1].doubleValue,
                lon: p[2].doubleValue, rawGpsEleM: nil, baroRelEleM: nil, speedMps: p[3].doubleValue, accuracyM: 5,
                isPauseResumeBreak: false
            )
        }
        truth = try XCTUnwrap(run["truth"] as? [[NSNumber]]).map { ($0[0].boolValue, $0[1].doubleValue, $0[3].doubleValue) }
        file = try Data(contentsOf: XCTUnwrap(Bundle.forTurnTests.url(forResource: "simulated-turns", withExtension: "skm")))
    }

    func testEveryTurnIsFoundOnTheRightSide() throws {
        let turns = try XCTUnwrap(TurnDetector.analyze(points: points, motion: MotionLog.decode(file))).turns
        XCTAssertEqual(turns.map(\.isLeft), truth.map(\.isLeft))
        for (turn, real) in zip(turns, truth) {
            XCTAssertEqual(Double(turn.startMs - startMs), real.startMs, accuracy: 350)
            XCTAssertEqual(turn.angleDeg, real.angle, accuracy: real.angle * 0.25)
        }
    }

    func testTheDrawnPathStaysNearGps() throws {
        let path = try XCTUnwrap(TurnDetector.analyze(points: points, motion: MotionLog.decode(file))).path
        XCTAssertGreaterThan(path.count, points.count * 4)
        XCTAssertEqual(path.first?.timeMs, points.first?.timestampMs)
        for p in points {
            let near = try XCTUnwrap(path.min { abs($0.timeMs - p.timestampMs) < abs($1.timeMs - p.timestampMs) })
            XCTAssertLessThan(GeoUtils.haversineDistanceMeters(lat1: near.lat, lon1: near.lon, lat2: p.lat, lon2: p.lon), 12.5)
        }
    }

    func testRidingStraightHasNoTurns() throws {
        let straight = points.filter { $0.timestampMs - startMs <= 9_000 }
        XCTAssertEqual(try XCTUnwrap(TurnDetector.analyze(points: straight, motion: MotionLog.decode(file))).turns.count, 0)
    }

    func testWithoutSensorDataThereIsNothingToShow() {
        XCTAssertNil(TurnDetector.analyze(points: points, motion: []))
        // The sensors stopped for 3 s in the middle.
        let gap = MotionLog.decode(file).filter { !(30_000...33_000).contains($0.timeMs - startMs) }
        XCTAssertNil(TurnDetector.analyze(points: points, motion: gap))
    }

    func testAFileThatWasCutOffIsReadUpToThere() {
        XCTAssertEqual(MotionLog.decode(file.prefix(20 + 125 * 18 + 300)).count, 125)
        let motion = Array(MotionLog.decode(file).prefix(125))
        let again = MotionLog.decode(MotionLog.encode(motion))
        XCTAssertEqual(again[60].timeMs, motion[60].timeMs)
        XCTAssertEqual(again[60].yaw, motion[60].yaw, accuracy: 0.01)
    }
}

private extension Bundle {
    static var forTurnTests: Bundle { Bundle(for: TurnDetectorTests.self) }
}
