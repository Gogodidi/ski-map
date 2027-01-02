package app.skiresort3d

import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.tracking.TrackStatsCalculator
import app.skiresort3d.data.tracking.WatchFill
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The same made-up day as WatchFillTests.swift: a lift ride of ten minutes, a run of five, and again. */
class WatchFillTest {
    private val t0 = 1_802_592_000_000L
    private val round = 15
    private val rounds = 4

    /** Minutes of the day, one point every five seconds. [north] moves it aside, in degrees. */
    private fun day(from: Int, to: Int, north: Double = 0.0, id: String = "w") = (from * 12..to * 12).map { i ->
        val minute = i / 12.0 % round
        val up = if (minute < 10) minute / 10 else (15 - minute) / 5
        TrackPointEntity(
            trackId = id, timestampMs = t0 + i * 5_000L, lat = 45.57 + up * 0.018 + north, lon = 6.80 + if (minute < 10) 0.0 else 0.004,
            rawEleM = 2000 + up * 600, speedMps = if (minute < 10) 3.3 else 7.0,
        )
    }

    private fun resumed(points: List<TrackPointEntity>) = points.mapIndexed { i, p -> p.copy(isPauseResumeBreak = i == 0) }

    private fun runs(points: List<TrackPointEntity>): Int = stats(points).skiRunCount

    private fun stats(points: List<TrackPointEntity>): TrackEntity = TrackStatsCalculator.compute(
        TrackEntity(id = "t", title = "", activityType = "ski", source = "recorded", startedAtMs = t0), points, null, null,
    ).updatedTrack

    /** What the phone's recordings become with the watch's. */
    private fun filled(phones: List<List<TrackPointEntity>>, watch: List<TrackPointEntity>) =
        phones.zip(WatchFill.missing(phones, watch)).map { (own, extra) ->
            val joined = WatchFill.joined(own, extra).associateBy { it.timestampMs }
            (own.map { joined[it.timestampMs] ?: it } + extra).sortedBy { it.timestampMs }
        }

    private val watch = day(0, round * rounds)

    @Test
    fun theDayItselfHasFourRuns() = assertEquals(rounds, runs(watch))

    @Test
    fun addsNothingWhenThePhoneHasItAll() {
        // The watch started later and ended earlier.
        assertEquals(listOf(0), WatchFill.missing(listOf(watch), day(3, 50)).map { it.size })
    }

    @Test
    fun aPartlySharedTimeCountsEachRunOnce() {
        // The phone: started in the middle of a run, then ended, paused or lost its signal in the middle of another.
        val cases = mapOf(
            "late start" to listOf(day(12, 60)),
            "early end" to listOf(day(0, 42)),
            "both" to listOf(day(12, 42)),
            "pause" to listOf(day(0, 12) + resumed(day(42, 60))),
            "no signal" to listOf(day(0, 27) + day(43, 60)),
        )
        val whole = stats(watch)
        cases.forEach { (name, phones) ->
            val out = filled(phones, watch)
            assertEquals(name, rounds, out.sumOf(::runs))
            assertEquals(name, whole.skiVerticalDropM, out.sumOf { stats(it).skiVerticalDropM }, 30.0)
            assertEquals(name, watch.size, out.sumOf { it.size })
            // What the watch recorded during a pause of the phone is no pause any more.
            assertEquals(name, whole.durationSec, stats(out.single()).durationSec)
        }
    }

    @Test
    fun severalRecordingsInOneDayShareTheRest() {
        // Ended in the first run, back on in the third: the lift ride in between is where they part.
        val out = filled(listOf(day(0, 12), day(42, 60)), watch)
        assertEquals(rounds, out.sumOf(::runs))
        assertEquals(watch.size, out.sumOf { it.size })
        assertTrue(out.all { it.size > 12 * 12 })
    }

    @Test
    fun doingItAgainAddsNothing() {
        val once = filled(listOf(day(12, 42)), watch)
        assertEquals(once, filled(once, watch))
    }

    @Test
    fun standingStillAtLunchIsNotFilledIn() {
        val lunch = (0..600).map { i -> watch.first().copy(timestampMs = t0 + i * 5_000L, lat = 45.57 + i % 3 * 0.0001) }
        val phone = listOf(lunch.first(), lunch.last())
        assertEquals(0, WatchFill.missing(listOf(phone), lunch).single().size)
    }

    @Test
    fun onlyTheSamePlacesAtTheSameTimesAreTheSameSkiing() {
        assertTrue(WatchFill.isSameOuting(day(5, 30, north = 0.0002), watch))
        assertFalse(WatchFill.isSameOuting(day(5, 30, north = 0.01), watch))
        assertFalse(WatchFill.isSameOuting(day(5, 30), day(31, 60)))
        // Paused the whole time that the watch has.
        assertTrue(WatchFill.isSameOuting(day(0, 10) + day(50, 60), day(20, 40)))
    }
}
