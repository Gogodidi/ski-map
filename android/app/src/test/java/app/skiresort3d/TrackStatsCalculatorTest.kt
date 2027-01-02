package app.skiresort3d

import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.tracking.RecordedEdges
import app.skiresort3d.data.tracking.TrackStatsCalculator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TrackStatsCalculatorTest {

    @Test
    fun skiModeDetectsRunAndSeparatesLiftFromWalkAscent() {
        val baseTime = 1_700_000_000_000L
        val pts = mutableListOf<TrackPointEntity>()
        var t = baseTime
        var lat = 42.860
        val lon = 140.670
        var ele = 500.0

        // 1. Lift riding up: 40s, +120m (3 m/s horizontal, +3 m/s vertical)
        repeat(40) {
            pts += TrackPointEntity(trackId = "t1", timestampMs = t, lat = lat, lon = lon, rawEleM = ele, speedMps = 3.0)
            t += 1000L
            lat += 0.000027 // ~3m north
            ele += 3.0
        }

        // 2. Idle at summit: 20s
        repeat(20) {
            pts += TrackPointEntity(trackId = "t1", timestampMs = t, lat = lat, lon = lon, rawEleM = ele, speedMps = 0.0)
            t += 1000L
        }

        // 3. Ski run descending: 40s, -200m (~10 m/s)
        repeat(40) {
            pts += TrackPointEntity(trackId = "t1", timestampMs = t, lat = lat, lon = lon, rawEleM = ele, speedMps = 10.0)
            t += 1000L
            lat -= 0.000090 // ~10m south
            ele -= 5.0
        }

        // 4. Walk/bootpack up slightly: 25s, +10m (1.0 m/s horizontal, +0.4 m/s vertical -> below lift threshold)
        repeat(25) {
            pts += TrackPointEntity(trackId = "t1", timestampMs = t, lat = lat, lon = lon, rawEleM = ele, speedMps = 1.0)
            t += 1000L
            lat += 0.000009
            ele += 0.4
        }

        val track = TrackEntity(
            id = "t1",
            title = "Synthetic Ski",
            activityType = "ski",
            source = "recorded",
            startedAtMs = baseTime,
        )
        val result = TrackStatsCalculator.compute(track, pts)
        val u = result.updatedTrack

        assertTrue("Expected at least 1 run, got ${u.skiRunCount}", u.skiRunCount >= 1)
        assertTrue("Expected ski vertical drop > 100m, got ${u.skiVerticalDropM}", u.skiVerticalDropM > 100.0)
        assertTrue("Expected lift ascent > 50m, got ${u.liftAscentM}", u.liftAscentM > 50.0)
        assertTrue("Expected walk ascent > 0m, got ${u.walkAscentM}", u.walkAscentM > 0.0)
        assertTrue("Expected max speed ~36 km/h, got ${u.maxSpeedKmh}", u.maxSpeedKmh >= 34.0)
    }

    /** One run of 90 seconds, paused twice on the way down; then no signal for 40 seconds. */
    @Test
    fun savedTimesLeaveOutThePausesButNotLostSignal() {
        var t = 1_700_000_000_000L
        val pts = (0..90).map { i ->
            t += when (i) {
                0 -> 0L
                30 -> 28_000L
                60 -> 600_000L
                90 -> 40_000L
                else -> 1_000L
            }
            TrackPointEntity(
                trackId = "t", timestampMs = t, lat = 42.86 - i * 0.00009, lon = 140.67, rawEleM = 1000.0 - i * 3, speedMps = 10.0,
                isPauseResumeBreak = i == 30 || i == 60,
            )
        }
        fun stats(type: String) = TrackStatsCalculator.compute(
            TrackEntity(id = "t", title = "", activityType = type, source = "recorded", startedAtMs = pts.first().timestampMs), pts,
        )
        val ski = stats("ski")
        assertEquals(127L, ski.updatedTrack.durationSec)
        val run = ski.analysis!!.runs.single()
        assertEquals(127L, run.durationSec)
        assertEquals(87L, run.movingSec)
        assertEquals(36.0, ski.updatedTrack.avgSpeedKmh, 3.0)
        assertEquals(127L, stats("hike").updatedTrack.durationSec)

        // Ended during the first and the second pause: nothing came after it.
        assertEquals(29L, TrackStatsCalculator.compute(ski.updatedTrack, pts.take(30)).updatedTrack.durationSec)
        assertEquals(58L, TrackStatsCalculator.compute(ski.updatedTrack, pts.take(60)).updatedTrack.durationSec)
        // Saved with the pauses by an older version: right again as soon as it is opened and counted again.
        val old = ski.updatedTrack.copy(durationSec = 755L)
        assertEquals(ski.updatedTrack, TrackStatsCalculator.compute(old, pts).updatedTrack)
    }

    /** 90 s of recording by the clock: the first position after 5 s, a pause of a minute, then 4 s without one. */
    @Test
    fun savedTimeMatchesTheClockAroundStartPauseAndStop() {
        fun point(sec: Int, step: Int, isBreak: Boolean = false) = TrackPointEntity(
            trackId = "t", timestampMs = 1_700_000_000_000L + sec * 1000L, lat = 42.86 - step * 0.00009, lon = 140.67,
            rawEleM = 1000.0 - step * 3, speedMps = 10.0, isPauseResumeBreak = isBreak,
        )
        val before = (5..38).map { point(it, it) }
        val after = (104..147).map { point(it, it - 60, isBreak = it == 104) }
        fun withEdges(pts: List<TrackPointEntity>, waitedMs: Long, sinceMs: Long): List<TrackPointEntity> =
            listOfNotNull(RecordedEdges.start(pts.first(), waitedMs)) + pts.first().copy(isPauseResumeBreak = false) +
                pts.drop(1) + listOfNotNull(RecordedEdges.end(pts.last(), sinceMs))

        val track = TrackEntity(id = "t", title = "", activityType = "ski", source = "recorded", startedAtMs = 1_700_000_000_000L)
        val without = TrackStatsCalculator.compute(track, before + after).updatedTrack
        val edges = withEdges(before, 5_000L, 2_000L) + withEdges(after, 4_000L, 3_000L)
        val with = TrackStatsCalculator.compute(track, edges).updatedTrack
        assertEquals(33L + 43L, without.durationSec)
        assertEquals(40L + 50L, with.durationSec)
        // Only the smoothed altitude settles a little further.
        assertEquals(without.totalDistanceM, with.totalDistanceM, 10.0)
        assertEquals(without.skiRunCount, with.skiRunCount)
        assertEquals(without.maxSpeedKmh, with.maxSpeedKmh, 0.01)
        // The pause is marked once, where it ended.
        assertEquals(listOf(100_000L), edges.filter { it.isPauseResumeBreak }.map { it.timestampMs - 1_700_000_000_000L })
        // Positions that arrive at once need no point of their own.
        assertNull(RecordedEdges.start(before.first(), 300L))
        assertNull(RecordedEdges.start(before.first(), -2_000L))
        assertNull(RecordedEdges.end(before.last(), 300L))
    }

    /** An imported file without speeds, skied evenly down a steep slope. */
    @Test
    fun averageSpeedIsNeverShownAboveTheTopSpeed() {
        val pts = (0..60).map { i ->
            TrackPointEntity(trackId = "t", timestampMs = 1_700_000_000_000L + i * 1000L, lat = 42.86 - i * 0.00009, lon = 140.67, rawEleM = 1000.0 - i * 4)
        }
        val result = TrackStatsCalculator.compute(
            TrackEntity(id = "t", title = "", activityType = "ski", source = "imported", startedAtMs = pts.first().timestampMs), pts,
        )
        val day = result.updatedTrack
        val run = result.analysis!!.runs.single()
        assertEquals(36.0, day.maxSpeedKmh, 0.5)
        assertTrue(day.shownAvgSpeedKmh <= day.maxSpeedKmh)
        assertTrue(run.avgSpeedKmh <= run.maxSpeedKmh)
        // The leaderboard still gets the time that was skied.
        assertEquals(run.movingSec.toDouble(), day.skiDescentDistanceM * 3.6 / day.avgSpeedKmh, 1.0)
    }

    @Test
    fun hikeModeApplies3mHysteresisAndComputesAscentDescent() {
        val baseTime = 1_700_000_000_000L
        val pts = mutableListOf<TrackPointEntity>()
        var t = baseTime
        var lat = 36.700
        val lon = 137.800

        // Climb 50m over 50s with ±1m jitter
        for (i in 0 until 50) {
            val jitter = if (i % 2 == 0) 0.8 else -0.8
            pts += TrackPointEntity(
                trackId = "h1",
                timestampMs = t,
                lat = lat,
                lon = lon,
                rawEleM = 1000.0 + i + jitter,
                speedMps = 1.2,
            )
            t += 1000L
            lat += 0.0000108
        }

        // Flat section with ±1.5m jitter (should add ~0m thanks to 3m hysteresis!)
        for (i in 0 until 30) {
            val jitter = if (i % 2 == 0) 1.4 else -1.4
            pts += TrackPointEntity(
                trackId = "h1",
                timestampMs = t,
                lat = lat,
                lon = lon,
                rawEleM = 1050.0 + jitter,
                speedMps = 1.0,
            )
            t += 1000L
            lat += 0.000009
        }

        val track = TrackEntity(
            id = "h1",
            title = "Synthetic Hike",
            activityType = "hike",
            source = "recorded",
            startedAtMs = baseTime,
        )
        val result = TrackStatsCalculator.compute(track, pts)
        val u = result.updatedTrack

        assertEquals(0, u.skiRunCount)
        assertEquals(0.0, u.liftAscentM, 0.001)
        assertTrue("Expected hike ascent ~49m, got ${u.hikeAscentM}", u.hikeAscentM in 42.0..58.0)
        assertTrue("Expected movingSec > 60s, got ${u.movingSec}", u.movingSec > 60L)
    }
}
