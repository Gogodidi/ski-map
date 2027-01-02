import Foundation

struct ComputedTrackStats {
    let updatedTrack: TrackRecord
    let filteredElevations: [Double?]
    let segments: [TrackSegment]
    /// Whole runs and lift rides; nil for hikes.
    var analysis: RideAnalysis? = nil
}

/// Pure Swift dual-mode (ski / hike) elevation filtering, segmentation, and statistics engine.
enum TrackStatsCalculator {
    private static let hikeHysteresisM = 3.0
    private static let gapResetMs: Int64 = 30_000
    private static let derivedSpeedMs: Int64 = 4_000
    private static let gpsLpfAlpha = 0.25
    private static let baroComplementaryWeight = 0.85
    private static let minSkiSegSec = 12.0
    private static let minHikeSegSec = 15.0
    private static let maxLiftMps = 14.0

    static func compute(
        track: TrackRecord,
        points: [TrackPoint],
        demGrid: ResortDemGrid? = nil,
        trails: ResortTrailIndex? = nil
    ) -> ComputedTrackStats {
        guard !points.isEmpty else {
            var empty = track
            empty.pointCount = 0
            empty.totalDistanceM = 0
            empty.skiDescentDistanceM = 0
            empty.skiVerticalDropM = 0
            empty.skiRunCount = 0
            empty.liftAscentM = 0
            empty.walkAscentM = 0
            empty.hikeAscentM = 0
            empty.hikeDescentM = 0
            empty.durationSec = 0
            empty.movingSec = 0
            empty.maxSpeedKmh = 0
            empty.avgSpeedKmh = 0
            empty.minEleM = nil
            empty.maxEleM = nil
            empty.demCorrected = false
            return ComputedTrackStats(updatedTrack: empty, filteredElevations: [], segments: [])
        }

        let (filteredEles, demUsed) = filterElevations(points: points, demGrid: demGrid)

        let n = points.count
        var stepHDist = [Double](repeating: 0, count: n)
        var step3dDist = [Double](repeating: 0, count: n)
        var stepDtSec = [Double](repeating: 0, count: n)
        let instantSpeedMps = speedsMps(points: points)
        var windowHSpeed = [Double](repeating: 0, count: n)
        var windowVSpeed = [Double](repeating: 0, count: n)

        for i in 1..<n {
            let prev = points[i - 1]
            let curr = points[i]
            let dt = Double(curr.timestampMs - prev.timestampMs) / 1000.0
            let isBreak = curr.isPauseResumeBreak || (curr.timestampMs - prev.timestampMs) > gapResetMs
            if isBreak || dt <= 0 {
                stepDtSec[i] = 0
                continue
            }
            let hDist = GeoUtils.haversineDistanceMeters(lat1: prev.lat, lon1: prev.lon, lat2: curr.lat, lon2: curr.lon)
            let dEle: Double
            if let e0 = filteredEles[i - 1], let e1 = filteredEles[i] {
                dEle = e1 - e0
            } else {
                dEle = 0
            }
            stepHDist[i] = hDist
            step3dDist[i] = hypot(hDist, dEle)
            stepDtSec[i] = dt
        }

        for i in 0..<n {
            let tCurr = points[i].timestampMs
            var j = i
            var distSum = 0.0
            while j > 0 {
                let p = points[j]
                if p.isPauseResumeBreak || (p.timestampMs - points[j - 1].timestampMs) > gapResetMs { break }
                let span = Double(tCurr - points[j - 1].timestampMs) / 1000.0
                distSum += stepHDist[j]
                j -= 1
                if span >= 5.0 { break }
            }
            let totalDt = Double(points[i].timestampMs - points[j].timestampMs) / 1000.0
            if totalDt > 0.5 {
                windowHSpeed[i] = distSum / totalDt
                if let eStart = filteredEles[j], let eEnd = filteredEles[i] {
                    windowVSpeed[i] = (eEnd - eStart) / totalDt
                }
            } else {
                windowHSpeed[i] = instantSpeedMps[i]
                windowVSpeed[i] = 0
            }
        }

        let totalDistM = step3dDist.reduce(0, +)
        let spanSec = max(0, (points[n - 1].timestampMs - points[0].timestampMs) / 1000)
        let totalDurationSec = max(Int64(stepDtSec.reduce(0, +)), spanSec)
        let validEles = filteredEles.compactMap { $0 }
        let minEle = validEles.min()
        let maxEle = validEles.max()
        let maxSpeedKmh = (instantSpeedMps.max() ?? 0) * 3.6

        if track.activityType == "hike" {
            return computeHikeMode(
                track: track,
                points: points,
                filteredEles: filteredEles,
                demUsed: demUsed,
                step3dDist: step3dDist,
                stepDtSec: stepDtSec,
                instantSpeedMps: instantSpeedMps,
                windowHSpeed: windowHSpeed,
                totalDistM: totalDistM,
                totalDurationSec: totalDurationSec,
                minEle: minEle,
                maxEle: maxEle,
                maxSpeedKmh: maxSpeedKmh
            )
        } else {
            return computeSkiMode(
                track: track,
                points: points,
                filteredEles: filteredEles,
                demUsed: demUsed,
                trails: trails,
                stepHDist: stepHDist,
                step3dDist: step3dDist,
                stepDtSec: stepDtSec,
                instantSpeedMps: instantSpeedMps,
                windowHSpeed: windowHSpeed,
                windowVSpeed: windowVSpeed,
                totalDistM: totalDistM,
                totalDurationSec: totalDurationSec,
                minEle: minEle,
                maxEle: maxEle,
                maxSpeedKmh: maxSpeedKmh
            )
        }
    }

    /// A GPS jump can last a few readings. Nobody speeds up by more than gravity allows on a slope, so up to
    /// three such readings keep the speed before them; after that the phone is believed. Never above 180 km/h.
    private static func withoutJumps(_ raw: [Double], points: [TrackPoint]) -> [Double] {
        var out = raw
        var held = 0
        for i in out.indices {
            let before = i == 0 ? 0 : out[i - 1]
            var jumped = false
            // The 0 at the start and after a break is no speed to compare with.
            if i > 1, held < 3, !isBreak(points, i), !isBreak(points, i - 1) {
                let seconds = Double(points[i].timestampMs - points[i - 1].timestampMs) / 1000
                jumped = out[i] > before + 6 * max(seconds, 1)
            }
            held = jumped ? held + 1 : 0
            if jumped || out[i] > 50 { out[i] = min(before, 50) }
        }
        return out
    }

    /// One GPS glitch must not become the top speed of the day: each value is the median of three.
    private static func withoutSpikes(_ raw: [Double]) -> [Double] {
        guard raw.count >= 3 else { return raw }
        var out = raw
        for i in 1..<(raw.count - 1) {
            let (a, b, c) = (raw[i - 1], raw[i], raw[i + 1])
            out[i] = max(min(a, b), min(max(a, b), c))
        }
        return out
    }

    private static func isBreak(_ points: [TrackPoint], _ i: Int) -> Bool {
        points[i].isPauseResumeBreak || points[i].timestampMs - points[i - 1].timestampMs > gapResetMs
    }

    /// Speed at every point: what the phone reported, or distance over the last seconds where a file has none
    /// (one second alone is mostly GPS noise). 0 right after a break.
    static func speedsMps(points: [TrackPoint]) -> [Double] {
        var out = [Double](repeating: 0, count: points.count)
        guard points.count > 1 else { return out }
        for i in 1..<points.count {
            if isBreak(points, i) || points[i].timestampMs <= points[i - 1].timestampMs { continue }
            let speed: Double
            if let reported = points[i].speedMps, reported.isFinite, reported >= 0 {
                speed = reported
            } else {
                var j = i
                var meters = 0.0
                while j > 0, !isBreak(points, j), points[i].timestampMs - points[j].timestampMs < derivedSpeedMs {
                    meters += GeoUtils.haversineDistanceMeters(
                        lat1: points[j - 1].lat, lon1: points[j - 1].lon, lat2: points[j].lat, lon2: points[j].lon
                    )
                    j -= 1
                }
                speed = meters / (Double(points[i].timestampMs - points[j].timestampMs) / 1000.0)
            }
            out[i] = max(speed, 0)
        }
        return withoutSpikes(withoutJumps(out, points: points))
    }

    private static func filterElevations(points: [TrackPoint], demGrid: ResortDemGrid?) -> ([Double?], Bool) {
        var demUsed = false
        var out: [Double?] = []
        out.reserveCapacity(points.count)

        var lastFiltered: Double?
        var lastBaro: Double?

        for (i, p) in points.enumerated() {
            // Start over after a pause or lost GPS: the place before it says nothing about this one.
            if i > 0, isBreak(points, i) {
                lastFiltered = nil
                lastBaro = nil
            }
            if let demGrid, demGrid.isInsideNear(lat: p.lat, lon: p.lon),
               let demEle = demGrid.sampleElevationMeters(lat: p.lat, lon: p.lon) {
                demUsed = true
                out.append(demEle)
                lastFiltered = demEle
                lastBaro = p.baroRelEleM
                continue
            }

            let gpsEle = p.rawGpsEleM
            let baroEle = p.baroRelEleM
            if let prev = lastFiltered {
                if let baroEle, let prevBaro = lastBaro {
                    let baroPred = prev + (baroEle - prevBaro)
                    if let gpsEle {
                        let fused = baroComplementaryWeight * baroPred + (1.0 - baroComplementaryWeight) * gpsEle
                        out.append(fused)
                        lastFiltered = fused
                    } else {
                        out.append(baroPred)
                        lastFiltered = baroPred
                    }
                    lastBaro = baroEle
                } else if let gpsEle {
                    let lpf = prev + gpsLpfAlpha * (gpsEle - prev)
                    out.append(lpf)
                    lastFiltered = lpf
                    lastBaro = baroEle
                } else {
                    out.append(prev)
                }
            } else {
                let initial = gpsEle
                out.append(initial)
                lastFiltered = initial
                lastBaro = baroEle
            }
        }
        return (out, demUsed)
    }

    private static func computeHikeMode(
        track: TrackRecord,
        points: [TrackPoint],
        filteredEles: [Double?],
        demUsed: Bool,
        step3dDist: [Double],
        stepDtSec: [Double],
        instantSpeedMps: [Double],
        windowHSpeed: [Double],
        totalDistM: Double,
        totalDurationSec: Int64,
        minEle: Double?,
        maxEle: Double?,
        maxSpeedKmh: Double
    ) -> ComputedTrackStats {
        var ascent = 0.0
        var descent = 0.0
        var anchorEle: Double?
        for ele in filteredEles {
            guard let ele else { continue }
            guard let anchor = anchorEle else {
                anchorEle = ele
                continue
            }
            let diff = ele - anchor
            if diff >= hikeHysteresisM {
                ascent += diff
                anchorEle = ele
            } else if diff <= -hikeHysteresisM {
                descent += -diff
                anchorEle = ele
            }
        }

        var rawKinds = [String](repeating: "rest", count: points.count)
        for i in 0..<points.count {
            rawKinds[i] = windowHSpeed[i] >= 0.35 ? "moving" : "rest"
        }
        let segments = buildSegments(
            trackId: track.id,
            points: points,
            filteredEles: filteredEles,
            kinds: rawKinds,
            step3dDist: step3dDist,
            stepDtSec: stepDtSec,
            instantSpeedMps: instantSpeedMps,
            minDurationSec: minHikeSegSec
        )

        let movingSec = segments.filter { $0.kind == "moving" }
            .reduce(Int64(0)) { $0 + max(0, ($1.endTimeMs - $1.startTimeMs) / 1000) }
        let avgSpeedKmh = movingSec > 0 ? (totalDistM / Double(movingSec)) * 3.6 : 0

        var updated = track
        updated.pointCount = points.count
        updated.totalDistanceM = totalDistM
        updated.hikeAscentM = ascent
        updated.hikeDescentM = descent
        updated.durationSec = totalDurationSec
        updated.movingSec = movingSec
        updated.maxSpeedKmh = maxSpeedKmh
        updated.avgSpeedKmh = avgSpeedKmh
        updated.minEleM = minEle
        updated.maxEleM = maxEle
        updated.demCorrected = demUsed
        return ComputedTrackStats(updatedTrack: updated, filteredElevations: filteredEles, segments: segments)
    }

    private static func computeSkiMode(
        track: TrackRecord,
        points: [TrackPoint],
        filteredEles: [Double?],
        demUsed: Bool,
        trails: ResortTrailIndex?,
        stepHDist: [Double],
        step3dDist: [Double],
        stepDtSec: [Double],
        instantSpeedMps: [Double],
        windowHSpeed: [Double],
        windowVSpeed: [Double],
        totalDistM: Double,
        totalDurationSec: Int64,
        minEle: Double?,
        maxEle: Double?,
        maxSpeedKmh: Double
    ) -> ComputedTrackStats {
        var kinds = [String](repeating: "idle", count: points.count)
        for i in 0..<points.count {
            let h = windowHSpeed[i]
            let v = windowVSpeed[i]
            if v < -0.4 && h >= 2.2 {
                kinds[i] = "run"
            } else if v > 0.35 && h >= 1.2 && h <= maxLiftMps {
                kinds[i] = "lift"
            } else if h >= 0.6 {
                kinds[i] = "walk"
            } else {
                kinds[i] = "idle"
            }
        }

        let liftMatches = trails?.matchLifts(points: points, eles: filteredEles) ?? []
        for m in liftMatches {
            for i in m.startIndex...m.endIndex { kinds[i] = "lift" }
        }
        let ranges = mergeRanges(points: points, kinds: kinds, minDurationSec: minSkiSegSec)
        let analysis = RideAnalyzer.analyze(
            points: points,
            eles: filteredEles,
            ranges: ranges,
            stepM: step3dDist,
            stepHorizontalM: stepHDist,
            stepSec: stepDtSec,
            speedMps: instantSpeedMps,
            trails: trails,
            liftMatches: liftMatches
        )
        let segments = describe(
            trackId: track.id,
            points: points,
            filteredEles: filteredEles,
            ranges: ranges,
            step3dDist: step3dDist,
            stepDtSec: stepDtSec,
            instantSpeedMps: instantSpeedMps
        )

        var walkAscent = 0.0
        var movingSec: Int64 = 0
        for seg in segments where seg.kind != "idle" {
            movingSec += max(0, (seg.endTimeMs - seg.startTimeMs) / 1000)
            if seg.kind == "walk" && seg.eleDeltaM > 0 { walkAscent += seg.eleDeltaM }
        }

        let runs = analysis.runs
        let skiDescentDist = runs.reduce(0) { $0 + $1.distanceM }
        let avgSpeedKmh = analysis.skiingSec > 0 ? (skiDescentDist / Double(analysis.skiingSec)) * 3.6 : 0

        var updated = track
        updated.pointCount = points.count
        updated.totalDistanceM = totalDistM
        updated.skiDescentDistanceM = skiDescentDist
        updated.skiVerticalDropM = runs.reduce(0) { $0 + $1.dropM }
        updated.skiRunCount = runs.count
        updated.liftAscentM = analysis.lifts.reduce(0) { $0 + $1.climbM }
        updated.walkAscentM = walkAscent
        updated.durationSec = totalDurationSec
        updated.movingSec = movingSec
        // The bus to the resort does not count once there are runs.
        updated.maxSpeedKmh = analysis.fastest?.maxSpeedKmh ?? maxSpeedKmh
        updated.avgSpeedKmh = avgSpeedKmh
        updated.minEleM = minEle
        updated.maxEleM = maxEle
        updated.demCorrected = demUsed
        return ComputedTrackStats(updatedTrack: updated, filteredElevations: filteredEles, segments: segments, analysis: analysis)
    }

    private static func buildSegments(
        trackId: String,
        points: [TrackPoint],
        filteredEles: [Double?],
        kinds: [String],
        step3dDist: [Double],
        stepDtSec: [Double],
        instantSpeedMps: [Double],
        minDurationSec: Double
    ) -> [TrackSegment] {
        describe(
            trackId: trackId,
            points: points,
            filteredEles: filteredEles,
            ranges: mergeRanges(points: points, kinds: kinds, minDurationSec: minDurationSec),
            step3dDist: step3dDist,
            stepDtSec: stepDtSec,
            instantSpeedMps: instantSpeedMps
        )
    }

    private static func mergeRanges(
        points: [TrackPoint],
        kinds: [String],
        minDurationSec: Double
    ) -> [RideAnalyzer.Range] {
        guard !points.isEmpty else { return [] }
        var rawRanges: [(kind: String, start: Int, end: Int)] = []
        var segStart = 0
        var currentKind = kinds[0]

        for i in 1..<points.count {
            if kinds[i] != currentKind {
                rawRanges.append((currentKind, segStart, i - 1))
                segStart = i
                currentKind = kinds[i]
            }
        }
        rawRanges.append((currentKind, segStart, points.count - 1))

        // Absorb very short flicker ranges into the previous one. What happens right after a lift
        // belongs to the way down, not to the ride up, so that goes to the next range instead.
        var merged: [(kind: String, start: Int, end: Int)] = []
        var pendingStart: Int?
        for (n, range) in rawRanges.enumerated() {
            let start = pendingStart ?? range.start
            pendingStart = nil
            let dur = Double(points[range.end].timestampMs - points[start].timestampMs) / 1000.0
            if dur < minDurationSec, let last = merged.last {
                if last.kind == "lift" && n < rawRanges.count - 1 {
                    pendingStart = start
                } else {
                    merged[merged.count - 1] = (last.kind, last.start, range.end)
                }
            } else {
                merged.append((range.kind, start, range.end))
            }
        }

        // Coalesce adjacent ranges with identical kind
        var coalesced: [(kind: String, start: Int, end: Int)] = []
        for range in merged {
            if let last = coalesced.last, last.kind == range.kind {
                coalesced[coalesced.count - 1] = (last.kind, last.start, range.end)
            } else {
                coalesced.append(range)
            }
        }

        return coalesced
    }

    private static func describe(
        trackId: String,
        points: [TrackPoint],
        filteredEles: [Double?],
        ranges: [RideAnalyzer.Range],
        step3dDist: [Double],
        stepDtSec: [Double],
        instantSpeedMps: [Double]
    ) -> [TrackSegment] {
        ranges.enumerated().map { idx, range in
            var dist = 0.0
            var durSec = 0.0
            var maxSpdMps = 0.0
            for i in range.start...range.end {
                if i > range.start {
                    dist += step3dDist[i]
                    durSec += stepDtSec[i]
                }
                if instantSpeedMps[i] > maxSpdMps {
                    maxSpdMps = instantSpeedMps[i]
                }
            }
            let eStart = filteredEles[range.start] ?? 0
            let eEnd = filteredEles[range.end] ?? eStart
            let avgKmh = durSec > 0 ? (dist / durSec) * 3.6 : 0
            return TrackSegment(
                id: 0,
                trackId: trackId,
                seq: idx,
                kind: range.kind,
                startTimeMs: points[range.start].timestampMs,
                endTimeMs: points[range.end].timestampMs,
                startSeq: points[range.start].seq,
                endSeq: points[range.end].seq,
                distanceM: dist,
                eleDeltaM: eEnd - eStart,
                maxSpeedKmh: maxSpdMps * 3.6,
                avgSpeedKmh: avgKmh
            )
        }
    }
}
