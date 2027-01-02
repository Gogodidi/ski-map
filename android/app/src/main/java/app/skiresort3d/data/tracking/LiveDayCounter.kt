package app.skiresort3d.data.tracking

import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.geo.ResortDemGrid

/** Terrain and lines of the resort someone is skiing in. */
class ResortMap(val dem: ResortDemGrid?, val trails: ResortTrailIndex?)

/** Runs so far, the one being skied included, and their vertical drop. */
data class LiveDayTotals(val runs: Int = 0, val dropM: Double = 0.0)

/**
 * Counts runs while they are skied, with the same analysis that the finished recording gets, so that the
 * lock screen and the record page agree. What lies before the last two lifts cannot change any more: it is
 * added up and its points are dropped, which keeps the work small all day.
 *
 * It runs only when a position comes in, and never asks for one.
 * Keep in step with ios/.../Tracking/LiveDayCounter.swift.
 *
 * @param mapFor the resort around these points, or null while it is not known.
 */
class LiveDayCounter(private val mapFor: (List<TrackPointEntity>) -> ResortMap?) {
    private val track = TrackEntity(id = "live", title = "", activityType = "ski", source = "recorded", startedAtMs = 0L)
    private var map: ResortMap? = null
    private var settled = LiveDayTotals()
    private var points = ArrayList<TrackPointEntity>()
    private var nextAtMs = Long.MIN_VALUE

    /** The new totals, or null when it is too early to count again. */
    fun add(point: TrackPointEntity): LiveDayTotals? {
        points += point
        return if (point.timestampMs >= nextAtMs) count() else null
    }

    /** Points of a recording that is continued. */
    fun addAll(earlier: List<TrackPointEntity>): LiveDayTotals {
        points += earlier
        return count()
    }

    fun count(): LiveDayTotals {
        val last = points.lastOrNull() ?: return settled
        // Less often when nobody takes a lift for hours and the points pile up.
        nextAtMs = last.timestampMs + maxOf(INTERVAL_MS, points.size * 5L)
        val area = map ?: mapFor(points).also { map = it }
        val legs = TrackStatsCalculator.compute(track, points, area?.dem, area?.trails).analysis?.legs.orEmpty()
        val totals = settled + legs

        val lifts = legs.filter { it.kind == RideLeg.Kind.LIFT }
        if (lifts.size > OPEN_LIFTS) {
            val cut = lifts[lifts.size - OPEN_LIFTS].startIndex
            settled += legs.filter { it.endIndex <= cut }
            points = ArrayList(points.subList(cut, points.size))
        }
        return totals
    }

    private operator fun LiveDayTotals.plus(legs: List<RideLeg>): LiveDayTotals {
        val skied = legs.filter { it.kind == RideLeg.Kind.RUN }
        return LiveDayTotals(runs + skied.size, dropM + skied.sumOf { it.dropM })
    }

    companion object {
        const val INTERVAL_MS = 20_000L
        private const val OPEN_LIFTS = 2
    }
}
