import Foundation

/// One run from the top to the next lift, or one lift ride.
struct RideLeg: Identifiable, Equatable {
    enum Kind: Equatable {
        case run
        case lift
    }

    let kind: Kind
    /// 1, 2, 3… for runs; 0 for lifts.
    let runNumber: Int
    let liftName: String?
    let pistes: [PisteShare]
    let startIndex: Int
    let endIndex: Int
    let startTimeMs: Int64
    let endTimeMs: Int64
    let distanceM: Double
    let dropM: Double
    let climbM: Double
    let durationSec: Int64
    /// Duration without the time spent standing.
    let movingSec: Int64
    let maxSpeedKmh: Double
    /// Average while moving.
    let avgSpeedKmh: Double
    let startEleM: Double?
    let endEleM: Double?
    let avgSlopeDeg: Double?
    let maxSlopeDeg: Double?

    var id: Int { startIndex }

    /// Names of the pistes, longest stretches only, each once.
    var pisteNames: [String] {
        var seen = Set<String>()
        return pistes.compactMap(\.name).filter { seen.insert($0).inserted }
    }

    /// Distance outside the listed pistes: off piste, or stretches too short to list.
    var otherDistanceM: Double { max(0, distanceM - pistes.reduce(0) { $0 + $1.distanceM }) }

    /// Difficulty of the piste that took up most of the run.
    var mainDifficulty: String? { pistes.max { $0.distanceM < $1.distanceM }?.difficulty }
}

struct RideAnalysis: Equatable {
    let legs: [RideLeg]

    var runs: [RideLeg] { legs.filter { $0.kind == .run } }
    var lifts: [RideLeg] { legs.filter { $0.kind == .lift } }
    var skiingSec: Int64 { runs.reduce(0) { $0 + $1.movingSec } }
    var liftSec: Int64 { lifts.reduce(0) { $0 + $1.durationSec } }
    var fastest: RideLeg? { runs.max { $0.maxSpeedKmh < $1.maxSpeedKmh } }
    var longest: RideLeg? { runs.max { $0.distanceM < $1.distanceM } }
    var biggestDrop: RideLeg? { runs.max { $0.dropM < $1.dropM } }
}

/// Turns the raw run / lift / walk / idle ranges into whole runs, the way people count them:
/// a stop or a flat stretch on the way down does not start a new run, the next lift does.
/// Keep in step with android/.../data/tracking/RideAnalyzer.kt.
enum RideAnalyzer {
    typealias Range = (kind: String, start: Int, end: Int)

    private static let maxStopSec = 900.0
    private static let maxClimbM = 25.0
    private static let minRunDropM = 15.0
    private static let minRunDistM = 80.0
    /// Away from any known piste, flatter than this is a bus or a cable car over a valley, not a run.
    private static let minRunGrade = 0.05
    private static let minLiftClimbM = 25.0
    private static let minLiftSec = 30.0
    private static let liftStopSec = 240.0
    private static let movingMps = 0.7
    /// GPS was gone this long and came back this far away: nobody knows how, so the run ends there.
    private static let lostSec = 60.0
    private static let lostM = 200.0
    private static let hysteresisM = 5.0
    private static let slopeWindowM = 50.0

    /// The step arrays hold distance, time and speed from the point before; 0 across a pause.
    static func analyze(
        points: [TrackPoint],
        eles: [Double?],
        ranges: [Range],
        stepM: [Double],
        stepHorizontalM: [Double],
        stepSec: [Double],
        speedMps: [Double],
        trails: ResortTrailIndex? = nil,
        liftMatches: [LiftMatch] = []
    ) -> RideAnalysis {
        struct Open {
            let kind: RideLeg.Kind
            let start: Int
            var end: Int
            let match: LiftMatch?
        }

        func secBetween(_ a: Int, _ b: Int) -> Double {
            Double(points[b].timestampMs - points[a].timestampMs) / 1000
        }
        func rise(_ a: Int, _ b: Int) -> Double {
            guard let e0 = eles[a], let e1 = eles[b] else { return 0 }
            return e1 - e0
        }

        var found: [Open] = []
        var closed = true
        for range in ranges {
            let last = found.last
            if range.kind == "run" {
                if !closed, let last, last.kind == .run,
                   secBetween(last.end, range.start) <= maxStopSec, rise(last.end, range.start) <= maxClimbM {
                    found[found.count - 1].end = range.end
                } else {
                    found.append(Open(kind: .run, start: range.start, end: range.end, match: nil))
                }
                closed = false
            } else if range.kind == "lift" {
                let match = liftMatches
                    .map { ($0, min($0.endIndex, range.end) - max($0.startIndex, range.start)) }
                    .filter { $0.1 > 0 }
                    .max { $0.1 < $1.1 }?.0
                if let last, last.kind == .lift, last.match == match,
                   secBetween(last.end, range.start) <= liftStopSec,
                   GeoUtils.haversineDistanceMeters(
                       lat1: points[last.end].lat, lon1: points[last.end].lon,
                       lat2: points[range.start].lat, lon2: points[range.start].lon
                   ) < 80 {
                    found[found.count - 1].end = match?.endIndex ?? range.end
                    closed = true
                } else if match != nil
                    // A short rise on a traverse is not a lift.
                    || (rise(range.start, range.end) >= minLiftClimbM && secBetween(range.start, range.end) >= minLiftSec) {
                    found.append(Open(
                        kind: .lift,
                        start: match?.startIndex ?? range.start,
                        end: match?.endIndex ?? range.end,
                        match: match
                    ))
                    closed = true
                }
            }
        }

        let parts: [Open] = found.flatMap { f -> [Open] in
            guard f.kind == .run, f.end > f.start else { return [f] }
            let jumps = ((f.start + 1)...f.end).filter { i in
                secBetween(i - 1, i) >= lostSec && GeoUtils.haversineDistanceMeters(
                    lat1: points[i - 1].lat, lon1: points[i - 1].lon, lat2: points[i].lat, lon2: points[i].lon
                ) >= lostM
            }
            return zip([f.start] + jumps, jumps.map { $0 - 1 } + [f.end]).map {
                Open(kind: .run, start: $0.0, end: $0.1, match: nil)
            }
        }

        var legs: [RideLeg] = []
        var number = 0
        for f in parts {
            let isRun = f.kind == .run
            var dist = 0.0
            var flat = 0.0
            var moving = 0.0
            var movingDist = 0.0
            var maxSpeed = 0.0
            if f.end > f.start {
                for i in (f.start + 1)...f.end {
                    dist += stepM[i]
                    flat += stepHorizontalM[i]
                    if speedMps[i] >= movingMps {
                        moving += stepSec[i]
                        movingDist += stepM[i]
                    }
                    maxSpeed = max(maxSpeed, speedMps[i])
                }
            }
            let climb: Double
            let drop: Double
            if isRun {
                (climb, drop) = climbAndDrop(eles, stepSec, f.start, f.end)
            } else {
                climb = max(rise(f.start, f.end), 0)
                drop = max(-rise(f.start, f.end), 0)
            }
            if isRun && (drop < minRunDropM || dist < minRunDistM) { continue }
            let pistes = isRun ? trails?.pistesAlong(points: points, start: f.start, end: f.end) ?? [] : []
            if isRun && pistes.isEmpty && drop < flat * minRunGrade { continue }
            if isRun { number += 1 }
            legs.append(RideLeg(
                kind: f.kind,
                runNumber: isRun ? number : 0,
                liftName: f.match?.name,
                pistes: pistes,
                startIndex: f.start,
                endIndex: f.end,
                startTimeMs: points[f.start].timestampMs,
                endTimeMs: points[f.end].timestampMs,
                distanceM: dist,
                dropM: drop,
                climbM: climb,
                durationSec: TrackStatsCalculator.recordedSec(points, from: f.start, to: f.end),
                movingSec: Int64(moving),
                maxSpeedKmh: maxSpeed * 3.6,
                // The distance follows the slope, the top speed is over flat ground: on a steep, even run the average would come out higher.
                avgSpeedKmh: moving > 0 ? min(movingDist / moving, maxSpeed) * 3.6 : 0,
                startEleM: eles[f.start],
                endEleM: eles[f.end],
                avgSlopeDeg: isRun && flat > 0 ? atan(drop / flat) * 180 / .pi : nil,
                maxSlopeDeg: isRun ? steepest(eles, stepHorizontalM, f.start, f.end) : nil
            ))
        }
        return RideAnalysis(legs: legs)
    }

    private static func climbAndDrop(_ eles: [Double?], _ stepSec: [Double], _ start: Int, _ end: Int) -> (Double, Double) {
        var up = 0.0
        var down = 0.0
        var anchor: Double?
        var last: Double?
        for i in start...end {
            if i > start, stepSec[i] <= 0 {
                // A pause or lost GPS: what happened in between is unknown and does not count.
                if let a = anchor, let last {
                    if last > a { up += last - a } else { down += a - last }
                }
                anchor = nil
                last = nil
            }
            guard let e = eles[i] else { continue }
            last = e
            guard let a = anchor else {
                anchor = e
                continue
            }
            if abs(e - a) >= hysteresisM {
                if e > a { up += e - a } else { down += a - e }
                anchor = e
            }
        }
        if let a = anchor, let last {
            if last > a { up += last - a } else { down += a - last }
        }
        return (up, down)
    }

    /// Steepest average over 50 m of ground, so one noisy point does not decide it.
    private static func steepest(_ eles: [Double?], _ flat: [Double], _ start: Int, _ end: Int) -> Double? {
        guard end > start else { return nil }
        var best: Double?
        var j = start
        var window = 0.0
        for i in (start + 1)...end {
            window += flat[i]
            while j < i - 1 && window - flat[j + 1] >= slopeWindowM {
                window -= flat[j + 1]
                j += 1
            }
            guard window >= slopeWindowM, window <= slopeWindowM * 3, let e0 = eles[j], let e1 = eles[i] else { continue }
            let deg = atan((e0 - e1) / window) * 180 / .pi
            if deg > 0 && deg > (best ?? 0) { best = deg }
        }
        return best
    }
}
