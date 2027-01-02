package app.skiresort3d.ui.trips

import android.app.Application
import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import app.skiresort3d.BuildConfig
import app.skiresort3d.data.team.TeamApiClient
import app.skiresort3d.data.team.TeamApiException
import app.skiresort3d.data.team.TeamBackendFactory
import app.skiresort3d.data.team.TeamMembership
import app.skiresort3d.data.team.TeamProblem
import app.skiresort3d.data.db.SkiResortDatabase
import app.skiresort3d.data.trips.AddedDay
import app.skiresort3d.data.trips.AddedDays
import app.skiresort3d.data.trips.DeviceTripStorage
import app.skiresort3d.data.trips.SavedTrip
import app.skiresort3d.data.trips.ScoreSharing
import app.skiresort3d.data.trips.TripApiClient
import app.skiresort3d.data.trips.TripDay
import app.skiresort3d.data.trips.TripDayChangedException
import app.skiresort3d.data.trips.TripInvite
import app.skiresort3d.data.trips.TripPlace
import app.skiresort3d.data.trips.TripRoute
import app.skiresort3d.data.trips.TripSnapshot
import app.skiresort3d.data.trips.TripStore
import app.skiresort3d.data.trips.savedRoutes
import app.skiresort3d.data.trips.skiedJson
import app.skiresort3d.data.repository.DayRouteRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate

sealed interface TripMessage {
    data class Problem(val problem: TeamProblem) : TripMessage
    data object DayChanged : TripMessage
    data object Removed : TripMessage
}

data class TripInvitation(val code: String, val invite: TripInvite)

/** A day being edited. It outlives the dialog, which closes while the person chooses on the map where to stay. */
data class DayDraft(
    val tripId: String,
    val date: LocalDate,
    /** What was there when the person began: the service turns the change away if it is newer by then. */
    val before: TripDay,
    val note: String = before.note,
    val route: TripRoute? = before.route,
    /** Where I stay only that night. null is the usual place. */
    val night: TripPlace? = null,
)

/** Beside the stays, which have a resort as their key. */
private const val MAP_STAYS_READ = "map_stays_read"

class TripsViewModel(application: Application) : AndroidViewModel(application) {
    private val team = TeamBackendFactory.create(application)
    private val photoApi = TeamApiClient(BuildConfig.TEAM_API_URL)
    private val store = TripStore(TripApiClient(BuildConfig.TEAM_API_URL), DeviceTripStorage(application)) { team.profile.value }

    /** A build without the service has no trips to offer. */
    val available = BuildConfig.TEAM_API_URL.isNotEmpty()
    val trips: StateFlow<List<SavedTrip>> = store.trips
    val scoreSharing: StateFlow<ScoreSharing> = store.sharing

    private val _openId = MutableStateFlow<String?>(null)
    val openId: StateFlow<String?> = _openId.asStateFlow()
    private val _busy = MutableStateFlow(false)
    val busy: StateFlow<Boolean> = _busy.asStateFlow()
    private val _offline = MutableStateFlow(false)
    val offline: StateFlow<Boolean> = _offline.asStateFlow()
    private val _message = MutableStateFlow<TripMessage?>(null)
    val message: StateFlow<TripMessage?> = _message.asStateFlow()
    private val _invitation = MutableStateFlow<TripInvitation?>(null)
    val invitation: StateFlow<TripInvitation?> = _invitation.asStateFlow()

    /** By photo version, which changes with the picture. */
    private val _photos = MutableStateFlow<Map<String, ByteArray>>(emptyMap())
    val photos: StateFlow<Map<String, ByteArray>> = _photos.asStateFlow()

    fun open(id: String?) {
        _openId.value = id
        if (id != null) refresh()
    }

    fun messageShown() {
        _message.value = null
    }

    fun dismissInvitation() {
        _invitation.value = null
    }

    fun refresh() {
        if (trips.value.isEmpty()) return
        viewModelScope.launch {
            try {
                if (store.refresh().isNotEmpty()) gone()
                _offline.value = false
                sendScoresNow()
                loadPhotos()
            } catch (e: TeamApiException) {
                _offline.value = true
            }
        }
    }

    /** @param onTeam the code is for a plain team, which the Team tab joins. */
    fun lookUp(code: String, onTrip: () -> Unit, onTeam: (String) -> Unit) {
        val mine = trips.value.firstOrNull { it.code == code }
        if (mine != null) {
            onTrip()
            return open(mine.id)
        }
        run {
            val invite = store.invite(code)
            if (invite.trip == null) return@run onTeam(code)
            onTrip()
            _invitation.value = TripInvitation(code, invite)
        }
    }

    fun create(name: String, trip: TripSnapshot.Trip, onDone: () -> Unit) = run {
        entered(store.create(name, trip))
        onDone()
    }

    fun join(code: String) = run { entered(store.join(code)) }

    private suspend fun entered(id: String) {
        _openId.value = id
        // The page before this one said what the others get to see.
        store.scoresExplained()
        sendScores()
        loadPhotos()
    }

    fun change(id: String, name: String, trip: TripSnapshot.Trip) = run { store.change(id, name, trip) }

    /** Compose state and not a flow: a text field loses letters when its text comes back late. */
    var dayDraft by mutableStateOf<DayDraft?>(null)
        private set

    fun editDay(draft: DayDraft?) {
        dayDraft = draft
    }

    fun saveDay(draft: DayDraft) = run {
        val date = draft.date.toString()
        store.saveDay(draft.tripId, date, draft.before, draft.before.copy(note = draft.note.trim(), route = draft.route), draft.night)
        dayDraft = null
    }

    fun saveLodging(id: String, place: TripPlace?, date: String?) = run { store.saveLodging(id, place, date) }

    fun removeMember(id: String, memberId: String) = run { store.removeMember(id, memberId) }

    fun leave(id: String, delete: Boolean) = run {
        // First stop sharing with them, so that the team tab does not keep a team that is gone.
        if (team.currentTeam.value?.id == id) team.exitTrip()
        if (delete) store.delete(id) else store.leave(id)
        gone(told = true)
    }

    /** @param onReady positions can be shared now; nothing has been shared yet. */
    fun shareLocationWith(trip: SavedTrip, onReady: () -> Unit) = run {
        val result = team.enterTrip(TeamMembership(trip.id, trip.memberId, trip.token), trip.code, trip.name)
        // The team screen shows what went wrong by itself.
        if (result is app.skiresort3d.data.team.TeamOpResult.Success) onReady()
    }

    private fun gone(told: Boolean = false) {
        if (store.trip(_openId.value) == null) _openId.value = null
        if (!told) _message.value = TripMessage.Removed
    }

    private fun run(block: suspend () -> Unit) {
        if (_busy.value) return
        _busy.value = true
        viewModelScope.launch {
            try {
                block()
            } catch (e: TripDayChangedException) {
                _message.value = TripMessage.DayChanged
            } catch (e: TeamApiException) {
                if (e.problem == TeamProblem.NOT_MEMBER) gone() else _message.value = TripMessage.Problem(e.problem)
            } finally {
                _busy.value = false
            }
        }
    }

    val routes: StateFlow<List<TripRoute>> = DayRouteRepository.getInstance(application).text
        .map(::savedRoutes)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    /** The stay saved on this phone for each resort, as the map last told. */
    private val stayPrefs = application.getSharedPreferences("own_stays", Context.MODE_PRIVATE)
    private val _ownStays = MutableStateFlow(
        stayPrefs.all.mapNotNull { (id, json) -> parsePlace(json as? String)?.let { id to it } }.toMap(),
    )
    val ownStays: StateFlow<Map<String, TripPlace>> = _ownStays.asStateFlow()

    fun ownStayChanged(resortId: String, json: String) {
        val place = parsePlace(json)
        if (_ownStays.value[resortId] == place) return
        _ownStays.update { if (place == null) it - resortId else it + (resortId to place) }
        stayPrefs.edit().putString(resortId, json.takeIf { place != null }).apply()
    }

    /** The map tells its stays only once it is open. After an update, the ones from before are read here instead. */
    fun takeOverMapStays() {
        if (stayPrefs.getBoolean(MAP_STAYS_READ, false)) return
        viewModelScope.launch {
            val stays = readMapStays(getApplication()) ?: return@launch
            stayPrefs.edit().putBoolean(MAP_STAYS_READ, true).apply()
            stays.forEach { (resortId, json) -> if (resortId !in _ownStays.value) ownStayChanged(resortId, json) }
        }
    }

    private val addedDays = AddedDays.onDevice(application)
    /** What was filled in by hand, by [AddedDays.key]. */
    val added: StateFlow<Map<String, AddedDay>> = addedDays.days

    fun skiedChanged(resortId: String, json: String) = addedDays.changed(resortId, json)

    private val finishedTracks = SkiResortDatabase.getInstance(application).trackDao().observeFinishedTracks()

    init {
        viewModelScope.launch {
            // After a recording or a filled in run, and once at the start.
            combine(finishedTracks, added) { _, _ -> }.collectLatest {
                delay(2_000L)
                sendScoresNow()
            }
        }
    }

    /** The choice holds for every trip. Without a signal, what was shared is taken down as soon as there is one. */
    fun shareScores(on: Boolean) {
        store.scoresExplained(on)
        viewModelScope.launch { if (!sendScoresNow()) _message.value = TripMessage.Problem(TeamProblem.OFFLINE) }
    }

    /** What was recorded without a signal goes out when the app is opened again. */
    fun sendScores() {
        viewModelScope.launch { sendScoresNow() }
    }

    private suspend fun sendScoresNow(): Boolean {
        if (trips.value.isEmpty()) return true
        val tracks = finishedTracks.first()
        return store.syncScores { scoresOf(it, tracks, added.value, LocalDate.now()) }
    }

    /** @param date null for the whole trip */
    internal fun showSkied(trip: SavedTrip, date: LocalDate?, title: String, records: Collection<DayRecord>, onReady: (String) -> Unit) {
        viewModelScope.launch {
            val dao = SkiResortDatabase.getInstance(getApplication()).trackDao()
            val points = records.flatMap { it.tracks }.map { dao.getPoints(it.id) }
            val dates = if (date != null) listOf(date) else trip.dates
            val filled = dates.mapNotNull { added.value[AddedDays.key(trip.resortId, it.toString())] }
            onReady(withContext(Dispatchers.Default) { skiedJson(title, date, points, filled) })
        }
    }

    fun lodgingPicked(pick: LodgingPick, json: String) {
        // Without a trip the map has already saved it as this phone's own stay.
        val tripId = pick.tripId ?: return
        val place = parsePlace(json) ?: return
        val draft = dayDraft
        if (draft != null && draft.tripId == tripId && draft.date.toString() == pick.date) {
            // Saved or dropped with the rest of that day.
            dayDraft = draft.copy(night = place)
        } else {
            saveLodging(tripId, place, pick.date)
        }
    }

    private suspend fun loadPhotos() {
        for (trip in trips.value) for (member in trip.members) {
            val version = member.photo
            if (version.isEmpty() || version in _photos.value) continue
            val photo = try {
                photoApi.photo(TeamMembership(trip.id, trip.memberId, trip.token), member.id)
            } catch (_: TeamApiException) {
                continue
            }
            _photos.update { it + (version to photo) }
        }
    }
}
