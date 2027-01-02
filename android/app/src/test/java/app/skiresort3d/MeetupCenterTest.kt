package app.skiresort3d

import app.skiresort3d.data.team.AzureTeamBackend
import app.skiresort3d.data.team.TeamRope
import app.skiresort3d.data.team.TeamUpload
import app.skiresort3d.data.team.MeetPlace
import app.skiresort3d.data.team.Meetup
import app.skiresort3d.data.team.MeetupCenter
import app.skiresort3d.data.team.MeetupNews
import app.skiresort3d.data.team.MeetupState
import app.skiresort3d.data.team.MeetupStorage
import app.skiresort3d.data.team.PushAddress
import app.skiresort3d.data.team.TeamApi
import app.skiresort3d.data.team.TeamApiException
import app.skiresort3d.data.team.TeamMembership
import app.skiresort3d.data.team.TeamProblem
import app.skiresort3d.data.team.TeamProfile
import app.skiresort3d.data.team.TeamSnapshot
import app.skiresort3d.data.team.TeamStorage
import app.skiresort3d.service.MeetupAlarms
import app.skiresort3d.ui.team.MeetupFlow
import app.skiresort3d.ui.team.flagsJson
import app.skiresort3d.ui.team.meetupStringsFor
import app.skiresort3d.ui.team.roundedIn
import app.skiresort3d.ui.team.statusOf
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private const val MIN = 60_000L

class MeetupCenterTest {
    private class Memory : MeetupStorage {
        var saved = MeetupState()
        override fun read() = saved
        override fun write(state: MeetupState) { saved = state }
    }

    private class Membership : TeamStorage {
        override var membership: TeamMembership? = TeamMembership("TEAM22", "ann", "token")
        override var inviteCode = "ABC234"
        override var profile = TeamProfile(name = "Ann")
        override var positionSent = false
        override var sharesWhileRecording = true
        override var sosUntilMs = 0L
        override var toldCalls = emptyMap<String, Long>()
        override var rope: TeamRope? = null
    }

    private var now = System.currentTimeMillis()
    private val place = MeetPlace("Arc 1950", 45.57, 6.8)

    /** The service as Ann's phone meets it. [meetups] is what it knows. */
    private inner class Service : TeamApi {
        var meetups = listOf<Meetup>()
        var problem: TeamProblem? = null
        var pushKnown = true
        val calls = mutableListOf<String>()

        private fun call(name: String) {
            problem?.let { throw TeamApiException(it) }
            calls += name
        }

        fun snapshot() = TeamSnapshot(
            now = now, me = "ann", team = TeamSnapshot.Team("TEAM22", "ABC234", "Crew", "bo"),
            members = listOf(TeamSnapshot.Member("ann", "Ann", "#0284c7"), TeamSnapshot.Member("bo", "Bo", "#7c3aed")),
            meetups = meetups,
        )

        private fun edit(id: String, change: (Meetup) -> Meetup): TeamSnapshot {
            if (meetups.none { it.id == id }) throw TeamApiException(TeamProblem.FAILED)
            meetups = meetups.map { if (it.id == id) change(it) else it }
            return snapshot()
        }

        override suspend fun saveMeetup(m: TeamMembership, meetup: Meetup): TeamSnapshot {
            call("save")
            meetups = meetups.filterNot { it.id == meetup.id } + meetup.copy(rev = meetup.rev + 1)
            return snapshot()
        }
        override suspend fun cancelMeetup(m: TeamMembership, id: String): TeamSnapshot {
            call("cancel")
            return edit(id) { it.copy(cancelled = true, rev = it.rev + 1) }
        }
        override suspend fun answerMeetup(m: TeamMembership, id: String, rev: Int, answer: String?): TeamSnapshot {
            call("answer $answer $rev")
            return edit(id) { old -> old.copy(people = old.people.map { if (it.id == "ann") it.copy(answer = answer ?: it.answer, seen = rev) else it }) }
        }
        override suspend fun registerPush(m: TeamMembership, address: PushAddress): Boolean {
            call("push ${address.token}")
            if (!pushKnown) throw TeamApiException(TeamProblem.FAILED)
            return true
        }
        override suspend fun removePush(m: TeamMembership) = call("no push")
        override suspend fun sync(m: TeamMembership, sent: TeamUpload?) = call("sync").let { snapshot() }
        override suspend fun create(teamName: String, profile: TeamProfile) = snapshot()
        override suspend fun join(code: String, profile: TeamProfile) = snapshot()
        override suspend fun updateProfile(m: TeamMembership, profile: TeamProfile) = snapshot()
        override suspend fun photo(m: TeamMembership, memberId: String) = byteArrayOf()
        override suspend fun deleteMyPosition(m: TeamMembership) = Unit
        override suspend fun leave(m: TeamMembership) = Unit
        override suspend fun disband(m: TeamMembership) = Unit
        override suspend fun makeCaptain(m: TeamMembership, memberId: String) = snapshot()
        override suspend fun remove(m: TeamMembership, memberId: String) = snapshot()
    }

    private val service = Service()
    private val memory = Memory()
    private val news = mutableListOf<MeetupNews>()
    private var address: PushAddress? = null
    private fun center() = MeetupCenter(memory, { now }, onNews = { n, _ -> news += n }, pushAddress = { address })
    private fun backend(c: MeetupCenter) = AzureTeamBackend(service, Membership(), clock = { now }, meetups = c, runsLoop = false)
    private fun fromBo(answer: String = "", rev: Int = 1, seen: Int = 0, cancelled: Boolean = false) =
        Meetup("b0b0", "bo", now + 60 * MIN, "paradiski", place, rev, cancelled, listOf(Meetup.Person("ann", answer, seen)))

    @Test
    fun whatIsPlannedWithoutASignalIsKeptAndSentLater() = runTest {
        service.problem = TeamProblem.OFFLINE
        val first = center()
        backend(first).syncOnce()
        val id = first.plan(now + 60 * MIN, "paradiski", place, listOf("bo"))
        backend(first).syncOnce()
        assertTrue(first.state.value.isWaiting(id))

        // The app was closed in between.
        val later = center()
        assertEquals("Arc 1950", later.state.value.shown.single().place.name)
        service.problem = null
        val b = backend(later)
        b.syncOnce()
        assertEquals(listOf("save", "sync"), service.calls)
        assertFalse(later.state.value.isWaiting(id))
        assertEquals("bo", later.state.value.shown.single().people.single().id)

        later.cancel(id)
        b.syncOnce()
        assertTrue(service.meetups.single().cancelled)
        assertFalse(later.refused.value)
    }

    @Test
    fun anInvitationIsToldOnceAndItsArrivalReported() = runTest {
        val c = center()
        val b = backend(c)
        service.meetups = listOf(fromBo())
        b.syncOnce()
        b.syncOnce()
        assertTrue(news.single() is MeetupNews.Invited)
        assertEquals(listOf("sync", "answer null 1", "sync"), service.calls)
        assertEquals(1, service.meetups.single().people.single().seen)

        // It is on my map and rings only after a yes.
        assertTrue(MeetupAlarms.due(c.state.value, now).isEmpty())
        assertEquals("[]", c.state.value.flagsJson("paradiski", meetupStringsFor("zh-TW")))
        c.answer("b0b0", true)
        assertEquals(listOf(now + 45 * MIN, now + 60 * MIN), MeetupAlarms.due(c.state.value, now).map { it.ringAt })
        assertTrue(c.state.value.flagsJson("paradiski", meetupStringsFor("zh-TW")).contains("Arc 1950"))
        assertEquals("[]", c.state.value.flagsJson("other", meetupStringsFor("zh-TW")))
        b.syncOnce()
        assertEquals("yes", service.meetups.single().people.single().answer)
    }

    @Test
    fun aNewTimeMovesTheRemindersAndACancelRemovesThem() = runTest {
        val c = center()
        val b = backend(c)
        service.meetups = listOf(fromBo("yes", seen = 1))
        b.syncOnce()
        assertTrue(news.isEmpty())
        service.meetups = listOf(fromBo("yes", rev = 2, seen = 1).copy(at = now + 30 * MIN))
        b.syncOnce()
        assertTrue(news.single() is MeetupNews.Changed)
        assertEquals(listOf(now + 15 * MIN, now + 30 * MIN), MeetupAlarms.due(c.state.value, now).map { it.ringAt })
        service.meetups = listOf(fromBo("yes", rev = 3, seen = 2, cancelled = true))
        b.syncOnce()
        assertTrue(news.last() is MeetupNews.Cancelled)
        assertTrue(MeetupAlarms.due(c.state.value, now).isEmpty())
    }

    @Test
    fun beingDroppedCountsAsCancelledUnlessISaidNo() = runTest {
        val c = center()
        val b = backend(c)
        service.meetups = listOf(fromBo("yes", seen = 1), fromBo("no", seen = 1).copy(id = "no01"))
        b.syncOnce()
        service.meetups = emptyList()
        b.syncOnce()
        assertEquals(listOf("b0b0"), news.map { it.meetup.id })
        assertTrue(news.single() is MeetupNews.Cancelled)
    }

    @Test
    fun theOrganiserHearsEachAnswerOnce() = runTest {
        val c = center()
        val b = backend(c)
        b.syncOnce()
        val id = c.plan(now + 60 * MIN, "paradiski", place, listOf("bo"))
        b.syncOnce()
        val t = meetupStringsFor("zh-TW")
        fun status() = c.state.value.shown.single().let { statusOf(it.people.single(), it, t) }
        assertEquals(t.notDelivered, status())
        service.meetups = service.meetups.map { it.copy(people = listOf(Meetup.Person("bo", "", 1))) }
        b.syncOnce()
        assertEquals(t.noAnswer, status())
        service.meetups = service.meetups.map { it.copy(people = listOf(Meetup.Person("bo", "yes", 1))) }
        b.syncOnce()
        b.syncOnce()
        assertEquals(t.accepted, status())
        assertEquals(listOf(true), news.map { (it as MeetupNews.Answered).yes })

        // The answer stays when I move it, but says that the new time has not arrived yet.
        c.change(id, now + 90 * MIN, "paradiski", place, listOf("bo"))
        b.syncOnce()
        assertEquals("${t.accepted} · ${t.changeNotSeen}", status())
    }

    @Test
    fun aRefusedChangeIsSaidAndDoesNotHoldUpTheRest() = runTest {
        val c = center()
        val b = backend(c)
        service.meetups = listOf(fromBo(seen = 1))
        b.syncOnce()
        service.meetups = emptyList()
        c.answer("b0b0", true)
        b.syncOnce()
        assertTrue(c.refused.value)
        assertFalse(c.hasWaiting)
        assertEquals("sync", service.calls.last())
    }

    @Test
    fun theAddressForPushMessagesIsSentOnceAndAnOldServiceIsNoProblem() = runTest {
        address = PushAddress("t1", "zh", "Europe/Paris")
        val c = center()
        val b = backend(c)
        b.syncOnce()
        b.syncOnce()
        assertEquals(1, service.calls.count { it == "push t1" })
        assertTrue(c.state.value.pushWorks)
        service.pushKnown = false
        address = PushAddress("t2", "zh", "Europe/Paris")
        b.syncOnce()
        b.syncOnce()
        assertEquals(1, service.calls.count { it == "push t2" })
        assertFalse(c.state.value.pushWorks)
        assertEquals("sync", service.calls.last())
    }

    @Test
    fun thePlaceFromTheMapStartsANewOneOrMovesTheOpenOne() {
        val flow = MeetupFlow()
        flow.placePicked("""{"name":"Arc 1950","lat":45.57,"lon":6.8}""", "paradiski", now)
        assertNull(flow.draft) // Nobody asked.
        flow.choosingPlace = true
        flow.placePicked("""{"name":"Arc 1950","lat":45.57,"lon":6.8}""", "paradiski", now)
        assertEquals(roundedIn(60, now), flow.draft!!.at)
        assertEquals(0, flow.draft!!.at % (5 * MIN))
        assertTrue(flow.draft!!.invite.isEmpty())
        flow.draft = flow.draft!!.copy(invite = setOf("bo"))
        flow.choosingPlace = true
        flow.placePicked("", "paradiski", now)
        assertEquals("Arc 1950", flow.draft!!.place.name)
        flow.choosingPlace = true
        flow.placePicked("""{"name":"Vallandry","lat":45.55,"lon":6.76}""", "paradiski", now)
        assertEquals("Vallandry", flow.draft!!.place.name)
        assertEquals(setOf("bo"), flow.draft!!.invite)
    }
}
