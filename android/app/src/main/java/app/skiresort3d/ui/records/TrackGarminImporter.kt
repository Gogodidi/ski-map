package app.skiresort3d.ui.records

import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.garmin.GarminActivity
import app.skiresort3d.data.garmin.GarminImportOutcome
import app.skiresort3d.data.garmin.GarminImporter
import app.skiresort3d.data.garmin.trackFileInZip
import app.skiresort3d.data.geo.DemElevationSampler
import app.skiresort3d.data.io.TrackFileImporter
import app.skiresort3d.data.repository.PackRepository
import app.skiresort3d.data.repository.TrackRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Puts a day from the watch among the records of this phone.
 * [recordingSince]: start of the recording that is running now, or null.
 */
class TrackGarminImporter(
    private val tracks: TrackRepository,
    private val packs: PackRepository,
    private val recordingSince: () -> Long?,
) : GarminImporter {
    override fun mustWait(span: LongRange): Boolean = recordingSince()?.let { it <= span.last } == true

    override suspend fun add(zip: ByteArray, activity: GarminActivity): GarminImportOutcome = withContext(Dispatchers.IO) {
        val (name, bytes) = trackFileInZip(zip) ?: return@withContext GarminImportOutcome.NOTHING_TO_SHOW
        val id = TrackRepository.WATCH_ID + activity.activityId
        val points = TrackFileImporter.parse(bytes, name, id).points.sortedBy { it.timestampMs }
        if (points.isEmpty()) return@withContext GarminImportOutcome.NOTHING_TO_SHOW
        if (mustWait(points.first().timestampMs..points.last().timestampMs)) return@withContext GarminImportOutcome.WAITING
        val filled = tracks.fillIn(points)
        if (filled.isNotEmpty()) {
            return@withContext if (filled.values.any { it }) GarminImportOutcome.FILLED_IN else GarminImportOutcome.ALREADY_RECORDED
        }

        val resorts = runCatching { packs.loadCatalog().resorts }.getOrDefault(emptyList())
        // The middle: the first point may be down in the valley.
        val middle = points[points.size / 2]
        val resort = DemElevationSampler.findContainingResort(middle.lat, middle.lon, resorts)
        val track = TrackEntity(
            id = id,
            title = activity.activityName?.takeIf { it.isNotBlank() } ?: "Garmin",
            activityType = "ski",
            source = "imported",
            resortId = resort?.id,
            locationLabel = resort?.nameZh,
            startedAtMs = points.first().timestampMs,
            endedAtMs = points.last().timestampMs,
            isFinished = true,
        )
        tracks.insertImportedTrack(track, points, resorts)
        GarminImportOutcome.ADDED
    }
}
