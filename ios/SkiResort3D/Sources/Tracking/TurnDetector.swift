import Foundation

struct SkiTurn: Equatable {
    let isLeft: Bool
    let startMs: Int64
    let endMs: Int64
    let angleDeg: Double

    var seconds: Double { Double(endMs - startMs) / 1000 }
}

struct PathPoint: Equatable {
    let timeMs: Int64
    let lat: Double
    let lon: Double
}

/// What the movement of the phone says about one run.
struct RunTurns {
    let turns: [SkiTurn]
    /// The run with its turns drawn in: GPS decides where, the movement of the phone decides the shape.
    let path: [PathPoint]

    var left: [SkiTurn] { turns.filter(\.isLeft) }
    var right: [SkiTurn] { turns.filter { !$0.isLeft } }
    var averageSec: Double { turns.isEmpty ? 0 : turns.reduce(0) { $0 + $1.seconds } / Double(turns.count) }
}

/// Finds left and right turns from how fast the phone turns when seen from above.
///
/// Published methods use sensors on the boots or the pelvis; this follows the same idea (strong low-pass,
/// then a switch where the turning changes sides) for a phone in a pocket. The limits below come from
/// simulated runs only and still have to be checked against a filmed run.
/// Keep in step with android/.../data/tracking/TurnDetector.kt.
enum TurnDetector {
    private static let hz = 25.0
    private static let cutoffHz = 1.2
    private static let minAngleDeg = 15.0
    private static let minTurnSec = 0.4
    private static let maxTurnSec = 10.0
    private static let minSpeedMps = 2.0
    /// Turning slower than this for half a second is riding straight.
    private static let straightDegPerSec = 6.0
    private static let straightSec = 0.5
    private static let maxGapMs: Int64 = 1_000
    private static let pathStep = 5 // of the 25 Hz grid: 5 points a second
    private static let headingSigmaSec = 3.0
    private static let positionSigmaSec = 2.5
    /// Further from GPS than this, the drawn turns would be a guess.
    private static let maxShiftM = 12.0
    private static let mPerDeg = 111_195.0

    /// `points` are the GPS points of one run. Nil without sensor data for the whole run.
    static func analyze(points: [TrackPoint], motion: [MotionSample]) -> RunTurns? {
        guard points.count >= 5 else { return nil }
        let t0 = points[0].timestampMs
        let t1 = points[points.count - 1].timestampMs
        let n = Int(Double(t1 - t0) / 1000 * hz) + 1
        guard Double(n) >= hz * 5, let raw = resample(motion, t0, t1, n) else { return nil }
        let yaw = lowPass(raw)
        var speeds = TrackStatsCalculator.speedsMps(points: points)
        speeds[0] = speeds[1]
        let times = points.map(\.timestampMs)
        let speed = onGrid(times, speeds, t0, n)
        return RunTurns(
            turns: findTurns(yaw, speed, t0),
            path: drawPath(points, times, yaw, speed, t0, n)
        )
    }

    private static func gridMs(_ t0: Int64, _ i: Int) -> Int64 { t0 + Int64(Double(i * 1000) / hz) }

    private static func resample(_ motion: [MotionSample], _ t0: Int64, _ t1: Int64, _ n: Int) -> [Double]? {
        guard let last = motion.last, last.timeMs >= t1 - maxGapMs else { return nil }
        // Last sample at or before the start.
        var lo = 0
        var hi = motion.count
        while lo < hi {
            let mid = (lo + hi) / 2
            if motion[mid].timeMs <= t0 { lo = mid + 1 } else { hi = mid }
        }
        var j = max(lo - 1, 0)
        guard j < motion.count - 1, motion[j].timeMs <= t0 + maxGapMs else { return nil }
        var out = [Double](repeating: 0, count: n)
        for i in 0..<n {
            let t = gridMs(t0, i)
            while j < motion.count - 2, motion[j + 1].timeMs < t { j += 1 }
            let a = motion[j]
            let b = motion[j + 1]
            if b.timeMs - a.timeMs > maxGapMs { return nil }
            let f = b.timeMs > a.timeMs ? min(max(Double(t - a.timeMs) / Double(b.timeMs - a.timeMs), 0), 1) : 0
            out[i] = Double(a.yaw) + Double(b.yaw - a.yaw) * f
        }
        return out
    }

    /// Second-order Butterworth, forwards and backwards, so turns do not shift in time.
    private static func lowPass(_ x: [Double]) -> [Double] {
        let k = tan(.pi * cutoffHz / hz)
        let root2 = 2.0.squareRoot()
        let norm = 1 / (1 + root2 * k + k * k)
        let b0 = k * k * norm
        let a1 = 2 * (k * k - 1) * norm
        let a2 = (1 - root2 * k + k * k) * norm
        func pass(_ s: [Double]) -> [Double] {
            var y = [Double](repeating: 0, count: s.count)
            var x1 = s[0], x2 = s[0], y1 = s[0], y2 = s[0]
            for i in s.indices {
                let input = b0 * (s[i] + 2 * x1 + x2)
                y[i] = input - a1 * y1 - a2 * y2
                x2 = x1
                x1 = s[i]
                y2 = y1
                y1 = y[i]
            }
            return y
        }
        return Array(pass(Array(pass(x).reversed())).reversed())
    }

    private static func findTurns(_ yaw: [Double], _ speed: [Double], _ t0: Int64) -> [SkiTurn] {
        let limit = straightDegPerSec * .pi / 180
        let quiet = Int(straightSec * hz)
        var turns: [SkiTurn] = []
        var start = -1
        var last = -1
        for i in 0...yaw.count {
            if i < yaw.count, abs(yaw[i]) >= limit {
                if start < 0 { start = i }
                last = i
            } else if start >= 0, i == yaw.count || i - last > quiet {
                turns += turnsIn(yaw, speed, t0, start, last)
                start = -1
            }
        }
        return turns
    }

    /// One stretch without riding straight: split where the turning changes sides.
    private static func turnsIn(_ yaw: [Double], _ speed: [Double], _ t0: Int64, _ from: Int, _ to: Int) -> [SkiTurn] {
        var lobes: [(start: Int, end: Int, angle: Double)] = []
        for i in from...to {
            let step = yaw[i] / hz * 180 / .pi
            if let last = lobes.last, (last.angle >= 0) == (step >= 0) {
                lobes[lobes.count - 1].end = i
                lobes[lobes.count - 1].angle += step
            } else {
                lobes.append((i, i, step))
            }
        }
        // A wobble inside a turn joins the two halves around it, the smallest wobble first.
        while lobes.count > 2 {
            guard let k = (1..<(lobes.count - 1)).min(by: { abs(lobes[$0].angle) < abs(lobes[$1].angle) }),
                  abs(lobes[k].angle) < minAngleDeg else { break }
            lobes[k - 1].angle += lobes[k].angle + lobes[k + 1].angle
            lobes[k - 1].end = lobes[k + 1].end
            lobes.removeSubrange(k...(k + 1))
        }
        return lobes.compactMap { l in
            let sec = Double(l.end - l.start + 1) / hz
            guard abs(l.angle) >= minAngleDeg, sec >= minTurnSec, sec <= maxTurnSec,
                  speed[(l.start + l.end) / 2] >= minSpeedMps else { return nil }
            return SkiTurn(isLeft: l.angle > 0, startMs: gridMs(t0, l.start), endMs: gridMs(t0, l.end + 1), angleDeg: abs(l.angle))
        }
    }

    private static func onGrid(_ times: [Int64], _ values: [Double], _ t0: Int64, _ n: Int) -> [Double] {
        var j = 0
        return (0..<n).map { i in
            let t = gridMs(t0, i)
            while j < times.count - 2, times[j + 1] < t { j += 1 }
            let span = Double(times[j + 1] - times[j])
            let f = span > 0 ? min(max(Double(t - times[j]) / span, 0), 1) : 0
            return values[j] + (values[j + 1] - values[j]) * f
        }
    }

    private static func drawPath(
        _ points: [TrackPoint], _ times: [Int64], _ yaw: [Double], _ speed: [Double], _ t0: Int64, _ n: Int
    ) -> [PathPoint] {
        let lat0 = points[0].lat
        let lon0 = points[0].lon
        let kx = mPerDeg * cos(lat0 * .pi / 180)
        let gx = onGrid(times, points.map { ($0.lon - lon0) * kx }, t0, n)
        let gy = onGrid(times, points.map { ($0.lat - lat0) * mPerDeg }, t0, n)

        // Direction from the phone is exact in shape but not in compass direction: take that from GPS.
        var turned = [Double](repeating: 0, count: n)
        for i in 1..<n { turned[i] = turned[i - 1] + yaw[i] / hz }
        let half = Int(1.5 * hz)
        var c = [Double](repeating: 0, count: n)
        var s = [Double](repeating: 0, count: n)
        for i in 0..<n {
            let a = max(i - half, 0)
            let b = min(i + half, n - 1)
            let dx = gx[b] - gx[a]
            let dy = gy[b] - gy[a]
            let offset = atan2(dy, dx) - turned[i]
            let weight = hypot(dx, dy)
            c[i] = cos(offset) * weight
            s[i] = sin(offset) * weight
        }
        let cs = gaussian(c, headingSigmaSec * hz)
        let ss = gaussian(s, headingSigmaSec * hz)
        var px = [Double](repeating: 0, count: n)
        var py = [Double](repeating: 0, count: n)
        for i in 1..<n {
            let heading = turned[i] + atan2(ss[i], cs[i])
            px[i] = px[i - 1] + cos(heading) * speed[i] / hz
            py[i] = py[i - 1] + sin(heading) * speed[i] / hz
        }
        // Over several seconds GPS is right, within a turn the phone's movement is.
        let rx = gaussian((0..<n).map { gx[$0] - px[$0] }, positionSigmaSec * hz)
        let ry = gaussian((0..<n).map { gy[$0] - py[$0] }, positionSigmaSec * hz)
        var indices = Array(stride(from: 0, to: n, by: pathStep))
        if indices.last != n - 1 { indices.append(n - 1) }
        return indices.map { i in
            var dx = px[i] + rx[i] - gx[i]
            var dy = py[i] + ry[i] - gy[i]
            let d = hypot(dx, dy)
            if d > maxShiftM {
                dx *= maxShiftM / d
                dy *= maxShiftM / d
            }
            return PathPoint(timeMs: gridMs(t0, i), lat: lat0 + (gy[i] + dy) / mPerDeg, lon: lon0 + (gx[i] + dx) / kx)
        }
    }

    /// At the ends the window is mirrored through the end value, so that a slope stays a slope.
    private static func gaussian(_ x: [Double], _ sigma: Double) -> [Double] {
        let r = min(Int(sigma * 3), x.count - 1)
        let w = (0...r).map { exp(-0.5 * Double($0 * $0) / (sigma * sigma)) }
        let last = x.count - 1
        func at(_ i: Int) -> Double {
            if i < 0 { return 2 * x[0] - x[-i] }
            if i > last { return 2 * x[last] - x[2 * last - i] }
            return x[i]
        }
        guard r >= 1 else { return x }
        return x.indices.map { i in
            var sum = x[i] * w[0]
            var total = w[0]
            for k in 1...r {
                sum += (at(i - k) + at(i + k)) * w[k]
                total += 2 * w[k]
            }
            return sum / total
        }
    }
}
