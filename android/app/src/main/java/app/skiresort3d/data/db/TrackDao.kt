package app.skiresort3d.data.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Update
import app.skiresort3d.data.tracking.WatchFill
import kotlinx.coroutines.flow.Flow

@Dao
interface TrackDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertTrack(track: TrackEntity)

    @Update
    suspend fun updateTrack(track: TrackEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertPoint(point: TrackPointEntity): Long

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertPoints(points: List<TrackPointEntity>)

    @Update
    suspend fun updatePoints(points: List<TrackPointEntity>)

    @Query("DELETE FROM track_segments WHERE trackId = :trackId")
    suspend fun deleteSegmentsForTrack(trackId: String)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertSegments(segments: List<TrackSegmentEntity>)

    @Transaction
    suspend fun replaceSegments(trackId: String, segments: List<TrackSegmentEntity>) {
        deleteSegmentsForTrack(trackId)
        if (segments.isNotEmpty()) {
            insertSegments(segments)
        }
    }

    @Transaction
    suspend fun insertTrackWithPoints(track: TrackEntity, points: List<TrackPointEntity>) {
        insertTrack(track)
        if (points.isNotEmpty()) {
            insertPoints(points)
        }
    }

    @Transaction
    suspend fun saveRecomputedStatsIfPresent(
        trackId: String,
        updatedTrack: TrackEntity,
        updatedPoints: List<TrackPointEntity>,
        segments: List<TrackSegmentEntity>,
    ): Boolean {
        if (getTrack(trackId) == null) return false
        if (updatedPoints.isNotEmpty()) {
            updatePoints(updatedPoints)
        }
        updateTrack(updatedTrack)
        replaceSegments(trackId, segments)
        return true
    }

    @Query("SELECT * FROM tracks WHERE isFinished = 1 ORDER BY startedAtMs DESC")
    fun observeFinishedTracks(): Flow<List<TrackEntity>>

    @Query("SELECT * FROM tracks WHERE isFinished = 1 AND activityType = 'ski' AND startedAtMs <= :toMs AND endedAtMs >= :fromMs ORDER BY startedAtMs ASC")
    suspend fun findSkiTracksBetween(fromMs: Long, toMs: Long): List<TrackEntity>

    @Query("SELECT * FROM tracks WHERE isFinished = 1 AND activityType = 'ski' AND id LIKE :prefix || '%'")
    suspend fun findSkiTracksWithPrefix(prefix: String): List<TrackEntity>

    /**
     * Fills the finished ski recordings of the same time with what only [points] have, all of it or nothing.
     * With [storedAs], these points are a record of their own, which then goes away.
     * @return the recordings of that time, each with whether it got more points; empty when there are none
     */
    @Transaction
    suspend fun fillIn(points: List<TrackPointEntity>, storedAs: String? = null): Map<String, Boolean> {
        if (points.isEmpty()) return emptyMap()
        val phones = findSkiTracksBetween(points.first().timestampMs, points.last().timestampMs)
            .filter { it.id != storedAs }
            .map { it to getPoints(it.id) }
            .filter { WatchFill.isSameOuting(it.second, points) }
        if (phones.isEmpty()) return emptyMap()
        val missing = WatchFill.missing(phones.map { it.second }, points)
        phones.zip(missing).forEach { (phone, extra) ->
            if (extra.isEmpty()) return@forEach
            val (track, own) = phone
            insertPoints(extra.map { it.copy(id = 0L, trackId = track.id) })
            updatePoints(WatchFill.joined(own, extra))
            updateTrack(
                track.copy(
                    startedAtMs = minOf(track.startedAtMs, extra.first().timestampMs),
                    endedAtMs = maxOf(track.endedAtMs ?: 0L, extra.last().timestampMs),
                ),
            )
        }
        storedAs?.let { deleteTrack(it) }
        return phones.zip(missing).associate { (phone, extra) -> phone.first.id to extra.isNotEmpty() }
    }

    @Query("SELECT * FROM tracks ORDER BY startedAtMs DESC")
    fun observeAllTracks(): Flow<List<TrackEntity>>

    @Query("SELECT * FROM tracks WHERE id = :trackId")
    fun observeTrack(trackId: String): Flow<TrackEntity?>

    @Query("SELECT * FROM tracks WHERE id = :trackId")
    suspend fun getTrack(trackId: String): TrackEntity?

    @Query("SELECT * FROM tracks WHERE isFinished = 1 AND pointCount = :pointCount")
    suspend fun findFinishedTracksWithPointCount(pointCount: Int): List<TrackEntity>

    @Query("SELECT * FROM tracks WHERE isFinished = 0 ORDER BY startedAtMs DESC LIMIT 1")
    suspend fun findLatestUnfinishedTrack(): TrackEntity?

    @Query("SELECT * FROM track_points WHERE trackId = :trackId ORDER BY timestampMs ASC, id ASC")
    suspend fun getPoints(trackId: String): List<TrackPointEntity>

    @Query("SELECT * FROM track_segments WHERE trackId = :trackId ORDER BY segmentIndex ASC")
    suspend fun getSegments(trackId: String): List<TrackSegmentEntity>

    @Query("UPDATE tracks SET title = :title WHERE id = :trackId")
    suspend fun renameTrack(trackId: String, title: String)

    @Query("DELETE FROM tracks WHERE id = :trackId")
    suspend fun deleteTrack(trackId: String)
}
