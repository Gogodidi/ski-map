import Foundation

/// Runs so far, the one being skied included, and their vertical drop.
struct LiveDayTotals: Equatable {
    var runs = 0
    var dropM = 0.0

    static func + (totals: LiveDayTotals, legs: [RideLeg]) -> LiveDayTotals {
        let skied = legs.filter { $0.kind == .run }
        return LiveDayTotals(runs: totals.runs + skied.count, dropM: totals.dropM + skied.reduce(0) { $0 + $1.dropM })
    }
}

/// Counts runs while they are skied, with the same analysis that the finished recording gets, so that the
/// lock screen and the record page agree. What lies before the last two lifts cannot change any more: it is
/// added up and its points are dropped, which keeps the work small all day.
///
/// It runs only when a position comes in, and never asks for one.
/// Keep in step with android/.../data/tracking/LiveDayCounter.kt.
actor LiveDayCounter {
    typealias ResortMap = (dem: ResortDemGrid?, trails: ResortTrailIndex?)

    static let intervalMs: Int64 = 20_000
    private static let openLifts = 2

    private let track: TrackRecord
    /// The resort around these points, or nil while it is not known.
    private let mapFor: ([TrackPoint]) -> ResortMap?
    private var map: ResortMap?
    private var settled = LiveDayTotals()
    private var points: [TrackPoint] = []
    private var nextAtMs = Int64.min

    init(track: TrackRecord, mapFor: @escaping ([TrackPoint]) -> ResortMap?) {
        self.track = track
        self.mapFor = mapFor
    }

    init(track: TrackRecord, repository: PackRepository) {
        self.init(track: track) { points in
            TrackAnalysisService.map(resortId: track.resortId, points: points, repository: repository)
        }
    }

    /// The new totals, or nil when it is too early to count again.
    func add(_ point: TrackPoint) -> LiveDayTotals? {
        points.append(point)
        return point.timestampMs >= nextAtMs ? count() : nil
    }

    func count() -> LiveDayTotals {
        guard let last = points.last else { return settled }
        // Less often when nobody takes a lift for hours and the points pile up.
        nextAtMs = last.timestampMs + max(Self.intervalMs, Int64(points.count) * 5)
        if map == nil { map = mapFor(points) }
        let computed = TrackStatsCalculator.compute(track: track, points: points, demGrid: map?.dem, trails: map?.trails)
        let legs = computed.analysis?.legs ?? []
        let totals = settled + legs

        let lifts = legs.filter { $0.kind == .lift }
        if lifts.count > Self.openLifts {
            let cut = lifts[lifts.count - Self.openLifts].startIndex
            settled = settled + legs.filter { $0.endIndex <= cut }
            points.removeFirst(cut)
        }
        return totals
    }
}
