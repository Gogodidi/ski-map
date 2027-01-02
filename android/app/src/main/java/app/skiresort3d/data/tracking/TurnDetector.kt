package app.skiresort3d.data.tracking

import app.skiresort3d.data.db.TrackPointEntity
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

data class SkiTurn(val isLeft: Boolean, val startMs: Long, val endMs: Long, val angleDeg: Double) {
    val seconds: Double get() = (endMs - startMs) / 1000.0
}

data class PathPoint(val timeMs: Long, val lat: Double, val lon: Double)

/** What the movement of the phone says about one run. */
data class RunTurns(
    val turns: List<SkiTurn>,
    /** The run with its turns drawn in: GPS decides where, the movement of the phone decides the shape. */
    val path: List<PathPoint>,
) {
    val left: List<SkiTurn> get() = turns.filter { it.isLeft }
    val right: List<SkiTurn> get() = turns.filter { !it.isLeft }
    val averageSec: Double get() = if (turns.isEmpty()) 0.0 else turns.sumOf { it.seconds } / turns.size
}

/**
 * Finds left and right turns from how fast the phone turns when seen from above.
 *
 * Published methods use sensors on the boots or the pelvis; this follows the same idea (strong low-pass,
 * then a switch where the turning changes sides) for a phone in a pocket. The limits below come from
 * simulated runs only and still have to be checked against a filmed run.
 * Keep in step with ios/SkiResort3D/Sources/Tracking/TurnDetector.swift.
 */
object TurnDetector {
    private const val HZ = 25.0
    private const val CUTOFF_HZ = 1.2
    private const val MIN_ANGLE_DEG = 15.0
    private const val MIN_TURN_SEC = 0.4
    private const val MAX_TURN_SEC = 10.0
    private const val MIN_SPEED_MPS = 2.0
    /** Turning slower than this for half a second is riding straight. */
    private const val STRAIGHT_DEG_PER_SEC = 6.0
    private const val STRAIGHT_SEC = 0.5
    private const val MAX_GAP_MS = 1_000L
    private const val PATH_STEP = 5 // of the 25 Hz grid: 5 points a second
    private const val HEADING_SIGMA_SEC = 3.0
    private const val POSITION_SIGMA_SEC = 2.5
    /** Further from GPS than this, the drawn turns would be a guess. */
    private const val MAX_SHIFT_M = 12.0
    private const val M_PER_DEG = 111_195.0

    /** [points] are the GPS points of one run. Null without sensor data for the whole run. */
    fun analyze(points: List<TrackPointEntity>, motion: MotionTrace): RunTurns? {
        if (points.size < 5) return null
        val t0 = points.first().timestampMs
        val t1 = points.last().timestampMs
        val n = ((t1 - t0) / 1000.0 * HZ).toInt() + 1
        if (n < HZ * 5) return null
        val raw = resample(motion, t0, t1, n) ?: return null
        val yaw = lowPass(raw)
        val speeds = TrackStatsCalculator.speedsMps(points)
        speeds[0] = speeds[1]
        val times = LongArray(points.size) { points[it].timestampMs }
        val speed = onGrid(times, speeds, t0, n)
        val turns = findTurns(yaw, speed, t0)
        return RunTurns(turns, drawPath(points, times, yaw, speed, t0, n))
    }

    private fun gridMs(t0: Long, i: Int): Long = t0 + (i * 1000 / HZ).toLong()

    private fun resample(motion: MotionTrace, t0: Long, t1: Long, n: Int): DoubleArray? {
        val at = motion.timesMs
        var j = at.binarySearch(t0).let { if (it < 0) (-it - 2).coerceAtLeast(0) else it }
        if (j >= at.size - 1 || at[j] > t0 + MAX_GAP_MS || at.last() < t1 - MAX_GAP_MS) return null
        val out = DoubleArray(n)
        for (i in 0 until n) {
            val t = gridMs(t0, i)
            while (j < at.size - 2 && at[j + 1] < t) j++
            val span = at[j + 1] - at[j]
            if (span > MAX_GAP_MS) return null
            val f = if (span > 0) ((t - at[j]).toDouble() / span).coerceIn(0.0, 1.0) else 0.0
            out[i] = motion.yaw[j] + (motion.yaw[j + 1] - motion.yaw[j]) * f
        }
        return out
    }

    /** Second-order Butterworth, forwards and backwards, so turns do not shift in time. */
    private fun lowPass(x: DoubleArray): DoubleArray {
        val k = tan(PI * CUTOFF_HZ / HZ)
        val norm = 1 / (1 + sqrt(2.0) * k + k * k)
        val b0 = k * k * norm
        val a1 = 2 * (k * k - 1) * norm
        val a2 = (1 - sqrt(2.0) * k + k * k) * norm
        fun pass(s: DoubleArray): DoubleArray {
            val y = DoubleArray(s.size)
            var x1 = s[0]; var x2 = s[0]; var y1 = s[0]; var y2 = s[0]
            for (i in s.indices) {
                y[i] = b0 * (s[i] + 2 * x1 + x2) - a1 * y1 - a2 * y2
                x2 = x1; x1 = s[i]; y2 = y1; y1 = y[i]
            }
            return y
        }
        return pass(pass(x).reversedArray()).reversedArray()
    }

    private fun findTurns(yaw: DoubleArray, speed: DoubleArray, t0: Long): List<SkiTurn> {
        val limit = STRAIGHT_DEG_PER_SEC * PI / 180
        val quiet = (STRAIGHT_SEC * HZ).toInt()
        val turns = ArrayList<SkiTurn>()
        var start = -1
        var last = -1
        for (i in 0..yaw.size) {
            if (i < yaw.size && abs(yaw[i]) >= limit) {
                if (start < 0) start = i
                last = i
            } else if (start >= 0 && (i == yaw.size || i - last > quiet)) {
                turns += turnsIn(yaw, speed, t0, start, last)
                start = -1
            }
        }
        return turns
    }

    /** One stretch without riding straight: split where the turning changes sides. */
    private fun turnsIn(yaw: DoubleArray, speed: DoubleArray, t0: Long, from: Int, to: Int): List<SkiTurn> {
        class Lobe(val start: Int, var end: Int, var angle: Double)

        val lobes = ArrayList<Lobe>()
        for (i in from..to) {
            val step = yaw[i] / HZ * 180 / PI
            val last = lobes.lastOrNull()
            if (last != null && (last.angle >= 0) == (step >= 0)) {
                last.end = i
                last.angle += step
            } else {
                lobes += Lobe(i, i, step)
            }
        }
        // A wobble inside a turn joins the two halves around it, the smallest wobble first.
        while (lobes.size > 2) {
            val k = (1 until lobes.size - 1).minByOrNull { abs(lobes[it].angle) } ?: break
            if (abs(lobes[k].angle) >= MIN_ANGLE_DEG) break
            lobes[k - 1].angle += lobes[k].angle + lobes[k + 1].angle
            lobes[k - 1].end = lobes[k + 1].end
            lobes.removeAt(k + 1)
            lobes.removeAt(k)
        }
        return lobes.mapNotNull { l ->
            val sec = (l.end - l.start + 1) / HZ
            if (abs(l.angle) < MIN_ANGLE_DEG || sec < MIN_TURN_SEC || sec > MAX_TURN_SEC ||
                speed[(l.start + l.end) / 2] < MIN_SPEED_MPS
            ) {
                null
            } else {
                SkiTurn(l.angle > 0, gridMs(t0, l.start), gridMs(t0, l.end + 1), abs(l.angle))
            }
        }
    }

    private fun onGrid(times: LongArray, values: DoubleArray, t0: Long, n: Int): DoubleArray {
        var j = 0
        return DoubleArray(n) { i ->
            val t = gridMs(t0, i)
            while (j < times.size - 2 && times[j + 1] < t) j++
            val span = (times[j + 1] - times[j]).toDouble()
            val f = if (span > 0) ((t - times[j]) / span).coerceIn(0.0, 1.0) else 0.0
            values[j] + (values[j + 1] - values[j]) * f
        }
    }

    private fun drawPath(points: List<TrackPointEntity>, times: LongArray, yaw: DoubleArray, speed: DoubleArray, t0: Long, n: Int): List<PathPoint> {
        val lat0 = points[0].lat
        val lon0 = points[0].lon
        val kx = M_PER_DEG * cos(lat0 * PI / 180)
        val gx = onGrid(times, DoubleArray(points.size) { (points[it].lon - lon0) * kx }, t0, n)
        val gy = onGrid(times, DoubleArray(points.size) { (points[it].lat - lat0) * M_PER_DEG }, t0, n)

        // Direction from the phone is exact in shape but not in compass direction: take that from GPS.
        val turned = DoubleArray(n)
        for (i in 1 until n) turned[i] = turned[i - 1] + yaw[i] / HZ
        val half = (1.5 * HZ).toInt()
        val c = DoubleArray(n)
        val s = DoubleArray(n)
        for (i in 0 until n) {
            val a = (i - half).coerceAtLeast(0)
            val b = (i + half).coerceAtMost(n - 1)
            val dx = gx[b] - gx[a]
            val dy = gy[b] - gy[a]
            val offset = atan2(dy, dx) - turned[i]
            val weight = hypot(dx, dy)
            c[i] = cos(offset) * weight
            s[i] = sin(offset) * weight
        }
        val cs = gaussian(c, HEADING_SIGMA_SEC * HZ)
        val ss = gaussian(s, HEADING_SIGMA_SEC * HZ)
        val px = DoubleArray(n)
        val py = DoubleArray(n)
        for (i in 1 until n) {
            val heading = turned[i] + atan2(ss[i], cs[i])
            px[i] = px[i - 1] + cos(heading) * speed[i] / HZ
            py[i] = py[i - 1] + sin(heading) * speed[i] / HZ
        }
        // Over several seconds GPS is right, within a turn the phone's movement is.
        val rx = gaussian(DoubleArray(n) { gx[it] - px[it] }, POSITION_SIGMA_SEC * HZ)
        val ry = gaussian(DoubleArray(n) { gy[it] - py[it] }, POSITION_SIGMA_SEC * HZ)
        val idx = (0 until n step PATH_STEP).toMutableList().also { if (it.last() != n - 1) it += n - 1 }
        return idx.map { i ->
            var dx = px[i] + rx[i] - gx[i]
            var dy = py[i] + ry[i] - gy[i]
            val d = hypot(dx, dy)
            if (d > MAX_SHIFT_M) {
                dx *= MAX_SHIFT_M / d
                dy *= MAX_SHIFT_M / d
            }
            PathPoint(gridMs(t0, i), lat0 + (gy[i] + dy) / M_PER_DEG, lon0 + (gx[i] + dx) / kx)
        }
    }

    /** At the ends the window is mirrored through the end value, so that a slope stays a slope. */
    private fun gaussian(x: DoubleArray, sigma: Double): DoubleArray {
        val r = min((sigma * 3).toInt(), x.size - 1)
        val w = DoubleArray(r + 1) { exp(-0.5 * it * it / (sigma * sigma)) }
        val last = x.size - 1
        fun at(i: Int) = when {
            i < 0 -> 2 * x[0] - x[-i]
            i > last -> 2 * x[last] - x[2 * last - i]
            else -> x[i]
        }
        return DoubleArray(x.size) { i ->
            var sum = x[i] * w[0]
            var total = w[0]
            for (k in 1..r) {
                sum += (at(i - k) + at(i + k)) * w[k]
                total += 2 * w[k]
            }
            sum / total
        }
    }
}
