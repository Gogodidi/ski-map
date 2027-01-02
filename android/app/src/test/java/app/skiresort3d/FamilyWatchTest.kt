package app.skiresort3d

import app.skiresort3d.data.safety.FamilyLink
import app.skiresort3d.data.safety.FamilyWatchApi
import app.skiresort3d.data.safety.FamilyWatchClient
import app.skiresort3d.data.safety.FamilyWatchException
import app.skiresort3d.data.safety.FamilyWatchException.Problem
import app.skiresort3d.data.safety.FamilyWatchUpdate
import app.skiresort3d.data.safety.WatchEnding
import app.skiresort3d.data.safety.WatchLastLocation
import app.skiresort3d.data.safety.WatchSession
import app.skiresort3d.data.safety.WatchSessionRepository
import app.skiresort3d.data.safety.WatchStorage
import app.skiresort3d.ui.safety.familyStringsFor
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread

class FamilyWatchTest {
    private var now = 1_800_000_000_000L
    private var clockOff = 0L
    private val minute = 60_000L

    private class MemoryStorage : WatchStorage {
        override var session: WatchSession? = null
        override var endings: List<WatchEnding> = emptyList()
        override var positionAtMs: Long? = null
    }

    private class FakeApi : FamilyWatchApi {
        val sent = mutableListOf<FamilyWatchUpdate>()
        val ended = mutableListOf<Pair<FamilyLink, Boolean>>()
        var problem: Problem? = null

        override suspend fun send(link: FamilyLink, update: FamilyWatchUpdate) {
            problem?.let { throw FamilyWatchException(it) }
            sent += update
        }

        override suspend fun end(link: FamilyLink, safe: Boolean, name: String) {
            problem?.let { throw FamilyWatchException(it) }
            ended += link to safe
        }
    }

    private class NoReminders : WatchSessionRepository.Reminders {
        var later = 0
        override fun schedule(session: WatchSession) = Unit
        override fun cancel() = Unit
        override fun finishEndingsLater() { later++ }
    }

    private val storage = MemoryStorage()
    private val api = FakeApi()
    private val reminders = NoReminders()
    private fun repository(api: FamilyWatchApi? = this.api) =
        WatchSessionRepository(storage, api, "https://x.test/api", reminders, { 71 }, { "Europe/Paris" }, { now + clockOff }, { now })

    private fun WatchSessionRepository.begin(share: Boolean = true) =
        startSession("Mei", "Les Arcs", now + 240 * minute, 30, "Arc 2000", share)

    private fun fix(lat: Double = 45.57, ageMs: Long = 2_000) = WatchLastLocation(lat, 6.8, 2100.0, 8f, now - ageMs)

    @Test
    fun linkCannotBeGuessedAndKeepsItsSecretsApart() {
        val link = FamilyLink.create()
        assertTrue(link.viewKey.matches(Regex("[A-Za-z0-9_-]{22}")))
        assertTrue(link.ownerToken.matches(Regex("[A-Za-z0-9_-]{43}")))
        assertNotEquals(link, FamilyLink.create())
        assertEquals("https://x.test/api/family#${link.viewKey}", link.url("https://x.test/api/"))
        // The same address as the service works out: sha256 in hex.
        assertEquals(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            FamilyLink("abc", "").id,
        )
    }

    @Test
    fun aTimerSendsNothing() = runTest {
        val repo = repository()
        repo.begin(share = false)
        repo.updateLocation(fix())
        repo.sync()
        repo.end(safe = true)
        repo.finishEndings()
        assertNull(repo.shareUrl())
        assertEquals(0, api.sent.size + api.ended.size)
        repository(api = null).apply { begin(); assertFalse(isSharing) }
    }

    @Test
    fun sendsTheLastPositionWithItsAgeOnceAMinute() = runTest {
        val repo = repository()
        repo.begin()
        repo.sync()
        assertNull(api.sent.single().location)
        assertNull(repo.family.value.positionAtMs)

        // The first position does not wait for the minute to pass.
        now += 20_000
        repo.updateLocation(fix(45.57))
        repo.sync()
        with(api.sent.last()) {
            assertEquals(45.57, location!!.lat, 0.0)
            assertEquals(2_000, locationAgeMs)
            assertEquals(240 * minute - 20_000 + 30_000, dueInMs)
            assertEquals("Mei|Arc 2000|Europe/Paris|71", listOf(name, note, timeZone, batteryPct).joinToString("|"))
        }
        assertEquals(now - 2_000, repo.family.value.positionAtMs)

        now += 30_000
        repo.updateLocation(fix(45.58))
        repo.sync()
        assertEquals(2, api.sent.size)
        now += 31_000
        repo.sync()
        // Late, and it says so.
        assertEquals(45.58 to 33_000L, api.sent.last().run { location!!.lat to locationAgeMs })
        repo.updateLocation(fix(45.1, ageMs = 50_000))
        now += minute
        repo.sync()
        assertEquals(45.58, api.sent.last().location!!.lat, 0.0)
    }

    @Test
    fun anOldPositionDoesNotLookNewWhenTheClockIsSetBack() = runTest {
        val repo = repository()
        repo.begin()
        repo.updateLocation(fix(45.57))
        repo.sync()
        now += minute
        clockOff = -60 * minute
        repo.sync()
        assertEquals(minute + 2_000, api.sent.last().locationAgeMs)
        now += minute
        repo.updateLocation(fix(45.6).run { copy(updatedAtMs = updatedAtMs + clockOff) })
        repo.sync()
        assertEquals(45.6 to 2_000L, api.sent.last().run { location!!.lat to locationAgeMs })
    }

    @Test
    fun familyReadsTheSameMinuteAsTheApp() = runTest {
        for (second in listOf(0, 1, 30, 59)) {
            now = 1_800_000_000_000L + second * 1_000
            api.sent.clear()
            val repo = repository()
            val shown = repo.begin().expectedReturnAtMs / minute
            repo.sync()
            for (offMs in listOf(-25_000, 0, 25_000)) {
                assertEquals(shown, (now + offMs + api.sent.single().dueInMs) / minute)
            }
        }
    }

    @Test
    fun afterARestartItStillKnowsWhatFamilySees() = runTest {
        val repo = repository()
        repo.begin()
        repo.updateLocation(fix())
        repo.sync()
        val seen = repo.family.value.positionAtMs
        now += minute
        val restarted = repository()
        assertEquals(seen, restarted.family.value.positionAtMs)
        restarted.sync()
        assertEquals(seen, restarted.family.value.positionAtMs)
    }

    @Test
    fun aPlanFamilyCannotSeeYetIsReported() = runTest {
        val repo = repository()
        repo.begin()
        repo.sync()
        api.problem = Problem.OFFLINE
        now += minute
        repo.sync()
        assertFalse(repo.family.value.planUnsent)
        repo.extendExpectedReturn(60)
        now += minute
        repo.sync()
        assertTrue(repo.family.value.planUnsent)
    }

    @Test
    fun aPositionFromBeforeSharingIsNotSent() = runTest {
        val repo = repository()
        repo.begin(share = false)
        repo.updateLocation(fix(45.57))
        repo.startSharing()
        repo.updateLocation(fix(45.56, ageMs = 10 * minute))
        repo.sync()
        assertNull(api.sent.single().location)
    }

    @Test
    fun withoutAConnectionItTriesAgainSoonerAndSaysWhatFamilyStillSees() = runTest {
        val repo = repository()
        repo.begin()
        repo.updateLocation(fix())
        repo.sync()
        val seen = repo.family.value.positionAtMs
        api.problem = Problem.OFFLINE
        now += minute
        repo.updateLocation(fix(45.6))
        repo.sync()
        assertEquals(seen to true, repo.family.value.run { positionAtMs to failing })
        api.problem = null
        now += 16_000
        repo.sync()
        assertEquals(45.6, api.sent.last().location!!.lat, 0.0)
        assertFalse(repo.family.value.failing)
    }

    @Test
    fun extendingAndSosGoOutWithoutWaitingAMinute() = runTest {
        val repo = repository()
        repo.begin()
        repo.sync()
        now += 16_000
        repo.extendExpectedReturn(60)
        repo.sync()
        assertEquals(300 * minute - 16_000 + 30_000, api.sent.last().dueInMs)
        now += 16_000
        repo.setSos(true)
        repo.sync()
        assertTrue(api.sent.last().sos)
        // The service takes at most a day ahead.
        repeat(40) { repo.extendExpectedReturn(60) }
        assertTrue(repo.activeSession.value!!.expectedReturnAtMs - now < 24 * 60 * minute)
    }

    @Test
    fun endingWithoutAConnectionIsRememberedUntilTheServiceConfirmsIt() = runTest {
        val repo = repository()
        val link = repo.begin().family!!
        repo.sync()
        api.problem = Problem.OFFLINE
        repo.end(safe = true)
        assertFalse(repo.finishEndings())
        assertTrue(repo.family.value.removing)
        assertEquals(1, reminders.later)
        assertNull(storage.session)

        // The app was closed in between.
        api.problem = null
        val later = repository()
        assertTrue(later.family.value.run { removing && safeUntold })
        assertTrue(later.finishEndings())
        assertEquals(listOf(link to true), api.ended)
        assertFalse(later.family.value.removing)
    }

    @Test
    fun stoppingKeepsTheTimerAndTheNextLinkIsNew() = runTest {
        val repo = repository()
        val first = repo.begin().family!!
        repo.stopSharing()
        assertEquals(listOf(first to false), api.ended)
        assertTrue(repo.activeSession.value!!.isActive)
        assertNull(repo.shareUrl())
        repo.startSharing()
        assertNotEquals(first, repo.activeSession.value!!.family)
        // Starting over turns the earlier link off too.
        val second = repo.activeSession.value!!.family!!
        repo.begin()
        repo.finishEndings()
        assertEquals(second to false, api.ended.last())
    }

    @Test
    fun aLinkTheServiceNoLongerKnowsIsNotShownAsWorking() = runTest {
        val repo = repository()
        repo.begin()
        api.problem = Problem.ENDED
        repo.sync()
        assertFalse(repo.isSharing)
        assertTrue(repo.family.value.ended)
        assertTrue(repo.activeSession.value!!.isActive)
    }

    @Test
    fun sharingEndsByItselfADayAfterThePlannedReturn() = runTest {
        val repo = repository()
        repo.begin()
        now += 240 * minute + WatchSessionRepository.KEEP_MS
        repo.sync()
        assertFalse(repo.isSharing)
        assertEquals(1, api.ended.size)
        assertEquals(0, api.sent.size)
    }

    @Test
    fun requestsMatchTheService() {
        val requests = mutableListOf<String>()
        var answer = 200 to """{"ok":true}"""
        val server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
        thread(isDaemon = true) {
            while (true) {
                val socket = runCatching { server.accept() }.getOrNull() ?: break
                socket.use {
                    val input = it.getInputStream()
                    fun line() = generateSequence { input.read().toChar() }.takeWhile { c -> c != '\n' }.joinToString("").trim()
                    val request = line().substringBeforeLast(" ")
                    val headers = generateSequence { line() }.takeWhile(String::isNotEmpty)
                        .associate { h -> h.substringBefore(":").lowercase() to h.substringAfter(": ") }
                    val body = ByteArray(headers["content-length"]?.toInt() ?: 0)
                    var read = 0
                    while (read < body.size) read += input.read(body, read, body.size - read)
                    requests += "$request ${headers["authorization"]} ${body.decodeToString()}"
                    val (status, reply) = answer
                    it.getOutputStream().write(
                        "HTTP/1.1 $status X\r\nContent-Length: ${reply.length}\r\nConnection: close\r\n\r\n$reply".encodeToByteArray()
                    )
                }
            }
        }
        try {
            val client = FamilyWatchClient("http://127.0.0.1:${server.localPort}/api")
            val link = FamilyLink("abc", "owner")
            val update = FamilyWatchUpdate("Mei", "", "Europe/Paris", 1000, 30, false, null, fix(), 2000)
            runBlocking {
                client.send(link, update)
                client.end(link, safe = true, name = "Mei")
            }
            assertTrue(requests[0].startsWith("PUT /api/watch/${link.id} Bearer owner {"))
            val body = JSONObject(requests[0].substringAfter("owner "))
            assertEquals(1000, body.getInt("dueInMs"))
            assertEquals(2000, body.getJSONObject("location").getInt("ageMs"))
            assertEquals("POST /api/watch/${link.id}/end Bearer owner {\"safe\":true,\"name\":\"Mei\"}", requests[1])
            // A lift's Wi-Fi sign-in page is no answer from the service.
            for ((reply, problem) in listOf(
                (410 to """{"error":"watch_ended"}""") to Problem.ENDED,
                (403 to "<html>Sign in</html>") to Problem.OFFLINE,
                (302 to "") to Problem.OFFLINE,
                (400 to """{"error":"bad_time"}""") to Problem.FAILED,
            )) {
                answer = reply
                val e = runCatching { runBlocking { client.send(link, update) } }.exceptionOrNull() as FamilyWatchException
                assertEquals(problem, e.problem)
            }
        } finally {
            server.close()
        }
    }

    @Test
    fun theMessageForFamilyHoldsTheLinkOnItsOwnLine() {
        for (locale in listOf("zh-TW", "ja", "en", "fr")) {
            val text = familyStringsFor(locale).message("Mei", "https://x.test/api/family#k")
            assertTrue(text.contains("Mei") && text.lines().last() == "https://x.test/api/family#k")
        }
    }
}
