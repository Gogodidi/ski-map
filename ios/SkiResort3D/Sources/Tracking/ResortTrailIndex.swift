import Foundation

/// One piste or lift line from `pistes/<resort>.json`, in local meters (x east, y north).
struct TrailLine {
    let name: String?
    /// Piste difficulty or lift type, as written in the file.
    let type: String?
    let xs: [Double]
    let ys: [Double]
    /// Distance from the first vertex to each vertex.
    let along: [Double]
    let minX: Double
    let maxX: Double
    let minY: Double
    let maxY: Double

    var lengthM: Double { along.last ?? 0 }

    init(name: String?, type: String?, xs: [Double], ys: [Double]) {
        self.name = name
        self.type = type
        self.xs = xs
        self.ys = ys
        var along = [Double](repeating: 0, count: xs.count)
        for i in xs.indices.dropFirst() {
            along[i] = along[i - 1] + hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])
        }
        self.along = along
        minX = xs.min() ?? 0
        maxX = xs.max() ?? 0
        minY = ys.min() ?? 0
        maxY = ys.max() ?? 0
    }
}

/// How far one run followed one piste.
struct PisteShare: Equatable {
    let name: String?
    let difficulty: String?
    let distanceM: Double
}

/// Points `startIndex...endIndex` were spent riding this lift.
struct LiftMatch: Equatable {
    let startIndex: Int
    let endIndex: Int
    let name: String?
    let type: String?
}

/// Piste and lift lines of one resort, used to name runs and to recognise lift rides.
///
/// Lifts are matched by their line and not only by climbing: with DEM elevations a cable car over a
/// valley (the Vanoise Express) looks like a steep descent followed by a climb.
/// Keep in step with android/.../data/tracking/ResortTrailIndex.kt.
final class ResortTrailIndex {
    private static let metersPerDeg = 111_195.0
    private static let cellM = 100.0
    private static let pisteRadiusM = 35.0
    private static let sampleStepM = 12.0
    private static let minPisteM = 120.0
    private static let minPisteShare = 0.12
    private static let liftRadiusM = 45.0
    private static let liftSampleMs: Int64 = 3_000
    private static let liftBacktrackM = 40.0
    private static let liftStationM = 10.0
    private static let minLiftM = 80.0
    private static let minLiftCoverage = 0.6
    private static let maxMisses = 3
    private static let twoWayLifts: Set<String> = ["cable_car", "gondola", "mixed_lift", "funicular"]

    private struct Cell: Hashable {
        let x: Int
        let y: Int
    }

    let originLat: Double
    let originLon: Double
    let pistes: [TrailLine]
    let lifts: [TrailLine]
    private let metersPerDegLon: Double
    private var cells: [Cell: [(piste: Int, vertex: Int)]] = [:]

    init(originLat: Double, originLon: Double, pistes: [TrailLine], lifts: [TrailLine]) {
        self.originLat = originLat
        self.originLon = originLon
        self.pistes = pistes
        self.lifts = lifts
        metersPerDegLon = Self.metersPerDeg * cos(originLat * .pi / 180)
        let r = Self.pisteRadiusM
        for (p, line) in pistes.enumerated() {
            for i in line.xs.indices.dropFirst() {
                let cx0 = Self.cell(min(line.xs[i - 1], line.xs[i]) - r)
                let cx1 = Self.cell(max(line.xs[i - 1], line.xs[i]) + r)
                let cy0 = Self.cell(min(line.ys[i - 1], line.ys[i]) - r)
                let cy1 = Self.cell(max(line.ys[i - 1], line.ys[i]) + r)
                for cx in cx0...cx1 {
                    for cy in cy0...cy1 {
                        cells[Cell(x: cx, y: cy), default: []].append((p, i))
                    }
                }
            }
        }
    }

    private static func cell(_ v: Double) -> Int { Int((v / cellM).rounded(.down)) }
    func x(_ lon: Double) -> Double { (lon - originLon) * metersPerDegLon }
    func y(_ lat: Double) -> Double { (lat - originLat) * Self.metersPerDeg }

    // MARK: Pistes

    /// Pistes followed between two points, in the order they were skied. Short touches are left out.
    func pistesAlong(points: [TrackPoint], start: Int, end: Int) -> [PisteShare] {
        guard end > start else { return [] }
        var order: [String] = []
        var acc: [String: (line: TrailLine, dist: Double)] = [:]
        var total = 0.0
        var lastKey: String?
        var px = x(points[start].lon)
        var py = y(points[start].lat)
        for i in (start + 1)...end {
            let cx = x(points[i].lon)
            let cy = y(points[i].lat)
            let step = hypot(cx - px, cy - py)
            if step < Self.sampleStepM && i != end { continue }
            total += step
            var best: TrailLine?
            var bestScore = Self.pisteRadiusM
            for (p, v) in cells[Cell(x: Self.cell(cx), y: Self.cell(cy))] ?? [] {
                let line = pistes[p]
                let d = Self.segmentDistance(cx, cy, line.xs[v - 1], line.ys[v - 1], line.xs[v], line.ys[v]).distance
                guard d <= Self.pisteRadiusM else { continue }
                // Stay on the current piste at crossings, and prefer named lines.
                let score = d - (Self.key(line) == lastKey ? 8 : 0) + (line.name == nil ? 8 : 0)
                if score < bestScore {
                    bestScore = score
                    best = line
                }
            }
            if let best {
                let k = Self.key(best)
                lastKey = k
                if acc[k] == nil {
                    order.append(k)
                    acc[k] = (best, 0)
                }
                acc[k]?.dist += step
            }
            px = cx
            py = cy
        }
        let minimum = max(Self.minPisteM, total * Self.minPisteShare)
        return order.compactMap { k in
            guard let entry = acc[k], entry.dist >= minimum else { return nil }
            return PisteShare(name: entry.line.name, difficulty: entry.line.type, distanceM: entry.dist)
        }
    }

    private static func key(_ line: TrailLine) -> String { line.name ?? "?\(line.type ?? "")" }

    // MARK: Lifts

    private struct Candidate {
        let lift: TrailLine
        let start: Int
        let end: Int
        let score: Double
    }

    func matchLifts(points: [TrackPoint], eles: [Double?]) -> [LiftMatch] {
        guard points.count >= 2, !lifts.isEmpty else { return [] }
        var idx: [Int] = []
        var lastT = Int64.min
        for i in points.indices {
            if i == 0 || i == points.count - 1 || points[i].timestampMs - lastT >= Self.liftSampleMs {
                idx.append(i)
                lastT = points[i].timestampMs
            }
        }
        let sx = idx.map { x(points[$0].lon) }
        let sy = idx.map { y(points[$0].lat) }

        var found: [Candidate] = []
        for lift in lifts where lift.lengthM >= Self.minLiftM {
            var k = 0
            while k < idx.count {
                // One stretch near the line, allowing a few stray samples.
                var samples: [Int] = []
                var pos: [Double] = []
                var dev: [Double] = []
                var misses = 0
                while k < idx.count && misses <= Self.maxMisses {
                    if let hit = Self.project(lift, sx[k], sy[k]) {
                        samples.append(k)
                        pos.append(hit.at)
                        dev.append(hit.distance)
                        misses = 0
                    } else if samples.isEmpty {
                        k += 1
                        break
                    } else {
                        misses += 1
                    }
                    k += 1
                }
                if samples.count < 3 { continue }
                let times = samples.map { points[idx[$0]].timestampMs }
                let indices = samples.map { idx[$0] }
                found += Self.collect(lift, indices: indices, times: times, pos: pos, dev: dev, eles: eles, reversed: false)
                if let type = lift.type, Self.twoWayLifts.contains(type) {
                    let back = pos.map { lift.lengthM - $0 }
                    found += Self.collect(lift, indices: indices, times: times, pos: back, dev: dev, eles: eles, reversed: true)
                }
            }
        }

        // Parallel cables overlap: keep the one that fits best.
        found.sort { $0.score > $1.score }
        var kept: [Candidate] = []
        for c in found where !kept.contains(where: { c.start < $0.end && $0.start < c.end }) {
            kept.append(c)
        }
        return kept.sorted { $0.start < $1.start }
            .map { LiftMatch(startIndex: $0.start, endIndex: $0.end, name: $0.lift.name, type: $0.lift.type) }
    }

    private static func collect(
        _ lift: TrailLine,
        indices: [Int],
        times: [Int64],
        pos: [Double],
        dev: [Double],
        eles: [Double?],
        reversed: Bool
    ) -> [Candidate] {
        var out: [Candidate] = []
        var from = 0
        while from < pos.count - 1 {
            var top = from
            var k = from + 1
            while k < pos.count && pos[k] >= pos[top] - liftBacktrackM {
                if pos[k] > pos[top] { top = k }
                k += 1
            }
            // Leave out the queue at the bottom and the stop at the top.
            var a = from
            for q in from...top where pos[q] <= pos[from] + liftStationM { a = q }
            var b = top
            while b > a + 1 && pos[b - 1] >= pos[top] - liftStationM { b -= 1 }
            let covered = pos[b] - pos[a]
            if b > a && covered >= max(minLiftM, lift.lengthM * minLiftCoverage) {
                let start = indices[a]
                let end = indices[b]
                let sec = Double(times[b] - times[a]) / 1000
                let speed = sec > 0 ? covered / sec : 0
                let meanDev = dev[a...b].reduce(0, +) / Double(b - a + 1)
                var goesDown = false
                if let e0 = eles[start], let e1 = eles[end] { goesDown = e1 - e0 < -20 }
                let skiedUnderneath = (goesDown || reversed)
                    && !(meanDev <= 12 && isSteady(times: times, pos: pos, a: a, b: b))
                if speed >= 0.5 && speed <= 14 && meanDev <= 22 && !skiedUnderneath {
                    out.append(Candidate(lift: lift, start: start, end: end, score: covered * (1 - meanDev / 100)))
                }
            }
            from = max(k, top + 1)
        }
        return out
    }

    /// A cabin keeps its speed; someone skiing below the cable does not.
    private static func isSteady(times: [Int64], pos: [Double], a: Int, b: Int) -> Bool {
        var speeds: [Double] = []
        for q in (a + 1)...b {
            let dt = Double(times[q] - times[q - 1]) / 1000
            if dt > 0 { speeds.append((pos[q] - pos[q - 1]) / dt) }
        }
        guard speeds.count >= 5 else { return false }
        let mean = speeds.reduce(0, +) / Double(speeds.count)
        let variance = speeds.reduce(0) { $0 + ($1 - mean) * ($1 - mean) } / Double(speeds.count)
        return mean > 0 && variance.squareRoot() / mean < 0.35
    }

    /// Position along the lift and distance from it, or nil when too far away.
    private static func project(_ line: TrailLine, _ px: Double, _ py: Double) -> (at: Double, distance: Double)? {
        let r = liftRadiusM
        guard px >= line.minX - r, px <= line.maxX + r, py >= line.minY - r, py <= line.maxY + r else { return nil }
        var best = r
        var at = -1.0
        for i in line.xs.indices.dropFirst() {
            let hit = segmentDistance(px, py, line.xs[i - 1], line.ys[i - 1], line.xs[i], line.ys[i])
            if hit.distance <= best {
                best = hit.distance
                at = line.along[i - 1] + (line.along[i] - line.along[i - 1]) * hit.t
            }
        }
        return at >= 0 ? (at, best) : nil
    }

    private static func segmentDistance(
        _ px: Double, _ py: Double, _ ax: Double, _ ay: Double, _ bx: Double, _ by: Double
    ) -> (distance: Double, t: Double) {
        let dx = bx - ax
        let dy = by - ay
        let len2 = dx * dx + dy * dy
        let t = len2 > 0 ? min(max(((px - ax) * dx + (py - ay) * dy) / len2, 0), 1) : 0
        return (hypot(px - (ax + dx * t), py - (ay + dy * t)), t)
    }

    // MARK: Loading

    /// Reads `pistes/<resort>.json`. Roads, ski tours and cross-country tracks are left out.
    static func parse(_ data: Data) -> ResortTrailIndex? {
        guard let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }

        func lines(_ key: String) -> [(props: [String: Any], coords: [[Double]])] {
            let features = (root[key] as? [String: Any])?["features"] as? [[String: Any]] ?? []
            return features.compactMap { feature in
                guard let props = feature["properties"] as? [String: Any],
                      let geometry = feature["geometry"] as? [String: Any],
                      geometry["type"] as? String == "LineString",
                      let raw = geometry["coordinates"] as? [[Any]] else { return nil }
                let coords = raw.compactMap { c -> [Double]? in
                    let numbers = c.compactMap { ($0 as? NSNumber)?.doubleValue }
                    return numbers.count >= 2 ? numbers : nil
                }
                return coords.count >= 2 ? (props, coords) : nil
            }
        }

        let pistes = lines("pistes").filter { ["downhill", "connection"].contains($0.props["pisteType"] as? String ?? "") }
        let lifts = lines("lifts")
        guard let first = (pistes.first ?? lifts.first)?.coords.first else { return nil }
        let lon0 = first[0]
        let lat0 = first[1]
        let kx = metersPerDeg * cos(lat0 * .pi / 180)

        func text(_ value: Any?) -> String? {
            guard let s = (value as? String)?.trimmingCharacters(in: .whitespaces), !s.isEmpty else { return nil }
            return s
        }
        func line(_ entry: (props: [String: Any], coords: [[Double]]), _ typeKey: String) -> TrailLine {
            TrailLine(
                name: text(entry.props["name"]),
                type: text(entry.props[typeKey]),
                xs: entry.coords.map { ($0[0] - lon0) * kx },
                ys: entry.coords.map { ($0[1] - lat0) * metersPerDeg }
            )
        }
        return ResortTrailIndex(
            originLat: lat0,
            originLon: lon0,
            pistes: pistes.map { line($0, "difficulty") },
            lifts: lifts.map { line($0, "liftType") }
        )
    }
}
