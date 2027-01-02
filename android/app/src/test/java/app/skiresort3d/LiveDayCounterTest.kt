package app.skiresort3d

import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.geo.ResortDemGrid
import app.skiresort3d.data.model.AppLocale
import app.skiresort3d.data.model.AppSettings
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.data.tracking.LiveDayCounter
import app.skiresort3d.data.tracking.LiveDayTotals
import app.skiresort3d.data.tracking.ResortMap
import app.skiresort3d.data.tracking.ResortTrailIndex
import app.skiresort3d.data.tracking.TrackStatsCalculator
import app.skiresort3d.service.ActiveRecordingState
import app.skiresort3d.service.RecordingNotice
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** What the lock screen counts during the day must be what the record page shows in the evening. */
class LiveDayCounterTest {
    private val day = JSONObject(javaClass.classLoader!!.getResource("paradiski-day.json")!!.readText())
    private val points = day.getJSONArray("points").let { arr ->
        List(arr.length()) { i ->
            val p = arr.getJSONArray(i)
            TrackPointEntity(
                trackId = "day", timestampMs = day.getLong("startMs") + p.getLong(0), lat = p.getDouble(1),
                lon = p.getDouble(2), rawEleM = p.getDouble(3), speedMps = p.getDouble(4),
            )
        }
    }
    private val web = File("../../web/public")
    private val map = ResortMap(
        ResortDemGrid(
            "paradiski", 45.526, 6.7505,
            ResortDemGrid.parseUint16LittleEndian(File(web, "packs/paradiski/near.bin").readBytes(), 1025, 1025, 9472.0)!!,
        ),
        ResortTrailIndex.parse(File(web, "pistes/paradiski.json").readText()),
    )

    private fun finished(map: ResortMap?): TrackEntity = TrackStatsCalculator.compute(
        TrackEntity(id = "day", title = "Day", activityType = "ski", source = "recorded", startedAtMs = 0L),
        points, map?.dem, map?.trails,
    ).updatedTrack

    private fun check(map: ResortMap?, seen: List<LiveDayTotals>, last: LiveDayTotals) {
        val end = finished(map)
        assertEquals(end.skiRunCount, last.runs)
        assertEquals(end.skiVerticalDropM, last.dropM, end.skiVerticalDropM * 0.01)
        assertTrue("counts while skiing", seen.map { it.runs }.distinct().size >= end.skiRunCount)
    }

    @Test
    fun theDayEndsWithTheNumbersOfTheRecordPage() {
        for (area in listOf(map, null)) {
            val counter = LiveDayCounter { area }
            check(area, points.mapNotNull(counter::add), counter.count())
        }
    }

    @Test
    fun aContinuedRecordingKeepsItsRuns() {
        val counter = LiveDayCounter { map }
        val half = points.size / 2
        val seen = listOf(counter.addAll(points.take(half))) + points.drop(half).mapNotNull(counter::add)
        assertEquals(finished(map).skiRunCount, counter.count().runs)
        assertTrue(seen.first().runs > 0)
    }

    @Test
    fun theNotificationSpeaksTheLanguageOfTheApp() {
        val state = ActiveRecordingState(runCount = 5, dropM = 2493.4, distanceM = 18_230.0, elapsedSec = 3_725)
        val zh = RecordingNotice.of(state, paused = false, AppSettings(locale = AppLocale.ZH_TW))
        assertEquals("滑雪 · 紀錄中", zh.title)
        assertEquals("5 趟 · 落差 2493 m · 18.23 km", zh.text)
        assertEquals("暫停", zh.toggle)
        val en = RecordingNotice.of(state, paused = true, AppSettings(locale = AppLocale.EN, unitSystem = UnitSystem.IMPERIAL))
        assertEquals("Ski · Paused", en.title)
        assertEquals("1:02:05 · 5 runs · 8180 ft drop · 11.33 mi", en.text)
        assertEquals("Resume", en.toggle)
        assertEquals("18.23 km", RecordingNotice.of(state.copy(activityType = "hike"), false, AppSettings(locale = AppLocale.ZH_TW)).text)
    }
}
