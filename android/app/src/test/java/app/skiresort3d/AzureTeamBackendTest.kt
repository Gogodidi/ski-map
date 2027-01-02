package app.skiresort3d

import app.skiresort3d.data.team.AzureTeamBackend
import app.skiresort3d.data.team.LiveMemberLocation
import app.skiresort3d.data.team.Meetup
import app.skiresort3d.data.team.NearbyReport
import app.skiresort3d.data.team.PushAddress
import app.skiresort3d.data.team.TeamApi
import app.skiresort3d.data.team.TeamApiException
import app.skiresort3d.data.team.TeamConnection
import app.skiresort3d.data.team.TeamMembership
import app.skiresort3d.data.team.TeamOpResult
import app.skiresort3d.data.team.TeamProblem
import app.skiresort3d.data.team.TeamProfile
import app.skiresort3d.data.team.TeamRope
import app.skiresort3d.data.team.TeamSnapshot
import app.skiresort3d.data.team.TeamStorage
import app.skiresort3d.data.team.TeamUpload
import app.skiresort3d.data.team.SosDelivery
import app.skiresort3d.service.ForgottenRecording
import app.skiresort3d.service.RecordingStatus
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
        override var sharesWhileRecording = true
        override var sosUntilMs = 0L
        override var toldCalls = emptyMap<String, Long>()
        override var rope: TeamRope? = null
    }

    /** A service with me and Bo in it, whose clock is an hour ahead of this phone's. */
    private inner class FakeApi : TeamApi {
        val calls = mutableListOf<String>()
        var fail: TeamProblem? = null
        var mine: TeamSnapshot.Location? = null
        var mySos = false
        var boSos = false
        var boSaidAt = 0L
        var boSosAt = 0L
        var stops = 3
        var boPhoto = "v1"
        var refuseProfile = false
        var bo: TeamSnapshot.Location? = TeamSnapshot.Location(45.57, 6.8, at = now + HOUR - 30_000)

        private fun call(name: String) {
            calls += name
            fail?.let { throw TeamApiException(it) }
        }

        private fun snapshot(token: String? = null) = TeamSnapshot(
            now = now + HOUR,
            me = "ann",
            token = token,
            share = stops,
            team = TeamSnapshot.Team("TEAM22", "ABC234", "Crew", "ann", rope = "00ff"),
            members = listOf(
                TeamSnapshot.Member("ann", "Ann", "#0284c7", "🦊", "", mine, slot = 0, sos = mySos),
                TeamSnapshot.Member("bo", "Bo", "#7c3aed", "", boPhoto, bo, slot = 1, sos = boSos, sosAt = boSosAt, saidAt = boSaidAt),
            ),
        )

        override suspend fun create(teamName: String, profile: TeamProfile) = call("create").let { snapshot("token") }
        override suspend fun join(code: String, profile: TeamProfile) = call("join $code").let { snapshot("token") }
        override suspend fun sync(m: TeamMembership, sent: TeamUpload?): TeamSnapshot {
            val position = sent?.position
            call("sync" + (if (position == null) "" else " ${position.lat} age ${sent.ageMs}") + if (sent?.sos == true) " sos" else "")
            if (sent != null && sent.share == stops) {
                mySos = sent.sos
                if (position != null) mine = TeamSnapshot.Location(position.lat, position.lon, at = now + HOUR - sent.ageMs)
            }
            return snapshot()
        }
        override suspend fun updateProfile(m: TeamMembership, profile: TeamProfile) = call("profile ${profile.name}").let {
            if (refuseProfile) throw TeamApiException(TeamProblem.FAILED)
            snapshot()
        }
        override suspend fun photo(m: TeamMembership, memberId: String) = call("photo $memberId").let { byteArrayOf(1, 2) }
        override suspend fun deleteMyPosition(m: TeamMembership) = call("delete").also { mine = null; mySos = false; stops++ }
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

    private fun backend() = AzureTeamBackend(api, storage, clock = { now }, runsLoop = false)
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
        b.setRecording(RecordingStatus.RECORDING)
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
        b.setRecording(RecordingStatus.RECORDING)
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
        b.setRecording(RecordingStatus.RECORDING)
        b.publishLiveLocation(fix(45.5, now - 3 * HOUR))
        b.syncOnce()
        assertFalse(api.calls.any { it.startsWith("sync 45") })
    }

    @Test
    fun turningSharingOffDeletesThePositionEvenAfterARestartOffline() = runTest {
        val b = backend()
        b.createTeam("Crew")
        b.setRecording(RecordingStatus.RECORDING)
        b.publishLiveLocation(fix(45.5))
        b.syncOnce()
        b.setRecording(RecordingStatus.PAUSED)
        assertTrue(b.removingPosition.value)
        assertNull(b.liveLocations.value.firstOrNull { it.uid == "ann" })
        api.fail = TeamProblem.OFFLINE
        b.syncOnce()
        assertEquals(TeamConnection.OFFLINE, b.connection.value)
        assertTrue(storage.positionSent)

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
        b.setRecording(RecordingStatus.RECORDING)
        api.fail = TeamProblem.NOT_MEMBER
        b.syncOnce()
        assertNull(b.currentTeam.value)
        assertNull(storage.membership)
        assertFalse(b.sharingWithTeam.value)
        assertEquals(TeamProblem.NOT_MEMBER, b.problem.value)
        assertTrue(b.liveLocations.value.isEmpty())
    }

    @Test
    fun leavingOfflineKeepsTheTeamButStopsSharing() = runTest {
        val b = backend()
        b.createTeam("Crew")
        b.setRecording(RecordingStatus.RECORDING)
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
        b.setRecording(RecordingStatus.RECORDING)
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
    fun beingInATeamSharesNothingUntilTheRecordingStarts() = runTest {
        val b = backend()
        b.createTeam("Crew")
        b.publishLiveLocation(fix(45.5))
        b.syncOnce()
        assertFalse(b.sharingWithTeam.value)
        b.setRecording(RecordingStatus.RECORDING)
        assertTrue(b.sharingWithTeam.value)
        b.publishLiveLocation(fix(45.6))
        b.syncOnce()
        b.setRecording(RecordingStatus.PAUSED)
        b.publishLiveLocation(fix(45.7))
        b.syncOnce()
        b.setRecording(RecordingStatus.RECORDING)
        b.publishLiveLocation(fix(45.8))
        b.syncOnce()
        b.setRecording(RecordingStatus.IDLE)
        b.syncOnce()
        assertEquals(
            listOf("sync 45.6 age 0", "delete", "sync 45.8 age 0", "delete"),
            api.calls.filter { it == "delete" || it.startsWith("sync 45") },
        )
    }

    @Test
    fun aRecordingCanStayPrivate() = runTest {
        val b = backend()
        b.createTeam("Crew")
        b.setSharesWhileRecording(false)
        b.setRecording(RecordingStatus.RECORDING)
        assertFalse(b.sharingWithTeam.value)
        assertFalse(storage.sharesWhileRecording)
        b.setSharesWhileRecording(true)
        assertTrue(b.sharingWithTeam.value)
    }

    @Test
    fun aCallForHelpSharesWithoutARecordingAndSurvivesARestart() = runTest {
        val b = backend()
        b.createTeam("Crew")
        b.setSos(true)
        b.publishLiveLocation(fix(45.5, now - HOUR)) // Old, but better than nothing.
        b.syncOnce()
        assertTrue("sync 45.5 age $HOUR sos" in api.calls)

        val restarted = backend()
        assertTrue(restarted.sos.value)
        assertTrue(restarted.sharingWithTeam.value)
        now += 13 * HOUR
        restarted.syncOnce()
        assertFalse(restarted.sos.value)
        assertEquals("delete", api.calls.last { !it.startsWith("sync") && !it.startsWith("photo") })

        // While recording, taking it back needs no new position.
        restarted.setRecording(RecordingStatus.RECORDING)
        restarted.setSos(true)
        restarted.publishLiveLocation(fix(45.6))
        restarted.syncOnce()
        restarted.setSos(false)
        restarted.syncOnce()
        assertEquals(listOf("sync 45.6 age 0 sos", "sync"), api.calls.takeLast(2))
        assertFalse(api.mySos)
    }

    @Test
    fun aCallForHelpGetsThroughWithoutAPositionAndAfterBeingTurnedAway() = runTest {
        val b = backend()
        b.createTeam("Crew")
        b.setSos(true)
        api.stops++ // A stop of this phone arrived late, so the service wants the next number.
        b.syncOnce()
        assertFalse(api.mySos)
        assertEquals(SosDelivery.SENDING, b.sosDelivery.value)
        b.syncOnce()
        assertTrue(api.mySos)
        assertEquals(SosDelivery.WITHOUT_POSITION, b.sosDelivery.value)
        b.publishLiveLocation(fix(45.5))
        b.syncOnce()
        assertEquals(SosDelivery.DELIVERED, b.sosDelivery.value)
        b.setSos(false)
        api.fail = TeamProblem.OFFLINE
        b.syncOnce()
        assertEquals(SosDelivery.ENDING, b.sosDelivery.value)
        api.fail = null
        b.syncOnce()
        assertEquals("delete", api.calls[api.calls.size - 2])
        assertEquals(SosDelivery.ENDED, b.sosDelivery.value)
    }

    @Test
    fun theLastWordCountsWhicheverWayItCame() = runTest {
        val b = backend()
        val calls = mutableListOf<String>()
        b.onTeammateSos = { calls += it.displayName }
        b.createTeam("Crew")
        fun bo() = b.currentTeam.value!!.members.single { it.uid == "bo" }
        fun heard(sos: Boolean, hasLeft: Boolean = false) = b.setNearby(mapOf(1 to NearbyReport(now, sos, null, hasLeft)))

        heard(sos = true)
        assertTrue(bo().isSos)
        // Bo ends the call and stops out of Bluetooth range. Only the service knows.
        now += 10_000
        api.bo = null
        api.boSaidAt = now + HOUR
        b.syncOnce()
        assertFalse(bo().isSos)
        assertTrue(b.liveLocations.value.isEmpty())
        // A second call soon after is told again.
        now += 60_000
        api.boSos = true
        api.boSaidAt = now + HOUR
        b.syncOnce()
        b.syncOnce()
        assertEquals(listOf("Bo", "Bo"), calls)
        // Then this phone has no signal, and hears that Bo is fine, and later that Bo stopped.
        now += 10_000
        heard(sos = false)
        assertFalse(bo().isSos)
        api.bo = TeamSnapshot.Location(45.57, 6.8, at = now + HOUR)
        b.syncOnce()
        now += 10_000
        heard(sos = false, hasLeft = true)
        assertTrue(b.liveLocations.value.isEmpty())
        // Someone this phone has not heard of yet.
        b.setNearby(mapOf(9 to NearbyReport(now, isSos = true, null)))
        assertEquals("#9", calls.last())
    }

    @Test
    fun eachCallForHelpIsToldOnceAlsoWhenTheAppWasClosedInBetween() = runTest {
        val said = mutableListOf<String>()
        fun start() = backend().also { b ->
            b.onTeammateSos = { said += "SOS ${it.displayName}" }
            b.onTeammateSosEnded = { said += "over ${it.displayName}" }
        }
        start().createTeam("Crew")
        api.boSos = true
        api.boSosAt = 5
        start().syncOnce()
        start().apply { syncOnce(); syncOnce() }
        assertEquals(listOf("SOS Bo"), said)
        // It ended and began again while this phone was away.
        api.boSosAt = 9
        start().syncOnce()
        assertEquals(listOf("SOS Bo", "SOS Bo"), said)
        // Bluetooth alone never says that it is over, and before the service has answered nothing is known.
        api.boSos = false
        api.boSosAt = 0
        val b = start()
        b.setNearby(emptyMap())
        api.fail = TeamProblem.OFFLINE
        b.syncOnce()
        assertEquals(2, said.size)
        api.fail = null
        b.syncOnce()
        b.syncOnce()
        start().syncOnce()
        assertEquals(listOf("SOS Bo", "SOS Bo", "over Bo"), said)
    }

    @Test
    fun aPushedCallForHelpIsToldWhenTheServiceCannotBeAsked() = runTest {
        val said = mutableListOf<String>()
        backend().createTeam("Crew")
        val b = backend()
        b.onTeammateSos = { said += it.displayName }
        api.fail = TeamProblem.OFFLINE
        b.syncOnce()
        b.heardCall("bo", 5)
        b.heardCall("bo", 5)
        b.heardCall("ann", 5)
        assertEquals(listOf("Bo"), said)
        assertTrue(b.currentTeam.value!!.members.single { it.uid == "bo" }.isSos)
        api.fail = null
        api.boSos = true
        api.boSosAt = 5
        b.syncOnce()
        assertEquals(listOf("Bo"), said)
        b.heardCall("new", 7)
        assertEquals(listOf("Bo", ""), said)
    }

    @Test
    fun theNewerOfNetworkAndBluetoothIsShown() = runTest {
        val b = backend()
        val calls = mutableListOf<String>()
        b.onTeammateSos = { calls += it.displayName }
        b.createTeam("Crew")
        assertEquals(TeamRope("00ff", 0, storage.rope!!.people), b.rope.value)
        fun bo() = b.liveLocations.value.single { it.uid == "bo" }

        b.setNearby(mapOf(1 to NearbyReport(now - 60_000, isSos = false, NearbyReport.Position(45.1, 6.8, null, now - 60_000))))
        assertEquals(45.57, bo().lat, 0.0)
        b.setNearby(mapOf(1 to NearbyReport(now, isSos = true, NearbyReport.Position(45.2, 6.8, null, now - 5_000))))
        assertEquals(45.2, bo().lat, 0.0)
        assertTrue(bo().isNearby && bo().isSos)
        b.syncOnce()
        assertEquals(listOf("Bo"), calls) // Once, although it was seen twice.

        // Bo is fine again, and only the service knows.
        now += 20_000
        api.bo = TeamSnapshot.Location(45.3, 6.8, at = now + HOUR)
        b.syncOnce()
        assertFalse(bo().isSos)
        assertEquals(45.3, bo().lat, 0.0)

        // Without a signal after a restart, the team and its key are still there.
        val offline = backend()
        assertEquals("00ff", offline.rope.value?.key)
        offline.setNearby(mapOf(1 to NearbyReport(now, isSos = false, NearbyReport.Position(45.4, 6.8, null, now))))
        assertEquals("Bo", offline.liveLocations.value.single().displayName)
    }

    @Test
    fun aForgottenRecordingEnds() {
        val lunch = ForgottenRecording(0L)
        lunch.moved(45.5, 6.8, 0L)
        lunch.moved(45.501, 6.8, HOUR) // 110 m away
        assertFalse(lunch.isOver(2 * HOUR - 1))
        assertTrue(lunch.isOver(2 * HOUR))
        lunch.moved(45.51, 6.8, 2 * HOUR - 1)
        assertFalse(lunch.isOver(3 * HOUR))
        lunch.paused(true, 3 * HOUR)
        assertFalse(lunch.isOver(11 * HOUR))
        assertTrue(lunch.isOver(12 * HOUR))
    }

    @Test
    fun everyProblemHasItsOwnTextInEachLanguage() {
        for (locale in listOf("zh-TW", "ja", "en", "fr")) {
            val strings = teamStringsFor(locale)
            assertEquals(TeamProblem.entries.size, TeamProblem.entries.map(strings.problem).toSet().size)
        }
        assertNotEquals(teamStringsFor("zh-TW").shareMine, teamStringsFor("ja").shareMine)
    }

    private companion object {
        const val HOUR = 3_600_000L
    }
}
