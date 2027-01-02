package app.skiresort3d.ui.records

import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.garmin.GarminActivity
import app.skiresort3d.data.garmin.GarminImportOutcome
import app.skiresort3d.data.garmin.GarminImporter
import app.skiresort3d.data.garmin.isSameOuting
import app.skiresort3d.data.garmin.trackFileInZip
import app.skiresort3d.data.geo.DemElevationSampler
import app.skiresort3d.data.io.TrackFileImporter
import app.skiresort3d.data.repository.PackRepository
import app.skiresort3d.data.repository.TrackRepository
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.UUID

/** Puts a day from the watch among the records of this phone. */
class TrackGarminImporter(private val tracks: TrackRepository, private val packs: PackRepository) : GarminImporter {
    override suspend fun isRecorded(span: LongRange): Boolean = tracks.findTracksBetween(span).any {
        isSameOuting(span, it.startedAtMs..maxOf(it.startedAtMs, it.endedAtMs ?: System.currentTimeMillis()))
    }

    override suspend fun add(zip: ByteArray, activity: GarminActivity): GarminImportOutcome = withContext(Dispatchers.IO) {
        val (name, bytes) = trackFileInZip(zip) ?: return@withContext GarminImportOutcome.NOTHING_TO_SHOW
        val id = UUID.randomUUID().toString()
        val points = TrackFileImporter.parse(bytes, name, id).points
        if (points.isEmpty()) return@withContext GarminImportOutcome.NOTHING_TO_SHOW
        val span = points.first().timestampMs..points.last().timestampMs
        if (isRecorded(span)) return@withContext GarminImportOutcome.ALREADY_RECORDED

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
            startedAtMs = span.first,
            endedAtMs = span.last,
            isFinished = true,
        )
        tracks.insertImportedTrack(track, points, resorts)
        GarminImportOutcome.ADDED
    }
}
