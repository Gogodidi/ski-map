package app.skiresort3d.data.tracking

import app.skiresort3d.data.db.TrackPointEntity

/**
 * The phone needs some seconds to find its first position after Start or Resume, and the last position is
 * a little older than Pause or Stop. These points mark the real moments, so that the saved time, which is
 * counted from point to point, matches the clock on the screen. They repeat the nearest position at
 * speed 0, so they add no distance.
 */
object RecordedEdges {
    private const val WORTH_A_POINT_MS = 500L

    /** Start or Resume, [waitedMs] before the [first] position. It takes over the mark of a pause. */
    fun start(first: TrackPointEntity, waitedMs: Long): TrackPointEntity? =
        if (waitedMs < WORTH_A_POINT_MS) null else first.copy(timestampMs = first.timestampMs - waitedMs, speedMps = 0.0)

    /** Pause or Stop, [sinceMs] after the [last] position. */
    fun end(last: TrackPointEntity, sinceMs: Long): TrackPointEntity? =
        if (sinceMs < WORTH_A_POINT_MS) null
        else last.copy(timestampMs = last.timestampMs + sinceMs, speedMps = 0.0, isPauseResumeBreak = false)
}
