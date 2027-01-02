package app.skiresort3d.data.tracking

import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.db.TrackSegmentEntity
import org.json.JSONArray
import org.json.JSONObject

/** The numbers on the record page, so that the replay shows the same ones. */
data class ReplaySummary(
    val distanceM: Double,
    val dropM: Double,
    val maxSpeedKmh: Double,
    val runs: List<RideLeg>,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("distanceM", distanceM)
        .put("dropM", dropM)
        .put("maxSpeedKmh", maxSpeedKmh)
        .put("runs", JSONArray(runs.map { JSONObject().put("startMs", it.startTimeMs).put("endMs", it.endTimeMs).put("dropM", it.dropM) }))

    companion object {
        /** The whole day, or only [run]. */
        fun of(track: TrackEntity, analysis: RideAnalysis?, run: RideLeg?): ReplaySummary? = when {
            run != null -> ReplaySummary(run.distanceM, run.dropM, run.maxSpeedKmh, listOf(run))
            track.activityType == "hike" -> ReplaySummary(track.totalDistanceM, track.hikeDescentM, track.maxSpeedKmh, emptyList())
            analysis != null -> ReplaySummary(track.totalDistanceM, track.skiVerticalDropM, track.maxSpeedKmh, analysis.runs)
            else -> null
        }
    }
}

/**
 * Builds strict `ride-replay-v1` JSON payload accepted by both Three.js `resort3dEngine.ts`
 * and MapLibre `ExplorePlannerPage.tsx` (enforcing strictly increasing epochMs timestamps).
 */
object ReplayJsonBuilder {
    fun buildJson(
        track: TrackEntity,
        points: List<TrackPointEntity>,
        segments: List<TrackSegmentEntity>,
        timezone: String = java.util.TimeZone.getDefault().id,
        summary: ReplaySummary? = null,
        /** The run with its turns, drawn instead of the GPS points. */
        path: List<PathPoint>? = null,
    ): String? {
        if (points.isEmpty()) return null

        val sb = StringBuilder(points.size * 38 + segments.size * 80 + 256)
        sb.append("""{"contract":"ride-replay-v1","timezone":""")
        sb.append(JSONObject.quote(timezone))
        sb.append(""","resortSlugs":[""")
        if (!track.resortId.isNullOrBlank()) {
            sb.append(JSONObject.quote(track.resortId))
        }
        sb.append("""],"points":[""")

        val pointsAt = sb.length
        val indexMap = IntArray(points.size) { -1 }
        var lastT = Long.MIN_VALUE
        var validCount = 0
        for (i in points.indices) {
            val pt = points[i]
            if (!pt.lat.isFinite() || !pt.lon.isFinite()) continue
            val t = if (pt.timestampMs > lastT) pt.timestampMs else lastT + 1L
            lastT = t
            if (validCount > 0) sb.append(',')
            sb.append('[').append(t).append(',').append(pt.lat).append(',').append(pt.lon).append(']')
            indexMap[i] = validCount
            validCount++
        }
        if (validCount == 0) return null
        if (path != null && path.size >= 2) {
            sb.setLength(pointsAt)
            path.forEachIndexed { i, p ->
                if (i > 0) sb.append(',')
                sb.append('[').append(p.timeMs).append(',').append(p.lat).append(',').append(p.lon).append(']')
            }
            validCount = path.size
        }

        // Fill forward/backward so clamped skipped indices map to the nearest valid emitted point
        var lastValid = 0
        for (i in indexMap.indices) {
            if (indexMap[i] >= 0) {
                lastValid = indexMap[i]
            } else {
                indexMap[i] = lastValid
            }
        }

        sb.append("""],"segments":[""")
        val maxIdx = validCount - 1
        var n = 0
        for (seg in segments) {
            val isLift = seg.kind == "lift"
            val mappedStart = if (seg.startIndex in indexMap.indices) indexMap[seg.startIndex] else seg.startIndex
            val mappedEnd = if (seg.endIndex in indexMap.indices) indexMap[seg.endIndex] else seg.endIndex
            val start = mappedStart.coerceIn(0, maxIdx)
            val end = mappedEnd.coerceIn(start, maxIdx)
            if (n > 0) sb.append(',')
            sb.append("""{"n":""").append(n++)
            sb.append(""","kind":"""").append(if (isLift) "lift" else "run").append('"')
            sb.append(""","start":""").append(start)
            sb.append(""","end":""").append(end)
            if (!isLift) {
                sb.append(""","difficulty":"intermediate"""")
            }
            sb.append('}')
        }
        if (n == 0) {
            sb.append("""{"n":0,"kind":"run","start":0,"end":""").append(maxIdx)
            sb.append(""","difficulty":"intermediate"}""")
        }
        sb.append("""],"media":[]""")
        if (path != null && path.size >= 2) sb.append(",\"turnsEstimated\":true")
        if (summary != null) sb.append(",\"summary\":").append(summary.toJson())
        sb.append('}')
        return sb.toString()
    }
}
