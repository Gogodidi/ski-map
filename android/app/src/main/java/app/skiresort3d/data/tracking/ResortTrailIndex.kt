package app.skiresort3d.data.tracking

import org.json.JSONObject
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sqrt

/** One piste or lift line from `pistes/<resort>.json`, in local meters (x east, y north). */
class TrailLine(
    val name: String?,
    /** Piste difficulty or lift type, as written in the file. */
    val type: String?,
    val xs: DoubleArray,
    val ys: DoubleArray,
) {
    /** Distance from the first vertex to each vertex. */
    val along: DoubleArray = DoubleArray(xs.size).also { out ->
        for (i in 1 until xs.size) out[i] = out[i - 1] + hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])
    }
    val lengthM: Double get() = along.last()
    val minX = xs.min()
    val maxX = xs.max()
    val minY = ys.min()
    val maxY = ys.max()
}

/** How far one run followed one piste. */
data class PisteShare(val name: String?, val difficulty: String?, val distanceM: Double)

/** Points [startIndex]..[endIndex] were spent riding this lift. */
data class LiftMatch(val startIndex: Int, val endIndex: Int, val name: String?, val type: String?)

/**
 * Piste and lift lines of one resort, used to name runs and to recognise lift rides.
 *
 * Lifts are matched by their line and not only by climbing: with DEM elevations a cable car over a
 * valley (the Vanoise Express) looks like a steep descent followed by a climb.
 * Keep in step with ios/SkiResort3D/Sources/Tracking/ResortTrailIndex.swift.
 */
class ResortTrailIndex(
    val originLat: Double,
    val originLon: Double,
    val pistes: List<TrailLine>,
    val lifts: List<TrailLine>,
) {
    private val metersPerDegLon = METERS_PER_DEG * cos(originLat * PI / 180.0)
    private val cells = HashMap<Long, MutableList<IntArray>>() // [piste, vertex]

    init {
        pistes.forEachIndexed { p, line ->
            for (i in 1 until line.xs.size) {
                val x0 = minOf(line.xs[i - 1], line.xs[i]) - PISTE_RADIUS_M
                val x1 = maxOf(line.xs[i - 1], line.xs[i]) + PISTE_RADIUS_M
                val y0 = minOf(line.ys[i - 1], line.ys[i]) - PISTE_RADIUS_M
                val y1 = maxOf(line.ys[i - 1], line.ys[i]) + PISTE_RADIUS_M
                for (cx in cell(x0)..cell(x1)) {
                    for (cy in cell(y0)..cell(y1)) {
                        cells.getOrPut(key(cx, cy)) { mutableListOf() }.add(intArrayOf(p, i))
                    }
                }
            }
        }
    }

    private fun cell(v: Double): Int = kotlin.math.floor(v / CELL_M).toInt()
    private fun key(cx: Int, cy: Int): Long = (cx.toLong() shl 32) xor (cy.toLong() and 0xFFFFFFFFL)
    fun x(lon: Double): Double = (lon - originLon) * metersPerDegLon
    fun y(lat: Double): Double = (lat - originLat) * METERS_PER_DEG

    /** Pistes followed between two points, in the order they were skied. Short touches are left out. */
    fun pistesAlong(lats: DoubleArray, lons: DoubleArray, start: Int, end: Int): List<PisteShare> {
        data class Acc(val line: TrailLine, var dist: Double, val order: Int)

        val acc = LinkedHashMap<String, Acc>()
        var total = 0.0
        var lastKey: String? = null
        var px = x(lons[start])
        var py = y(lats[start])
        for (i in start + 1..end) {
            val cx = x(lons[i])
            val cy = y(lats[i])
            val step = hypot(cx - px, cy - py)
            if (step < SAMPLE_STEP_M && i != end) continue
            total += step
            var best: TrailLine? = null
            var bestScore = PISTE_RADIUS_M
            cells[key(cell(cx), cell(cy))]?.forEach { (p, v) ->
                val line = pistes[p]
                val d = segmentDistance(cx, cy, line.xs[v - 1], line.ys[v - 1], line.xs[v], line.ys[v])
                if (d <= PISTE_RADIUS_M) {
                    // Stay on the current piste at crossings, and prefer named lines.
                    val score = d - (if (keyOf(line) == lastKey) 8.0 else 0.0) + (if (line.name == null) 8.0 else 0.0)
                    if (score < bestScore) {
                        bestScore = score
                        best = line
                    }
                }
            }
            best?.let { line ->
                val k = keyOf(line)
                lastKey = k
                acc.getOrPut(k) { Acc(line, 0.0, acc.size) }.dist += step
            }
            px = cx
            py = cy
        }
        val min = maxOf(MIN_PISTE_M, total * MIN_PISTE_SHARE)
        return acc.values.filter { it.dist >= min }
            .sortedBy { it.order }
            .map { PisteShare(it.line.name, it.line.type, it.dist) }
    }

    private fun keyOf(line: TrailLine): String = line.name ?: "?${line.type}"

    fun matchLifts(
        lats: DoubleArray,
        lons: DoubleArray,
        timesMs: LongArray,
        eles: List<Double?>,
    ): List<LiftMatch> {
        if (lats.size < 2 || lifts.isEmpty()) return emptyList()
        val idx = ArrayList<Int>()
        var lastT = Long.MIN_VALUE
        for (i in lats.indices) {
            if (i == 0 || i == lats.lastIndex || timesMs[i] - lastT >= LIFT_SAMPLE_MS) {
                idx += i
                lastT = timesMs[i]
            }
        }
        val sx = DoubleArray(idx.size) { x(lons[idx[it]]) }
        val sy = DoubleArray(idx.size) { y(lats[idx[it]]) }

        val found = ArrayList<Candidate>()
        for (lift in lifts) {
            if (lift.lengthM < MIN_LIFT_M) continue
            var k = 0
            while (k < idx.size) {
                // One stretch near the line, allowing a few stray samples.
                val samples = ArrayList<Int>()
                val pos = ArrayList<Double>()
                val dev = ArrayList<Double>()
                var misses = 0
                while (k < idx.size && misses <= MAX_MISSES) {
                    val hit = project(lift, sx[k], sy[k])
                    if (hit != null) {
                        samples += k
                        pos += hit.first
                        dev += hit.second
                        misses = 0
                    } else if (samples.isEmpty()) {
                        k++
                        break
                    } else {
                        misses++
                    }
                    k++
                }
                if (samples.size < 3) continue
                collect(lift, idx, samples, pos, dev, timesMs, eles, reversed = false, out = found)
                if (lift.type in TWO_WAY_LIFTS) {
                    val back = pos.map { lift.lengthM - it }
                    collect(lift, idx, samples, back, dev, timesMs, eles, reversed = true, out = found)
                }
            }
        }

        // Parallel cables overlap: keep the one that fits best.
        found.sortByDescending { it.score }
        val kept = ArrayList<Candidate>()
        for (c in found) {
            if (kept.none { c.start < it.end && it.start < c.end }) kept += c
        }
        return kept.sortedBy { it.start }.map { LiftMatch(it.start, it.end, it.lift.name, it.lift.type) }
    }

    private class Candidate(val lift: TrailLine, val start: Int, val end: Int, val score: Double)

    private fun collect(
        lift: TrailLine,
        idx: List<Int>,
        samples: List<Int>,
        pos: List<Double>,
        dev: List<Double>,
        timesMs: LongArray,
        eles: List<Double?>,
        reversed: Boolean,
        out: MutableList<Candidate>,
    ) {
        var from = 0
        while (from < samples.size - 1) {
            var top = from
            var k = from + 1
            while (k < samples.size && pos[k] >= pos[top] - LIFT_BACKTRACK_M) {
                if (pos[k] > pos[top]) top = k
                k++
            }
            // Leave out the queue at the bottom and the stop at the top.
            var a = from
            for (q in from..top) if (pos[q] <= pos[from] + LIFT_STATION_M) a = q
            var b = top
            while (b > a + 1 && pos[b - 1] >= pos[top] - LIFT_STATION_M) b--
            val covered = pos[b] - pos[a]
            if (b > a && covered >= maxOf(MIN_LIFT_M, lift.lengthM * MIN_LIFT_COVERAGE)) {
                val start = idx[samples[a]]
                val end = idx[samples[b]]
                val sec = (timesMs[end] - timesMs[start]) / 1000.0
                val speed = if (sec > 0) covered / sec else 0.0
                val meanDev = (a..b).sumOf { dev[it] } / (b - a + 1)
                val e0 = eles.getOrNull(start)
                val e1 = eles.getOrNull(end)
                val goesDown = e0 != null && e1 != null && e1 - e0 < -20.0
                val skiedUnderneath = (goesDown || reversed) &&
                    !(meanDev <= 12.0 && isSteady(idx, samples, pos, a, b, timesMs))
                if (speed in 0.5..14.0 && meanDev <= 22.0 && !skiedUnderneath) {
                    out += Candidate(lift, start, end, covered * (1.0 - meanDev / 100.0))
                }
            }
            from = maxOf(k, top + 1)
        }
    }

    /** A cabin keeps its speed; someone skiing below the cable does not. */
    private fun isSteady(idx: List<Int>, samples: List<Int>, pos: List<Double>, a: Int, b: Int, timesMs: LongArray): Boolean {
        val speeds = ArrayList<Double>()
        for (q in a + 1..b) {
            val dt = (timesMs[idx[samples[q]]] - timesMs[idx[samples[q - 1]]]) / 1000.0
            if (dt > 0) speeds += (pos[q] - pos[q - 1]) / dt
        }
        if (speeds.size < 5) return false
        val mean = speeds.average()
        val sd = sqrt(speeds.sumOf { (it - mean) * (it - mean) } / speeds.size)
        return mean > 0 && sd / mean < 0.35
    }

    /** Position along the lift and distance from it, or null when too far away. */
    private fun project(line: TrailLine, px: Double, py: Double): Pair<Double, Double>? {
        val r = LIFT_RADIUS_M
        if (px < line.minX - r || px > line.maxX + r || py < line.minY - r || py > line.maxY + r) return null
        var best = r
        var at = -1.0
        for (i in 1 until line.xs.size) {
            val ax = line.xs[i - 1]
            val ay = line.ys[i - 1]
            val dx = line.xs[i] - ax
            val dy = line.ys[i] - ay
            val len2 = dx * dx + dy * dy
            val t = if (len2 > 0) (((px - ax) * dx + (py - ay) * dy) / len2).coerceIn(0.0, 1.0) else 0.0
            val d = hypot(px - (ax + dx * t), py - (ay + dy * t))
            if (d <= best) {
                best = d
                at = line.along[i - 1] + sqrt(len2) * t
            }
        }
        return if (at >= 0) at to best else null
    }

    companion object {
        private const val METERS_PER_DEG = 111_195.0
        private const val CELL_M = 100.0
        private const val PISTE_RADIUS_M = 35.0
        private const val SAMPLE_STEP_M = 12.0
        private const val MIN_PISTE_M = 120.0
        private const val MIN_PISTE_SHARE = 0.12
        private const val LIFT_RADIUS_M = 45.0
        private const val LIFT_SAMPLE_MS = 3_000L
        private const val LIFT_BACKTRACK_M = 40.0
        private const val LIFT_STATION_M = 10.0
        private const val MIN_LIFT_M = 80.0
        private const val MIN_LIFT_COVERAGE = 0.6
        private const val MAX_MISSES = 3
        private val TWO_WAY_LIFTS = setOf("cable_car", "gondola", "mixed_lift", "funicular")

        private fun segmentDistance(px: Double, py: Double, ax: Double, ay: Double, bx: Double, by: Double): Double {
            val dx = bx - ax
            val dy = by - ay
            val len2 = dx * dx + dy * dy
            val t = if (len2 > 0) (((px - ax) * dx + (py - ay) * dy) / len2).coerceIn(0.0, 1.0) else 0.0
            return hypot(px - (ax + dx * t), py - (ay + dy * t))
        }

        /** Reads `pistes/<resort>.json`. Roads, ski tours and cross-country tracks are left out. */
        fun parse(json: String): ResortTrailIndex? = runCatching {
            val root = JSONObject(json)
            val lines = ArrayList<Triple<JSONObject, List<DoubleArray>, Boolean>>()
            for ((key, isLift) in listOf("pistes" to false, "lifts" to true)) {
                val features = root.optJSONObject(key)?.optJSONArray("features") ?: continue
                for (f in 0 until features.length()) {
                    val feature = features.getJSONObject(f)
                    val props = feature.optJSONObject("properties") ?: continue
                    if (!isLift && props.optString("pisteType") !in setOf("downhill", "connection")) continue
                    val geometry = feature.optJSONObject("geometry") ?: continue
                    if (geometry.optString("type") != "LineString") continue
                    val coords = geometry.getJSONArray("coordinates")
                    if (coords.length() < 2) continue
                    lines += Triple(
                        props,
                        List(coords.length()) { c -> coords.getJSONArray(c).let { doubleArrayOf(it.getDouble(0), it.getDouble(1)) } },
                        isLift,
                    )
                }
            }
            val first = lines.firstOrNull()?.second?.first() ?: return@runCatching null
            val lon0 = first[0]
            val lat0 = first[1]
            val kx = METERS_PER_DEG * cos(lat0 * PI / 180.0)
            fun line(props: JSONObject, coords: List<DoubleArray>, typeKey: String) = TrailLine(
                name = props.textOrNull("name"),
                type = props.textOrNull(typeKey),
                xs = DoubleArray(coords.size) { (coords[it][0] - lon0) * kx },
                ys = DoubleArray(coords.size) { (coords[it][1] - lat0) * METERS_PER_DEG },
            )
            ResortTrailIndex(
                originLat = lat0,
                originLon = lon0,
                pistes = lines.filter { !it.third }.map { line(it.first, it.second, "difficulty") },
                lifts = lines.filter { it.third }.map { line(it.first, it.second, "liftType") },
            )
        }.getOrNull()

        private fun JSONObject.textOrNull(key: String): String? =
            if (isNull(key)) null else optString(key).trim().takeIf { it.isNotEmpty() }
    }
}
