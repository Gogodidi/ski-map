package app.skiresort3d

import app.skiresort3d.data.garmin.GarminActivity
import app.skiresort3d.data.garmin.GarminApi
import app.skiresort3d.data.garmin.GarminApiClient
import app.skiresort3d.data.garmin.GarminConnect
import app.skiresort3d.data.garmin.GarminException
import app.skiresort3d.data.garmin.GarminImportOutcome
import app.skiresort3d.data.garmin.GarminImporter
import app.skiresort3d.data.garmin.GarminProblem
import app.skiresort3d.data.garmin.GarminResult
import app.skiresort3d.data.garmin.GarminStorage
import app.skiresort3d.data.garmin.trackFileInZip
import app.skiresort3d.data.io.TrackFileImporter
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.time.LocalDate
import java.util.Collections
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlin.concurrent.thread

class GarminTest {
    private class MemoryStorage : GarminStorage {
        override var key: String? = null
        override var lastSyncMs = 0L
        override var done = emptySet<Long>()
    }

    private class FakeApi : GarminApi {
        var validKey = "good"
        var tokens = 0
        var expired = emptySet<String>()
        var list = emptyList<GarminActivity>()
        var problem: GarminProblem? = null
        val downloads = mutableListOf<Long>()

        override suspend fun token(key: String): String {
            problem?.let { throw GarminException(it) }
            if (key != validKey) throw GarminException(GarminProblem.BAD_KEY)
            return "token${++tokens}"
        }

        override suspend fun activities(token: String, from: LocalDate, to: LocalDate, start: Int, limit: Int): GarminActivity.Page {
            if (token in expired) throw GarminException(GarminProblem.BAD_KEY)
            problem?.let { throw GarminException(it) }
            return list.drop(start).take(limit).let { GarminActivity.Page(it, it.size) }
        }

        override suspend fun download(token: String, id: Long): ByteArray {
            downloads += id
            return ByteArray(0)
        }
    }

    private class FakeImporter : GarminImporter {
        var recordingSince: Long? = null
        var outcome = GarminImportOutcome.ADDED
        var broken = emptySet<Long>()
        val added = mutableListOf<Long>()

        override fun mustWait(span: LongRange) = recordingSince?.let { it <= span.last } == true

        override suspend fun add(zip: ByteArray, activity: GarminActivity): GarminImportOutcome {
            check(activity.activityId !in broken)
            added += activity.activityId
            return outcome
        }
    }

    private val api = FakeApi()
    private val importer = FakeImporter()
    private val storage = MemoryStorage()

    private fun garmin() = GarminConnect(api, importer, storage)

    private fun activity(id: Long, type: String = "resort_skiing", start: String = "2027-02-14 08:00:00") =
        GarminActivity(id, "Les Arcs", GarminActivity.Kind(type), start, duration = 3600.0)

    /** Shaped like the files of a fēnix 8: only "enhanced" altitude and speed, fields of apps on the watch, short times. */
    private fun watchFile(points: Int): ByteArray {
        val start = 1_140_000_000
        val body = ByteArrayOutputStream()
        fun bytes(vararg values: Int) = values.forEach { body.write(it) }
        fun u32(value: Int) = body.write(ByteBuffer.allocate(4).order(ByteOrder.LITTLE_ENDIAN).putInt(value).array())
        bytes(0x60, 0, 0, 20, 0, 5, 253, 4, 0x86, 0, 4, 0x85, 1, 4, 0x85, 78, 4, 0x86, 73, 4, 0x86, 1, 0, 2, 0)
        bytes(0x61, 0, 0, 20, 0, 4, 0, 4, 0x85, 1, 4, 0x85, 78, 4, 0x86, 73, 4, 0x86, 1, 0, 2, 0)
        for (i in 0 until points) {
            val time = start + i * 10
            if (i % 2 == 0) {
                bytes(0x00)
                u32(time)
            } else {
                bytes(0x80 or (1 shl 5) or (time and 0x1F))
            }
            u32(((45.570 - i * 0.001) * 2_147_483_648.0 / 180).toInt())
            u32((6.800 * 2_147_483_648.0 / 180).toInt())
            u32((2600 - i * 20 + 500) * 5)
            u32(12_500)
            bytes(7, 7)
        }
        val header = ByteBuffer.allocate(14).order(ByteOrder.LITTLE_ENDIAN)
        header.put(14).put(0x20).putShort(0).putInt(body.size()).put(".FIT".toByteArray()).putShort(0)
        return header.array() + body.toByteArray() + byteArrayOf(0, 0)
    }

    @Test
    fun readsTheFileOfARecentWatchFromGarminsArchive() {
        val zip = ByteArrayOutputStream()
        ZipOutputStream(zip).use {
            it.putNextEntry(ZipEntry("readme.txt"))
            it.write(1)
            it.putNextEntry(ZipEntry("21345_ACTIVITY.fit"))
            it.write(watchFile(4))
        }
        val (name, bytes) = trackFileInZip(zip.toByteArray())!!
        assertEquals("21345_ACTIVITY.fit", name)
        val points = TrackFileImporter.parse(bytes, name).points
        val startMs = (1_140_000_000L + 631_065_600L) * 1000
        assertEquals((0..3).map { startMs + it * 10_000 }, points.map { it.timestampMs })
        assertEquals(listOf(2600.0, 2580.0, 2560.0, 2540.0), points.map { it.rawEleM })
        assertEquals(12.5, points.last().speedMps!!, 0.0)
        assertNull(trackFileInZip(watchFile(4)))
    }

    @Test
    fun findsSkiingInWhatGarminAnswers() {
        val page = GarminActivity.page(
            """[{"activityId": 21345678901, "activityName": "Tignes Ski", "startTimeGMT": "2027-02-14 08:12:00", "duration": 60.5,
              "elapsedDuration": 120.0, "activityType": {"typeId": 172, "typeKey": "resort_skiing"}, "distance": 1.5},
              {"activityId": 2, "activityType": {"typeKey": "running"}}, {"odd": true}]""",
        )
        assertEquals(3, page.count)
        assertEquals(listOf(21_345_678_901L), page.activities.filter { it.isSkiing }.map { it.activityId })
        assertEquals(1_802_592_720_000L..1_802_592_840_000L, page.activities[0].span)
        assertEquals(GarminProblem.UNEXPECTED, runCatching { GarminActivity.page("<html>") }.problem())

        val kinds = listOf("resort_snowboarding", "backcountry_skiing", "resort_skiing_snowboarding_ws", "cross_country_skiing_ws", "skate_skiing_ws", "water_skiing")
        assertEquals(listOf(true, true, true, false, false, false), kinds.map { activity(1, it).isSkiing })
    }

    private fun Result<*>.problem() = (exceptionOrNull() as? GarminException)?.problem

    @Test
    fun bringsEachDayInOnce() = runTest {
        api.list = listOf(activity(2, start = "2027-02-15 08:00:00"), activity(3, "running"), activity(1))
        val garmin = garmin()
        garmin.connect(" good\n")
        assertTrue(garmin.state.value.isConnected)
        assertFalse(garmin.state.value.isSyncing)
        assertEquals(listOf(1L, 2L), importer.added)
        assertEquals(GarminResult(added = 2), garmin.state.value.lastResult)

        garmin.sync()
        assertEquals(GarminResult(), garmin.state.value.lastResult)
        garmin().sync()
        assertEquals(listOf(1L, 2L), importer.added)
    }

    @Test
    fun readsMoreThanOnePage() = runTest {
        api.list = (1L..205L).map { activity(it, if (it == 205L) "resort_skiing" else "running") }
        garmin().connect("good")
        assertEquals(listOf(205L), importer.added)
    }

    @Test
    fun whatThePhoneRecordedTooIsSettledOnceAndStaysAway() = runTest {
        api.list = listOf(activity(1))
        for ((outcome, result) in mapOf(
            GarminImportOutcome.ALREADY_RECORDED to GarminResult(alreadyRecorded = 1),
            GarminImportOutcome.FILLED_IN to GarminResult(filledIn = 1),
        )) {
            importer.outcome = outcome
            storage.done = emptySet()
            val garmin = garmin()
            garmin.connect("good")
            assertEquals(result, garmin.state.value.lastResult)
            // Also when the phone's recording has been deleted since.
            importer.outcome = GarminImportOutcome.ADDED
            garmin.sync()
            assertEquals(GarminResult(), garmin.state.value.lastResult)
        }
        assertEquals(listOf(1L, 1L), importer.added)
    }

    @Test
    fun waitsForTheRecordingThatIsStillRunning() = runTest {
        api.list = listOf(activity(1), activity(2, start = "2027-02-14 06:00:00"))
        importer.recordingSince = activity(1).span!!.first + 60_000
        val garmin = garmin()
        garmin.connect("good")
        assertEquals(listOf(2L), importer.added)
        assertEquals(GarminResult(added = 1, waiting = 1), garmin.state.value.lastResult)
        importer.recordingSince = null
        garmin.recordingEnded()
        assertEquals(listOf(2L, 1L), importer.added)
        // Nothing waits any more.
        garmin.recordingEnded()
        assertEquals(GarminResult(added = 1), garmin.state.value.lastResult)
    }

    @Test
    fun aBrokenFileDoesNotHoldUpTheOthers() = runTest {
        api.list = listOf(activity(1), activity(2))
        importer.broken = setOf(1)
        val garmin = garmin()
        garmin.connect("good")
        assertEquals(GarminResult(added = 1, unreadable = 1), garmin.state.value.lastResult)
        assertNull(garmin.state.value.problem)
    }

    @Test
    fun keepsOnlyAKeyThatWorks() = runTest {
        val garmin = garmin()
        garmin.connect("wrong")
        assertEquals(GarminProblem.BAD_KEY, garmin.state.value.problem)
        assertFalse(garmin.state.value.isSyncing)
        assertNull(storage.key)

        garmin.connect("good")
        assertNull(garmin.state.value.problem)
        garmin.disconnect()
        assertFalse(garmin.state.value.isConnected)
        assertNull(storage.key)
    }

    @Test
    fun asksForANewTokenWhenTheOldOneRanOut() = runTest {
        val garmin = garmin()
        garmin.connect("good")
        api.expired = setOf("token1")
        garmin.sync()
        assertNull(garmin.state.value.problem)
        assertEquals(2, api.tokens)
        // The key itself ran out: stay connected and say so.
        api.expired = setOf("token2")
        api.validKey = "new"
        garmin.sync()
        assertEquals(GarminProblem.BAD_KEY, garmin.state.value.problem)
        assertTrue(garmin.state.value.isConnected)
        garmin.connect("new")
        assertNull(garmin.state.value.problem)
    }

    @Test
    fun theSeasonStartsInSeptember() {
        assertEquals(LocalDate.of(2026, 9, 1), GarminConnect.seasonStart(LocalDate.of(2027, 2, 28)))
        assertEquals(LocalDate.of(2026, 9, 1), GarminConnect.seasonStart(LocalDate.of(2026, 9, 1)))
        assertEquals(LocalDate.of(2025, 9, 1), GarminConnect.seasonStart(LocalDate.of(2026, 8, 31)))
    }

    @Test
    fun asksGarminTheWayItsOwnClientDoes() = runTest {
        val seen = Collections.synchronizedList(mutableListOf<String>())
        val server = ServerSocket(0, 10, InetAddress.getLoopbackAddress())
        thread(isDaemon = true) {
            while (!server.isClosed) {
                val socket = runCatching { server.accept() }.getOrNull() ?: break
                socket.use {
                    val head = it.getInputStream().bufferedReader().lineSequence().takeWhile(String::isNotEmpty).toList()
                    val auth = head.first { line -> line.startsWith("Authorization: ") }.substringAfter(": ")
                    seen += head[0].removeSuffix(" HTTP/1.1") + " " + auth
                    val (status, body) = when {
                        auth == "ApiKey k" -> 200 to "a.b.c\n"
                        auth != "Bearer a.b.c" -> 401 to ""
                        "/search/" in head[0] -> 200 to "[]"
                        else -> 429 to ""
                    }
                    it.getOutputStream().write(
                        "HTTP/1.1 $status x\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n$body".toByteArray(),
                    )
                }
            }
        }
        try {
            val client = GarminApiClient("http://127.0.0.1:${server.localPort}")
            assertEquals("a.b.c", client.token("k"))
            assertEquals(0, client.activities("a.b.c", LocalDate.of(2026, 9, 1), LocalDate.of(2027, 2, 15), 0, 100).count)
            assertEquals(GarminProblem.TOO_MANY_REQUESTS, runCatching { client.download("a.b.c", 7) }.problem())
            assertEquals(GarminProblem.BAD_KEY, runCatching { client.download("old", 7) }.problem())
        } finally {
            server.close()
        }
        assertEquals(
            listOf(
                "POST /personalapitoken-service/personal-api/personal-api-key/token ApiKey k",
                "GET /activitylist-service/activities/search/activities?start=0&limit=100&startDate=2026-09-01&endDate=2027-02-15 Bearer a.b.c",
                "GET /download-service/files/activity/7 Bearer a.b.c",
                "GET /download-service/files/activity/7 Bearer old",
            ),
            seen,
        )
    }
}
