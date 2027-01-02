import XCTest
@testable import SkiResort3D

final class TrackStatsAndGpxTests: XCTestCase {
    private func makeTrack(type: String) -> TrackRecord {
        TrackRecord(
            id: "t1",
            title: "Test Track",
            activityType: type,
            resortId: "niseko-united",
            startTimeMs: 0,
            endTimeMs: 120_000,
            isRecording: false,
            pointCount: 0,
            totalDistanceM: 0,
            skiDescentDistanceM: 0,
            skiVerticalDropM: 0,
            skiRunCount: 0,
            liftAscentM: 0,
            walkAscentM: 0,
            hikeAscentM: 0,
            hikeDescentM: 0,
            durationSec: 0,
            movingSec: 0,
            maxSpeedKmh: 0,
            avgSpeedKmh: 0,
            minEleM: nil,
            maxEleM: nil,
            demCorrected: false
        )
    }

    func testSkiModeCountsRun() {
        var points: [TrackPoint] = []
        for i in 0...60 {
            let lat = 42.862 - Double(i) * 0.0001
            let ele = 1000.0 - Double(i) * 2.0
            points.append(
                TrackPoint(
                    id: Int64(i),
                    trackId: "t1",
                    seq: i,
                    timestampMs: Int64(i * 1000),
                    lat: lat,
                    lon: 140.699,
                    rawGpsEleM: ele,
                    baroRelEleM: nil,
                    speedMps: 11.0,
                    accuracyM: 5.0,
                    isPauseResumeBreak: false
                )
            )
        }
        let result = TrackStatsCalculator.compute(track: makeTrack(type: "ski"), points: points)
        XCTAssertEqual(result.updatedTrack.skiRunCount, 1)
        XCTAssertGreaterThan(result.updatedTrack.skiVerticalDropM, 80.0)
        XCTAssertGreaterThan(result.updatedTrack.totalDistanceM, 500.0)
    }

    /// An imported file without speeds, skied evenly down a steep slope.
    func testAverageSpeedIsNeverShownAboveTheTopSpeed() throws {
        let points = (0...60).map { i in
            TrackPoint(
                id: 0, trackId: "t1", seq: i, timestampMs: 1_700_000_000_000 + Int64(i) * 1000, lat: 42.86 - Double(i) * 0.00009, lon: 140.67,
                rawGpsEleM: 1000 - Double(i) * 4, baroRelEleM: nil, speedMps: nil, accuracyM: nil, isPauseResumeBreak: false
            )
        }
        let result = TrackStatsCalculator.compute(track: makeTrack(type: "ski"), points: points)
        let day = result.updatedTrack
        let run = try XCTUnwrap(result.analysis?.runs.first)
        XCTAssertEqual(day.maxSpeedKmh, 36, accuracy: 0.5)
        XCTAssertLessThanOrEqual(day.shownAvgSpeedKmh, day.maxSpeedKmh)
        XCTAssertLessThanOrEqual(run.avgSpeedKmh, run.maxSpeedKmh)
        // The leaderboard still gets the time that was skied.
        XCTAssertEqual(day.skiDescentDistanceM * 3.6 / day.avgSpeedKmh, Double(run.movingSec), accuracy: 1)
    }

    /// One run of 90 seconds, paused twice on the way down; then no signal for 40 seconds.
    func testSavedTimesLeaveOutThePausesButNotLostSignal() throws {
        var t: Int64 = 1_700_000_000_000
        let points = (0...90).map { i -> TrackPoint in
            t += [0: 0, 30: 28_000, 60: 600_000, 90: 40_000][i] ?? 1_000
            return TrackPoint(
                id: 0, trackId: "t1", seq: i, timestampMs: t, lat: 42.86 - Double(i) * 0.00009, lon: 140.67,
                rawGpsEleM: 1000 - Double(i) * 3, baroRelEleM: nil, speedMps: 10, accuracyM: 5, isPauseResumeBreak: i == 30 || i == 60
            )
        }
        let ski = TrackStatsCalculator.compute(track: makeTrack(type: "ski"), points: points)
        XCTAssertEqual(ski.updatedTrack.durationSec, 127)
        XCTAssertLessThanOrEqual(ski.updatedTrack.movingSec, 127)
        let run = try XCTUnwrap(ski.analysis?.runs.first)
        XCTAssertEqual(ski.analysis?.runs.count, 1)
        // The first point has no speed yet, so the run begins a second later.
        XCTAssertEqual(run.durationSec, 126)
        XCTAssertEqual(run.movingSec, 86)
        XCTAssertEqual(ski.updatedTrack.avgSpeedKmh, 36, accuracy: 3)

        let hike = TrackStatsCalculator.compute(track: makeTrack(type: "hike"), points: points)
        XCTAssertEqual(hike.updatedTrack.durationSec, 127)
        XCTAssertLessThanOrEqual(hike.updatedTrack.movingSec, 127)
        XCTAssertGreaterThan(hike.updatedTrack.avgSpeedKmh, 20)

        // Ended during the first and the second pause: nothing came after it.
        XCTAssertEqual(TrackStatsCalculator.compute(track: makeTrack(type: "ski"), points: Array(points[..<30])).updatedTrack.durationSec, 29)
        XCTAssertEqual(TrackStatsCalculator.compute(track: makeTrack(type: "ski"), points: Array(points[..<60])).updatedTrack.durationSec, 58)
        // Saved with the pauses by an older version: right again as soon as it is opened and counted again.
        var old = ski.updatedTrack
        old.durationSec = 755
        XCTAssertEqual(TrackStatsCalculator.compute(track: old, points: points).updatedTrack, ski.updatedTrack)
    }

    func testHikeModeHysteresisAscent() {
        var points: [TrackPoint] = []
        for i in 0...40 {
            points.append(
                TrackPoint(
                    id: Int64(i),
                    trackId: "t1",
                    seq: i,
                    timestampMs: Int64(i * 2000),
                    lat: 36.7 + Double(i) * 0.00002,
                    lon: 137.8,
                    rawGpsEleM: 1200.0 + Double(i) * 1.5,
                    baroRelEleM: nil,
                    speedMps: 1.0,
                    accuracyM: 5.0,
                    isPauseResumeBreak: false
                )
            )
        }
        let result = TrackStatsCalculator.compute(track: makeTrack(type: "hike"), points: points)
        XCTAssertGreaterThan(result.updatedTrack.hikeAscentM, 40.0)
    }

    func testGpxSerializerIncludesMetadataAndPoints() {
        let track = makeTrack(type: "ski")
        let pt = TrackPoint(
            id: 1,
            trackId: "t1",
            seq: 0,
            timestampMs: 1_700_000_000_000,
            lat: 42.862,
            lon: 140.699,
            rawGpsEleM: 888.5,
            baroRelEleM: nil,
            speedMps: 5.0,
            accuracyM: 4.0,
            isPauseResumeBreak: false
        )
        let xml = GpxSerializer.serialize(track: track, points: [pt])
        XCTAssertTrue(xml.contains("<gpx version=\"1.1\""))
        XCTAssertTrue(xml.contains("<name>Test Track</name>"))
        XCTAssertTrue(xml.contains("lat=\"42.8620000\" lon=\"140.6990000\""))
        XCTAssertTrue(xml.contains("<ele>888.50</ele>"))
    }
}
