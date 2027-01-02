import XCTest
@testable import SkiResort3D

/// A made-up day in Paradiski (real piste and lift lines, GPS noise) must come back as the runs that were skied.
/// The same day is checked on Android in RideAnalyzerTest.kt.
final class RideAnalyzerTests: XCTestCase {
    private struct Leg {
        let kind: String
        let names: [String]
        let startSec: Double
        let endSec: Double
        let dropM: Double
    }

    private var points: [TrackPoint] = []
    private var truth: [Leg] = []
    private var trails: ResortTrailIndex!
    private var dem: ResortDemGrid!

    override func setUpWithError() throws {
        let url = try XCTUnwrap(Bundle.forRideTests.url(forResource: "paradiski-day", withExtension: "json"))
        let day = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        let startMs = try XCTUnwrap(day["startMs"] as? NSNumber).int64Value
        let rows = try XCTUnwrap(day["points"] as? [[NSNumber]])
        points = rows.enumerated().map { i, p in
            TrackPoint(
                id: Int64(i), trackId: "day", seq: i, timestampMs: startMs + p[0].int64Value,
                lat: p[1].doubleValue, lon: p[2].doubleValue, rawGpsEleM: p[3].doubleValue,
                baroRelEleM: nil, speedMps: p[4].doubleValue, accuracyM: 5, isPauseResumeBreak: false
            )
        }
        truth = try XCTUnwrap(day["truth"] as? [[Any]]).map { row in
            Leg(
                kind: row[0] as? String ?? "",
                names: row[1] as? [String] ?? [row[1] as? String ?? ""],
                startSec: (row[2] as? NSNumber)?.doubleValue ?? 0,
                endSec: (row[3] as? NSNumber)?.doubleValue ?? 0,
                dropM: row.count > 4 ? (row[4] as? NSNumber)?.doubleValue ?? 0 : 0
            )
        }
        let repository = PackRepository()
        trails = try XCTUnwrap(repository.readPisteFile(resortId: "paradiski").flatMap { ResortTrailIndex.parse($0) })
        dem = try XCTUnwrap(ResortDemGrid.load(resortId: "paradiski", repository: repository))
    }

    private func compute(_ pts: [TrackPoint]? = nil, useMap: Bool = true) -> ComputedTrackStats {
        let track = TrackRecord(
            id: "day", title: "Day", activityType: "ski", resortId: nil, startTimeMs: points[0].timestampMs,
            endTimeMs: nil, isRecording: false, pointCount: 0, totalDistanceM: 0, skiDescentDistanceM: 0,
            skiVerticalDropM: 0, skiRunCount: 0, liftAscentM: 0, walkAscentM: 0, hikeAscentM: 0, hikeDescentM: 0,
            durationSec: 0, movingSec: 0, maxSpeedKmh: 0, avgSpeedKmh: 0, minEleM: nil, maxEleM: nil, demCorrected: false
        )
        return TrackStatsCalculator.compute(
            track: track, points: pts ?? points, demGrid: useMap ? dem : nil, trails: useMap ? trails : nil
        )
    }

    /// What the lock screen counts during the day must be what the record page shows in the evening.
    func testTheLiveCountEndsWithTheNumbersOfTheRecordPage() async throws {
        for useMap in [true, false] {
            let end = compute(useMap: useMap).updatedTrack
            let map: LiveDayCounter.ResortMap? = useMap ? (dem: dem, trails: trails) : nil
            let counter = LiveDayCounter(track: end) { _ in map }
            var seen = Set<Int>()
            for point in points {
                if let totals = await counter.add(point) { seen.insert(totals.runs) }
            }
            let last = await counter.count()
            XCTAssertEqual(last.runs, end.skiRunCount)
            XCTAssertEqual(last.dropM, end.skiVerticalDropM, accuracy: end.skiVerticalDropM * 0.01)
            XCTAssertGreaterThanOrEqual(seen.count, end.skiRunCount)
        }
    }

    func testEveryRunAndLiftIsFoundWithItsName() throws {
        let a = try XCTUnwrap(compute().analysis)
        XCTAssertEqual(a.lifts.map(\.liftName), truth.filter { $0.kind == "lift" }.map { $0.names[0] })
        let skied = truth.filter { $0.kind == "run" }
        XCTAssertEqual(a.runs.count, skied.count)
        XCTAssertEqual(a.runs.map(\.runNumber), Array(1...skied.count))
        for (run, real) in zip(a.runs, skied) {
            XCTAssertEqual(Double(run.startTimeMs - points[0].timestampMs) / 1000, real.startSec, accuracy: 40)
            XCTAssertEqual(Double(run.endTimeMs - points[0].timestampMs) / 1000, real.endSec, accuracy: 40)
            XCTAssertEqual(run.dropM, real.dropM, accuracy: real.dropM * 0.12)
            XCTAssertFalse(run.pistes.isEmpty)
            XCTAssertTrue(run.pisteNames.allSatisfy { real.names.contains($0) }, "\(run.pisteNames)")
            // Most of run 3 is on a piste that has no name on the map.
            if run.runNumber != 3 { XCTAssertFalse(run.pisteNames.isEmpty) }
        }
    }

    func testAStopOnTheWayDownDoesNotSplitTheRun() throws {
        let run = try XCTUnwrap(compute().analysis).runs[1]
        XCTAssertTrue((90...180).contains(run.durationSec - run.movingSec))
    }

    func testTheVanoiseExpressIsALiftAndNotARunAcrossTheValley() throws {
        let lifts = try XCTUnwrap(compute().analysis).lifts.filter { $0.liftName == "Vanoise Express 1" }
        XCTAssertEqual(lifts.count, 1)
        XCTAssertLessThan(lifts[0].dropM, 60)
    }

    func testWorksWithoutMapData() throws {
        let a = try XCTUnwrap(compute(useMap: false).analysis)
        XCTAssertEqual(a.runs.count, truth.filter { $0.kind == "run" }.count)
        XCTAssertTrue(a.runs.allSatisfy { $0.pistes.isEmpty })
    }

    func testOneBadSpeedReadingIsNotTheTopSpeed() throws {
        let run = try XCTUnwrap(compute().analysis).runs[0]
        let i = (run.startIndex + run.endIndex) / 2
        var spiked = points
        let p = spiked[i]
        spiked[i] = TrackPoint(
            id: p.id, trackId: p.trackId, seq: p.seq, timestampMs: p.timestampMs, lat: p.lat, lon: p.lon,
            rawGpsEleM: p.rawGpsEleM, baroRelEleM: nil, speedMps: 48, accuracyM: 5, isPauseResumeBreak: false
        )
        let again = try XCTUnwrap(compute(spiked).analysis).runs[0]
        XCTAssertEqual(again.maxSpeedKmh, run.maxSpeedKmh, accuracy: 3)
    }

    func testAGpsJumpOfThreeReadingsIsNotTheTopSpeed() throws {
        let run = try XCTUnwrap(compute().analysis).runs[0]
        let middle = (run.startIndex + run.endIndex) / 2
        for speed in [45.0, 90.0] {
            var jumped = points
            for i in middle...(middle + 2) {
                let p = jumped[i]
                jumped[i] = TrackPoint(
                    id: p.id, trackId: p.trackId, seq: p.seq, timestampMs: p.timestampMs, lat: p.lat, lon: p.lon,
                    rawGpsEleM: p.rawGpsEleM, baroRelEleM: nil, speedMps: speed, accuracyM: 5, isPauseResumeBreak: false
                )
            }
            let again = try XCTUnwrap(compute(jumped).analysis).runs[0]
            XCTAssertEqual(again.maxSpeedKmh, run.maxSpeedKmh, accuracy: 3)
        }
    }

    func testTrackTotalsMatchTheRuns() throws {
        let result = compute()
        let runs = try XCTUnwrap(result.analysis).runs
        XCTAssertTrue(result.updatedTrack.demCorrected)
        XCTAssertEqual(result.updatedTrack.skiRunCount, runs.count)
        XCTAssertEqual(result.updatedTrack.skiVerticalDropM, runs.reduce(0) { $0 + $1.dropM }, accuracy: 0.01)
        XCTAssertEqual(result.updatedTrack.maxSpeedKmh, runs.map(\.maxSpeedKmh).max() ?? 0, accuracy: 0.01)
    }

    /// A recording from an older version has no runs, resort or corrected totals until its day is opened.
    @MainActor
    func testOpeningADaySavesItsRunsAndKeepsEveryPoint() async throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("rides-\(UUID().uuidString).sqlite")
        defer { try? FileManager.default.removeItem(at: url) }
        let viewModel = MainViewModel(database: SkiResortDatabase(databaseURL: url))
        var old = compute().updatedTrack
        old.skiRunCount = 0
        old.skiVerticalDropM = 0
        await viewModel.database.upsertTrack(old)
        for point in points { await viewModel.database.insertPoint(point) }
        await viewModel.loadTracks()

        let stored = await viewModel.fetchTrackPoints(trackId: old.id)
        await viewModel.analyzeDay(track: old, points: stored)

        XCTAssertEqual(viewModel.dayAnalysis?.analysis.runs.count, 5)
        XCTAssertEqual(viewModel.savedTracks.first?.skiRunCount, 5)
        XCTAssertEqual(viewModel.savedTracks.first?.resortId, "paradiski")
        let kept = await viewModel.fetchTrackPoints(trackId: old.id)
        XCTAssertEqual(kept.count, points.count)

        let run = try XCTUnwrap(viewModel.dayAnalysis?.analysis.runs[2])
        await viewModel.launchReplay(trackId: old.id, run: run)
        let replayed = try XCTUnwrap(viewModel.activeResortSession?.replayTrack?.points)
        XCTAssertEqual(replayed.first?.first, Double(run.startTimeMs))
        XCTAssertEqual(replayed.last?.first, Double(run.endTimeMs))
    }

    func testTheDayIsListedWithItsBreaks() throws {
        let a = try XCTUnwrap(compute().analysis)
        let rows = RideRow.rows(for: a)
        let minutes = rows.compactMap { row -> Int64? in
            if case .rest(_, let minutes) = row { return minutes }
            return nil
        }
        XCTAssertEqual(minutes, [56, 11])
        XCTAssertEqual(rows.count, a.legs.count + 2)
        XCTAssertEqual(Set(rows.map(\.id)).count, rows.count)
    }

    func testACableCarIsDrawnStraightAcrossTheValley() throws {
        let result = compute()
        let a = try XCTUnwrap(result.analysis)
        let day = TrackDayAnalysis(trackId: "day", points: points, elevations: result.filteredElevations, analysis: a)
        let lift = try XCTUnwrap(a.lifts.first { $0.liftName == "Vanoise Express 1" })
        let drawn = (lift.startIndex...lift.endIndex).compactMap { day.drawnElevation(at: $0) }
        let ends = [lift.startEleM ?? 0, lift.endEleM ?? 0]
        XCTAssertGreaterThanOrEqual(drawn.min() ?? 0, (ends.min() ?? 0) - 0.1)
    }

    func testTheResortIsFoundFromTheTrack() {
        XCTAssertEqual(TrackAnalysisService.resortId(for: points, resorts: PackRepository().loadCatalog().resorts), "paradiski")
        let tokyo = TrackPoint(
            id: 0, trackId: "t", seq: 0, timestampMs: 0, lat: 35.68, lon: 139.76, rawGpsEleM: nil,
            baroRelEleM: nil, speedMps: nil, accuracyM: nil, isPauseResumeBreak: false
        )
        XCTAssertNil(TrackAnalysisService.resortId(for: [tokyo], resorts: PackRepository().loadCatalog().resorts))
    }

    /// GPS was lost for 93 s after run 2 and came back 2.5 km away; runs 1 and 2 follow the same line.
    func testAJumpAfterLostGpsIsNotPartOfTheRun() throws {
        let url = try XCTUnwrap(Bundle.forRideTests.url(forResource: "les-arcs-gap-day", withExtension: "gpx"))
        let gap = try TrackFileImporter.importFile(at: url, activityType: "ski").points
        let runs = try XCTUnwrap(compute(gap).analysis).runs
        XCTAssertEqual(runs[0].dropM, runs[1].dropM, accuracy: 5)
        XCTAssertEqual(runs[0].distanceM, runs[1].distanceM, accuracy: 50)
        XCTAssertEqual(runs[0].maxSpeedKmh, runs[1].maxSpeedKmh, accuracy: 3)
        // The file has no speed values; the chart still has to show one.
        XCTAssertGreaterThan(try XCTUnwrap(TrackStatsCalculator.speedsMps(points: gap).max()), 8)
    }

    func testARunEndsWhereGpsIsLostAndComesBackFarAway() throws {
        let run = try XCTUnwrap(compute().analysis).runs[0]
        let middle = run.startIndex + (run.endIndex - run.startIndex) / 3
        // 61 seconds in the middle of run 1 are missing.
        let lost = points.enumerated().filter { i, p in
            i <= middle || p.timestampMs - points[middle].timestampMs > 60_000 || i > run.endIndex
        }.map(\.element)
        let parts = try XCTUnwrap(compute(lost).analysis).runs.filter { $0.startTimeMs < run.endTimeMs }
        XCTAssertEqual(parts.count, 2)
        XCTAssertEqual(parts[0].endTimeMs, points[middle].timestampMs)
        XCTAssertLessThan(parts.reduce(0) { $0 + $1.dropM }, run.dropM - 30)
        XCTAssertLessThan(parts.reduce(0) { $0 + $1.distanceM }, run.distanceM - 200)
    }

    func testTheReplayGetsTheNumbersOfTheRecordPage() throws {
        let result = compute()
        let analysis = try XCTUnwrap(result.analysis)
        let day = try XCTUnwrap(ReplaySummaryPayload.of(track: result.updatedTrack, analysis: analysis, run: nil))
        XCTAssertEqual(day.dropM, result.updatedTrack.skiVerticalDropM, accuracy: 0.01)
        XCTAssertEqual(day.maxSpeedKmh, result.updatedTrack.maxSpeedKmh, accuracy: 0.01)
        XCTAssertEqual(day.distanceM, result.updatedTrack.totalDistanceM, accuracy: 0.01)
        XCTAssertEqual(day.runs.count, analysis.runs.count)
        let one = try XCTUnwrap(ReplaySummaryPayload.of(track: result.updatedTrack, analysis: analysis, run: analysis.runs[1]))
        XCTAssertEqual(one.dropM, analysis.runs[1].dropM, accuracy: 0.01)
        XCTAssertEqual(one.runs.map(\.startMs), [analysis.runs[1].startTimeMs])
    }
}

private extension Bundle {
    static var forRideTests: Bundle { Bundle(for: RideAnalyzerTests.self) }
}
