package app.skiresort3d

import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.team.TeamApiException
import app.skiresort3d.data.team.TeamProblem
import app.skiresort3d.data.team.TeamProfile
import app.skiresort3d.data.team.TeamRules
import app.skiresort3d.data.trips.AddedDay
import app.skiresort3d.data.trips.AddedDays
import app.skiresort3d.data.trips.DayScore
import app.skiresort3d.data.trips.SavedTrip
import app.skiresort3d.data.trips.TripApi
import app.skiresort3d.data.trips.TripDay
import app.skiresort3d.data.trips.TripDayChangedException
import app.skiresort3d.data.trips.TripInvite
import app.skiresort3d.data.trips.TripPlace
import app.skiresort3d.data.trips.TripSnapshot
import app.skiresort3d.data.trips.TripStorage
import app.skiresort3d.data.trips.TripStore
import app.skiresort3d.data.trips.inOrder
import app.skiresort3d.ui.trips.RankBy
import app.skiresort3d.ui.trips.recordsByDay
import app.skiresort3d.ui.trips.scoresOf
import app.skiresort3d.ui.trips.standings
import app.skiresort3d.ui.trips.staysForMap
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime

class TripStoreTest {
    private class MemoryStorage(override var trips: String? = null) : TripStorage

    private class FakeApi : TripApi {
        val calls = mutableListOf<String>()
        var fail: TeamProblem? = null
        var days = mutableMapOf<String, TripDay>()
        var stay: TripPlace? = null
        var stays = mapOf<String, TripPlace>()
        var scores: Map<String, DayScore>? = null
        var dates = TripSnapshot.Trip("paradiski", "2027-02-13", "2027-02-20")

        private fun call(name: String) {
            calls += name
            fail?.let { throw TeamApiException(it) }
        }

        private fun snapshot(token: String? = null, withDays: Boolean = true) = TripSnapshot(
            me = "ann",
            token = token,
            team = TripSnapshot.Team("TRIP22", "ABC234", "Les Arcs", "bo"),
            trip = dates.copy(days = if (withDays) days.toMap() else emptyMap()),
            members = listOf(
                TripSnapshot.Member("ann", "Ann", "#0284c7", stay = stay, stays = stays, scores = scores),
                TripSnapshot.Member("bo", "Bo", "#7c3aed", stay = TripPlace(name = "Bo's hotel", lat = 45.6, lon = 6.8)),
            ),
        )

        override suspend fun invite(code: String) = call("invite").let { TripInvite(dates, "Les Arcs", 2) }
        override suspend fun create(name: String, trip: TripSnapshot.Trip, profile: TeamProfile) = call("create").let { dates = trip; snapshot("token", false) }
        override suspend fun join(code: String, profile: TeamProfile) = call("join $code ${profile.name}").let { snapshot("token", false) }
        override suspend fun get(t: SavedTrip) = call("get ${t.token}").let { snapshot() }
        override suspend fun change(t: SavedTrip, name: String, trip: TripSnapshot.Trip) = call("change").let { dates = trip; snapshot() }
        override suspend fun saveDay(t: SavedTrip, date: String, day: TripDay): TripSnapshot {
            call("day $date")
            if ((days[date]?.rev ?: 0) != day.rev) throw TripDayChangedException()
            days[date] = day.copy(rev = day.rev + 1)
            return snapshot()
        }
        override suspend fun saveLodging(t: SavedTrip, stay: TripPlace?, days: Map<String, TripPlace>) = call("lodging").let {
            this.stay = stay
            stays = days
            snapshot()
        }
        override suspend fun saveScores(t: SavedTrip, days: Map<String, DayScore>, join: Boolean) = call("scores").let {
            if (join || scores != null) scores = days
            snapshot()
        }
        override suspend fun deleteScores(t: SavedTrip) = call("no scores").let { scores = null; snapshot() }
        override suspend fun updateProfile(t: SavedTrip, profile: TeamProfile) = call("profile ${profile.name}")
        override suspend fun leave(t: SavedTrip) = call("leave")
        override suspend fun delete(t: SavedTrip) = call("delete")
        override suspend fun removeMember(t: SavedTrip, memberId: String) = call("remove $memberId")
    }

    private val api = FakeApi()
    private val storage = MemoryStorage()
    private var profile = TeamProfile("Ann")
    private fun store() = TripStore(api, storage) { profile }
    private val hotel = TripPlace("1", "Hotel A", 45.57, 6.81)
    private val chalet = TripPlace("2", "Chalet B", 45.55, 6.77)

    @Test
    fun joiningLoadsThePlanAndOutlivesARestart() = runTest {
        api.days["2027-02-14"] = TripDay("Meet at 9", rev = 1)
        val id = store().join("ABC234")
        assertEquals(listOf("join ABC234 Ann", "get token"), api.calls)
        val again = store().trip(id)!!
        assertEquals("Meet at 9", again.day(LocalDate.parse("2027-02-14")).note)
        assertEquals("token", again.token)
        assertEquals(8, again.dates.size)
        assertFalse(again.isCaptain)
    }

    @Test
    fun theSameCodeDoesNotJoinTwice() = runTest {
        val store = store()
        assertEquals(store.join("ABC234"), store.join("ABC234"))
        assertEquals(1, api.calls.count { it.startsWith("join") })
        assertEquals(1, store.trips.value.size)
    }

    @Test
    fun withoutASignalThePlanStaysAndATripThatIsGoneDisappears() = runTest {
        val store = store()
        val id = store.join("ABC234")
        api.fail = TeamProblem.OFFLINE
        try {
            store.refresh()
            fail()
        } catch (e: TeamApiException) {
            assertEquals(TeamProblem.OFFLINE, e.problem)
        }
        assertEquals(1, store.trips.value.size)
        api.fail = TeamProblem.NOT_MEMBER
        assertEquals(listOf(id), store.refresh())
        assertTrue(store().trips.value.isEmpty())
    }

    @Test
    fun aDaySomeoneElseChangedIsShownInsteadOfReplaced() = runTest {
        val store = store()
        val id = store.join("ABC234")
        api.days["2027-02-14"] = TripDay("Bo was first", rev = 1)
        try {
            store.saveDay(id, "2027-02-14", TripDay("Mine", rev = 0))
            fail()
        } catch (_: TripDayChangedException) {
        }
        val day = store.trip(id)!!.day(LocalDate.parse("2027-02-14"))
        assertEquals("Bo was first", day.note)
        store.saveDay(id, "2027-02-14", day.copy(note = "Both"))
        assertEquals("Both", store.trip(id)!!.day(LocalDate.parse("2027-02-14")).note)
    }

    @Test
    fun oneNightElsewhereKeepsTheUsualLodging() = runTest {
        val store = store()
        val id = store.join("ABC234")
        store.saveLodging(id, hotel)
        store.saveLodging(id, chalet, "2027-02-15")
        fun on(date: String) = store.trip(id)!!.me!!.stayOn(LocalDate.parse(date))
        assertEquals(hotel, on("2027-02-14"))
        assertEquals(chalet, on("2027-02-15"))
        store.saveLodging(id, null, "2027-02-15")
        assertEquals(hotel, on("2027-02-15"))
        store.saveLodging(id, null)
        assertNull(on("2027-02-14"))
    }

    @Test
    fun aNewNameIsSentOnce() = runTest {
        val store = store()
        store.join("ABC234")
        profile = TeamProfile("Annie")
        store.refresh()
        store.refresh()
        assertEquals(1, api.calls.count { it == "profile Annie" })
    }

    @Test
    fun theMapShowsWhereEveryoneStaysAndOnlyMarksMineAsMine() = runTest {
        val store = store()
        store.join("ABC234")
        val day = LocalDate.parse("2027-01-10")
        val own = mapOf("paradiski" to hotel)
        val json = staysForMap("paradiski", store.trips.value, own, day)
        assertTrue(json, json.contains(""""name":"Hotel A","lat":45.57,"lon":6.81,"who":"Ann","mine":true"""))
        assertTrue(json, json.contains(""""name":"Bo's hotel","lat":45.6,"lon":6.8,"who":"Bo","mine":false"""))
        assertEquals("[]", staysForMap("niseko", store.trips.value, own, day))
        assertEquals("[]", staysForMap("paradiski", store.trips.value, own, LocalDate.parse("2027-03-01")))
    }

    @Test
    fun recordsGoToTheDayTheyStartedAndHikesAreLeftOut() = runTest {
        val store = store()
        val trip = store.trip(store.join("ABC234"))!!
        val zone = ZoneId.of("Europe/Paris")
        fun track(id: String, time: String, type: String = "ski", runs: Int = 3) = TrackEntity(
            id = id, title = id, activityType = type, source = "recorded", isFinished = true, skiRunCount = runs, skiVerticalDropM = 900.0,
            startedAtMs = ZonedDateTime.parse("$time+01:00").toInstant().toEpochMilli(),
        )
        val days = recordsByDay(
            listOf(
                track("late", "2027-02-14T23:30:00"), track("early", "2027-02-14T09:00:00", runs = 4),
                track("hike", "2027-02-14T12:00:00", "hike"), track("before", "2027-02-12T10:00:00"),
            ),
            trip, zone,
        )
        assertEquals(setOf(LocalDate.parse("2027-02-14")), days.keys)
        val record = days.values.single()
        assertEquals(listOf("early", "late"), record.tracks.map { it.id })
        assertEquals(7, record.runs)
    }

    @Test
    fun totalsAreOnlySentByThoseWhoTakePartAndOnlyWhenTheyChange() = runTest {
        val store = store()
        val id = store.join("ABC234")
        val day = mapOf("2027-02-14" to DayScore(5, 2100))
        store.sendScores { day }
        assertFalse("scores" in api.calls)
        store.joinLeaderboard(id, day)
        store.sendScores { day }
        assertEquals(1, api.calls.count { it == "scores" })
        val more = day + ("2027-02-15" to DayScore(3, 900))
        api.fail = TeamProblem.OFFLINE
        store.sendScores { more }
        assertEquals(day, store.trip(id)!!.me!!.scores)
        api.fail = null
        store.sendScores { more }
        assertEquals(more, store.trip(id)!!.me!!.scores)
        store.leaveLeaderboard(id)
        val before = api.calls.size
        store.sendScores { more }
        assertEquals(before, api.calls.size)
        assertNull(store.trip(id)!!.me!!.scores)
    }

    @Test
    fun whatWasFilledInIsListedApartFromWhatWasRecorded() = runTest {
        val store = store()
        val trip = store.trip(store.join("ABC234"))!!
        val noon = LocalDate.parse("2027-02-14").atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val track = TrackEntity("t", "t", "ski", "recorded", isFinished = true, startedAtMs = noon, skiRunCount = 4, skiVerticalDropM = 1499.6, maxSpeedKmh = 80.0)
        val added = listOf("2027-02-14", "2027-02-16").associate { AddedDays.key("paradiski", it) to AddedDay(it, runs = 2, dropM = 500.0) }
        assertEquals(
            mapOf("2027-02-14" to DayScore(4, 1500, 2, 500), "2027-02-16" to DayScore(0, 0, 2, 500)),
            scoresOf(trip, listOf(track), added),
        )
    }

    @Test
    fun thePlaceCountsWhatWasRecordedAndTiesShareIt() = runTest {
        val base = store().let { it.trip(it.join("ABC234"))!! }
        fun member(id: String, vararg days: Pair<String, DayScore>) = TripSnapshot.Member(id, id, "", scores = mapOf(*days))
        val members = listOf(
            member("ann", "2027-02-14" to DayScore(5, 2000), "2027-02-15" to DayScore(1, 300)),
            member("bo", "2027-02-14" to DayScore(8, 2000, 9, 9000)),
            member("cy", "2027-02-14" to DayScore(2, 400)),
            member("di", "2027-02-14" to DayScore(0, 0, 3, 700)),
            TripSnapshot.Member("ed", "ed", ""),
        )
        val trip = base.copy(snapshot = base.snapshot.copy(members = members))
        fun places(date: String?, by: RankBy) = standings(trip, date?.let(LocalDate::parse), by).map { it.member.id to it.place }
        assertEquals(listOf("ann" to 1, "bo" to 1, "cy" to 3, "di" to null), places("2027-02-14", RankBy.DROP))
        assertEquals(listOf("ann" to 1, "bo" to 2, "cy" to 3, "di" to null), places(null, RankBy.DROP))
        assertEquals(listOf("bo", "ann", "cy", "di"), places(null, RankBy.RUNS).map { it.first })
    }

    @Test
    fun theNextTripComesFirstAndPastOnesLast() = runTest {
        val store = store()
        val base = store.trip(store.join("ABC234"))!!
        fun on(id: String, start: String, end: String) =
            base.copy(id = id, snapshot = base.snapshot.copy(trip = TripSnapshot.Trip("niseko", start, end)))
        val trips = listOf(on("old", "2026-02-01", "2026-02-05"), on("march", "2027-03-01", "2027-03-05"), on("now", "2027-02-10", "2027-02-20"))
        assertEquals(listOf("now", "march", "old"), trips.inOrder(LocalDate.parse("2027-02-15")).map { it.id })
    }

    @Test
    fun theInviteLinkGivesItsCode() {
        val link = TeamRules.buildTripLink("https://example.net/api", "abc234")
        assertEquals("https://example.net/api/join#ABC234", link)
        assertEquals("ABC234", TeamRules.normalizeInviteCode("Join \"Joint trip\" (Feb 13)\n$link"))
        assertTrue(TeamRules.isInviteLink(link))
        assertFalse(TeamRules.isInviteLink("ABC234"))
    }
}
