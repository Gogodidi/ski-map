package app.skiresort3d.data.tracking

import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.sqrt

/** Phone movement at about 25 Hz. All vectors are in the phone's own axes. */
data class MotionSample(
    val timeMs: Long,
    /** Rotation speed in rad/s, right-hand rule. */
    val rot: FloatArray,
    /** Unit vector that points up, away from the ground. */
    val up: FloatArray,
    /** Acceleration without gravity, in m/s². */
    val accel: FloatArray,
) {
    /** Turning speed seen from above, in rad/s: left turns are positive, however the phone lies in the pocket. */
    val yaw: Float get() = rot[0] * up[0] + rot[1] * up[1] + rot[2] * up[2]
}

/** Only what the turn detection needs, so that a whole day fits in memory. */
class MotionTrace(val timesMs: LongArray, val yaw: FloatArray) {
    val size: Int get() = timesMs.size
}

/**
 * The sensor file next to a recording: `motion/<track id>.skm`, about 1.6 MB an hour.
 * It is a row of blocks, each appended in one write, so a recording that was cut off stays readable.
 * Block, little endian: "SKM1", start time (int64 epoch ms), duration to the last sample (int32 ms),
 * count (int32), then per sample nine int16: rotation ×1000, up ×10000, acceleration ×100.
 * Keep in step with ios/SkiResort3D/Sources/Tracking/MotionLog.swift.
 */
object MotionLog {
    private const val MAGIC = 0x314D4B53 // "SKM1"
    private const val HEADER = 20
    private const val ROW = 18
    private const val MAX_COUNT = 10_000

    fun file(filesDir: File, trackId: String): File = File(File(filesDir, "motion"), "$trackId.skm")

    fun encode(samples: List<MotionSample>): ByteArray {
        if (samples.isEmpty()) return ByteArray(0)
        val out = ByteBuffer.allocate(HEADER + samples.size * ROW).order(ByteOrder.LITTLE_ENDIAN)
        out.putInt(MAGIC).putLong(samples.first().timeMs)
        out.putInt((samples.last().timeMs - samples.first().timeMs).toInt()).putInt(samples.size)
        fun put(v: FloatArray, scale: Float) = v.forEach { out.putShort((it * scale).coerceIn(-32767f, 32767f).toInt().toShort()) }
        for (s in samples) {
            put(s.rot, 1000f)
            put(s.up, 10000f)
            put(s.accel, 100f)
        }
        return out.array()
    }

    fun append(file: File, samples: List<MotionSample>) {
        if (samples.isEmpty()) return
        file.parentFile?.mkdirs()
        FileOutputStream(file, true).use { it.write(encode(samples)) }
    }

    /** Stops at the first damaged block and returns what came before it. */
    fun decode(bytes: ByteArray): List<MotionSample> {
        val buf = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        val out = ArrayList<MotionSample>(bytes.size / ROW)
        while (buf.remaining() >= HEADER) {
            if (buf.getInt() != MAGIC) break
            val start = buf.getLong()
            val span = buf.getInt()
            val count = buf.getInt()
            if (count !in 1..MAX_COUNT || span < 0 || buf.remaining() < count * ROW) break
            fun read(scale: Float) = FloatArray(3) { buf.getShort() / scale }
            for (i in 0 until count) {
                val t = if (count == 1) start else start + span.toLong() * i / (count - 1)
                out += MotionSample(t, read(1000f), read(10000f), read(100f))
            }
        }
        return out
    }

    /** Like [decode], without keeping the samples. */
    fun trace(bytes: ByteArray): MotionTrace {
        val buf = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        val times = LongArray(bytes.size / ROW)
        val yaw = FloatArray(bytes.size / ROW)
        var n = 0
        while (buf.remaining() >= HEADER) {
            if (buf.getInt() != MAGIC) break
            val start = buf.getLong()
            val span = buf.getInt()
            val count = buf.getInt()
            if (count !in 1..MAX_COUNT || span < 0 || buf.remaining() < count * ROW) break
            for (i in 0 until count) {
                val at = buf.position()
                times[n] = if (count == 1) start else start + span.toLong() * i / (count - 1)
                yaw[n] = (0..2).sumOf { buf.getShort(at + 2 * it) / 1000.0 * (buf.getShort(at + 6 + 2 * it) / 10000.0) }.toFloat()
                n++
                buf.position(at + ROW)
            }
        }
        return MotionTrace(times.copyOf(n), yaw.copyOf(n))
    }

    fun unit(x: Float, y: Float, z: Float): FloatArray? {
        val n = sqrt(x * x + y * y + z * z)
        return if (n > 0.01f && n.isFinite()) floatArrayOf(x / n, y / n, z / n) else null
    }
}
