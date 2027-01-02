package app.skiresort3d.service

import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import app.skiresort3d.data.tracking.MotionLog
import app.skiresort3d.data.tracking.MotionSample
import java.io.File
import kotlin.math.abs

/**
 * Writes the phone's movement to the file next to a ski recording, for the turns.
 * Runs inside the recording service, whose wake lock keeps the sensors going with the screen off.
 */
class MotionRecorder(private val sensors: SensorManager, private val file: File) : SensorEventListener {
    private class Reading(val ns: Long, val x: Float, val y: Float, val z: Float)

    private val thread = HandlerThread("motion").apply { start() }
    private val handler = Handler(thread.looper)
    private val gyro = ArrayDeque<Reading>()
    private val gravity = ArrayDeque<Reading>()
    private val accel = ArrayDeque<Reading>()
    private var failed = false

    /** False on phones without a gyroscope: then there are no turns to find. */
    fun start(): Boolean {
        val wanted = listOf(Sensor.TYPE_GYROSCOPE, Sensor.TYPE_GRAVITY, Sensor.TYPE_LINEAR_ACCELERATION)
            .map { sensors.getDefaultSensor(it) }
        if (wanted.any { it == null }) {
            thread.quitSafely()
            return false
        }
        // The sensor chip may hold a second of readings, so the processor wakes up less often.
        wanted.forEach { sensors.registerListener(this, it, PERIOD_US, BATCH_US, handler) }
        return true
    }

    /** Writes what is left and stops. */
    fun stop() {
        sensors.unregisterListener(this)
        handler.post { write(everything = true) }
        thread.quitSafely()
    }

    override fun onSensorChanged(event: SensorEvent) {
        val reading = Reading(event.timestamp, event.values[0], event.values[1], event.values[2])
        when (event.sensor.type) {
            Sensor.TYPE_GYROSCOPE -> gyro += reading
            Sensor.TYPE_GRAVITY -> gravity += reading
            Sensor.TYPE_LINEAR_ACCELERATION -> accel += reading
        }
        if (gyro.size >= BLOCK + SPARE) write(everything = false)
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private fun write(everything: Boolean) {
        val count = if (everything) gyro.size else gyro.size - SPARE
        val offsetMs = System.currentTimeMillis() - SystemClock.elapsedRealtime()
        val samples = ArrayList<MotionSample>(count)
        repeat(count) {
            val g = gyro.removeFirst()
            val up = nearest(gravity, g.ns)?.let { MotionLog.unit(it.x, it.y, it.z) }
            val a = nearest(accel, g.ns)
            val timeMs = offsetMs + g.ns / 1_000_000
            // A break starts a new block: times inside a block are evenly spread.
            if (samples.isNotEmpty() && timeMs - samples.last().timeMs > MAX_STEP_MS) {
                append(samples)
                samples.clear()
            }
            if (up != null && a != null) {
                samples += MotionSample(timeMs, floatArrayOf(g.x, g.y, g.z), up, floatArrayOf(a.x, a.y, a.z))
            }
        }
        append(samples)
    }

    private fun append(samples: List<MotionSample>) {
        if (failed) return
        // A full disk must not stop the GPS recording.
        runCatching { MotionLog.append(file, samples) }.onFailure { failed = true }
    }

    /** Sensors report in separate batches, so readings are matched by their own time. */
    private fun nearest(from: ArrayDeque<Reading>, ns: Long): Reading? {
        while (from.size > 1 && abs(from[1].ns - ns) <= abs(from[0].ns - ns)) from.removeFirst()
        return from.firstOrNull()?.takeIf { abs(it.ns - ns) < 200_000_000L }
    }

    private companion object {
        const val PERIOD_US = 40_000
        const val BATCH_US = 1_000_000
        /** Five seconds in a block; two more wait for the other sensors. */
        const val BLOCK = 125
        const val SPARE = 50
        const val MAX_STEP_MS = 200L
    }
}
