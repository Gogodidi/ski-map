package app.skiresort3d

import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.geo.ResortDemGrid
import app.skiresort3d.data.io.TrackFileImporter
import app.skiresort3d.data.tracking.ReplayJsonBuilder
import app.skiresort3d.data.tracking.ReplaySummary
import app.skiresort3d.data.tracking.ResortTrailIndex
import app.skiresort3d.data.tracking.RideAnalysis
import app.skiresort3d.data.tracking.RideLeg
import app.skiresort3d.data.tracking.TrackStatsCalculator
import app.skiresort3d.ui.records.RideRow
import app.skiresort3d.ui.records.rideRows
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** A made-up day in Paradiski (real piste and lift lines, GPS noise) must come back as the runs that were skied. */
class RideAnalyzerTest {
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
    private val track = TrackEntity(id = "day", title = "Day", activityType = "ski", source = "recorded", startedAtMs = points[0].timestampMs)
    private val web = File("../../web/public")
    private val trails = ResortTrailIndex.parse(File(web, "pistes/paradiski.json").readText())
    private val dem = ResortDemGrid(
        "paradiski", 45.526, 6.7505,
        ResortDemGrid.parseUint16LittleEndian(File(web, "packs/paradiski/near.bin").readBytes(), 1025, 1025, 9472.0)!!,
    )

    private fun analysis(pts: List<TrackPointEntity> = points, useDem: Boolean = true, useTrails: Boolean = true): RideAnalysis =
        TrackStatsCalculator.compute(track, pts, dem.takeIf { useDem }, trails.takeIf { useTrails }).analysis!!

    private fun expected(kind: String) = day.getJSONArray("truth").let { a -> (0 until a.length()).map { a.getJSONArray(it) }.filter { it.getString(0) == kind } }

    @Test
    fun everyRunAndLiftIsFoundWithItsName() {
        val a = analysis()
        assertEquals(expected("lift").map { it.getString(1) }, a.lifts.map { it.liftName })
        assertEquals(expected("run").size, a.runs.size)
        assertEquals((1..a.runs.size).toList(), a.runs.map { it.runNumber })
        a.runs.zip(expected("run")).forEach { (run, truth) ->
            val start = (run.startTimeMs - points[0].timestampMs) / 1000.0
            val end = (run.endTimeMs - points[0].timestampMs) / 1000.0
            assertEquals("start of run ${run.runNumber}", truth.getDouble(2), start, 40.0)
            assertEquals("end of run ${run.runNumber}", truth.getDouble(3), end, 40.0)
            assertEquals("drop of run ${run.runNumber}", truth.getDouble(4), run.dropM, truth.getDouble(4) * 0.12)
            assertTrue("pistes of run ${run.runNumber}", run.pistes.isNotEmpty())
            val skied = truth.getJSONArray(1).let { a -> (0 until a.length()).map(a::getString) }
            assertTrue("wrong piste in run ${run.runNumber}: ${run.pisteNames}", skied.containsAll(run.pisteNames))
            // Most of run 3 is on a piste that has no name on the map.
            if (run.runNumber != 3) assertTrue("names of run ${run.runNumber}", run.pisteNames.isNotEmpty())
        }
    }

    @Test
    fun aStopOnTheWayDownDoesNotSplitTheRun() {
        val run = analysis().runs[1]
        assertTrue(run.durationSec - run.movingSec in 90..180)
    }

    @Test
    fun theVanoiseExpressIsALiftAndNotARunAcrossTheValley() {
        val lift = analysis().lifts.single { it.liftName == "Vanoise Express 1" }
        assertTrue(lift.dropM < 60)
        assertEquals(RideLeg.Kind.LIFT, lift.kind)
    }

    @Test
    fun worksWithoutMapData() {
        val a = analysis(useDem = false, useTrails = false)
        assertEquals(expected("run").size, a.runs.size)
        assertTrue(a.runs.all { it.pistes.isEmpty() })
    }

    @Test
    fun oneBadSpeedReadingIsNotTheTopSpeed() {
        val i = analysis().runs[0].let { (it.startIndex + it.endIndex) / 2 }
        val spiked = points.toMutableList().also { it[i] = it[i].copy(speedMps = 48.0) }
        assertEquals(analysis().runs[0].maxSpeedKmh, analysis(spiked).runs[0].maxSpeedKmh, 3.0)
    }

    @Test
    fun aGpsJumpOfThreeReadingsIsNotTheTopSpeed() {
        val i = analysis().runs[0].let { (it.startIndex + it.endIndex) / 2 }
        for (speed in listOf(45.0, 90.0)) {
            val jumped = points.toMutableList().also { for (k in i..i + 2) it[k] = it[k].copy(speedMps = speed) }
            assertEquals(analysis().runs[0].maxSpeedKmh, analysis(jumped).runs[0].maxSpeedKmh, 3.0)
        }
    }

    @Test
    fun trackTotalsMatchTheRuns() {
        val result = TrackStatsCalculator.compute(track, points, dem, trails)
        val runs = result.analysis!!.runs
        assertNotNull(result.analysis)
        assertEquals(runs.size, result.updatedTrack.skiRunCount)
        assertEquals(runs.sumOf { it.dropM }, result.updatedTrack.skiVerticalDropM, 0.01)
        assertEquals(runs.maxOf { it.maxSpeedKmh }, result.updatedTrack.maxSpeedKmh, 0.01)
    }

    @Test
    fun theDayIsListedWithItsBreaksAndOneRunCanBeReplayedAlone() {
        val a = analysis()
        val rows = rideRows(a)
        assertEquals(a.legs, rows.filterIsInstance<RideRow.Leg>().map { it.leg })
        assertEquals(listOf(56L, 11L), rows.filterIsInstance<RideRow.Rest>().map { it.minutes })

        val run = a.runs[2]
        val json = JSONObject(ReplayJsonBuilder.buildJson(track, points.subList(run.startIndex, run.endIndex + 1), emptyList())!!)
        val replayed = json.getJSONArray("points")
        assertEquals(run.startTimeMs, replayed.getJSONArray(0).getLong(0))
        assertEquals(run.endTimeMs, replayed.getJSONArray(replayed.length() - 1).getLong(0))
    }

    /** GPS was lost for 93 s after run 2 and came back 2.5 km away; runs 1 and 2 follow the same line. */
    @Test
    fun aJumpAfterLostGpsIsNotPartOfTheRun() {
        val bytes = javaClass.classLoader!!.getResource("les-arcs-gap-day.gpx")!!.readBytes()
        val pts = TrackFileImporter.parse(bytes, "les-arcs-gap-day.gpx", "gap").points
        val result = TrackStatsCalculator.compute(track, pts, dem, trails)
        val (first, second) = result.analysis!!.runs
        assertEquals(first.dropM, second.dropM, 5.0)
        assertEquals(first.distanceM, second.distanceM, 50.0)
        assertEquals(first.maxSpeedKmh, second.maxSpeedKmh, 3.0)
    }

    @Test
    fun aRunEndsWhereGpsIsLostAndComesBackFarAway() {
        val run = analysis().runs[0]
        val middle = run.startIndex + (run.endIndex - run.startIndex) / 3
        // 61 seconds in the middle of run 1 are missing.
        val lost = points.filterIndexed { i, p ->
            i <= middle || p.timestampMs - points[middle].timestampMs > 60_000 || i > run.endIndex
        }
        val parts = analysis(lost).runs.filter { it.startTimeMs < run.endTimeMs }
        assertEquals(2, parts.size)
        assertEquals(points[middle].timestampMs, parts[0].endTimeMs)
        assertTrue(parts.sumOf { it.dropM } < run.dropM - 30)
        assertTrue(parts.sumOf { it.distanceM } < run.distanceM - 200)
    }

    @Test
    fun theReplayGetsTheNumbersOfTheRecordPage() {
        val result = TrackStatsCalculator.compute(track, points, dem, trails)
        fun summary(run: RideLeg?) = JSONObject(
            ReplayJsonBuilder.buildJson(
                track, points, emptyList(), summary = ReplaySummary.of(result.updatedTrack, result.analysis, run),
            )!!,
        ).getJSONObject("summary")
        val day = summary(null)
        assertEquals(result.updatedTrack.skiVerticalDropM, day.getDouble("dropM"), 0.01)
        assertEquals(result.updatedTrack.maxSpeedKmh, day.getDouble("maxSpeedKmh"), 0.01)
        assertEquals(result.updatedTrack.totalDistanceM, day.getDouble("distanceM"), 0.01)
        assertEquals(result.analysis!!.runs.size, day.getJSONArray("runs").length())
        val run = result.analysis!!.runs[1]
        assertEquals(run.dropM, summary(run).getDouble("dropM"), 0.01)
        assertEquals(run.startTimeMs, summary(run).getJSONArray("runs").getJSONObject(0).getLong("startMs"))
    }
}
