package app.skiresort3d.service

import app.skiresort3d.data.geo.GeoUtils

/**
 * Notices a recording that someone forgot to end: two hours in one place, or twelve hours in all.
 * A long lunch stays well below that, and an evening in the hotel does not. The iPhone app has the same rule.
 */
class ForgottenRecording(private val startedAtMs: Long) {
    private var place: Pair<Double, Double>? = null
    private var arrivedAtMs = startedAtMs
    private var isPaused = false

    @Synchronized
    fun moved(lat: Double, lon: Double, atMs: Long) {
        val here = place
        if (here != null && GeoUtils.haversineDistanceKm(here.first, here.second, lat, lon) * 1000.0 < SAME_PLACE_M) return
        place = lat to lon
        arrivedAtMs = atMs
    }

    /** During a pause nobody is being recorded or shared, so only the twelve hours count. */
    @Synchronized
    fun paused(on: Boolean, atMs: Long) {
        isPaused = on
        place = null
        arrivedAtMs = atMs
    }

    @Synchronized
    fun isOver(nowMs: Long): Boolean =
        nowMs - startedAtMs >= LONGEST_MS || (!isPaused && nowMs - arrivedAtMs >= STILL_MS)

    companion object {
        const val STILL_MS = 2 * 3_600_000L
        const val LONGEST_MS = 12 * 3_600_000L

        /** Positions of a phone that lies still can be this far apart indoors. */
        const val SAME_PLACE_M = 250.0
    }
}
