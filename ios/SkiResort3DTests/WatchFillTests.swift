import XCTest
@testable import SkiResort3D

/// The same made-up day as Android's WatchFillTest: a lift ride of ten minutes, a run of five, and again.
final class WatchFillTests: XCTestCase {
    private let rounds = 4
    private lazy var watch = SkiDay.points(0, 15 * rounds)

    private func stats(_ points: [TrackPoint]) -> TrackRecord {
        TrackStatsCalculator.compute(track: SkiDay.track("t", points), points: points).updatedTrack
    }

    /// What the phone's recordings become with the watch's.
    private func filled(_ phones: [[TrackPoint]]) -> [[TrackPoint]] {
        zip(phones, WatchFill.missing(phones: phones, watch: watch)).map { WatchFill.filled($0, with: $1, trackId: "t") }
    }

    private func runs(_ recordings: [[TrackPoint]]) -> Int { recordings.reduce(0) { $0 + stats($1).skiRunCount } }

    func testTheDayItselfHasFourRuns() { XCTAssertEqual(runs([watch]), rounds) }

    func testAddsNothingWhenThePhoneHasItAll() {
        // The watch started later and ended earlier.
        XCTAssertEqual(WatchFill.missing(phones: [watch], watch: SkiDay.points(3, 50)).map(\.count), [0])
    }

    func testAPartlySharedTimeCountsEachRunOnce() {
        // The phone: started in the middle of a run, then ended, paused or lost its signal in the middle of another.
        let cases: [String: [[TrackPoint]]] = [
            "late start": [SkiDay.points(12, 60)],
            "early end": [SkiDay.points(0, 42)],
            "both": [SkiDay.points(12, 42)],
            "pause": [SkiDay.points(0, 12) + SkiDay.points(42, 60, resumed: true)],
            "no signal": [SkiDay.points(0, 27) + SkiDay.points(43, 60)],
        ]
        for (name, phones) in cases {
            let out = filled(phones)
            XCTAssertEqual(runs(out), rounds, name)
            XCTAssertEqual(out.reduce(0) { $0 + stats($1).skiVerticalDropM }, stats(watch).skiVerticalDropM, accuracy: 30, name)
            XCTAssertEqual(out.reduce(0) { $0 + $1.count }, watch.count, name)
            XCTAssertEqual(out[0].map(\.seq), Array(out[0].indices), name)
            // What the watch recorded during a pause of the phone is no pause any more.
            XCTAssertEqual(stats(out[0]).durationSec, stats(watch).durationSec, name)
        }
    }

    func testSeveralRecordingsInOneDayShareTheRest() {
        // Ended in the first run, back on in the third: the lift ride in between is where they part.
        let out = filled([SkiDay.points(0, 12), SkiDay.points(42, 60)])
        XCTAssertEqual(runs(out), rounds)
        XCTAssertEqual(out.reduce(0) { $0 + $1.count }, watch.count)
        XCTAssertTrue(out.allSatisfy { $0.count > 12 * 12 })
    }

    func testDoingItAgainAddsNothing() {
        let once = filled([SkiDay.points(12, 42)])
        XCTAssertEqual(filled(once), once)
    }

    func testStandingStillAtLunchIsNotFilledIn() {
        let lunch = (0...600).map { SkiDay.point($0, lat: 45.57 + Double($0 % 3) * 0.0001, lon: 6.8, ele: 2000) }
        XCTAssertEqual(WatchFill.missing(phones: [[lunch[0], lunch[600]]], watch: lunch).map(\.count), [0])
    }

    func testOnlyTheSamePlacesAtTheSameTimesAreTheSameSkiing() {
        XCTAssertTrue(WatchFill.isSameOuting(phone: SkiDay.points(5, 30, north: 0.0002), watch: watch))
        XCTAssertFalse(WatchFill.isSameOuting(phone: SkiDay.points(5, 30, north: 0.01), watch: watch))
        XCTAssertFalse(WatchFill.isSameOuting(phone: SkiDay.points(5, 30), watch: SkiDay.points(31, 60)))
        // Paused the whole time that the watch has.
        XCTAssertTrue(WatchFill.isSameOuting(phone: SkiDay.points(0, 10) + SkiDay.points(50, 60), watch: SkiDay.points(20, 40)))
    }
}

enum SkiDay {
    static let startMs: Int64 = 1_802_592_000_000

    static func point(_ i: Int, lat: Double, lon: Double, ele: Double, speed: Double = 0, isBreak: Bool = false) -> TrackPoint {
        TrackPoint(
            id: 0, trackId: "t", seq: i, timestampMs: startMs + Int64(i) * 5000, lat: lat, lon: lon, rawGpsEleM: ele,
            baroRelEleM: nil, speedMps: speed, accuracyM: nil, isPauseResumeBreak: isBreak
        )
    }

    /// Minutes of the day, one point every five seconds. `north` moves it aside, in degrees.
    static func points(_ from: Int, _ to: Int, north: Double = 0, resumed: Bool = false) -> [TrackPoint] {
        (from * 12...to * 12).map { i in
            let minute = (Double(i) / 12).truncatingRemainder(dividingBy: 15)
            let isLift = minute < 10
            let up = isLift ? minute / 10 : (15 - minute) / 5
            return point(
                i, lat: 45.57 + up * 0.018 + north, lon: isLift ? 6.8 : 6.804, ele: 2000 + up * 600,
                speed: isLift ? 3.3 : 7, isBreak: resumed && i == from * 12
            )
        }
    }

    static func track(_ id: String, _ points: [TrackPoint]) -> TrackRecord {
        TrackRecord(
            id: id, title: id, activityType: "ski", resortId: nil, startTimeMs: points[0].timestampMs, endTimeMs: points.last?.timestampMs,
            isRecording: false, pointCount: points.count, totalDistanceM: 0, skiDescentDistanceM: 0, skiVerticalDropM: 0, skiRunCount: 0,
            liftAscentM: 0, walkAscentM: 0, hikeAscentM: 0, hikeDescentM: 0, durationSec: 0, movingSec: 0, maxSpeedKmh: 0, avgSpeedKmh: 0,
            minEleM: nil, maxEleM: nil, demCorrected: false
        )
    }
}
