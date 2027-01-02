package app.skiresort3d.data.tracking

import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.geo.GeoUtils
import kotlin.math.abs

/**
 * Two recordings of the same skiing become one: what the phone has stays as it is, and another recording,
 * mostly a watch's, only fills in where the phone has nothing. So no run counts twice and none gets lost.
 */
object WatchFill {
    /** The phone writes no points for a shorter time in between anyway. */
    private const val GAP_MS = 60_000L
    /** Standing still, such as at lunch, leaves a gap too, and filling that in only adds GPS noise. */
    private const val MOVED_M = 100.0
    private const val SAME_PLACE_M = 100.0
    private const val SAME_TIME_MS = 15_000L
    private const val JOINED_MS = 30_000L
    private const val LIFT_M = 30.0

    fun overlap(a: List<TrackPointEntity>, b: List<TrackPointEntity>): Boolean =
        a.isNotEmpty() && b.isNotEmpty() && a.first().timestampMs <= b.last().timestampMs && b.first().timestampMs <= a.last().timestampMs

    /** Whether both were at the same places at the same times. A phone left in the hut, or a friend's file, was not. */
    fun isSameOuting(phone: List<TrackPointEntity>, watch: List<TrackPointEntity>): Boolean {
        if (!overlap(phone, watch)) return false
        val apart = mutableListOf<Double>()
        var j = 0
        for (point in phone) {
            while (j < watch.lastIndex && abs(watch[j + 1].timestampMs - point.timestampMs) <= abs(watch[j].timestampMs - point.timestampMs)) j++
            if (abs(watch[j].timestampMs - point.timestampMs) <= SAME_TIME_MS) apart += meters(point, watch[j])
        }
        // Nothing to compare when the phone was paused all that time.
        return apart.isEmpty() || apart.sorted()[apart.size / 2] <= SAME_PLACE_M
    }

    /**
     * @param phones recordings that [isSameOuting] as [watch], in the order of their start
     * @return which points of [watch] each of them lacks
     */
    fun missing(phones: List<List<TrackPointEntity>>, watch: List<TrackPointEntity>): List<List<TrackPointEntity>> {
        val out = phones.map { mutableListOf<TrackPointEntity>() }
        // What belongs in the same gap comes one after the other.
        var piece = mutableListOf<TrackPointEntity>()
        var place: Gap? = null
        fun close() {
            val gap = place
            if (gap != null && moved(piece)) {
                val before = gap.before
                val after = gap.after
                // Between two recordings, the end of a lift ride is where no run is cut in two.
                val cut = if (before != null && after != null && before != after) topOfLift(piece) else null
                val first = if (cut == null) piece else piece.subList(0, cut + 1)
                out[before ?: after!!] += first
                if (cut != null) out[after!!] += piece.subList(cut + 1, piece.size)
            }
            piece = mutableListOf()
        }
        val gaps = gaps(phones)
        var at = 0
        for (point in watch) {
            while (at < gaps.size && gaps[at].toMs <= point.timestampMs) at++
            val gap = gaps.getOrNull(at)?.takeIf { point.timestampMs > it.fromMs }
            if (gap != place) {
                close()
                place = gap
            }
            if (gap != null) piece += point
        }
        close()
        return out
    }

    /** Resume points that the [extra] points now lead up to without a break. */
    fun joined(phone: List<TrackPointEntity>, extra: List<TrackPointEntity>): List<TrackPointEntity> {
        val times = extra.map { it.timestampMs }
        return phone.filter { point ->
            if (!point.isPauseResumeBreak) return@filter false
            val before = times.binarySearch(point.timestampMs).let { if (it < 0) -it - 2 else it }
            before >= 0 && point.timestampMs - times[before] <= JOINED_MS
        }.map { it.copy(isPauseResumeBreak = false) }
    }

    /** A time without a phone point, between recordings [before] and [after], or inside one. */
    private data class Gap(val fromMs: Long, val toMs: Long, val before: Int?, val after: Int?)

    private fun gaps(phones: List<List<TrackPointEntity>>): List<Gap> {
        val gaps = mutableListOf<Gap>()
        var lastMs = Long.MIN_VALUE
        var last: Int? = null
        phones.flatMapIndexed { i, points -> points.map { it.timestampMs to i } }.sortedBy { it.first }.forEach { (ms, i) ->
            if (last == null || ms - lastMs > GAP_MS) gaps += Gap(lastMs, ms, last, i)
            lastMs = ms
            last = i
        }
        gaps += Gap(lastMs, Long.MAX_VALUE, last, null)
        return gaps
    }

    private fun moved(piece: List<TrackPointEntity>): Boolean = piece.any { meters(piece.first(), it) >= MOVED_M }

    /** Where the longest way up ends, or null when nothing goes up. */
    private fun topOfLift(piece: List<TrackPointEntity>): Int? {
        var lowest = Double.MAX_VALUE
        var most = LIFT_M
        var top: Int? = null
        piece.forEachIndexed { i, point ->
            val ele = point.rawEleM ?: return@forEachIndexed
            lowest = minOf(lowest, ele)
            if (ele - lowest > most) {
                most = ele - lowest
                top = i
            }
        }
        return top
    }

    private fun meters(a: TrackPointEntity, b: TrackPointEntity) = GeoUtils.haversineDistanceKm(a.lat, a.lon, b.lat, b.lon) * 1000.0
}
