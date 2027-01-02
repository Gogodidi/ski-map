package app.skiresort3d

import app.skiresort3d.data.team.AzureTeamBackend
import app.skiresort3d.data.team.LiveMemberLocation
import app.skiresort3d.data.team.Meetup
import app.skiresort3d.data.team.PushAddress
import app.skiresort3d.data.team.TeamApi
import app.skiresort3d.data.team.TeamApiException
import app.skiresort3d.data.team.TeamConnection
import app.skiresort3d.data.team.TeamMembership
import app.skiresort3d.data.team.TeamOpResult
import app.skiresort3d.data.team.TeamProblem
import app.skiresort3d.data.team.TeamProfile
import app.skiresort3d.data.team.TeamSnapshot
import app.skiresort3d.data.team.TeamStorage
import app.skiresort3d.ui.team.teamStringsFor
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AzureTeamBackendTest {
    private class MemoryStorage : TeamStorage {
        override var membership: TeamMembership? = null
        override var inviteCode = ""
        override var profile = TeamProfile(name = "Ann", emoji = "🦊")
        override var positionSent = false
    }

    /** A service with me and Bo in it, whose clock is an hour ahead of this phone's. */
    private inner class FakeApi : TeamApi {
        val calls = mutableListOf<String>()
        var fail: TeamProblem? = null
        var mine: TeamSnapshot.Location? = null
        var stops = 3
        var boPhoto = "v1"
        var refuseProfile = false

        private fun call(name: String) {
            calls += name
            fail?.let { throw TeamApiException(it) }
        }

        private fun snapshot(token: String? = null) = TeamSnapshot(
            now = now + HOUR,
            me = "ann",
            token = token,
            share = stops,
            team = TeamSnapshot.Team("TEAM22", "ABC234", "Crew", "ann"),
            members = listOf(
                TeamSnapshot.Member("ann", "Ann", "#0284c7", "🦊", "", mine),
                TeamSnapshot.Member("bo", "Bo", "#7c3aed", "", boPhoto, TeamSnapshot.Location(45.57, 6.8, at = now + HOUR - 30_000)),
            ),
        )

        override suspend fun create(teamName: String, profile: TeamProfile) = call("create").let { snapshot("token") }
        override suspend fun join(code: String, profile: TeamProfile) = call("join $code").let { snapshot("token") }
        override suspend fun sync(m: TeamMembership, position: LiveMemberLocation?, ageMs: Long, share: Int): TeamSnapshot {
            if (position != null) assertEquals(stops, share)
            call(if (position == null) "sync" else "sync ${position.lat} age $ageMs")
            if (position != null) mine = TeamSnapshot.Location(position.lat, position.lon, at = now + HOUR - ageMs)
            return snapshot()
        }
        override suspend fun updateProfile(m: TeamMembership, profile: TeamProfile) = call("profile ${profile.name}").let {
            if (refuseProfile) throw TeamApiException(TeamProblem.FAILED)
            snapshot()
        }
        override suspend fun photo(m: TeamMembership, memberId: String) = call("photo $memberId").let { byteArrayOf(1, 2) }
        override suspend fun deleteMyPosition(m: TeamMembership) = call("delete").also { mine = null; stops++ }
        override suspend fun leave(m: TeamMembership) = call("leave")
        override suspend fun disband(m: TeamMembership) = call("disband")
        override suspend fun makeCaptain(m: TeamMembership, memberId: String) = call("captain").let { snapshot() }
        override suspend fun remove(m: TeamMembership, memberId: String) = call("remove").let { snapshot() }
        override suspend fun saveMeetup(m: TeamMembership, meetup: Meetup) = call("meet ${meetup.place.name}").let { snapshot() }
        override suspend fun cancelMeetup(m: TeamMembership, id: String) = call("cancel meet").let { snapshot() }
        override suspend fun answerMeetup(m: TeamMembership, id: String, rev: Int, answer: String?) = call("answer $answer").let { snapshot() }
        override suspend fun registerPush(m: TeamMembership, address: PushAddress) = call("push").let { true }
        override suspend fun removePush(m: TeamMembership) = call("no push")
    }

    private var now = 1_800_000_000_000L
    private val storage = MemoryStorage()
    private val api = FakeApi()
    private val stopped = mutableListOf<Boolean>()

    private fun backend() = AzureTeamBackend(api, storage, clock = { now }, onSharingStopped = { stopped += it }, runsLoop = false)
    private fun fix(lat: Double, at: Long = now) = LiveMemberLocation("ann", "Ann", "#0284c7", lat, 6.8, updatedAtMs = at)

    @Test
    fun aWatchSessionAloneSendsNothingToTheTeam() = runTest {
        val b = backend()
        b.createTeam("Crew")
        b.publishLiveLocation(fix(45.5)) // The location service runs, but team sharing is off.
        b.syncOnce()
        assertEquals(listOf("create", "sync", "photo bo"), api.calls)
    }

    @Test
    fun sharingWithATripStopsWithoutLeavingIt() = runTest {
        val b = backend()
        b.enterTrip(TeamMembership("TEAM22", "ann", "token"), "ABC234", "Les Arcs")
        b.syncOnce()
        assertEquals(listOf("sync", "photo bo"), api.calls) // Being in the trip sends no position.
        b.setSharingWithTeam(true)
        b.publishLiveLocation(fix(45.5))
        b.syncOnce()
        assertTrue(b.enterTrip(TeamMembership("OTHER2", "ann", "token"), "XYZ234", "Other") is TeamOpResult.Error)
        b.exitTrip()
        assertEquals(listOf("delete", "no push"), api.calls.takeLast(2))
        assertNull(b.currentTeam.value)
        assertNull(storage.membership)
        assertFalse(api.calls.contains("leave"))
    }

    @Test
    fun sendsEachFixOnceAndShowsTeammatesOnThisPhonesClock() = runTest {
        val b = backend()
        b.joinTeam("skiresort3d://join/abc234")
        b.setSharingWithTeam(true)
        b.publishLiveLocation(fix(45.5, now - 4_000))
        b.syncOnce()
        b.syncOnce()
        assertEquals(listOf("join ABC234", "sync 45.5 age 4000", "photo bo", "sync"), api.calls)
        val byId = b.liveLocations.value.associateBy { it.uid }
        assertEquals(now - 30_000, byId.getValue("bo").updatedAtMs)
        assertEquals(now - 4_000, byId.getValue("ann").updatedAtMs)
        assertArrayEquals(byteArrayOf(1, 2), b.avatars.value.getValue("bo").photo)
        assertEquals("data:image/jpeg;base64,AQI=", b.avatars.value.getValue("bo").forMap)
        assertEquals("🦊", b.avatars.value.getValue("ann").forMap)
    }

    @Test
    fun anOldLastKnownFixIsNotSent() = runTest {
        val b = backend()
        b.createTeam("Crew")
        b.setSharingWithTeam(true)
        b.publishLiveLocation(fix(45.5, now - 3 * HOUR))
        b.syncOnce()
        assertFalse(api.calls.any { it.startsWith("sync 45") })
    }

    @Test
    fun turningSharingOffDeletesThePositionEvenAfterARestartOffline() = runTest {
        val b = backend()
        b.createTeam("Crew")
        b.setSharingWithTeam(true)
        b.publishLiveLocation(fix(45.5))
        b.syncOnce()
        b.setSharingWithTeam(false)
        assertTrue("the location service keeps the app awake until the position is gone", stopped.isEmpty())
        assertTrue(b.removingPosition.value)
        assertNull(b.liveLocations.value.firstOrNull { it.uid == "ann" })
        api.fail = TeamProblem.OFFLINE
        b.syncOnce()
        assertEquals(TeamConnection.OFFLINE, b.connection.value)
        assertTrue(storage.positionSent)
        assertEquals(listOf(false), stopped) // Deleting has to wait for a connection.

        api.fail = null
        api.calls.clear()
        val restarted = backend()
        assertEquals("TEAM22", storage.membership?.code)
        assertEquals("ABC234", restarted.currentTeam.value?.inviteCode)
        assertTrue(restarted.removingPosition.value)
        restarted.syncOnce()
        restarted.syncOnce()
        assertEquals(1, api.calls.count { it == "delete" })
        assertFalse(storage.positionSent)
    }

    @Test
    fun beingRemovedForgetsTheTeamAndStopsSharing() = runTest {
        val b = backend()
        b.createTeam("Crew")
        b.setSharingWithTeam(true)
        api.fail = TeamProblem.NOT_MEMBER
        b.syncOnce()
        assertNull(b.currentTeam.value)
        assertNull(storage.membership)
        assertFalse(b.sharingWithTeam.value)
        assertEquals(listOf(true), stopped)
        assertEquals(TeamProblem.NOT_MEMBER, b.problem.value)
        assertTrue(b.liveLocations.value.isEmpty())
    }

    @Test
    fun leavingOfflineKeepsTheTeamButStopsSharing() = runTest {
        val b = backend()
        b.createTeam("Crew")
        b.setSharingWithTeam(true)
        api.fail = TeamProblem.OFFLINE
        assertTrue(b.leaveTeam() is TeamOpResult.Error)
        assertEquals("ABC234", b.currentTeam.value?.inviteCode)
        assertFalse(b.sharingWithTeam.value)
        api.fail = null
        assertTrue(b.leaveTeam() is TeamOpResult.Success)
        assertNull(storage.membership)
    }

    @Test
    fun refusesASecondTeamAndABadCodeWithoutAskingTheService() = runTest {
        val b = backend()
        assertTrue(b.joinTeam("ABC10O") is TeamOpResult.Error)
        assertEquals(TeamProblem.TEAM_NOT_FOUND, b.problem.value)
        b.createTeam("Crew")
        assertTrue(b.joinTeam("XYZ234") is TeamOpResult.Error)
        assertEquals(TeamProblem.ALREADY_IN_TEAM, b.problem.value)
        assertEquals(listOf("create"), api.calls)
    }

    @Test
    fun aChangedProfileIsSavedAndReachesTheTeam() = runTest {
        val b = backend()
        b.saveProfile(TeamProfile("  Annie ", "", byteArrayOf(9)))
        assertEquals("Annie", storage.profile.name)
        b.createTeam("Crew")
        b.saveProfile(TeamProfile("Anna", "🐻"))
        api.fail = TeamProblem.OFFLINE
        b.syncOnce()
        api.fail = null
        b.syncOnce()
        b.syncOnce()
        assertEquals(2, api.calls.count { it == "profile Anna" }) // One failed, one arrived, none after that.
    }

    @Test
    fun aRefusedProfileDoesNotHoldUpPositions() = runTest {
        val b = backend()
        b.createTeam("Crew")
        b.setSharingWithTeam(true)
        api.refuseProfile = true
        b.saveProfile(TeamProfile("Anna", "🐻"))
        b.publishLiveLocation(fix(45.5))
        b.syncOnce()
        assertEquals(TeamProblem.FAILED, b.problem.value)
        assertTrue("sync 45.5 age 0" in api.calls)
        b.syncOnce()
        assertEquals(1, api.calls.count { it == "profile Anna" })
    }

    @Test
    fun everyProblemHasItsOwnTextInEachLanguage() {
        for (locale in listOf("zh-TW", "ja", "en")) {
            val strings = teamStringsFor(locale)
            assertEquals(TeamProblem.entries.size, TeamProblem.entries.map(strings.problem).toSet().size)
        }
        assertNotEquals(teamStringsFor("zh-TW").shareMine, teamStringsFor("ja").shareMine)
    }

    private companion object {
        const val HOUR = 3_600_000L
    }
}
