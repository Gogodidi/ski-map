package app.skiresort3d

import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.tracking.MotionLog
import app.skiresort3d.data.tracking.MotionSample
import app.skiresort3d.data.tracking.MotionTrace
import app.skiresort3d.data.tracking.TurnDetector
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sqrt

/**
 * A simulated run: 24 known turns of 1 to 3.4 s, the phone askew in a moving trouser pocket, GPS once a second
 * with drift. It shows that the method works, not how well it does on snow.
 */
class TurnDetectorTest {
    private fun bytes(name: String) = javaClass.classLoader!!.getResource(name)!!.readBytes()
    private val run = JSONObject(String(bytes("simulated-turns.json")))
    private val startMs = run.getLong("startMs")
    private val motion = MotionLog.decode(bytes("simulated-turns.skm"))
    private val trace = MotionLog.trace(bytes("simulated-turns.skm"))
    private fun traceOf(samples: List<MotionSample>) = MotionLog.trace(MotionLog.encode(samples))
    private val points = run.getJSONArray("points").let { a ->
        List(a.length()) { i ->
            val p = a.getJSONArray(i)
            TrackPointEntity(
                trackId = "t", timestampMs = startMs + p.getLong(0), lat = p.getDouble(1), lon = p.getDouble(2), speedMps = p.getDouble(3),
            )
        }
    }

    @Test
    fun everyTurnIsFoundOnTheRightSide() {
        val turns = TurnDetector.analyze(points, trace)!!.turns
        val truth = run.getJSONArray("truth").let { a -> List(a.length()) { a.getJSONArray(it) } }
        assertEquals(truth.map { it.getBoolean(0) }, turns.map { it.isLeft })
        turns.zip(truth).forEach { (turn, real) ->
            assertEquals(real.getDouble(1), (turn.startMs - startMs).toDouble(), 350.0)
            assertEquals(real.getDouble(3), turn.angleDeg, real.getDouble(3) * 0.25)
        }
    }

    @Test
    fun theDrawnPathIsCloserToTheRealTurnsThanGps() {
        val path = TurnDetector.analyze(points, trace)!!.path
        val truth = run.getJSONArray("path").let { a -> List(a.length()) { a.getJSONArray(it) } }
        val k = 111_195.0
        // Shape error: what is left after the slow GPS drift is taken out.
        fun shapeError(at: (Long) -> Pair<Double, Double>): Double {
            val dx = ArrayList<Double>()
            val dy = ArrayList<Double>()
            for (t in truth) {
                val (lat, lon) = at(startMs + t.getLong(0))
                dy += (lat - t.getDouble(1)) * k
                dx += (lon - t.getDouble(2)) * k * cos(Math.toRadians(lat))
            }
            val r = 12
            var sum = 0.0
            for (i in r until dx.size - r) {
                val w = i - r..i + r
                sum += hypot(dx[i] - w.sumOf { dx[it] } / w.count(), dy[i] - w.sumOf { dy[it] } / w.count()).let { it * it }
            }
            return sqrt(sum / (dx.size - 2 * r))
        }
        val drawn = shapeError { t -> path.minByOrNull { abs(it.timeMs - t) }!!.let { it.lat to it.lon } }
        val gps = shapeError { t ->
            val j = points.indexOfLast { it.timestampMs <= t }.coerceIn(0, points.size - 2)
            val f = ((t - points[j].timestampMs) / 1000.0).coerceIn(0.0, 1.0)
            (points[j].lat + (points[j + 1].lat - points[j].lat) * f) to (points[j].lon + (points[j + 1].lon - points[j].lon) * f)
        }
        assertTrue("drawn $drawn m, gps $gps m", drawn < gps)
    }

    @Test
    fun theWayThePhoneLiesDoesNotMatter() {
        // The same movement with the phone upside down and sideways.
        fun turn(v: FloatArray) = floatArrayOf(v[2], -v[1], v[0])
        val other = motion.map { MotionSample(it.timeMs, turn(it.rot), turn(it.up), turn(it.accel)) }
        val expected = TurnDetector.analyze(points, trace)!!.turns
        val found = TurnDetector.analyze(points, traceOf(other))!!.turns
        assertEquals(expected.map { it.isLeft to it.startMs }, found.map { it.isLeft to it.startMs })
    }

    @Test
    fun ridingStraightHasNoTurns() {
        val straight = points.filter { it.timestampMs - startMs <= 9_000 }
        assertEquals(0, TurnDetector.analyze(straight, trace)!!.turns.size)
    }

    @Test
    fun withoutSensorDataThereIsNothingToShow() {
        assertNull(TurnDetector.analyze(points, traceOf(emptyList())))
        // The sensors stopped for 3 s in the middle.
        val keep = trace.timesMs.indices.filter { trace.timesMs[it] - startMs !in 30_000L..33_000L }
        assertNull(TurnDetector.analyze(points, MotionTrace(keep.map { trace.timesMs[it] }.toLongArray(), keep.map { trace.yaw[it] }.toFloatArray())))
    }

    @Test
    fun aFileThatWasCutOffIsReadUpToThere() {
        val whole = bytes("simulated-turns.skm")
        assertEquals(motion.map { it.timeMs }, trace.timesMs.toList())
        assertEquals(motion[700].yaw, trace.yaw[700], 0.001f)
        assertEquals(125, MotionLog.trace(whole.copyOf(20 + 125 * 18 + 300)).size)
        assertEquals(125, MotionLog.decode(whole.copyOf(20 + 125 * 18 + 300)).size)
        val again = MotionLog.decode(MotionLog.encode(motion.take(125)))
        assertEquals(motion[60].timeMs, again[60].timeMs)
        assertEquals(motion[60].yaw, again[60].yaw, 0.01f)
    }
}
