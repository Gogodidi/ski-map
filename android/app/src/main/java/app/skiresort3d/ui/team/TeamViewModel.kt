package app.skiresort3d.ui.team

import android.app.Application
import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import app.skiresort3d.data.db.RouteEntity
import app.skiresort3d.data.db.SkiResortDatabase
import app.skiresort3d.data.model.RouteWaypoint
import app.skiresort3d.data.repository.PackRepository
import app.skiresort3d.data.repository.RouteRepository
import app.skiresort3d.data.repository.TrackRepository
import app.skiresort3d.data.team.GroupRecordingSession
import app.skiresort3d.data.team.GoogleSignInHelper
import app.skiresort3d.data.team.GoogleSignInResult
import app.skiresort3d.data.team.LiveMemberLocation
import app.skiresort3d.data.team.MeetupCenter
import app.skiresort3d.data.team.MemberTrackSummary
import app.skiresort3d.data.team.RawTrackPoint
import app.skiresort3d.data.team.AzureTeamBackend
import app.skiresort3d.data.team.TeamAvatar
import app.skiresort3d.data.team.TeamBackend
import app.skiresort3d.data.team.TeamBackendFactory
import app.skiresort3d.data.team.TeamBackendMode
import app.skiresort3d.data.team.TeamConnection
import app.skiresort3d.data.team.TeamInfo
import app.skiresort3d.data.team.TeamOpResult
import app.skiresort3d.data.team.TeamProblem
import app.skiresort3d.data.team.TeamProfile
import app.skiresort3d.data.team.TeamRules
import app.skiresort3d.data.team.TeamSharedRoute
import app.skiresort3d.data.team.TeamUser
import app.skiresort3d.data.geo.DemElevationSampler
import app.skiresort3d.service.BleSafetyRopeBridge
import app.skiresort3d.service.MeetupNotifier
import app.skiresort3d.service.SharingNotice
import app.skiresort3d.service.TeamLocationBridge
import app.skiresort3d.service.TeamLocationService
import app.skiresort3d.service.TeamSharingState
import app.skiresort3d.service.TeamSyncWorker
import app.skiresort3d.ui.viewer.ReplaySession
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger

data class TeamUiState(
    val backendMode: TeamBackendMode = TeamBackendMode.DEMO,
    val user: TeamUser? = null,
    val team: TeamInfo? = null,
    val liveLocations: List<LiveMemberLocation> = emptyList(),
    val teamRoutes: List<TeamSharedRoute> = emptyList(),
    val activeSession: GroupRecordingSession? = null,
    val completedSessions: List<GroupRecordingSession> = emptyList(),
    val sharingState: TeamSharingState = TeamSharingState(),
    val isBusy: Boolean = false,
    val profile: TeamProfile = TeamProfile(),
    val avatars: Map<String, TeamAvatar> = emptyMap(),
    val connection: TeamConnection = TeamConnection.ONLINE,
    /** The location service can also run for a safety watch alone, without the team seeing anything. */
    val isSharingWithTeam: Boolean = false,
    val isRemovingPosition: Boolean = false,
) {
    val isCaptain: Boolean get() = user != null && team?.captainUid == user.uid
}

class TeamViewModel(application: Application) : AndroidViewModel(application) {
    private val appContext = application.applicationContext
    private val backend: TeamBackend = TeamBackendFactory.create(appContext)
    private val packRepo = PackRepository(appContext)
    private val db = SkiResortDatabase.getInstance(appContext)
    private val routeRepo = RouteRepository(db.routeDao())
    private val trackRepo = TrackRepository(db.trackDao(), DemElevationSampler(packRepo))
    private val json = Json { ignoreUnknownKeys = true }

    private val busyCount = AtomicInteger(0)
    private val _isBusy = MutableStateFlow(false)
    private val _toastMessage = MutableStateFlow<String?>(null)
    val toastMessage: StateFlow<String?> = _toastMessage.asStateFlow()

    private val _pendingRouteUpdate = MutableStateFlow<TeamSharedRoute?>(null)
    val pendingRouteUpdate: StateFlow<TeamSharedRoute?> = _pendingRouteUpdate.asStateFlow()

    private val trackedRouteVersions = mutableMapOf<String, Int>()
    private var currentlyNavigatedTeamRouteId: String? = null
    private var currentlyNavigatedVersion: Int = 0

    val uiState: StateFlow<TeamUiState> = combine(
        backend.currentUser,
        backend.currentTeam,
        backend.liveLocations,
        backend.teamRoutes,
        combine(backend.activeSession, backend.completedSessions, TeamLocationBridge.state, _isBusy) { act, done, share, busy ->
            Quad(act, done, share, busy)
        },
    ) { user, team, locs, routes, (act, done, share, busy) ->
        TeamUiState(
            backendMode = backend.backendMode,
            user = user,
            team = team,
            liveLocations = locs,
            teamRoutes = routes,
            activeSession = act,
            completedSessions = done,
            sharingState = share,
            isBusy = busy,
            isSharingWithTeam = share.isSharing,
        )
    }.combine(
        combine(
            backend.profile,
            backend.avatars,
            backend.connection,
            combine(backend.sharingWithTeam, backend.removingPosition) { sharing, removing -> sharing to removing },
        ) { profile, avatars, connection, sharing -> Quad(profile, avatars, connection, sharing) },
    ) { state, (profile, avatars, connection, share) ->
        val (sharing, removing) = share
        state.copy(
            profile = profile,
            avatars = avatars,
            connection = connection,
            isSharingWithTeam = sharing ?: state.isSharingWithTeam,
            isRemovingPosition = removing,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), TeamUiState(backendMode = backend.backendMode))

    private val bridgeOnPublish = publisherFor(backend)
    private val bridgeOnClear = clearerFor(backend)
    private val bridgeIdentityProvider = identityFor(backend)

    val teammatesJson: StateFlow<String> = combine(
        backend.liveLocations,
        backend.currentUser,
        BleSafetyRopeBridge.state,
        backend.avatars,
    ) { locs, user, ropeState, avatars ->
        val merged = linkedMapOf<String, LiveMemberLocation>()
        for (l in locs) {
            if (l.uid == user?.uid) continue // Own dot is already rendered via native GPS
            if (!l.lat.isFinite() || !l.lon.isFinite()) continue
            merged[l.uid] = l
        }
        // Merge offline BLE peer coordinates whenever Firebase has no fresher fix
        for (bl in ropeState.bleLocations) {
            if (!bl.lat.isFinite() || !bl.lon.isFinite()) continue
            merged[bl.uid] = bl
        }
        val arr = JSONArray()
        for (l in merged.values) {
            arr.put(
                JSONObject().apply {
                    put("id", l.uid)
                    put("name", l.displayName)
                    put("color", l.colorHex)
                    avatars[l.uid]?.forMap?.let { put("avatar", it) }
                    put("lat", l.lat)
                    put("lon", l.lon)
                    l.ele?.takeIf { it.isFinite() }?.let { put("ele", it) }
                    l.headingDeg?.takeIf { it.isFinite() }?.let { put("heading", it.toDouble()) }
                    put("updatedAt", l.updatedAtMs)
                },
            )
        }
        arr.toString()
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), "[]")

    init {
        TeamLocationBridge.onPublish = bridgeOnPublish
        TeamLocationBridge.onClear = bridgeOnClear
        TeamLocationBridge.identityProvider = bridgeIdentityProvider

        // Watch for captain updates to the team route currently being navigated (non-disruptive prompt, Spec §7)
        viewModelScope.launch {
            backend.teamRoutes.collect { routes ->
                val navId = currentlyNavigatedTeamRouteId ?: return@collect
                val latest = routes.firstOrNull { it.id == navId } ?: return@collect
                val prevVer = trackedRouteVersions[navId] ?: currentlyNavigatedVersion
                if (latest.version > prevVer && latest.version > currentlyNavigatedVersion) {
                    _pendingRouteUpdate.value = latest
                }
            }
        }
    }

    fun consumeToast() {
        _toastMessage.value = null
    }

    fun showMessage(message: String) {
        _toastMessage.value = message
    }

    fun signIn(displayName: String? = null, idToken: String? = null) = runBusy {
        when (val res = backend.signIn(displayName, idToken)) {
            is TeamOpResult.Success -> _toastMessage.value = "Signed in as ${res.value.displayName}"
            is TeamOpResult.Error -> _toastMessage.value = res.message
        }
    }

    fun signInWithGoogle(activityContext: Context) = runBusy {
        when (val gRes = GoogleSignInHelper.signIn(activityContext)) {
            is GoogleSignInResult.Success -> {
                when (val res = backend.signIn(gRes.displayName, gRes.idToken)) {
                    is TeamOpResult.Success -> _toastMessage.value = "Signed in as ${res.value.displayName}"
                    is TeamOpResult.Error -> _toastMessage.value = res.message
                }
            }
            GoogleSignInResult.Cancelled -> Unit
            is GoogleSignInResult.Error -> _toastMessage.value = gRes.message
        }
    }

    fun signOut(context: Context) = runBusy {
        onStopNavigatingTeamRoute()
        if (TeamLocationBridge.state.value.isSharing) {
            TeamLocationService.stop(context)
        }
        backend.signOut()
    }

    fun createTeam(name: String) = runBusy {
        when (val res = backend.createTeam(name)) {
            is TeamOpResult.Success -> {
                toast("Created ${res.value.name} (${res.value.inviteCode})")
                entered()
            }
            is TeamOpResult.Error -> toast(res.message)
        }
    }

    fun joinTeam(rawCodeOrLink: String) = runBusy {
        if (backend.currentUser.value == null) {
            if (backend.backendMode == TeamBackendMode.DEMO) {
                backend.signIn("Rider")
            } else {
                toast("Please sign in first")
                return@runBusy
            }
        }
        when (val res = backend.joinTeam(rawCodeOrLink)) {
            is TeamOpResult.Success -> {
                toast("Joined ${res.value.name}")
                entered()
            }
            is TeamOpResult.Error -> toast(res.message)
        }
    }

    fun leaveTeam(context: Context) = runBusy {
        when (val res = backend.leaveTeam()) {
            is TeamOpResult.Success -> {
                onStopNavigatingTeamRoute()
                if (backend.backendMode != TeamBackendMode.AZURE && TeamLocationBridge.state.value.isSharing) TeamLocationService.stop(context)
                toast("Left team")
            }
            is TeamOpResult.Error -> toast(res.message)
        }
    }

    /** The team is a ski trip: stop sharing with it, and stay in it. */
    fun exitTrip() = runBusy { backend.exitTrip() }

    fun disbandTeam(context: Context) = runBusy {
        when (val res = backend.disbandTeam()) {
            is TeamOpResult.Success -> {
                onStopNavigatingTeamRoute()
                if (backend.backendMode != TeamBackendMode.AZURE && TeamLocationBridge.state.value.isSharing) TeamLocationService.stop(context)
                toast("Team disbanded")
            }
            is TeamOpResult.Error -> toast(res.message)
        }
    }

    fun transferCaptain(targetUid: String) = runBusy {
        when (val res = backend.transferCaptain(targetUid)) {
            is TeamOpResult.Success -> toast("Captaincy transferred")
            is TeamOpResult.Error -> toast(res.message)
        }
    }

    fun kickMember(targetUid: String, blacklist: Boolean) = runBusy {
        when (val res = backend.kickMember(targetUid, blacklist)) {
            is TeamOpResult.Success -> toast(if (blacklist) "Member removed & blocked" else "Member removed")
            is TeamOpResult.Error -> toast(res.message)
        }
    }

    fun toggleLocationSharing(context: Context, enable: Boolean, intervalSec: Int, autoStopMinutes: Int) {
        val team = backend.currentTeam.value ?: return
        if (enable) {
            TeamLocationService.start(context, team.name, intervalSec, autoStopMinutes)
            toast("Live sharing ON (${intervalSec}s)")
        } else {
            TeamLocationService.stop(context)
            toast("Live sharing stopped")
        }
    }

    /** Real sharing with the Azure service. Turning it off also ends the location service, see [TeamBackendFactory]. */
    fun setTeamSharing(context: Context, on: Boolean, strings: TeamStrings) {
        val team = backend.currentTeam.value ?: return
        if (!on) return backend.setSharingWithTeam(false)
        backend.setSharingWithTeam(true)
        val started = TeamLocationService.start(
            context = context,
            teamName = team.name,
            // Twice per sync, so what is sent is never much older than the sync itself.
            intervalSec = (AzureTeamBackend.SYNC_INTERVAL_MS / 2000).toInt(),
            autoStopMinutes = AzureTeamBackend.SHARING_HOURS * 60,
            notice = SharingNotice(
                title = strings.notificationTitle(team.name),
                text = strings.notificationText(AzureTeamBackend.SHARING_HOURS),
                stop = strings.notificationStop,
                channel = strings.shareMine,
            ),
        )
        if (!started) backend.setSharingWithTeam(false)
    }

    fun shareInviteLink(context: Context, team: TeamInfo) {
        val link = TeamRules.buildInviteLink(team.inviteCode)
        val text = "${team.name}\nSki Map: ${team.inviteCode}\n$link"
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
        }
        runCatching {
            context.startActivity(Intent.createChooser(intent, null))
        }.onFailure {
            _toastMessage.value = "Unable to open share sheet"
        }
    }

    fun publishRoute(route: RouteEntity, setActive: Boolean = true) = runBusy {
        when (val res = backend.publishTeamRoute(route, setActive)) {
            is TeamOpResult.Success -> _toastMessage.value = "Published \"${res.value.title}\" (v${res.value.version})"
            is TeamOpResult.Error -> _toastMessage.value = res.message
        }
    }

    fun bumpRouteVersion(route: TeamSharedRoute) = runBusy {
        // Only apply demo coordinate offset in offline Demo mode; preserve real waypoints in Firebase Live mode.
        val updatedWaypoints = if (backend.backendMode == TeamBackendMode.DEMO && route.waypoints.isNotEmpty()) {
            val last = route.waypoints.last()
            route.waypoints.dropLast(1) + last.copy(
                lat = last.lat + 0.0012,
                lon = last.lon + 0.0010,
                name = "${last.name.ifBlank { "Finish" }} (v${route.version + 1})",
            )
        } else {
            route.waypoints
        }
        when (val res = backend.bumpTeamRouteVersion(route.id, updatedWaypoints)) {
            is TeamOpResult.Success -> _toastMessage.value = "Updated \"${res.value.title}\" to v${res.value.version}"
            is TeamOpResult.Error -> _toastMessage.value = res.message
        }
    }

    fun setActiveTeamRoute(routeId: String?) = runBusy {
        backend.setActiveTeamRoute(routeId)
    }

    fun deleteTeamRoute(routeId: String) = runBusy {
        backend.deleteTeamRoute(routeId)
    }

    fun toRouteEntity(shared: TeamSharedRoute): RouteEntity {
        val now = System.currentTimeMillis()
        return RouteEntity(
            id = "teamroute_${shared.id}_v${shared.version}",
            title = shared.title,
            activityType = shared.activityType,
            resortId = shared.resortId,
            locationLabel = shared.locationLabel,
            waypointsJson = json.encodeToString(shared.waypoints),
            totalDistanceM = 0.0,
            totalAscentM = 0.0,
            totalDescentM = 0.0,
            estimatedDurationSec = 0L,
            createdAtMs = now,
            updatedAtMs = now,
        )
    }

    fun saveCopyToMyRoutes(shared: TeamSharedRoute) = runBusy {
        routeRepo.saveRoute(
            id = "copy_${UUID.randomUUID().toString().take(8)}",
            title = shared.title,
            activityType = shared.activityType,
            resortId = shared.resortId,
            locationLabel = shared.locationLabel,
            waypoints = shared.waypoints,
        )
        _toastMessage.value = "Saved copy of \"${shared.title}\""
    }

    fun onStartNavigatingTeamRoute(shared: TeamSharedRoute) {
        currentlyNavigatedTeamRouteId = shared.id
        currentlyNavigatedVersion = shared.version
        trackedRouteVersions[shared.id] = shared.version
        _pendingRouteUpdate.value = null
    }

    fun onStopNavigatingTeamRoute() {
        currentlyNavigatedTeamRouteId = null
        _pendingRouteUpdate.value = null
    }

    fun dismissPendingRouteUpdate() {
        _pendingRouteUpdate.value?.let { latest ->
            trackedRouteVersions[latest.id] = latest.version
        }
        _pendingRouteUpdate.value = null
    }

    fun acceptPendingRouteUpdate(): TeamSharedRoute? {
        val latest = _pendingRouteUpdate.value ?: return null
        currentlyNavigatedVersion = latest.version
        trackedRouteVersions[latest.id] = latest.version
        _pendingRouteUpdate.value = null
        return latest
    }

    fun startGroupSession(title: String, activityType: String, resortId: String?) = runBusy {
        when (val res = backend.startGroupSession(title, activityType, resortId)) {
            is TeamOpResult.Success -> _toastMessage.value = "Group recording started"
            is TeamOpResult.Error -> _toastMessage.value = res.message
        }
    }

    fun setGroupConsent(sessionId: String, optIn: Boolean) = runBusy {
        backend.setGroupSessionConsent(sessionId, optIn)
        _toastMessage.value = if (optIn) "Opted in to group recording" else "Opted out — location won't be archived"
    }

    fun stopAndMergeGroupSession(localTrackId: String? = null) = runBusy {
        val localPts = if (!localTrackId.isNullOrBlank()) {
            withContext(Dispatchers.IO) {
                trackRepo.getPoints(localTrackId).map {
                    RawTrackPoint(it.timestampMs, it.lat, it.lon, it.filteredEleM ?: it.rawEleM ?: 0.0)
                }
            }
        } else {
            null
        }
        when (val res = backend.stopAndMergeGroupSession(localPts)) {
            is TeamOpResult.Success -> _toastMessage.value = "Merged ${res.value.memberSummaries.size} member tracks"
            is TeamOpResult.Error -> _toastMessage.value = res.message
        }
    }

    fun deleteCompletedSession(sessionId: String) = runBusy {
        backend.deleteCompletedSession(sessionId)
    }

    fun buildMultiReplaySession(
        session: GroupRecordingSession,
        selectedUids: Set<String>? = null,
    ): ReplaySession? {
        if (session.multiReplayJson.isBlank()) return null
        val obj = runCatching { JSONObject(session.multiReplayJson) }.getOrNull() ?: return null
        val rawParticipants = obj.optJSONArray("participants")
        var startMs = obj.optLong("startMs", session.startedAtMs)
        var endMs = obj.optLong("endMs", session.endedAtMs ?: (startMs + 60_000L))

        if (selectedUids != null && rawParticipants != null) {
            val filtered = JSONArray()
            var minTs = Long.MAX_VALUE
            var maxTs = Long.MIN_VALUE
            for (i in 0 until rawParticipants.length()) {
                val p = rawParticipants.optJSONObject(i) ?: continue
                val id = p.optString("id")
                if (id !in selectedUids) continue
                filtered.put(p)
                val pts = p.optJSONArray("points") ?: continue
                for (j in 0 until pts.length()) {
                    val pt = pts.optJSONArray(j) ?: continue
                    val ts = pt.optLong(0, Long.MIN_VALUE)
                    if (ts != Long.MIN_VALUE) {
                        if (ts < minTs) minTs = ts
                        if (ts > maxTs) maxTs = ts
                    }
                }
            }
            if (filtered.length() == 0) return null
            obj.put("participants", filtered)
            if (minTs != Long.MAX_VALUE && maxTs != Long.MIN_VALUE) {
                startMs = minTs
                endMs = maxOf(minTs + 1000L, maxTs)
                obj.put("startMs", startMs)
                obj.put("endMs", endMs)
            }
        }

        val useThreeJs = session.activityType == "ski" &&
            !session.resortId.isNullOrBlank() &&
            packRepo.isPackBundled(session.resortId)
        return ReplaySession(
            trackId = session.id,
            title = session.title,
            activityType = session.activityType,
            resortId = session.resortId,
            useThreeJs = useThreeJs,
            replayJson = obj.toString(),
            startTimeMs = startMs,
            endTimeMs = endMs,
            isMultiReplay = true,
        )
    }

    fun shareMemberGpx(context: Context, sessionTitle: String, summary: MemberTrackSummary) {
        if (summary.gpxContent.isBlank()) {
            _toastMessage.value = "No GPX content available"
            return
        }
        runCatching {
            val dir = File(context.cacheDir, "exports").apply { mkdirs() }
            val safeTitle = sessionTitle.replace(Regex("[^A-Za-z0-9_-]+"), "_").ifBlank { "group_ride" }
            val safeName = summary.displayName.replace(Regex("[^A-Za-z0-9_-]+"), "_").ifBlank { "member" }
            val file = File(dir, "${safeTitle}_${safeName}.gpx")
            file.writeText(summary.gpxContent, Charsets.UTF_8)
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "application/gpx+xml"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, "Share ${summary.displayName} GPX"))
        }.onFailure {
            _toastMessage.value = "Failed to export GPX"
        }
    }

    fun shareMergedGpx(context: Context, session: GroupRecordingSession) {
        if (session.mergedGpx.isBlank()) {
            _toastMessage.value = "No GPX content available"
            return
        }
        runCatching {
            val dir = File(context.cacheDir, "exports").apply { mkdirs() }
            val safeName = session.title.replace(Regex("[^A-Za-z0-9_-]+"), "_").ifBlank { "group_ride" }
            val file = File(dir, "${safeName}_merged.gpx")
            file.writeText(session.mergedGpx, Charsets.UTF_8)
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "application/gpx+xml"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, "Share Merged GPX"))
        }.onFailure {
            _toastMessage.value = "Failed to export GPX"
        }
    }

    private fun runBusy(block: suspend () -> Unit) {
        viewModelScope.launch {
            if (busyCount.incrementAndGet() > 0) {
                _isBusy.value = true
            }
            try {
                block()
            } finally {
                if (busyCount.decrementAndGet() <= 0) {
                    busyCount.set(0)
                    _isBusy.value = false
                }
            }
        }
    }

    fun saveProfile(profile: TeamProfile) = runBusy { backend.saveProfile(profile) }

    /** Name and avatar are asked for before anything else, once. Only the real team service shows them to anyone. */
    var profileSetupOpen by mutableStateOf(
        backend.backendMode == TeamBackendMode.AZURE && backend.profile.value.let { it.name.isBlank() || !it.hasAvatar },
    )
        private set

    val currentProfile: TeamProfile get() = backend.profile.value

    fun finishProfileSetup(profile: TeamProfile) {
        saveProfile(profile)
        profileSetupOpen = false
    }

    val problem: StateFlow<TeamProblem?> = backend.problem

    fun clearProblem() = backend.clearProblem()

    val meetups: MeetupCenter? = backend.meetups

    /** @return its id. */
    fun sendMeetup(draft: MeetupDraft): String? {
        val center = meetups ?: return null
        val id = draft.id?.also { center.change(it, draft.at, draft.resort, draft.place, draft.invite.toList()) }
            ?: center.plan(draft.at, draft.resort, draft.place, draft.invite.toList())
        TeamSyncWorker.schedule(appContext)
        return id
    }

    fun answerMeetup(id: String, yes: Boolean) {
        meetups?.answer(id, yes)
        MeetupNotifier.dismiss(appContext, id)
        TeamSyncWorker.schedule(appContext)
    }

    fun cancelMeetup(id: String) {
        meetups?.cancel(id)
        TeamSyncWorker.schedule(appContext)
    }

    /** Set after creating or joining a team, until the screen has asked for location and started sharing. */
    private val _startSharing = MutableStateFlow(false)
    val startSharing: StateFlow<Boolean> = _startSharing.asStateFlow()

    fun startSharingHandled() {
        _startSharing.value = false
    }

    private fun entered() {
        if (backend.backendMode == TeamBackendMode.AZURE) _startSharing.value = true
    }

    /** The Azure screen shows results itself, in the app's language. */
    private fun toast(message: String) {
        if (backend.backendMode != TeamBackendMode.AZURE) _toastMessage.value = message
    }

    override fun onCleared() {
        // Sharing goes on in the foreground service, so its way to the team has to stay.
        if (backend.backendMode == TeamBackendMode.AZURE) return super.onCleared()
        if (TeamLocationBridge.onPublish === bridgeOnPublish) TeamLocationBridge.onPublish = null
        if (TeamLocationBridge.onClear === bridgeOnClear) TeamLocationBridge.onClear = null
        if (TeamLocationBridge.identityProvider === bridgeIdentityProvider) TeamLocationBridge.identityProvider = null
        backend.destroy()
        super.onCleared()
    }

    private data class Quad<A, B, C, D>(val a: A, val b: B, val c: C, val d: D)
}

// Made outside the view model so that they hold only the backend.
private fun publisherFor(backend: TeamBackend): suspend (LiveMemberLocation) -> Unit = { backend.publishLiveLocation(it) }
private fun clearerFor(backend: TeamBackend): suspend () -> Unit = { backend.clearMyLiveLocation() }
private fun identityFor(backend: TeamBackend): () -> Triple<String, String, String>? = {
    val user = backend.currentUser.value
    val member = backend.currentTeam.value?.members?.firstOrNull { it.uid == user?.uid }
    if (user != null) Triple(user.uid, user.displayName, member?.colorHex ?: TeamRules.pickMemberColor(0)) else null
}
