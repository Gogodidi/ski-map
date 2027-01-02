package app.skiresort3d

import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.trips.AddedDays
import app.skiresort3d.data.trips.skiedJson
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class SkiedDaysTest {
    private val stored = mutableMapOf<String, String?>()
    private fun days() = AddedDays({ stored.mapNotNull { (k, v) -> v?.let { k to it } }.toMap() }, { k, v -> stored[k] = v })
    private val stop = """{"kind":"piste","name":"Violettes","level":2,"ids":["a","b"],"at":"a"}"""

    @Test
    fun keepsWhatWasFilledInUntilItIsTakenAway() {
        days().changed("paradiski", """{"date":"2027-02-10","stops":[$stop],"runs":1,"lifts":0,"distanceM":1200,"dropM":300,"new":1}""")
        val kept = days().days.value.getValue("paradiski|2027-02-10")
        assertEquals(1, kept.runs)
        assertEquals(300.0, kept.dropM, 0.0)
        assertTrue(skiedJson("Day 1", LocalDate.parse("2027-02-10"), emptyList(), listOf(kept)).endsWith(""""added":[$stop]}"""))

        days().changed("paradiski", "not json")
        days().changed("paradiski", """{"date":"../x","stops":[$stop]}""")
        assertEquals(1, days().days.value.size)
        days().changed("paradiski", """{"date":"2027-02-10","stops":[]}""")
        assertTrue(days().days.value.isEmpty())
    }

    @Test
    fun sendsTheWaySkiedWithoutPositionsCloseTogetherOrAcrossAPause() {
        fun at(lat: Double, pause: Boolean = false) =
            TrackPointEntity(trackId = "t", timestampMs = 0, lat = lat, lon = 6.8, isPauseResumeBreak = pause)
        val track = listOf(at(45.5), at(45.50001), at(45.5002), at(45.5102, pause = true), at(45.511))
        assertEquals(
            """{"title":"Day","date":"2027-02-10","tracks":[[[45.5,6.8],[45.5002,6.8]],[[45.5102,6.8],[45.511,6.8]]],"added":[]}""",
            skiedJson("Day", LocalDate.parse("2027-02-10"), listOf(track), emptyList()),
        )
    }
}
