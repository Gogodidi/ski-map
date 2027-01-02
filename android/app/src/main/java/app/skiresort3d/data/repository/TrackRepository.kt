package app.skiresort3d.data.repository

import app.skiresort3d.data.db.TrackDao
import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.db.TrackSegmentEntity
import app.skiresort3d.data.geo.DemElevationSampler
import app.skiresort3d.data.io.TrackFileImporter
import app.skiresort3d.data.model.ResortItem
import app.skiresort3d.data.tracking.ComputedTrackStats
import app.skiresort3d.data.tracking.ResortMap
import app.skiresort3d.data.tracking.TrackStatsCalculator
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withContext

class TrackRepository(
    private val trackDao: TrackDao,
    private val demSampler: DemElevationSampler,
) {
    fun observeFinishedTracks(): Flow<List<TrackEntity>> = trackDao.observeFinishedTracks()

    fun observeAllTracks(): Flow<List<TrackEntity>> = trackDao.observeAllTracks()

    fun observeTrack(trackId: String): Flow<TrackEntity?> = trackDao.observeTrack(trackId)

    suspend fun getTrack(trackId: String): TrackEntity? = withContext(Dispatchers.IO) {
        trackDao.getTrack(trackId)
    }

    suspend fun getPoints(trackId: String): List<TrackPointEntity> = withContext(Dispatchers.IO) {
        trackDao.getPoints(trackId)
    }

    suspend fun getSegments(trackId: String): List<TrackSegmentEntity> = withContext(Dispatchers.IO) {
        trackDao.getSegments(trackId)
    }

    suspend fun findLatestUnfinishedTrack(): TrackEntity? = withContext(Dispatchers.IO) {
        trackDao.findLatestUnfinishedTrack()
    }

    suspend fun insertTrack(track: TrackEntity) = withContext(Dispatchers.IO) {
        trackDao.insertTrack(track)
    }

    suspend fun insertPoint(point: TrackPointEntity) = withContext(Dispatchers.IO) {
        trackDao.insertPoint(point)
    }

    /** The record that already holds this route, so importing a file again does not count the day twice. */
    suspend fun findSameTrack(points: List<TrackPointEntity>): TrackEntity? = withContext(Dispatchers.IO) {
        trackDao.findFinishedTracksWithPointCount(points.size)
            .firstOrNull { TrackFileImporter.isSameRoute(trackDao.getPoints(it.id), points) }
    }

    /**
     * Puts what only [points] have into the recordings of the same time.
     * @return those recordings, each with whether it got more; empty when nothing was recorded then
     */
    suspend fun fillIn(points: List<TrackPointEntity>, storedAs: String? = null): Map<String, Boolean> = withContext(Dispatchers.IO) {
        trackDao.fillIn(points, storedAs).also { filled -> filled.filterValues { it }.keys.forEach { recompute(it) } }
    }

    /** A day from the watch that came in before the phone's own recording of it joins that recording. */
    suspend fun joinWatchDays() = withContext(Dispatchers.IO) {
        trackDao.findSkiTracksWithPrefix(WATCH_ID).forEach { day ->
            // Points are many, so only those of a day that has something else too.
            val others = trackDao.findSkiTracksBetween(day.startedAtMs, day.endedAtMs ?: day.startedAtMs).any { it.id != day.id }
            if (others) fillIn(trackDao.getPoints(day.id), storedAs = day.id)
        }
    }

    suspend fun insertImportedTrack(
        track: TrackEntity,
        points: List<TrackPointEntity>,
        resorts: List<ResortItem>,
    ): TrackEntity = withContext(Dispatchers.IO) {
        val first = points.firstOrNull()
        val matchedResort = if (first != null && track.resortId == null) {
            DemElevationSampler.findContainingResort(first.lat, first.lon, resorts)
        } else {
            track.resortId?.let { id -> resorts.firstOrNull { it.id == id } }
        }
        val resolvedActivity = if (track.activityType == "ski" || track.activityType == "hike") {
            track.activityType
        } else if (matchedResort != null) {
            "ski"
        } else {
            "hike"
        }

        val initial = track.copy(
            activityType = resolvedActivity,
            resortId = matchedResort?.id ?: track.resortId,
            locationLabel = track.locationLabel ?: matchedResort?.nameZh,
            isFinished = true,
            pointCount = points.size,
        )
        trackDao.insertTrackWithPoints(initial, points.map { it.copy(trackId = initial.id) })
        recomputeAndSaveStats(initial.id, activityTypeOverride = resolvedActivity) ?: initial
    }

    suspend fun recomputeAndSaveStats(
        trackId: String,
        activityTypeOverride: String? = null,
        markFinished: Boolean = true,
    ): TrackEntity? = recompute(trackId, activityTypeOverride, markFinished)?.updatedTrack

    /** Recomputes, saves and returns everything the detail screen shows, including the separate runs. */
    suspend fun recompute(
        trackId: String,
        activityTypeOverride: String? = null,
        markFinished: Boolean = true,
    ): ComputedTrackStats? = withContext(Dispatchers.IO) {
        val track = trackDao.getTrack(trackId) ?: return@withContext null
        val points = trackDao.getPoints(trackId)
        val middle = points.getOrNull(points.size / 2)
        val effectiveTrack = track.copy(
            activityType = activityTypeOverride ?: track.activityType,
            resortId = track.resortId ?: middle?.let { demSampler.findResortId(it.lat, it.lon) },
            isFinished = if (markFinished) true else track.isFinished,
        )
        val demGrid = effectiveTrack.resortId?.let { demSampler.loadGrid(it) }
        val trails = effectiveTrack.resortId
            ?.takeIf { effectiveTrack.activityType == "ski" }
            ?.let { demSampler.loadTrails(it) }
        val computed = TrackStatsCalculator.compute(effectiveTrack, points, demGrid, trails)

        // Persist filtered elevations back to points for fast charting & GPX export
        val updatedPoints = points.mapIndexedNotNull { idx, pt ->
            val ele = computed.filteredElevations.getOrNull(idx)
            if (ele != null && ele != pt.filteredEleM) pt.copy(filteredEleM = ele) else null
        }
        val saved = trackDao.saveRecomputedStatsIfPresent(
            trackId = trackId,
            updatedTrack = computed.updatedTrack,
            updatedPoints = updatedPoints,
            segments = computed.segments,
        )
        if (saved) computed else null
    }

    /** Terrain and lines around a recording that still runs; null when it is not in a known resort. */
    fun resortMap(resortId: String?, points: List<TrackPointEntity>): ResortMap? {
        val middle = points.getOrNull(points.size / 2)
        val id = resortId ?: middle?.let { demSampler.findResortId(it.lat, it.lon) } ?: return null
        return ResortMap(demSampler.loadGrid(id), demSampler.loadTrails(id))
    }

    suspend fun renameTrack(trackId: String, title: String) = withContext(Dispatchers.IO) {
        val clean = title.trim()
        if (clean.isNotEmpty()) {
            trackDao.renameTrack(trackId, clean)
        }
    }

    suspend fun deleteTrack(trackId: String) = withContext(Dispatchers.IO) {
        trackDao.deleteTrack(trackId)
    }

    companion object {
        /** Before Garmin's number of an activity, in the id of its record. */
        const val WATCH_ID = "garmin-"
    }
}
