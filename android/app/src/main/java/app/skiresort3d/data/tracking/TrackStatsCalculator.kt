package app.skiresort3d.data.tracking

import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.db.TrackSegmentEntity
import app.skiresort3d.data.geo.GeoUtils
import app.skiresort3d.data.geo.ResortDemGrid
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.pow

data class ComputedTrackStats(
    val updatedTrack: TrackEntity,
    val filteredElevations: List<Double?>,
    val segments: List<TrackSegmentEntity>,
    /** Whole runs and lift rides; null for hikes. */
    val analysis: RideAnalysis? = null,
)

/**
 * Pure Kotlin dual-mode (ski / hike) elevation filtering, segmentation, and statistics engine
 * (Spec §5). 100% JVM-unit-testable with zero Android framework dependencies.
 */
object TrackStatsCalculator {
    private const val HIKE_HYSTERESIS_M = 3.0
    private const val GAP_RESET_MS = 30_000L
    private const val DERIVED_SPEED_MS = 4_000L
    private const val GPS_LPF_ALPHA = 0.25
    private const val BARO_COMPLEMENTARY_WEIGHT = 0.85
    private const val MIN_SKI_SEG_SEC = 12.0
    private const val MIN_HIKE_SEG_SEC = 15.0
    private const val MAX_LIFT_MPS = 14.0

    fun compute(
        track: TrackEntity,
        points: List<TrackPointEntity>,
        demGrid: ResortDemGrid? = null,
        trails: ResortTrailIndex? = null,
    ): ComputedTrackStats {
        if (points.isEmpty()) {
            return ComputedTrackStats(
                updatedTrack = track.copy(
                    pointCount = 0,
                    totalDistanceM = 0.0,
                    skiDescentDistanceM = 0.0,
                    skiVerticalDropM = 0.0,
                    skiRunCount = 0,
                    liftAscentM = 0.0,
                    walkAscentM = 0.0,
                    hikeAscentM = 0.0,
                    hikeDescentM = 0.0,
                    durationSec = 0L,
                    movingSec = 0L,
                    maxSpeedKmh = 0.0,
                    avgSpeedKmh = 0.0,
                    minEleM = null,
                    maxEleM = null,
                    demCorrected = false,
                ),
                filteredElevations = emptyList(),
                segments = emptyList(),
            )
        }

        // 1. Elevation filtering: DEM near-grid (if available) else GPS LPF + Barometer complementary filter.
        val (filteredEles, demUsed) = filterElevations(points, demGrid)

        // 2. Per-step horizontal & 3D distances + instantaneous speeds
        val n = points.size
        val stepHDist = DoubleArray(n)
        val step3dDist = DoubleArray(n)
        val stepDtSec = DoubleArray(n)
        val instantSpeedMps = speedsMps(points)
        val windowHSpeed = DoubleArray(n)
        val windowVSpeed = DoubleArray(n)

        for (i in 1 until n) {
            val prev = points[i - 1]
            val curr = points[i]
            val dt = (curr.timestampMs - prev.timestampMs) / 1000.0
            val isBreak = curr.isPauseResumeBreak || (curr.timestampMs - prev.timestampMs) > GAP_RESET_MS
            if (isBreak || dt <= 0.0) {
                stepDtSec[i] = 0.0
                continue
            }
            val hDist = GeoUtils.haversineDistanceKm(prev.lat, prev.lon, curr.lat, curr.lon) * 1000.0
            val e0 = filteredEles[i - 1]
            val e1 = filteredEles[i]
            val dEle = if (e0 != null && e1 != null) e1 - e0 else 0.0
            stepHDist[i] = hDist
            step3dDist[i] = hypot(hDist, dEle)
            stepDtSec[i] = dt
        }

        // Smooth windowed horizontal & vertical speed over ~5s window
        for (i in 0 until n) {
            val tCurr = points[i].timestampMs
            var j = i
            var distSum = 0.0
            while (j > 0) {
                val p = points[j]
                if (p.isPauseResumeBreak || (p.timestampMs - points[j - 1].timestampMs) > GAP_RESET_MS) break
                val span = (tCurr - points[j - 1].timestampMs) / 1000.0
                distSum += stepHDist[j]
                j--
                if (span >= 5.0) break
            }
            val totalDt = (points[i].timestampMs - points[j].timestampMs) / 1000.0
            if (totalDt > 0.5) {
                windowHSpeed[i] = distSum / totalDt
                val eStart = filteredEles[j]
                val eEnd = filteredEles[i]
                windowVSpeed[i] = if (eStart != null && eEnd != null) (eEnd - eStart) / totalDt else 0.0
            } else {
                windowHSpeed[i] = instantSpeedMps[i]
                windowVSpeed[i] = 0.0
            }
        }

        val totalDistM = step3dDist.sum()
        val totalDurationSec = recordedSec(points, 0, n - 1)
        val validEles = filteredEles.filterNotNull()
        val minEle = validEles.minOrNull()
        val maxEle = validEles.maxOrNull()
        val maxSpeedKmh = (instantSpeedMps.maxOrNull() ?: 0.0) * 3.6

        return if (track.activityType == "hike") {
            computeHikeMode(
                track = track,
                points = points,
                filteredEles = filteredEles,
                demUsed = demUsed,
                step3dDist = step3dDist,
                stepDtSec = stepDtSec,
                instantSpeedMps = instantSpeedMps,
                windowHSpeed = windowHSpeed,
                totalDistM = totalDistM,
                totalDurationSec = totalDurationSec,
                minEle = minEle,
                maxEle = maxEle,
                maxSpeedKmh = maxSpeedKmh,
            )
        } else {
            computeSkiMode(
                track = track,
                points = points,
                filteredEles = filteredEles,
                demUsed = demUsed,
                trails = trails,
                stepHDist = stepHDist,
                step3dDist = step3dDist,
                stepDtSec = stepDtSec,
                instantSpeedMps = instantSpeedMps,
                windowHSpeed = windowHSpeed,
                windowVSpeed = windowVSpeed,
                totalDistM = totalDistM,
                totalDurationSec = totalDurationSec,
                minEle = minEle,
                maxEle = maxEle,
                maxSpeedKmh = maxSpeedKmh,
            )
        }
    }

    /** Time from one point to another without the pauses. Lost GPS and standing still count: the recording ran. */
    fun recordedSec(points: List<TrackPointEntity>, start: Int, end: Int): Long =
        (start + 1..end).filterNot { points[it].isPauseResumeBreak }
            .sumOf { (points[it].timestampMs - points[it - 1].timestampMs).coerceAtLeast(0L) } / 1000L

    /**
     * Speed at every point: what the phone reported, or distance over the last seconds where a file has none
     * (one second alone is mostly GPS noise). 0 right after a break.
     */
    fun speedsMps(points: List<TrackPointEntity>): DoubleArray {
        val out = DoubleArray(points.size)
        fun isBreak(i: Int) = points[i].isPauseResumeBreak || points[i].timestampMs - points[i - 1].timestampMs > GAP_RESET_MS
        for (i in 1 until points.size) {
            if (isBreak(i) || points[i].timestampMs <= points[i - 1].timestampMs) continue
            val reported = points[i].speedMps?.takeIf { it.isFinite() && it >= 0.0 }
            val speed = reported ?: run {
                var j = i
                var meters = 0.0
                while (j > 0 && !isBreak(j) && points[i].timestampMs - points[j].timestampMs < DERIVED_SPEED_MS) {
                    meters += GeoUtils.haversineDistanceKm(points[j - 1].lat, points[j - 1].lon, points[j].lat, points[j].lon) * 1000.0
                    j--
                }
                meters / ((points[i].timestampMs - points[j].timestampMs) / 1000.0)
            }
            out[i] = speed.coerceAtLeast(0.0)
        }
        // The 0 at the start and after a break is no speed to compare with.
        dropSpeedJumps(out) { i -> if (i < 2 || isBreak(i) || isBreak(i - 1)) null else (points[i].timestampMs - points[i - 1].timestampMs) / 1000.0 }
        dropSpeedSpikes(out)
        return out
    }

    /**
     * A GPS jump can last a few readings. Nobody speeds up by more than gravity allows on a slope, so up to
     * three such readings keep the speed before them; after that the phone is believed. Never above 180 km/h.
     */
    private fun dropSpeedJumps(speeds: DoubleArray, secondsBefore: (Int) -> Double?) {
        var held = 0
        for (i in speeds.indices) {
            val before = if (i == 0) 0.0 else speeds[i - 1]
            val seconds = if (i == 0) null else secondsBefore(i)
            val jumped = seconds != null && held < 3 && speeds[i] > before + 6.0 * maxOf(seconds, 1.0)
            held = if (jumped) held + 1 else 0
            if (jumped || speeds[i] > 50.0) speeds[i] = before.coerceAtMost(50.0)
        }
    }

    /** One GPS glitch must not become the top speed of the day: each value is the median of three. */
    private fun dropSpeedSpikes(speeds: DoubleArray) {
        val raw = speeds.copyOf()
        for (i in 1 until raw.size - 1) {
            val a = raw[i - 1]
            val b = raw[i]
            val c = raw[i + 1]
            speeds[i] = maxOf(minOf(a, b), minOf(maxOf(a, b), c))
        }
    }

    private fun filterElevations(
        points: List<TrackPointEntity>,
        demGrid: ResortDemGrid?,
    ): Pair<List<Double?>, Boolean> {
        val rawDem = ArrayList<Double?>(points.size)
        var anyDemUsed = false

        for (p in points) {
            val demEle = demGrid?.takeIf { it.isInsideNear(p.lat, p.lon) }
                ?.sampleElevationMeters(p.lat, p.lon)
            if (demEle != null) {
                anyDemUsed = true
                rawDem += demEle
            } else {
                rawDem += null
            }
        }

        if (anyDemUsed) {
            // Apply light 3-point moving average over DEM/fallback elevations.
            val combined = points.indices.map { i -> rawDem[i] ?: points[i].rawEleM?.takeIf { it.isFinite() } }
            // Never mix in a point from the other side of a break: it can be a kilometre away.
            fun joined(i: Int) = !points[i].isPauseResumeBreak &&
                points[i].timestampMs - points[i - 1].timestampMs <= GAP_RESET_MS
            val smoothed = combined.indices.map { i ->
                val center = combined[i] ?: return@map null
                var sum = center
                var count = 1
                if (i > 0 && combined[i - 1] != null && joined(i)) {
                    sum += combined[i - 1]!!
                    count++
                }
                if (i < combined.lastIndex && combined[i + 1] != null && joined(i + 1)) {
                    sum += combined[i + 1]!!
                    count++
                }
                sum / count
            }
            return smoothed to true
        }

        // No DEM: GPS low-pass + barometer complementary fusion
        val out = ArrayList<Double?>(points.size)
        var lastEle: Double? = null
        var lastPressure: Double? = null
        var prevTsMs: Long? = null

        for (p in points) {
            val dtMs = prevTsMs?.let { p.timestampMs - it }
            if (p.isPauseResumeBreak || (dtMs != null && (dtMs <= 0L || dtMs > GAP_RESET_MS))) {
                lastEle = null
                lastPressure = null
            }
            prevTsMs = p.timestampMs

            val gpsEle = p.rawEleM?.takeIf { it.isFinite() }
            val pressure = p.pressureHpa?.takeIf { it.isFinite() && it > 300.0 && it < 1200.0 }

            val fused: Double? = when {
                lastEle == null -> gpsEle
                pressure != null && lastPressure != null -> {
                    val baroDelta = 44330.0 * (1.0 - (pressure / lastPressure).pow(0.190295))
                    val baroPred = lastEle + baroDelta
                    if (gpsEle != null) {
                        BARO_COMPLEMENTARY_WEIGHT * baroPred + (1.0 - BARO_COMPLEMENTARY_WEIGHT) * gpsEle
                    } else {
                        baroPred
                    }
                }
                gpsEle != null -> lastEle + GPS_LPF_ALPHA * (gpsEle - lastEle)
                else -> lastEle
            }

            out += fused
            if (fused != null) lastEle = fused
            if (pressure != null) lastPressure = pressure
        }
        return out to false
    }

    private fun computeSkiMode(
        track: TrackEntity,
        points: List<TrackPointEntity>,
        filteredEles: List<Double?>,
        demUsed: Boolean,
        trails: ResortTrailIndex?,
        stepHDist: DoubleArray,
        step3dDist: DoubleArray,
        stepDtSec: DoubleArray,
        instantSpeedMps: DoubleArray,
        windowHSpeed: DoubleArray,
        windowVSpeed: DoubleArray,
        totalDistM: Double,
        totalDurationSec: Long,
        minEle: Double?,
        maxEle: Double?,
        maxSpeedKmh: Double,
    ): ComputedTrackStats {
        val rawLabels = Array(points.size) { i ->
            val h = windowHSpeed[i]
            val v = windowVSpeed[i]
            when {
                v <= -0.35 && h >= 2.2 -> "run"
                v >= 0.45 && h in 1.0..MAX_LIFT_MPS -> "lift"
                h < 0.45 && abs(v) < 0.25 -> "idle"
                else -> "walk"
            }
        }
        val liftMatches = trails?.matchLifts(
            lats = DoubleArray(points.size) { points[it].lat },
            lons = DoubleArray(points.size) { points[it].lon },
            timesMs = LongArray(points.size) { points[it].timestampMs },
            eles = filteredEles,
        ).orEmpty()
        for (m in liftMatches) for (i in m.startIndex..m.endIndex) rawLabels[i] = "lift"
        val mergedRanges = buildAndMergeRanges(points, rawLabels, MIN_SKI_SEG_SEC)
        val analysis = RideAnalyzer.analyze(
            points = points,
            eles = filteredEles,
            segments = mergedRanges.map { RideAnalyzer.Segment(it.kind, it.start, it.end) },
            stepM = step3dDist,
            stepHorizontalM = stepHDist,
            stepSec = stepDtSec,
            speedMps = instantSpeedMps,
            trails = trails,
            liftMatches = liftMatches,
        )
        val segments = mutableListOf<TrackSegmentEntity>()

        var walkAscentM = 0.0
        var movingSec = 0L

        mergedRanges.forEachIndexed { idx, range ->
            val (kind, start, end) = range
            var dist = 0.0
            var dtSum = 0.0
            var segGain = 0.0
            var segLoss = 0.0
            var segMaxSpd = 0.0
            val from = if (start > 0 && !points[start].isPauseResumeBreak) start else start + 1
            for (i in from..end) {
                if (stepDtSec[i] <= 0.0) continue
                dist += step3dDist[i]
                dtSum += stepDtSec[i]
                val sKmh = instantSpeedMps[i] * 3.6
                if (sKmh > segMaxSpd) segMaxSpd = sKmh
                val e0 = filteredEles[i - 1]
                val e1 = filteredEles[i]
                if (e0 != null && e1 != null) {
                    val d = e1 - e0
                    if (d > 0) segGain += d else segLoss += -d
                }
            }
            val segAvgSpd = if (dtSum > 0.0) (dist / dtSum) * 3.6 else 0.0
            if (kind != "idle") movingSec += dtSum.toLong()

            if (kind == "walk") walkAscentM += segGain

            segments += TrackSegmentEntity(
                trackId = track.id,
                segmentIndex = idx,
                kind = kind,
                startIndex = start,
                endIndex = end,
                startTimeMs = points[start].timestampMs,
                endTimeMs = points[end].timestampMs,
                distanceM = dist,
                eleGainM = segGain,
                eleLossM = segLoss,
                maxSpeedKmh = segMaxSpd,
                avgSpeedKmh = segAvgSpd,
            )
        }

        val runs = analysis.runs
        val skiDescentDistM = runs.sumOf { it.distanceM }
        val avgSpeedKmh = when {
            analysis.skiingSec > 0L -> (skiDescentDistM / analysis.skiingSec) * 3.6
            movingSec > 0L -> (totalDistM / movingSec.toDouble()) * 3.6
            else -> 0.0
        }

        val updated = track.copy(
            totalDistanceM = totalDistM,
            skiDescentDistanceM = skiDescentDistM,
            skiVerticalDropM = runs.sumOf { it.dropM },
            skiRunCount = runs.size,
            liftAscentM = analysis.lifts.sumOf { it.climbM },
            walkAscentM = walkAscentM,
            hikeAscentM = 0.0,
            hikeDescentM = 0.0,
            durationSec = totalDurationSec,
            movingSec = movingSec,
            // The bus to the resort does not count once there are runs.
            maxSpeedKmh = analysis.fastest?.maxSpeedKmh ?: maxSpeedKmh,
            avgSpeedKmh = avgSpeedKmh,
            minEleM = minEle,
            maxEleM = maxEle,
            demCorrected = demUsed,
            pointCount = points.size,
            endedAtMs = points.last().timestampMs,
        )
        return ComputedTrackStats(updated, filteredEles, segments, analysis)
    }

    private fun computeHikeMode(
        track: TrackEntity,
        points: List<TrackPointEntity>,
        filteredEles: List<Double?>,
        demUsed: Boolean,
        step3dDist: DoubleArray,
        stepDtSec: DoubleArray,
        instantSpeedMps: DoubleArray,
        windowHSpeed: DoubleArray,
        totalDistM: Double,
        totalDurationSec: Long,
        minEle: Double?,
        maxEle: Double?,
        maxSpeedKmh: Double,
    ): ComputedTrackStats {
        // 3 m hysteresis filter for cumulative ascent & descent (Spec §5)
        var ascent = 0.0
        var descent = 0.0
        var anchorEle: Double? = null
        for (i in filteredEles.indices) {
            if (i > 0 && (points[i].isPauseResumeBreak || (points[i].timestampMs - points[i - 1].timestampMs) > GAP_RESET_MS)) {
                anchorEle = null
            }
            val ele = filteredEles[i] ?: continue
            val anchor = anchorEle
            if (anchor == null) {
                anchorEle = ele
            } else {
                val delta = ele - anchor
                if (delta >= HIKE_HYSTERESIS_M) {
                    ascent += delta
                    anchorEle = ele
                } else if (delta <= -HIKE_HYSTERESIS_M) {
                    descent += -delta
                    anchorEle = ele
                }
            }
        }

        val rawLabels = Array(points.size) { i ->
            if (windowHSpeed[i] >= 0.35) "moving" else "rest"
        }
        val mergedRanges = buildAndMergeRanges(points, rawLabels, MIN_HIKE_SEG_SEC)
        val segments = mutableListOf<TrackSegmentEntity>()
        var movingSec = 0L

        mergedRanges.forEachIndexed { idx, range ->
            val (kind, start, end) = range
            var dist = 0.0
            var dtSum = 0.0
            var segGain = 0.0
            var segLoss = 0.0
            var segMaxSpd = 0.0
            val from = if (start > 0 && !points[start].isPauseResumeBreak) start else start + 1
            for (i in from..end) {
                if (stepDtSec[i] <= 0.0) continue
                dist += step3dDist[i]
                dtSum += stepDtSec[i]
                val sKmh = instantSpeedMps[i] * 3.6
                if (sKmh > segMaxSpd) segMaxSpd = sKmh
                val e0 = filteredEles[i - 1]
                val e1 = filteredEles[i]
                if (e0 != null && e1 != null) {
                    val d = e1 - e0
                    if (d > 0) segGain += d else segLoss += -d
                }
            }
            if (kind == "moving") movingSec += dtSum.toLong()
            val segAvgSpd = if (dtSum > 0.0) (dist / dtSum) * 3.6 else 0.0

            segments += TrackSegmentEntity(
                trackId = track.id,
                segmentIndex = idx,
                kind = kind,
                startIndex = start,
                endIndex = end,
                startTimeMs = points[start].timestampMs,
                endTimeMs = points[end].timestampMs,
                distanceM = dist,
                eleGainM = segGain,
                eleLossM = segLoss,
                maxSpeedKmh = segMaxSpd,
                avgSpeedKmh = segAvgSpd,
            )
        }

        val avgSpeedKmh = if (movingSec > 0L) (totalDistM / movingSec.toDouble()) * 3.6 else 0.0
        val updated = track.copy(
            totalDistanceM = totalDistM,
            skiDescentDistanceM = 0.0,
            skiVerticalDropM = 0.0,
            skiRunCount = 0,
            liftAscentM = 0.0,
            walkAscentM = 0.0,
            hikeAscentM = ascent,
            hikeDescentM = descent,
            durationSec = totalDurationSec,
            movingSec = movingSec,
            maxSpeedKmh = maxSpeedKmh,
            avgSpeedKmh = avgSpeedKmh,
            minEleM = minEle,
            maxEleM = maxEle,
            demCorrected = demUsed,
            pointCount = points.size,
            endedAtMs = points.last().timestampMs,
        )
        return ComputedTrackStats(updated, filteredEles, segments)
    }

    private data class SegRange(val kind: String, val start: Int, val end: Int)

    private fun buildAndMergeRanges(
        points: List<TrackPointEntity>,
        labels: Array<String>,
        minDurationSec: Double,
    ): List<SegRange> {
        if (points.isEmpty()) return emptyList()
        val ranges = mutableListOf<SegRange>()
        var curKind = labels[0]
        var curStart = 0
        for (i in 1 until points.size) {
            if (labels[i] != curKind || points[i].isPauseResumeBreak) {
                ranges += SegRange(curKind, curStart, i - 1)
                curKind = labels[i]
                curStart = i
            }
        }
        ranges += SegRange(curKind, curStart, points.lastIndex)

        // Merge segments shorter than minDurationSec into neighbor in linear O(M) cursor scan
        // Never merge across a pause/resume break boundary.
        var idx = 0
        while (idx < ranges.size && ranges.size > 1) {
            val r = ranges[idx]
            val dur = (points[r.end].timestampMs - points[r.start].timestampMs) / 1000.0
            if (dur < minDurationSec) {
                val canMergePrev = idx > 0 && !points[r.start].isPauseResumeBreak
                val canMergeNext = idx < ranges.lastIndex && !points[ranges[idx + 1].start].isPauseResumeBreak
                // What happens right after a lift belongs to the way down, not to the ride up.
                val afterLift = canMergePrev && canMergeNext && ranges[idx - 1].kind == "lift"
                if (canMergePrev && !afterLift) {
                    val prev = ranges[idx - 1]
                    ranges[idx - 1] = SegRange(prev.kind, prev.start, r.end)
                    ranges.removeAt(idx)
                } else if (canMergeNext) {
                    val next = ranges[idx + 1]
                    ranges[idx + 1] = SegRange(next.kind, r.start, next.end)
                    ranges.removeAt(idx)
                } else {
                    idx++
                }
            } else {
                idx++
            }
        }

        // Collapse adjacent ranges of same kind (without crossing pause/resume breaks)
        val collapsed = mutableListOf<SegRange>()
        for (r in ranges) {
            val last = collapsed.lastOrNull()
            if (last != null && last.kind == r.kind && !points[r.start].isPauseResumeBreak) {
                collapsed[collapsed.lastIndex] = SegRange(last.kind, last.start, r.end)
            } else {
                collapsed += r
            }
        }
        return collapsed
    }
}
