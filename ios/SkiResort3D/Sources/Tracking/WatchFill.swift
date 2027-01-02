import Foundation

/// Two recordings of the same skiing become one: what the phone has stays as it is, and another recording,
/// mostly a watch's, only fills in where the phone has nothing. So no run counts twice and none gets lost.
enum WatchFill {
    /// The phone writes no points for a shorter time in between anyway.
    private static let gapMs: Int64 = 60_000
    /// Standing still, such as at lunch, leaves a gap too, and filling that in only adds GPS noise.
    private static let movedM = 100.0
    private static let samePlaceM = 100.0
    private static let sameTimeMs: Int64 = 15_000
    private static let joinedMs: Int64 = 30_000
    private static let liftM = 30.0

    static func overlap(_ a: [TrackPoint], _ b: [TrackPoint]) -> Bool {
        guard let a0 = a.first, let a1 = a.last, let b0 = b.first, let b1 = b.last else { return false }
        return a0.timestampMs <= b1.timestampMs && b0.timestampMs <= a1.timestampMs
    }

    /// Whether both were at the same places at the same times. A phone left in the hut, or a friend's file, was not.
    static func isSameOuting(phone: [TrackPoint], watch: [TrackPoint]) -> Bool {
        guard overlap(phone, watch) else { return false }
        var apart: [Double] = []
        var j = 0
        for point in phone {
            while j < watch.count - 1,
                  abs(watch[j + 1].timestampMs - point.timestampMs) <= abs(watch[j].timestampMs - point.timestampMs) { j += 1 }
            if abs(watch[j].timestampMs - point.timestampMs) <= sameTimeMs { apart.append(meters(point, watch[j])) }
        }
        // Nothing to compare when the phone was paused all that time.
        return apart.isEmpty || apart.sorted()[apart.count / 2] <= samePlaceM
    }

    /// - Parameter phones: recordings that are the same outing as `watch`, in the order of their start
    /// - Returns: which points of `watch` each of them lacks
    static func missing(phones: [[TrackPoint]], watch: [TrackPoint]) -> [[TrackPoint]] {
        var out = phones.map { _ in [TrackPoint]() }
        // What belongs in the same gap comes one after the other.
        var piece: [TrackPoint] = []
        var place: Int?
        let gaps = gaps(phones)
        func close() {
            defer { piece = [] }
            guard let place, moved(piece) else { return }
            switch (gaps[place].before, gaps[place].after) {
            case let (before?, after?) where before != after:
                // Between two recordings, the end of a lift ride is where no run is cut in two.
                let cut = topOfLift(piece).map { $0 + 1 } ?? piece.count
                out[before] += piece[..<cut]
                out[after] += piece[cut...]
            case let (before?, _): out[before] += piece
            case let (nil, after?): out[after] += piece
            case (nil, nil): break
            }
        }
        var at = 0
        for point in watch {
            while at < gaps.count, gaps[at].toMs <= point.timestampMs { at += 1 }
            let gap = at < gaps.count && point.timestampMs > gaps[at].fromMs ? at : nil
            if gap != place {
                close()
                place = gap
            }
            if gap != nil { piece.append(point) }
        }
        close()
        return out
    }

    /// The recording with its missing points, in order and numbered again.
    static func filled(_ phone: [TrackPoint], with extra: [TrackPoint], trackId: String) -> [TrackPoint] {
        let extraTimes = Set(extra.map(\.timestampMs))
        let all = (phone + extra).enumerated().sorted {
            $0.element.timestampMs == $1.element.timestampMs ? $0.offset < $1.offset : $0.element.timestampMs < $1.element.timestampMs
        }.map(\.element)
        return all.indices.map { i in
            let p = all[i]
            // The watch's points now lead up to where the phone went on.
            let joined = i > 0 && !extraTimes.contains(p.timestampMs) && extraTimes.contains(all[i - 1].timestampMs)
                && p.timestampMs - all[i - 1].timestampMs <= joinedMs
            return TrackPoint(
                id: p.id, trackId: trackId, seq: i, timestampMs: p.timestampMs, lat: p.lat, lon: p.lon,
                rawGpsEleM: p.rawGpsEleM, baroRelEleM: p.baroRelEleM, speedMps: p.speedMps, accuracyM: p.accuracyM,
                isPauseResumeBreak: p.isPauseResumeBreak && !joined
            )
        }
    }

    /// A time without a phone point, between the recordings `before` and `after`, or inside one.
    private struct Gap {
        let fromMs: Int64
        let toMs: Int64
        let before: Int?
        let after: Int?
    }

    private static func gaps(_ phones: [[TrackPoint]]) -> [Gap] {
        var gaps: [Gap] = []
        var last: (ms: Int64, phone: Int)?
        let times = phones.enumerated().flatMap { i, points in points.map { (ms: $0.timestampMs, phone: i) } }.sorted { $0.ms < $1.ms }
        for time in times {
            if last.map({ time.ms - $0.ms > gapMs }) ?? true {
                gaps.append(Gap(fromMs: last?.ms ?? .min, toMs: time.ms, before: last?.phone, after: time.phone))
            }
            last = time
        }
        gaps.append(Gap(fromMs: last?.ms ?? .min, toMs: .max, before: last?.phone, after: nil))
        return gaps
    }

    private static func moved(_ piece: [TrackPoint]) -> Bool {
        guard let first = piece.first else { return false }
        return piece.contains { meters(first, $0) >= movedM }
    }

    /// Where the longest way up ends, or nil when nothing goes up.
    private static func topOfLift(_ piece: [TrackPoint]) -> Int? {
        var lowest = Double.greatestFiniteMagnitude
        var most = liftM
        var top: Int?
        for (i, point) in piece.enumerated() {
            guard let ele = point.rawGpsEleM else { continue }
            lowest = min(lowest, ele)
            if ele - lowest > most {
                most = ele - lowest
                top = i
            }
        }
        return top
    }

    private static func meters(_ a: TrackPoint, _ b: TrackPoint) -> Double {
        GeoUtils.haversineDistanceMeters(lat1: a.lat, lon1: a.lon, lat2: b.lat, lon2: b.lon)
    }
}
