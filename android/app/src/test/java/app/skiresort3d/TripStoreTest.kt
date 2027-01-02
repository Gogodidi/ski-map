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
import app.skiresort3d.data.trips.ScoreSharing
import app.skiresort3d.data.trips.TripScores
import app.skiresort3d.data.trips.StopPoint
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
import app.skiresort3d.ui.trips.RankOver
import app.skiresort3d.data.trips.savedRoutes
import app.skiresort3d.data.trips.toJson
import app.skiresort3d.ui.trips.datesWhole
import app.skiresort3d.ui.trips.mapStays
import app.skiresort3d.ui.trips.parsePlace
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
    private class MemoryStorage(
        override var trips: String? = null,
        override var shareScores: Boolean = true,
        override var scoresExplained: Boolean = false,
    ) : TripStorage

    private class FakeApi : TripApi {
        val calls = mutableListOf<String>()
        var fail: TeamProblem? = null
        var days = mutableMapOf<String, TripDay>()
        var stay: TripPlace? = null
        var stays = mapOf<String, TripPlace>()
        var scores: TripScores? = null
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
                TripSnapshot.Member("ann", "Ann", "#0284c7", stay = stay, stays = stays, scores = scores?.days, seasons = scores?.seasons.orEmpty()),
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
        override suspend fun saveScores(t: SavedTrip, scores: TripScores, join: Boolean) = call("scores").let {
            if (join || this.scores != null) this.scores = scores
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
    fun aDayAndItsNightAreSavedTogetherAndOnlyWhereTheyChanged() = runTest {
        val store = store()
        val id = store.join("ABC234")
        store.saveDay(id, "2027-02-14", TripDay(), TripDay(), chalet)
        assertEquals(chalet, api.stays["2027-02-14"])
        assertTrue("the day itself was not changed", api.days.isEmpty())
        store.saveDay(id, "2027-02-14", TripDay(), TripDay(note = "Meet 9am"), null)
        assertTrue(api.stays.isEmpty())
        assertEquals("Meet 9am", api.days["2027-02-14"]?.note)
        val sent = api.calls.size
        val saved = store.trip(id)!!.day(LocalDate.parse("2027-02-14"))
        store.saveDay(id, "2027-02-14", saved, saved, null)
        assertEquals(sent, api.calls.size)
    }

    @Test
    fun staysOnlyTheMapKnewAreUnderstood() {
        // As evaluateJavascript hands over an object whose values are texts.
        val told = """{"paradiski":"{\"id\":\"9\",\"name\":\"Yama\",\"lat\":45.57,\"lon\":6.82}"}"""
        assertEquals("Yama", parsePlace(mapStays(told)!!["paradiski"])?.name)
        assertEquals(emptyMap<String, String>(), mapStays("{}"))
        assertNull("the page could not read its storage", mapStays("null"))
    }

    @Test
    fun aDateIsNotBrokenInside() {
        val whole = "1月31日 – 2月4日".datesWhole()
        assertEquals("1月31日 – 2月4日", whole.replace("\u2060", ""))
        whole.split(" – ").forEach { date -> assertEquals(date.replace("\u2060", "").length * 2 - 1, date.length) }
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
    fun aRideWithoutARunHasNoTopSpeed() = runTest {
        val trip = store().let { it.trip(it.join("ABC234"))!! }
        val bus = track("2027-02-14", runs = 0, speed = 78.6, distance = 0.0).copy(id = "bus", skiVerticalDropM = 0.0)
        assertEquals(0.0, recordsByDay(listOf(bus)).values.single().maxSpeedKmh, 0.0)
        assertEquals(TripScores(emptyMap(), emptyMap()), scoresOf(trip, listOf(bus), emptyMap(), trip.start))
        val both = listOf(bus, track("2027-02-14", speed = 50.0))
        assertEquals(50.0, recordsByDay(both).values.single().maxSpeedKmh, 0.0)
        assertEquals(50.0, scoresOf(trip, both, emptyMap(), trip.start).days.values.single().speed, 0.0)
    }

    @Test
    fun totalsAreSharedOnceExplainedUntilTurnedOffAndOnlySentWhenTheyChange() = runTest {
        val store = store()
        val id = store.join("ABC234")
        val day = TripScores(mapOf("2027-02-14" to DayScore(5, 2100)), mapOf("2026" to DayScore(5, 2100, days = 1)))
        fun shared() = store.trip(id)!!.me!!.let { me -> me.scores?.let { TripScores(it, me.seasons) } }
        // Someone who was in the trip before has not been told yet.
        assertTrue(store.syncScores { day })
        assertFalse("scores" in api.calls)
        store.scoresExplained()
        store.syncScores { day }
        store.syncScores { day }
        assertEquals(1, api.calls.count { it == "scores" })
        assertEquals(day, shared())
        val more = day.copy(days = day.days + ("2027-02-15" to DayScore(3, 900)))
        api.fail = TeamProblem.OFFLINE
        assertFalse(store.syncScores { more })
        assertEquals(day, shared())
        api.fail = null
        store.syncScores { more }
        assertEquals(more, shared())
        // Turned off without a signal: it is taken down with the next one.
        store.scoresExplained(on = false)
        api.fail = TeamProblem.OFFLINE
        assertFalse(store.syncScores { more })
        api.fail = null
        assertTrue(store.syncScores { more })
        assertNull(shared())
        assertNull(api.scores)
        val before = api.calls.size
        store.syncScores { more }
        assertEquals(before, api.calls.size)
        assertEquals(ScoreSharing(on = false, explained = true), store().sharing.value)
    }

    private fun track(date: String, runs: Int = 4, speed: Double = 62.83, distance: Double = 9000.4) = TrackEntity(
        date, date, "ski", "recorded", isFinished = true,
        startedAtMs = LocalDate.parse(date).atTime(12, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(),
        skiRunCount = runs, skiVerticalDropM = 1499.6, skiDescentDistanceM = distance, durationSec = 18_000, maxSpeedKmh = speed, avgSpeedKmh = distance / 1200 * 3.6,
    )

    @Test
    fun whatWasFilledInIsListedApartFromWhatWasRecorded() = runTest {
        val store = store()
        val trip = store.trip(store.join("ABC234"))!!
        val added = listOf("2027-02-14", "2027-02-16").associate { AddedDays.key("paradiski", it) to AddedDay(it, runs = 2, dropM = 500.0) }
        val recorded = DayScore(4, 1500, 9000, 1200, 62.8)
        assertEquals(
            TripScores(
                mapOf("2027-02-14" to recorded.copy(addedRuns = 2, addedDrop = 500), "2027-02-16" to DayScore(addedRuns = 2, addedDrop = 500)),
                mapOf("2026" to recorded.copy(days = 1, bestDrop = 1500, bestDistance = 9000)),
            ),
            scoresOf(trip, listOf(track("2027-02-14")), added, trip.start),
        )
    }

    @Test
    fun aSeasonRunsFromJulyToJuneAndStopsWithATripThatIsOver() = runTest {
        val store = store()
        val trip = store.trip(store.join("ABC234"))!!
        // An old recording in which a GPS jump was cut off at 180 km/h
        val tracks = listOf(track("2026-06-30"), track("2026-12-20", speed = 180.0, distance = 12_000.0), track("2027-02-14", speed = 50.0), track("2027-03-20"))
        val during = scoresOf(trip, tracks, emptyMap(), trip.start).seasons
        assertEquals(setOf("2025", "2026"), during.keys)
        assertEquals(3, during.getValue("2026").days)
        val after = scoresOf(trip, tracks, emptyMap(), trip.end.plusDays(40)).seasons.getValue("2026")
        assertEquals(DayScore(8, 3000, 21000, 2400, 50.0, days = 2, bestDrop = 1500, bestDistance = 12_000), after)
    }

    @Test
    fun thePlaceCountsWhatWasRecordedAndTiesShareIt() = runTest {
        val base = store().let { it.trip(it.join("ABC234"))!! }
        fun member(id: String, vararg days: Pair<String, DayScore>) = TripSnapshot.Member(id, id, "", scores = mapOf(*days))
        val members = listOf(
            member("ann", "2027-02-14" to DayScore(5, 2000, speed = 40.0), "2027-02-15" to DayScore(1, 300, speed = 60.0)),
            member("bo", "2027-02-14" to DayScore(8, 2000, speed = 55.5, addedRuns = 9, addedDrop = 9000)),
            member("cy", "2027-02-14" to DayScore(2, 400)).copy(seasons = mapOf("2026" to DayScore(90, 40_000, days = 12))),
            member("di", "2027-02-14" to DayScore(addedRuns = 3, addedDrop = 700)),
            TripSnapshot.Member("ed", "ed", ""),
        )
        val trip = base.copy(snapshot = base.snapshot.copy(members = members))
        val today = LocalDate.parse("2027-02-15")
        fun list(over: RankOver, by: RankBy) = standings(trip, over, by, today)
        fun places(over: RankOver, by: RankBy) = list(over, by).map { it.member.id to it.place }
        val day = RankOver.Day(LocalDate.parse("2027-02-14"))
        assertEquals(listOf("ann" to 1, "bo" to 1, "cy" to 3, "di" to null), places(day, RankBy.DROP))
        assertEquals(listOf("ann" to 1, "bo" to 2, "cy" to 3, "di" to null), places(RankOver.Trip, RankBy.DROP))
        assertEquals(listOf("bo", "ann", "cy", "di"), places(RankOver.Trip, RankBy.RUNS).map { it.first })
        assertEquals(listOf("ann" to 1, "bo" to 2, "cy" to 2, "di" to null), places(RankOver.Trip, RankBy.DAYS))
        assertEquals(listOf("ann" to 1, "bo" to 1, "cy" to 3, "di" to null), places(RankOver.Trip, RankBy.BEST_DROP))
        assertEquals("cy" to 1, places(RankOver.Season(2026), RankBy.DAYS).first())
        // The fastest counts, not the sum, and the last day moved Ann up.
        val ann = list(RankOver.Trip, RankBy.SPEED).first()
        assertEquals(listOf("ann", 60.0, 20.0, true), listOf(ann.member.id, ann.total.speed, ann.gain, ann.isUp))
        assertEquals(0.0, standings(trip, RankOver.Trip, RankBy.SPEED, today.plusDays(20)).first().gain, 0.0)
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
    fun aLunchStopKeepsItsPlace() {
        val json = """{"routes":[{"id":"a","resortId":"paradiski","stops":[{"kind":"place","name":"Le Forperet","level":0,"ids":["way/1"],"place":{"lat":45.526,"lon":6.633}}]}]}"""
        val route = savedRoutes(json).single()
        assertEquals(StopPoint(45.526, 6.633), route.stops.single().place)
        assertEquals(listOf(route), savedRoutes("""{"routes":[${route.toJson()}]}"""))
    }

    @Test
    fun theInviteLinkGivesItsCode() {
        val link = TeamRules.buildInviteLink("https://example.net/api", "abc234")
        assertEquals("https://example.net/api/join#ABC234", link)
        assertEquals("ABC234", TeamRules.normalizeInviteCode("Join \"Joint trip\" (Feb 13)\n$link"))
        assertTrue(TeamRules.isInviteLink(link))
        assertFalse(TeamRules.isInviteLink("ABC234"))
    }
}
