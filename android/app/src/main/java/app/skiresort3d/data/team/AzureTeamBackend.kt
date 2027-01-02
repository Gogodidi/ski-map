package app.skiresort3d.data.team

import app.skiresort3d.data.db.RouteEntity
import app.skiresort3d.data.model.RouteWaypoint
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Keeps one team in step with the service in `/server`: sends this phone's position while sharing is on
 * and reads everyone's. All calls about the current team hold [calls]. The service turns away a position
 * that is still on its way in when sharing stops.
 *
 * One instance lives as long as the process (see [TeamBackendFactory]): sharing goes on in the
 * foreground service after the screen that started it is gone.
 */
class AzureTeamBackend(
    private val api: TeamApi,
    private val storage: TeamStorage,
    private val clock: () -> Long = System::currentTimeMillis,
    /** The location service can end: my position is deleted, or `false` if that has to wait for a connection. */
    private val onSharingStopped: (deleted: Boolean) -> Unit = {},
    override val meetups: MeetupCenter? = null,
    /** false in tests, which step through [syncOnce] themselves. */
    runsLoop: Boolean = true,
) : TeamBackend {
    override val backendMode = TeamBackendMode.AZURE

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val calls = Mutex()
    private val wake = Channel<Unit>(Channel.CONFLATED)

    @Volatile private var membership: TeamMembership? = storage.membership
    @Volatile private var lastFix: LiveMemberLocation? = null
    @Volatile private var lastSentAtMs = 0L
    @Volatile private var profileChanged = false
    @Volatile private var stopPending = false

    /** null until the service has answered once since the app started. */
    private var shareNumber: Int? = null
    private val photos = mutableMapOf<String, ByteArray>()
    private val photoFailedAt = mutableMapOf<String, Long>()

    private val _profile = MutableStateFlow(storage.profile)
    override val profile: StateFlow<TeamProfile> = _profile.asStateFlow()
    private val _currentUser = MutableStateFlow<TeamUser?>(null)
    override val currentUser: StateFlow<TeamUser?> = _currentUser.asStateFlow()
    private val _currentTeam = MutableStateFlow<TeamInfo?>(null)
    override val currentTeam: StateFlow<TeamInfo?> = _currentTeam.asStateFlow()
    private val _liveLocations = MutableStateFlow<List<LiveMemberLocation>>(emptyList())
    override val liveLocations: StateFlow<List<LiveMemberLocation>> = _liveLocations.asStateFlow()
    private val _avatars = MutableStateFlow<Map<String, TeamAvatar>>(emptyMap())
    override val avatars: StateFlow<Map<String, TeamAvatar>> = _avatars.asStateFlow()
    private val _connection = MutableStateFlow(TeamConnection.CONNECTING)
    override val connection: StateFlow<TeamConnection> = _connection.asStateFlow()
    private val _sharing = MutableStateFlow(false)
    override val sharingWithTeam: StateFlow<Boolean> = _sharing.asStateFlow()
    private val _removing = MutableStateFlow(storage.positionSent)
    override val removingPosition: StateFlow<Boolean> = _removing.asStateFlow()
    private val _problem = MutableStateFlow<TeamProblem?>(null)
    override val problem: StateFlow<TeamProblem?> = _problem.asStateFlow()

    override val teamRoutes: StateFlow<List<TeamSharedRoute>> = MutableStateFlow(emptyList())
    override val activeSession: StateFlow<GroupRecordingSession?> = MutableStateFlow(null)
    override val completedSessions: StateFlow<List<GroupRecordingSession>> = MutableStateFlow(emptyList())

    init {
        meetups?.onWaiting = ::poke
        refreshUser()
        membership?.let { m ->
            _currentTeam.value = TeamInfo(id = m.code, name = "", inviteCode = storage.inviteCode, captainUid = "")
        }
        if (runsLoop) {
            scope.launch {
                while (true) {
                    if (shouldRun()) {
                        syncOnce()
                        withTimeoutOrNull(SYNC_INTERVAL_MS) { wake.receive() }
                    } else {
                        wake.receive()
                    }
                }
            }
            // Someone started looking at the team or the map.
            scope.launch {
                _liveLocations.subscriptionCount.map { it > 0 }.distinctUntilChanged().collect { if (it) poke() }
            }
        }
    }

    private fun shouldRun() = membership != null &&
        (_sharing.value || stopPending || storage.positionSent || profileChanged || meetups?.hasWaiting == true || _liveLocations.subscriptionCount.value > 0)

    private fun poke() {
        wake.trySend(Unit)
    }

    private fun refreshUser() {
        val p = _profile.value
        _currentUser.value = if (p.name.isBlank()) null else TeamUser(uid = membership?.memberId ?: "me", displayName = p.name)
    }

    override fun clearProblem() {
        _problem.value = null
    }

    override suspend fun saveProfile(profile: TeamProfile) {
        val clean = TeamProfile(profile.name.trim().take(TeamProfile.MAX_NAME_LENGTH), profile.emoji, profile.photo)
        _profile.value = clean
        storage.profile = clean
        refreshUser()
        if (membership != null) {
            profileChanged = true
            poke()
        }
    }

    // region Team

    override suspend fun createTeam(name: String) = enter { api.create(name.trim(), _profile.value) }

    override suspend fun joinTeam(inviteCode: String): TeamOpResult<TeamInfo> {
        val code = TeamRules.normalizeInviteCode(inviteCode)
        if (!CODE.matches(code)) return failed(TeamProblem.TEAM_NOT_FOUND)
        _currentTeam.value?.takeIf { it.inviteCode == code }?.let { return TeamOpResult.Success(it) }
        return enter { api.join(code, _profile.value) }
    }

    private suspend fun enter(request: suspend () -> TeamSnapshot): TeamOpResult<TeamInfo> = calls.withLock {
        if (membership != null) return failed(TeamProblem.ALREADY_IN_TEAM)
        try {
            val snapshot = request()
            val token = snapshot.token ?: return failed(TeamProblem.FAILED)
            val new = TeamMembership(snapshot.team.id, snapshot.me, token)
            membership = new
            storage.membership = new
            setPositionSent(false)
            profileChanged = false
            refreshUser()
            apply(snapshot)
            poke()
            TeamOpResult.Success(_currentTeam.value!!)
        } catch (e: TeamApiException) {
            failed(e.problem)
        }
    }

    override suspend fun enterTrip(membership: TeamMembership, inviteCode: String, name: String): TeamOpResult<Unit> = calls.withLock {
        val current = this.membership
        if (current != null && current.code != membership.code) return failed(TeamProblem.ALREADY_IN_TEAM)
        if (current == null) {
            this.membership = membership
            storage.membership = membership
            storage.inviteCode = inviteCode
            setPositionSent(false)
            _currentTeam.value = TeamInfo(id = membership.code, name = name, inviteCode = inviteCode, captainUid = "")
            refreshUser()
            poke()
        }
        TeamOpResult.Success(Unit)
    }

    override suspend fun exitTrip() = end {
        api.deleteMyPosition(it)
        try {
            // This phone stops listening to the trip, so nothing should wake it for that.
            api.removePush(it)
        } catch (_: TeamApiException) {
            // The position is gone, which is what counts.
        }
    }

    /** Without a connection the team stays, but sharing has already stopped. */
    override suspend fun leaveTeam() = end { api.leave(it) }

    override suspend fun disbandTeam() = end { api.disband(it) }

    private suspend fun end(request: suspend (TeamMembership) -> Unit): TeamOpResult<Unit> {
        setSharingWithTeam(false)
        return calls.withLock {
            val m = membership ?: return TeamOpResult.Success(Unit)
            try {
                request(m)
            } catch (e: TeamApiException) {
                if (e.problem != TeamProblem.NOT_MEMBER) {
                    poke()
                    return failed(e.problem)
                }
            }
            clear()
            TeamOpResult.Success(Unit)
        }
    }

    override suspend fun transferCaptain(targetUid: String) = change { api.makeCaptain(it, targetUid) }

    override suspend fun kickMember(targetUid: String, blacklist: Boolean) = change { api.remove(it, targetUid) }

    private suspend fun change(request: suspend (TeamMembership) -> TeamSnapshot): TeamOpResult<Unit> = calls.withLock {
        val m = membership ?: return failed(TeamProblem.NOT_MEMBER)
        try {
            apply(request(m))
            TeamOpResult.Success(Unit)
        } catch (e: TeamApiException) {
            if (e.problem == TeamProblem.NOT_MEMBER) clear()
            failed(e.problem)
        }
    }

    private fun failed(problem: TeamProblem): TeamOpResult.Error {
        _problem.value = problem
        return TeamOpResult.Error(problem.name)
    }

    // endregion

    // region Position

    override fun setSharingWithTeam(on: Boolean) {
        val next = on && membership != null
        if (_sharing.value == next) return
        lastFix = null
        lastSentAtMs = 0L
        _sharing.value = next
        _removing.value = !next && storage.positionSent
        if (!next) {
            dropMyPosition()
            stopPending = true
        }
        poke()
    }

    /** Called for every fix of the foreground service, which may also run for a safety watch alone. */
    override suspend fun publishLiveLocation(location: LiveMemberLocation) {
        if (!_sharing.value) return
        val first = lastFix == null
        lastFix = location
        if (first) poke()
    }

    /** The foreground service has stopped, by the switch, its notification or its time limit. */
    override suspend fun clearMyLiveLocation() {
        setSharingWithTeam(false)
        if (membership != null) syncOnce()
    }

    private fun setPositionSent(sent: Boolean) {
        storage.positionSent = sent
        _removing.value = sent && !_sharing.value
    }

    /** The location service keeps the app awake until the position is deleted, or that has failed once. */
    private fun sharingEnded() {
        if (!stopPending || _sharing.value) return
        stopPending = false
        onSharingStopped(!storage.positionSent)
    }

    private fun dropMyPosition() {
        val me = membership?.memberId ?: return
        _liveLocations.value = _liveLocations.value.filterNot { it.uid == me }
    }

    /** One round with the service. */
    suspend fun syncOnce() = calls.withLock {
        val m = membership ?: return@withLock
        try {
            if (!_sharing.value && storage.positionSent) {
                api.deleteMyPosition(m)
                setPositionSent(false)
            }
            sharingEnded()
            if (profileChanged) {
                val sent = _profile.value
                try {
                    val snapshot = api.updateProfile(m, sent)
                    if (sent == _profile.value) profileChanged = false
                    apply(snapshot)
                } catch (e: TeamApiException) {
                    if (e.problem != TeamProblem.FAILED) throw e
                    // Refused, so asking again won't help, and it must not hold up the positions.
                    if (sent == _profile.value) profileChanged = false
                    _problem.value = TeamProblem.FAILED
                }
            }
            meetups?.send(api, m)
            val share = shareNumber
            val fix = lastFix?.takeIf {
                share != null && _sharing.value && it.updatedAtMs != lastSentAtMs && clock() - it.updatedAtMs < MAX_FIX_AGE_MS
            }
            if (fix != null) setPositionSent(true)
            val snapshot = api.sync(m, fix, if (fix == null) 0L else (clock() - fix.updatedAtMs).coerceAtLeast(0L), share ?: 0)
            if (fix != null) lastSentAtMs = fix.updatedAtMs
            apply(snapshot)
            // Says at once that an invitation has arrived.
            meetups?.send(api, m)
            loadPhotos(m, snapshot)
        } catch (e: TeamApiException) {
            if (e.problem == TeamProblem.NOT_MEMBER) {
                clear()
                _problem.value = TeamProblem.NOT_MEMBER
            } else {
                _connection.value = TeamConnection.OFFLINE
                sharingEnded()
            }
        }
    }

    private fun apply(snapshot: TeamSnapshot) {
        val now = clock()
        _connection.value = TeamConnection.ONLINE
        shareNumber = snapshot.share
        if (storage.inviteCode != snapshot.team.code) storage.inviteCode = snapshot.team.code
        val captain = snapshot.team.captainId
        _currentTeam.value = TeamInfo(
            id = snapshot.team.id,
            name = snapshot.team.name,
            inviteCode = snapshot.team.code,
            captainUid = captain,
            members = snapshot.members.map { TeamMember(it.id, it.name, it.color, isCaptain = it.id == captain) },
        )
        _liveLocations.value = snapshot.members.mapNotNull { member ->
            val l = member.location ?: return@mapNotNull null
            // A reply that was under way when sharing stopped must not bring the position back.
            if (member.id == snapshot.me && !_sharing.value) return@mapNotNull null
            LiveMemberLocation(
                uid = member.id,
                displayName = member.name,
                colorHex = member.color,
                lat = l.lat,
                lon = l.lon,
                ele = l.ele,
                headingDeg = l.heading?.toFloat(),
                speedMps = l.speed?.toFloat(),
                updatedAtMs = now - (snapshot.now - l.at).coerceAtLeast(0L),
            )
        }
        showAvatars(snapshot)
        meetups?.received(snapshot)
    }

    private fun showAvatars(snapshot: TeamSnapshot) {
        val old = _avatars.value
        _avatars.value = snapshot.members.associate { member ->
            val photo = photos[member.photo]
            val same = old[member.id]?.takeIf { it.emoji == member.emoji && it.photo === photo }
            member.id to (same ?: TeamAvatar(member.emoji, photo))
        }
    }

    private suspend fun loadPhotos(m: TeamMembership, snapshot: TeamSnapshot) {
        photos.keys.retainAll(snapshot.members.map { it.photo }.toSet())
        for (member in snapshot.members) {
            val version = member.photo
            if (version.isEmpty() || version in photos) continue
            if (clock() - (photoFailedAt[version] ?: 0L) < 60_000L) continue
            try {
                photos[version] = api.photo(m, member.id)
                showAvatars(snapshot)
            } catch (_: TeamApiException) {
                photoFailedAt[version] = clock()
            }
        }
    }

    private fun clear() {
        setSharingWithTeam(false)
        membership = null
        storage.membership = null
        storage.inviteCode = ""
        shareNumber = null
        setPositionSent(false)
        sharingEnded()
        profileChanged = false
        _currentTeam.value = null
        _liveLocations.value = emptyList()
        _avatars.value = emptyMap()
        _connection.value = TeamConnection.CONNECTING
        photos.clear()
        meetups?.clear()
        refreshUser()
    }

    // endregion

    // The service has no accounts, shared routes or group recordings. The Team screen does not offer them.
    override suspend fun signIn(displayNameOverride: String?, idToken: String?): TeamOpResult<TeamUser> =
        _currentUser.value?.let { TeamOpResult.Success(it) } ?: unsupported()
    override suspend fun signOut() = Unit
    override suspend fun publishTeamRoute(route: RouteEntity, setActive: Boolean): TeamOpResult<TeamSharedRoute> = unsupported()
    override suspend fun bumpTeamRouteVersion(
        routeId: String,
        updatedWaypoints: List<RouteWaypoint>,
        newTitle: String?,
    ): TeamOpResult<TeamSharedRoute> = unsupported()
    override suspend fun setActiveTeamRoute(routeId: String?): TeamOpResult<Unit> = unsupported()
    override suspend fun deleteTeamRoute(routeId: String): TeamOpResult<Unit> = unsupported()
    override suspend fun startGroupSession(
        title: String,
        activityType: String,
        resortId: String?,
    ): TeamOpResult<GroupRecordingSession> = unsupported()
    override suspend fun setGroupSessionConsent(sessionId: String, optIn: Boolean): TeamOpResult<Unit> = unsupported()
    override fun bufferCaptainProxyPoint(uid: String, point: RawTrackPoint) = Unit
    override suspend fun stopAndMergeGroupSession(
        myLocalTrackPoints: List<RawTrackPoint>?,
    ): TeamOpResult<GroupRecordingSession> = unsupported()
    override suspend fun deleteCompletedSession(sessionId: String): TeamOpResult<Unit> = unsupported()
    override fun destroy() = Unit

    private fun unsupported() = TeamOpResult.Error("Not available")

    companion object {
        const val SYNC_INTERVAL_MS = 10_000L

        /** Sharing switches itself off after this long. */
        const val SHARING_HOURS = 8
        private const val MAX_FIX_AGE_MS = 120_000L
        private val CODE = Regex("[A-HJ-NP-Z2-9]{6}")
    }
}
