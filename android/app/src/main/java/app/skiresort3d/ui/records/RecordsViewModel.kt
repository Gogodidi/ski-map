package app.skiresort3d.ui.records

import android.app.Application
import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import android.net.Uri
import android.provider.OpenableColumns
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import app.skiresort3d.data.db.SkiResortDatabase
import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.db.TrackSegmentEntity
import app.skiresort3d.data.geo.DemElevationSampler
import app.skiresort3d.data.io.GpxSerializer
import app.skiresort3d.data.garmin.DeviceGarminStorage
import app.skiresort3d.data.garmin.GarminApiClient
import app.skiresort3d.data.garmin.GarminConnect
import app.skiresort3d.data.garmin.trackFileInZip
import app.skiresort3d.data.io.TrackFileImporter
import app.skiresort3d.data.model.ResortItem
import app.skiresort3d.data.repository.PackRepository
import app.skiresort3d.data.repository.TrackRepository
import app.skiresort3d.data.tracking.ComputedTrackStats
import app.skiresort3d.data.tracking.MotionLog
import app.skiresort3d.data.tracking.ReplayJsonBuilder
import app.skiresort3d.data.tracking.ReplaySummary
import app.skiresort3d.data.tracking.RideAnalysis
import app.skiresort3d.data.tracking.RideLeg
import app.skiresort3d.data.tracking.RunTurns
import app.skiresort3d.data.tracking.TurnDetector
import app.skiresort3d.service.ActiveRecordingState
import app.skiresort3d.service.RecordingController
import app.skiresort3d.service.RecordingStatus
import app.skiresort3d.service.TrackRecordingService
import app.skiresort3d.ui.viewer.ReplaySession
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID

data class TrackDetailState(
    val track: TrackEntity,
    val points: List<TrackPointEntity>,
    val segments: List<TrackSegmentEntity>,
    /** Runs and lifts of a ski day; null while it is worked out, and for hikes. */
    val analysis: RideAnalysis? = null,
    /** By run number; empty for recordings without sensor data. */
    val turns: Map<Int, RunTurns> = emptyMap(),
    /** The run that is open on top of the day. */
    val openRun: Int? = null,
)

sealed interface RecordsToastEvent {
    data class ImportSuccess(val title: String, val pointCount: Int) : RecordsToastEvent
    data class AlreadyImported(val title: String) : RecordsToastEvent
    data class FilledIn(val title: String) : RecordsToastEvent
    data object ImportFailed : RecordsToastEvent
}

class RecordsViewModel(application: Application) : AndroidViewModel(application) {
    private val appContext = application.applicationContext
    private val packRepo = PackRepository(appContext)
    private val trackRepo = TrackRepository(
        trackDao = SkiResortDatabase.getInstance(appContext).trackDao(),
        demSampler = DemElevationSampler(packRepo),
    )

    val tracks: StateFlow<List<TrackEntity>> = trackRepo.observeFinishedTracks()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val activeRecording: StateFlow<ActiveRecordingState> = RecordingController.state

    private val _unfinishedTrack = MutableStateFlow<TrackEntity?>(null)
    val unfinishedTrack: StateFlow<TrackEntity?> = _unfinishedTrack.asStateFlow()

    private val _selectedDetail = MutableStateFlow<TrackDetailState?>(null)
    val selectedDetail: StateFlow<TrackDetailState?> = _selectedDetail.asStateFlow()

    private val _toastEvent = MutableStateFlow<RecordsToastEvent?>(null)
    val toastEvent: StateFlow<RecordsToastEvent?> = _toastEvent.asStateFlow()

    private val garmin = GarminConnect(GarminApiClient(), TrackGarminImporter(trackRepo, packRepo) {
        activeRecording.value.takeIf { it.status != RecordingStatus.IDLE }?.startedAtMs
    }, DeviceGarminStorage(appContext))
    val garminState = garmin.state

    private var detailLoadJob: Job? = null

    init {
        checkUnfinishedTrack()
        viewModelScope.launch {
            // Once at the start too: a recording can end without this screen.
            activeRecording.map { it.status == RecordingStatus.IDLE }.distinctUntilChanged().filter { it }.collect { phoneRecordingEnded() }
        }
    }

    fun checkUnfinishedTrack() {
        viewModelScope.launch {
            if (activeRecording.value.status == RecordingStatus.IDLE) {
                _unfinishedTrack.value = trackRepo.findLatestUnfinishedTrack()
            }
        }
    }

    private suspend fun phoneRecordingEnded() {
        trackRepo.joinWatchDays()
        garmin.recordingEnded()
    }

    fun connectGarmin(key: String) {
        viewModelScope.launch { garmin.connect(key) }
    }

    fun syncGarmin() {
        viewModelScope.launch { garmin.sync() }
    }

    fun syncGarminIfDue() {
        viewModelScope.launch { garmin.syncIfDue() }
    }

    fun disconnectGarmin() = garmin.disconnect()

    fun consumeToast() {
        _toastEvent.value = null
    }

    fun startRecording(
        context: Context,
        activityType: String,
        intervalSec: Int,
        matchedResort: ResortItem?,
        resumeTrackId: String? = null,
    ) {
        _unfinishedTrack.value = null
        TrackRecordingService.sendAction(
            context = context,
            action = TrackRecordingService.ACTION_START,
            activityType = activityType,
            resortId = matchedResort?.id,
            locationLabel = matchedResort?.nameZh,
            intervalSec = intervalSec,
            resumeTrackId = resumeTrackId,
        )
    }

    fun pauseRecording(context: Context) {
        TrackRecordingService.sendAction(context, TrackRecordingService.ACTION_PAUSE)
    }

    fun resumeRecording(context: Context) {
        TrackRecordingService.sendAction(context, TrackRecordingService.ACTION_RESUME)
    }

    fun stopRecording(context: Context) {
        TrackRecordingService.sendAction(context, TrackRecordingService.ACTION_STOP)
    }

    fun finalizeUnfinishedTrack(trackId: String) {
        viewModelScope.launch {
            trackRepo.recomputeAndSaveStats(trackId, markFinished = true)
            _unfinishedTrack.value = null
            trackRepo.joinWatchDays()
        }
    }

    fun openTrackDetail(trackId: String) {
        detailLoadJob?.cancel()
        detailLoadJob = viewModelScope.launch {
            val track = trackRepo.getTrack(trackId) ?: return@launch
            _selectedDetail.value = TrackDetailState(track, trackRepo.getPoints(trackId), trackRepo.getSegments(trackId))
            // Recordings from older versions get their runs, names and corrected totals here too.
            if (track.activityType == "ski") showAnalysis(trackRepo.recompute(trackId))
        }
    }

    private suspend fun showAnalysis(computed: ComputedTrackStats?) {
        val id = computed?.updatedTrack?.id ?: return
        val points = trackRepo.getPoints(id)
        val detail = TrackDetailState(
            computed.updatedTrack, points, trackRepo.getSegments(id), computed.analysis, findTurns(id, points, computed.analysis),
        )
        if (_selectedDetail.value?.track?.id == id) _selectedDetail.value = detail
    }

    private suspend fun findTurns(trackId: String, points: List<TrackPointEntity>, analysis: RideAnalysis?): Map<Int, RunTurns> =
        withContext(Dispatchers.Default) {
            val file = MotionLog.file(appContext.filesDir, trackId)
            if (analysis == null || !file.exists()) return@withContext emptyMap()
            val motion = runCatching { MotionLog.trace(file.readBytes()) }.getOrNull() ?: return@withContext emptyMap()
            analysis.runs.mapNotNull { run ->
                TurnDetector.analyze(points.subList(run.startIndex, run.endIndex + 1), motion)?.let { run.runNumber to it }
            }.toMap()
        }

    fun openRun(runNumber: Int?) {
        _selectedDetail.value = _selectedDetail.value?.copy(openRun = runNumber)
    }

    fun closeTrackDetail() {
        detailLoadJob?.cancel()
        detailLoadJob = null
        _selectedDetail.value = null
    }

    fun renameTrack(trackId: String, newTitle: String) {
        viewModelScope.launch {
            trackRepo.renameTrack(trackId, newTitle)
            if (_selectedDetail.value?.track?.id == trackId) {
                openTrackDetail(trackId)
            }
        }
    }

    fun switchActivityType(trackId: String, newType: String) {
        viewModelScope.launch {
            showAnalysis(trackRepo.recompute(trackId, activityTypeOverride = newType))
            trackRepo.joinWatchDays()
        }
    }

    fun deleteTrack(trackId: String) {
        if (_selectedDetail.value?.track?.id == trackId) {
            detailLoadJob?.cancel()
            detailLoadJob = null
            _selectedDetail.value = null
        }
        viewModelScope.launch {
            trackRepo.deleteTrack(trackId)
            MotionLog.file(appContext.filesDir, trackId).delete()
            if (_selectedDetail.value?.track?.id == trackId) {
                _selectedDetail.value = null
            }
        }
    }

    fun exportTrackGpx(context: Context, trackId: String) {
        viewModelScope.launch {
            val track = trackRepo.getTrack(trackId) ?: return@launch
            val pts = trackRepo.getPoints(trackId)
            withContext(Dispatchers.Main) {
                GpxSerializer.exportAndShare(context, track, pts)
            }
        }
    }

    /** The sensor file and the GPS points, to compare the found turns with a film of the run. */
    fun exportMotion(context: Context, detail: TrackDetailState) {
        viewModelScope.launch {
            val files = withContext(Dispatchers.IO) {
                runCatching {
                    val dir = File(context.cacheDir, "exports").apply { mkdirs() }
                    val name = "ski-map-${detail.track.id.take(8)}"
                    val gpx = File(dir, "$name.gpx").apply { writeText(GpxSerializer.toGpx11Xml(detail.track, detail.points)) }
                    val motion = MotionLog.file(appContext.filesDir, detail.track.id).copyTo(File(dir, "$name.skm"), overwrite = true)
                    listOf(gpx, motion).map { FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", it) }
                }.getOrNull()
            } ?: return@launch
            val intent = Intent(Intent.ACTION_SEND_MULTIPLE).apply {
                type = "application/octet-stream"
                putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(files))
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, detail.track.title).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }

    /** The whole day, or only [run]. */
    fun buildReplaySession(detail: TrackDetailState, run: RideLeg? = null, runTitle: String? = null): ReplaySession? {
        val points = if (run == null) detail.points else detail.points.subList(run.startIndex, run.endIndex + 1)
        val segments = if (run == null) detail.segments else emptyList()
        val json = ReplayJsonBuilder.buildJson(
            detail.track, points, segments,
            summary = ReplaySummary.of(detail.track, detail.analysis, run),
            // One run is drawn with its turns; a whole day would have too many points for the map.
            path = run?.let { detail.turns[it.runNumber]?.path },
        ) ?: return null
        val useThreeJs = detail.track.activityType == "ski" &&
            !detail.track.resortId.isNullOrBlank() &&
            packRepo.isPackBundled(detail.track.resortId)
        return ReplaySession(
            trackId = if (run == null) detail.track.id else "${detail.track.id}#${run.runNumber}",
            title = runTitle ?: detail.track.title,
            activityType = detail.track.activityType,
            resortId = detail.track.resortId,
            useThreeJs = useThreeJs,
            replayJson = json,
            startTimeMs = points.first().timestampMs,
            endTimeMs = points.last().timestampMs,
        )
    }

    fun importFromUri(uri: Uri, openAfterImport: Boolean = true) {
        viewModelScope.launch {
            var existing: TrackEntity? = null
            var gotMore = false
            val result = withContext(Dispatchers.IO) {
                runCatching {
                    val picked = appContext.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                        ?: return@runCatching null
                    // Garmin Connect gives "the original file" in a ZIP archive.
                    val (fileName, bytes) = trackFileInZip(picked) ?: (queryDisplayName(uri) to picked)
                    val newId = UUID.randomUUID().toString()
                    val parsed = TrackFileImporter.parse(bytes, fileName, newId)
                    if (parsed.points.isEmpty()) return@runCatching null
                    existing = trackRepo.findSameTrack(parsed.points)
                    if (existing != null) return@runCatching null
                    // The same skiing from another app or a watch.
                    val sameTime = if (parsed.hasTimes) trackRepo.fillIn(parsed.points) else emptyMap()
                    if (sameTime.isNotEmpty()) {
                        gotMore = sameTime.values.any { it }
                        existing = trackRepo.getTrack((sameTime.entries.firstOrNull { it.value } ?: sameTime.entries.first()).key)
                        return@runCatching null
                    }

                    val fallbackTitle = fileName?.substringBeforeLast('.')?.takeIf { it.isNotBlank() } ?: "Imported Track"
                    val resorts = runCatching { packRepo.loadCatalog().resorts }.getOrDefault(emptyList())
                    val first = parsed.points.first()
                    val matched = DemElevationSampler.findContainingResort(first.lat, first.lon, resorts)
                    val resolvedType = parsed.activityTypeHint ?: if (matched != null) "ski" else "hike"

                    val entity = TrackEntity(
                        id = newId,
                        title = parsed.title ?: fallbackTitle,
                        activityType = resolvedType,
                        source = "imported",
                        resortId = matched?.id,
                        locationLabel = matched?.nameZh,
                        startedAtMs = parsed.points.first().timestampMs,
                        endedAtMs = parsed.points.last().timestampMs,
                        isFinished = true,
                    )
                    trackRepo.insertImportedTrack(entity, parsed.points, resorts)
                }.getOrNull()
            }

            val same = existing
            if (same != null) {
                _toastEvent.value = if (gotMore) RecordsToastEvent.FilledIn(same.title) else RecordsToastEvent.AlreadyImported(same.title)
                if (openAfterImport) {
                    openTrackDetail(same.id)
                }
            } else if (result != null) {
                _toastEvent.value = RecordsToastEvent.ImportSuccess(result.title, result.pointCount)
                if (openAfterImport) {
                    openTrackDetail(result.id)
                }
            } else {
                _toastEvent.value = RecordsToastEvent.ImportFailed
            }
        }
    }

    private fun queryDisplayName(uri: Uri): String? = runCatching {
        appContext.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0) else null
        } ?: uri.lastPathSegment
    }.getOrNull()
}
