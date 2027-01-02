package app.skiresort3d.data.tracking

import app.skiresort3d.data.db.TrackPointEntity
import kotlin.math.abs
import kotlin.math.atan
import kotlin.math.PI

/** One run from the top to the next lift, or one lift ride. */
data class RideLeg(
    val kind: Kind,
    /** 1, 2, 3… for runs; 0 for lifts. */
    val runNumber: Int,
    val liftName: String?,
    val pistes: List<PisteShare>,
    val startIndex: Int,
    val endIndex: Int,
    val startTimeMs: Long,
    val endTimeMs: Long,
    val distanceM: Double,
    val dropM: Double,
    val climbM: Double,
    val durationSec: Long,
    /** Duration without the time spent standing. */
    val movingSec: Long,
    val maxSpeedKmh: Double,
    /** Average while moving. */
    val avgSpeedKmh: Double,
    val startEleM: Double?,
    val endEleM: Double?,
    val avgSlopeDeg: Double?,
    val maxSlopeDeg: Double?,
) {
    enum class Kind { RUN, LIFT }

    /** Names of the pistes, longest stretches only, each once. */
    val pisteNames: List<String> get() = pistes.mapNotNull { it.name }.distinct()

    /** Distance outside the listed pistes: off piste, or stretches too short to list. */
    val otherDistanceM: Double get() = (distanceM - pistes.sumOf { it.distanceM }).coerceAtLeast(0.0)

    /** Difficulty of the piste that took up most of the run. */
    val mainDifficulty: String? get() = pistes.maxByOrNull { it.distanceM }?.difficulty
}

data class RideAnalysis(val legs: List<RideLeg>) {
    val runs: List<RideLeg> get() = legs.filter { it.kind == RideLeg.Kind.RUN }
    val lifts: List<RideLeg> get() = legs.filter { it.kind == RideLeg.Kind.LIFT }
    val skiingSec: Long get() = runs.sumOf { it.movingSec }
    val liftSec: Long get() = lifts.sumOf { it.durationSec }
    val fastest: RideLeg? get() = runs.maxByOrNull { it.maxSpeedKmh }
    val longest: RideLeg? get() = runs.maxByOrNull { it.distanceM }
    val biggestDrop: RideLeg? get() = runs.maxByOrNull { it.dropM }
}

/**
 * Turns the raw run / lift / walk / idle segments into whole runs, the way people count them:
 * a stop or a flat stretch on the way down does not start a new run, the next lift does.
 * Keep in step with ios/SkiResort3D/Sources/Tracking/RideAnalyzer.swift.
 */
object RideAnalyzer {
    data class Segment(val kind: String, val start: Int, val end: Int)

    private const val MAX_STOP_SEC = 900.0
    private const val MAX_CLIMB_M = 25.0
    private const val MIN_RUN_DROP_M = 15.0
    private const val MIN_RUN_DIST_M = 80.0
    /** Away from any known piste, flatter than this is a bus or a cable car over a valley, not a run. */
    private const val MIN_RUN_GRADE = 0.05
    private const val MIN_LIFT_CLIMB_M = 25.0
    private const val MIN_LIFT_SEC = 30.0
    private const val LIFT_STOP_SEC = 240.0
    private const val MOVING_MPS = 0.7
    /** GPS was gone this long and came back this far away: nobody knows how, so the run ends there. */
    private const val LOST_SEC = 60.0
    private const val LOST_M = 200.0
    private const val HYSTERESIS_M = 5.0
    private const val SLOPE_WINDOW_M = 50.0

    fun analyze(
        points: List<TrackPointEntity>,
        eles: List<Double?>,
        segments: List<Segment>,
        /** Distance, time and speed from the point before; 0 across a pause. */
        stepM: DoubleArray,
        stepHorizontalM: DoubleArray,
        stepSec: DoubleArray,
        speedMps: DoubleArray,
        trails: ResortTrailIndex? = null,
        liftMatches: List<LiftMatch> = emptyList(),
    ): RideAnalysis {
        class Open(val kind: RideLeg.Kind, val start: Int, var end: Int, val match: LiftMatch?)

        fun secBetween(a: Int, b: Int) = (points[b].timestampMs - points[a].timestampMs) / 1000.0
        fun rise(a: Int, b: Int): Double {
            val e0 = eles[a]
            val e1 = eles[b]
            return if (e0 != null && e1 != null) e1 - e0 else 0.0
        }

        val found = ArrayList<Open>()
        var closed = true
        for (seg in segments) {
            val last = found.lastOrNull()
            when (seg.kind) {
                "run" -> {
                    val continues = !closed && last?.kind == RideLeg.Kind.RUN &&
                        secBetween(last.end, seg.start) <= MAX_STOP_SEC && rise(last.end, seg.start) <= MAX_CLIMB_M
                    if (continues) last!!.end = seg.end else found += Open(RideLeg.Kind.RUN, seg.start, seg.end, null)
                    closed = false
                }
                "lift" -> {
                    val match = liftMatches
                        .map { it to (minOf(it.endIndex, seg.end) - maxOf(it.startIndex, seg.start)) }
                        .filter { it.second > 0 }
                        .maxByOrNull { it.second }?.first
                    // A short rise on a traverse is not a lift.
                    val resumed = last?.kind == RideLeg.Kind.LIFT && secBetween(last.end, seg.start) <= LIFT_STOP_SEC &&
                        last.match === match && straightM(points, last.end, seg.start) < 80.0
                    if (resumed) {
                        last!!.end = match?.endIndex ?: seg.end
                        closed = true
                    } else if (match != null ||
                        (rise(seg.start, seg.end) >= MIN_LIFT_CLIMB_M && secBetween(seg.start, seg.end) >= MIN_LIFT_SEC)
                    ) {
                        found += Open(RideLeg.Kind.LIFT, match?.startIndex ?: seg.start, match?.endIndex ?: seg.end, match)
                        closed = true
                    }
                }
            }
        }

        val parts = found.flatMap { f ->
            if (f.kind == RideLeg.Kind.LIFT) return@flatMap listOf(f)
            val jumps = (f.start + 1..f.end).filter { secBetween(it - 1, it) >= LOST_SEC && straightM(points, it - 1, it) >= LOST_M }
            val starts = listOf(f.start) + jumps
            val ends = jumps.map { it - 1 } + f.end
            starts.zip(ends).map { (s, e) -> Open(f.kind, s, e, null) }
        }

        val lats = if (trails != null) DoubleArray(points.size) { points[it].lat } else DoubleArray(0)
        val lons = if (trails != null) DoubleArray(points.size) { points[it].lon } else DoubleArray(0)
        val legs = ArrayList<RideLeg>()
        var number = 0
        for (f in parts) {
            val isRun = f.kind == RideLeg.Kind.RUN
            var dist = 0.0
            var flat = 0.0
            var moving = 0.0
            var movingDist = 0.0
            var maxSpeed = 0.0
            for (i in f.start + 1..f.end) {
                dist += stepM[i]
                flat += stepHorizontalM[i]
                if (speedMps[i] >= MOVING_MPS) {
                    moving += stepSec[i]
                    movingDist += stepM[i]
                }
                if (speedMps[i] > maxSpeed) maxSpeed = speedMps[i]
            }
            val (up, down) = if (isRun) climbAndDrop(eles, stepSec, f.start, f.end) else {
                val r = rise(f.start, f.end)
                maxOf(r, 0.0) to maxOf(-r, 0.0)
            }
            if (isRun && (down < MIN_RUN_DROP_M || dist < MIN_RUN_DIST_M)) continue
            val pistes = if (isRun && trails != null) trails.pistesAlong(lats, lons, f.start, f.end) else emptyList()
            if (isRun && pistes.isEmpty() && down < flat * MIN_RUN_GRADE) continue
            if (isRun) number++
            legs += RideLeg(
                kind = f.kind,
                runNumber = if (isRun) number else 0,
                liftName = f.match?.name,
                pistes = pistes,
                startIndex = f.start,
                endIndex = f.end,
                startTimeMs = points[f.start].timestampMs,
                endTimeMs = points[f.end].timestampMs,
                distanceM = dist,
                dropM = down,
                climbM = up,
                durationSec = TrackStatsCalculator.recordedSec(points, f.start, f.end),
                movingSec = moving.toLong(),
                maxSpeedKmh = maxSpeed * 3.6,
                // The distance follows the slope, the top speed is over flat ground: on a steep, even run the average would come out higher.
                avgSpeedKmh = if (moving > 0) minOf(movingDist / moving, maxSpeed) * 3.6 else 0.0,
                startEleM = eles[f.start],
                endEleM = eles[f.end],
                avgSlopeDeg = if (isRun && flat > 0) atan(down / flat) * 180.0 / PI else null,
                maxSlopeDeg = if (isRun) steepest(eles, stepHorizontalM, f.start, f.end) else null,
            )
        }
        return RideAnalysis(legs)
    }

    private fun climbAndDrop(eles: List<Double?>, stepSec: DoubleArray, start: Int, end: Int): Pair<Double, Double> {
        var up = 0.0
        var down = 0.0
        var anchor: Double? = null
        var last: Double? = null
        for (i in start..end) {
            if (i > start && stepSec[i] <= 0.0) {
                // A pause or lost GPS: what happened in between is unknown and does not count.
                val a = anchor
                val l = last
                if (a != null && l != null) { if (l > a) up += l - a else down += a - l }
                anchor = null
                last = null
            }
            val e = eles[i] ?: continue
            last = e
            val a = anchor
            if (a == null) {
                anchor = e
            } else if (abs(e - a) >= HYSTERESIS_M) {
                if (e > a) up += e - a else down += a - e
                anchor = e
            }
        }
        val a = anchor
        if (a != null && last != null) {
            if (last > a) up += last - a else down += a - last
        }
        return up to down
    }

    /** Steepest average over 50 m of ground, so one noisy point does not decide it. */
    private fun steepest(eles: List<Double?>, flat: DoubleArray, start: Int, end: Int): Double? {
        var best: Double? = null
        var j = start
        var window = 0.0
        for (i in start + 1..end) {
            window += flat[i]
            while (j < i - 1 && window - flat[j + 1] >= SLOPE_WINDOW_M) {
                window -= flat[j + 1]
                j++
            }
            val e0 = eles[j]
            val e1 = eles[i]
            if (window >= SLOPE_WINDOW_M && window <= SLOPE_WINDOW_M * 3 && e0 != null && e1 != null) {
                val deg = atan((e0 - e1) / window) * 180.0 / PI
                if (deg > 0 && (best == null || deg > best)) best = deg
            }
        }
        return best
    }

    private fun straightM(points: List<TrackPointEntity>, a: Int, b: Int): Double =
        app.skiresort3d.data.geo.GeoUtils.haversineDistanceKm(points[a].lat, points[a].lon, points[b].lat, points[b].lon) * 1000.0
}
