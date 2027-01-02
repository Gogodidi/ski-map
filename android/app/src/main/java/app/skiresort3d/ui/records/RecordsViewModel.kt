package app.skiresort3d.ui.records

import android.app.Application
import android.content.Context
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
import app.skiresort3d.data.io.TrackFileImporter
import app.skiresort3d.data.model.ResortItem
import app.skiresort3d.data.repository.PackRepository
import app.skiresort3d.data.repository.TrackRepository
import app.skiresort3d.data.tracking.ComputedTrackStats
import app.skiresort3d.data.tracking.ReplayJsonBuilder
import app.skiresort3d.data.tracking.ReplaySummary
import app.skiresort3d.data.tracking.RideAnalysis
import app.skiresort3d.data.tracking.RideLeg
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
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID

data class TrackDetailState(
    val track: TrackEntity,
    val points: List<TrackPointEntity>,
    val segments: List<TrackSegmentEntity>,
    /** Runs and lifts of a ski day; null while it is worked out, and for hikes. */
    val analysis: RideAnalysis? = null,
    /** The run that is open on top of the day. */
    val openRun: Int? = null,
)

sealed interface RecordsToastEvent {
    data class ImportSuccess(val title: String, val pointCount: Int) : RecordsToastEvent
    data class AlreadyImported(val title: String) : RecordsToastEvent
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

    private var detailLoadJob: Job? = null

    init {
        checkUnfinishedTrack()
    }

    fun checkUnfinishedTrack() {
        viewModelScope.launch {
            if (activeRecording.value.status == RecordingStatus.IDLE) {
                _unfinishedTrack.value = trackRepo.findLatestUnfinishedTrack()
            }
        }
    }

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
        val detail = TrackDetailState(computed.updatedTrack, trackRepo.getPoints(id), trackRepo.getSegments(id), computed.analysis)
        if (_selectedDetail.value?.track?.id == id) _selectedDetail.value = detail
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

    /** The whole day, or only [run]. */
    fun buildReplaySession(detail: TrackDetailState, run: RideLeg? = null, runTitle: String? = null): ReplaySession? {
        val points = if (run == null) detail.points else detail.points.subList(run.startIndex, run.endIndex + 1)
        val segments = if (run == null) detail.segments else emptyList()
        val json = ReplayJsonBuilder.buildJson(
            detail.track, points, segments,
            summary = ReplaySummary.of(detail.track, detail.analysis, run),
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
            val result = withContext(Dispatchers.IO) {
                runCatching {
                    val fileName = queryDisplayName(uri)
                    val bytes = appContext.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                        ?: return@runCatching null
                    val newId = UUID.randomUUID().toString()
                    val parsed = TrackFileImporter.parse(bytes, fileName, newId)
                    if (parsed.points.isEmpty()) return@runCatching null
                    existing = trackRepo.findSameTrack(parsed.points)
                    if (existing != null) return@runCatching null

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
                _toastEvent.value = RecordsToastEvent.AlreadyImported(same.title)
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
