package app.skiresort3d.data.team

import app.skiresort3d.data.db.RouteEntity
import app.skiresort3d.data.model.RouteWaypoint
import app.skiresort3d.service.RecordingStatus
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
 * Keeps one team in step with the service in `/server`: sends this phone's position while it records a
 * day, or while the person calls for help, and reads everyone's. All calls about the current team hold [calls]. The service turns away a position
 * that is still on its way in when sharing stops.
 *
 * One instance lives as long as the process (see [TeamBackendFactory]): sharing goes on in the
 * foreground service after the screen that started it is gone.
 */
class AzureTeamBackend(
    private val api: TeamApi,
    private val storage: TeamStorage,
    private val clock: () -> Long = System::currentTimeMillis,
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

    /** A teammate started to call for help. */
    @Volatile var onTeammateSos: ((TeamMember) -> Unit)? = null

    /** The service says that a teammate's call for help has ended. */
    @Volatile var onTeammateSosEnded: ((TeamMember) -> Unit)? = null

    /** Held for the short changes of what is shared and shown, never while waiting for the service. */
    private val lock = Any()
    private var reported: List<TeamMember> = emptyList()
    private var reportedLocations: List<LiveMemberLocation> = emptyList()

    /** When each member last shared, called or stopped, as far as the service knows. On this phone's clock. */
    private var saidAtMs: Map<String, Long> = emptyMap()
    private var nearby: Map<Int, NearbyReport> = emptyMap()

    /** Who calls for help, and when each call began. 0 while only Bluetooth has said so. */
    private var callingForHelp: Map<String, Long> = storage.toldCalls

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
    private val _recording = MutableStateFlow(RecordingStatus.IDLE)
    private val _sharesWhileRecording = MutableStateFlow(storage.sharesWhileRecording)
    override val sharesWhileRecording: StateFlow<Boolean> = _sharesWhileRecording.asStateFlow()
    private val _sos = MutableStateFlow(false)
    override val sos: StateFlow<Boolean> = _sos.asStateFlow()
    private val _sosDelivery = MutableStateFlow(SosDelivery.SENDING)
    override val sosDelivery: StateFlow<SosDelivery> = _sosDelivery.asStateFlow()
    private val _rope = MutableStateFlow<TeamRope?>(null)

    /** null without a team, or while an older service does not send it. */
    val rope: StateFlow<TeamRope?> = _rope.asStateFlow()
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
            storage.rope?.let { saved ->
                _rope.value = saved
                reported = saved.people.map { TeamMember(it.id, it.name, it.color, isCaptain = it.isLeader, slot = it.slot) }
                _avatars.value = saved.people.associate { it.id to TeamAvatar(it.emoji, null) }
                publishMembers()
            }
            if (storage.sosUntilMs > clock()) {
                _sos.value = true
                updateSharing()
            } else {
                storage.sosUntilMs = 0L
            }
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
        (_sharing.value || _recording.value != RecordingStatus.IDLE || storage.positionSent || profileChanged || meetups?.hasWaiting == true || _liveLocations.subscriptionCount.value > 0)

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
        val clean = profile.withName(profile.name.trim().take(TeamProfile.MAX_NAME_LENGTH))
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
            entered()
            apply(snapshot)
            updateSharing()
            poke()
            TeamOpResult.Success(_currentTeam.value!!)
        } catch (e: TeamApiException) {
            failed(e.problem)
        }
    }

    private fun entered() {
        setPositionSent(false)
        profileChanged = false
        storage.sharesWhileRecording = true
        _sharesWhileRecording.value = true
        refreshUser()
    }

    override suspend fun enterTrip(membership: TeamMembership, inviteCode: String, name: String): TeamOpResult<Unit> = calls.withLock {
        val current = this.membership
        if (current != null && current.code != membership.code) return failed(TeamProblem.ALREADY_IN_TEAM)
        if (current == null) {
            this.membership = membership
            storage.membership = membership
            storage.inviteCode = inviteCode
            entered()
            _currentTeam.value = TeamInfo(id = membership.code, name = name, inviteCode = inviteCode, captainUid = "")
            updateSharing()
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
        setSos(false)
        setSharing(false)
        return calls.withLock {
            val m = membership ?: return TeamOpResult.Success(Unit)
            try {
                request(m)
            } catch (e: TeamApiException) {
                if (e.problem != TeamProblem.NOT_MEMBER) {
                    // Still in the team, but a recording that goes on must not share again.
                    setSharesWhileRecording(false)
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

    /** Positions go out while a day is recorded, and stop with a pause or the end. */
    fun setRecording(status: RecordingStatus) {
        if (_recording.value == status) return
        _recording.value = status
        updateSharing()
        poke()
    }

    override fun setSharesWhileRecording(on: Boolean) {
        storage.sharesWhileRecording = on
        _sharesWhileRecording.value = on
        updateSharing()
    }

    /** Calls the team for help with my position, also without a recording, or takes that back. */
    override fun setSos(on: Boolean) {
        if (on && membership == null || _sos.value == on) return
        storage.sosUntilMs = if (on) clock() + SHARING_HOURS * 3_600_000L else 0L
        _sosDelivery.value = if (on) SosDelivery.SENDING else SosDelivery.ENDING
        _sos.value = on
        updateSharing()
        publishMembers()
        poke()
    }

    private fun updateSharing() =
        setSharing(_sos.value || (_recording.value == RecordingStatus.RECORDING && _sharesWhileRecording.value))

    private fun setSharing(on: Boolean) = synchronized(lock) {
        val next = on && membership != null
        if (_sharing.value == next) return@synchronized
        lastFix = null
        lastSentAtMs = 0L
        _sharing.value = next
        _removing.value = !next && storage.positionSent
        if (!next) publishMembers()
        poke()
    }

    /** Called for every fix of the recording, and of the location service, which may also run for family alone. */
    override suspend fun publishLiveLocation(location: LiveMemberLocation) {
        if (!_sharing.value) return
        val first = lastFix == null
        lastFix = location
        if (first) poke()
    }

    /** Where I am, for Bluetooth. null while nothing is shared. */
    fun myLastFix(): LiveMemberLocation? = lastFix.takeIf { _sharing.value }

    /** The location service has stopped, by its notification or its time limit. It only runs for a call for help. */
    override suspend fun clearMyLiveLocation() {
        setSos(false)
        if (membership != null) syncOnce()
    }

    private fun setPositionSent(sent: Boolean) {
        storage.positionSent = sent
        _removing.value = sent && !_sharing.value
    }

    /** Where I was a while ago is not where I am, but when I call for help it is better than nothing. Everyone sees its age. */
    private fun canSend(fix: LiveMemberLocation) =
        clock() - fix.updatedAtMs < if (_sos.value) SHARING_HOURS * 3_600_000L else MAX_FIX_AGE_MS

    // endregion

    // region Bluetooth

    /** What teammates' phones said, by their number. Shown where it is newer than what the service has. */
    fun setNearby(reports: Map<Int, NearbyReport>) {
        synchronized(lock) { nearby = reports }
        publishMembers()
    }

    private fun publishMembers() {
        val (new, ended) = synchronized(lock) {
            val me = membership?.memberId ?: return
            val oldest = clock() - NEARBY_AGE_MS
            val byId = reportedLocations.associateBy { it.uid }
            val locations = mutableListOf<LiveMemberLocation>()
            val members = reported.map { member ->
                var location = byId[member.uid]
                // A reply that was under way when sharing stopped must not bring my position back.
                if (member.uid == me && !_sharing.value) location = null
                val report = nearby[member.slot].takeIf { member.uid != me && it != null && it.heardAtMs > oldest }
                var sos = if (member.uid == me) _sos.value else member.isSos
                // Whoever heard from them last is right, also about the end of a call.
                if (report != null && report.heardAtMs > (saidAtMs[member.uid] ?: 0L)) {
                    sos = report.isSos
                    if (report.hasLeft) location = null
                    val heard = report.position
                    if (heard != null && heard.atMs > oldest && heard.atMs > (location?.updatedAtMs ?: 0L)) {
                        location = LiveMemberLocation(
                            uid = member.uid,
                            displayName = member.displayName,
                            colorHex = member.colorHex,
                            lat = heard.lat,
                            lon = heard.lon,
                            ele = heard.ele,
                            updatedAtMs = heard.atMs,
                            isNearby = true,
                        )
                    }
                }
                location?.let { locations += it.copy(isSos = sos) }
                member.copy(isSos = sos, sosAt = if (sos && member.isSos) member.sosAt else 0L)
            }
            _liveLocations.value = locations
            _currentTeam.value = _currentTeam.value?.copy(members = members)
            // Someone who joined while this phone had no signal has only a number yet.
            val unknown = nearby.filter { (slot, report) -> report.isSos && report.heardAtMs > oldest && reported.none { it.slot == slot } }
                .map { (slot, _) -> TeamMember("slot-$slot", "#$slot", "", slot = slot, isSos = true) }
            val calling = members.filter { it.isSos && it.uid != me } + unknown
            val before = callingForHelp
            val started = calling.filter { it.uid !in before || (it.sosAt > 0L && before.getValue(it.uid) > 0L && it.sosAt != before[it.uid]) }
            // What was known when the app was closed counts until the service has answered.
            val kept = if (shareNumber == null) before else emptyMap()
            callingForHelp = kept + calling.associate { it.uid to it.sosAt }
            // Only on the service's word. That Bluetooth hears nothing any more does not mean that they are fine.
            val over = if (shareNumber == null) emptyList() else {
                reported.filter { !it.isSos && it.uid !in callingForHelp && (before[it.uid] ?: 0L) > 0L }
            }
            val told = callingForHelp.filterValues { it > 0L }
            if (told != storage.toldCalls) storage.toldCalls = told
            started to over
        }
        new.forEach { onTeammateSos?.invoke(it) }
        ended.forEach { onTeammateSosEnded?.invoke(it) }
    }

    /** A push message says that a teammate calls for help, and the service could not be asked about it. */
    fun heardCall(memberId: String, sosAt: Long) {
        synchronized(lock) {
            if (membership == null || memberId == membership?.memberId) return
            val known = reported.firstOrNull { it.uid == memberId } ?: TeamMember(memberId, "", "")
            reported = reported.filterNot { it.uid == memberId } + known.copy(isSos = true, sosAt = sosAt)
            saidAtMs = saidAtMs + (memberId to clock())
        }
        publishMembers()
    }

    private fun saveRope(snapshot: TeamSnapshot) {
        val key = snapshot.team.rope?.ifEmpty { null } ?: return
        val slot = snapshot.members.firstOrNull { it.id == snapshot.me }?.slot ?: return
        val new = TeamRope(
            key = key,
            slot = slot,
            people = snapshot.members.map {
                TeamRope.Person(it.id, it.name, it.color, it.emoji, isLeader = it.id == snapshot.team.captainId, slot = it.slot)
            },
        )
        val old = _rope.value
        if (new == old) return
        // Numbers can have moved on with a new key.
        if (new.key != old?.key) synchronized(lock) { nearby = emptyMap() }
        storage.rope = new
        _rope.value = new
    }

    // endregion

    // region Sync

    /** One round with the service. */
    suspend fun syncOnce() = calls.withLock {
        val m = membership ?: return@withLock
        if (_sos.value && clock() >= storage.sosUntilMs) setSos(false)
        try {
            if (!_sharing.value && storage.positionSent) {
                api.deleteMyPosition(m)
                setPositionSent(false)
            }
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
            val upload = if (share == null || !_sharing.value) null else {
                val fix = lastFix?.takeIf { it.updatedAtMs != lastSentAtMs && canSend(it) }
                TeamUpload(share, _sos.value, fix, if (fix == null) 0L else (clock() - fix.updatedAtMs).coerceAtLeast(0L))
            }
            if (upload != null && (upload.sos || upload.position != null)) setPositionSent(true)
            val snapshot = api.sync(m, upload)
            if (upload?.position != null && snapshot.share == upload.share) lastSentAtMs = upload.position.updatedAtMs
            apply(snapshot)
            // Turned away, because it was based on a number from before the last stop. Now there is a new one.
            if (upload != null && snapshot.share != upload.share) poke()
            // Says at once that an invitation has arrived.
            meetups?.send(api, m)
            loadPhotos(m, snapshot)
        } catch (e: TeamApiException) {
            if (e.problem == TeamProblem.NOT_MEMBER) {
                clear()
                _problem.value = TeamProblem.NOT_MEMBER
            } else {
                _connection.value = TeamConnection.OFFLINE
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
            members = _currentTeam.value?.members.orEmpty(),
        )
        snapshot.members.firstOrNull { it.id == snapshot.me }?.let { mine ->
            if (_sos.value && mine.sos) {
                _sosDelivery.value = if (mine.location == null) SosDelivery.WITHOUT_POSITION else SosDelivery.DELIVERED
            } else if (!_sos.value && !mine.sos && _sosDelivery.value == SosDelivery.ENDING) {
                _sosDelivery.value = SosDelivery.ENDED
            }
        }
        synchronized(lock) {
            reported = snapshot.members.map {
                TeamMember(it.id, it.name, it.color, isCaptain = it.id == captain, slot = it.slot, isSos = it.sos, sosAt = it.sosAt)
            }
            saidAtMs = snapshot.members.associate {
                // An older service does not say it. Then the position is the last thing known.
                it.id to (maxOf(it.saidAt, it.location?.at ?: 0L).takeIf { at -> at > 0L }?.let { at -> now - (snapshot.now - at).coerceAtLeast(0L) } ?: 0L)
            }
            reportedLocations = snapshot.members.mapNotNull { member ->
                val l = member.location ?: return@mapNotNull null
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
        }
        publishMembers()
        saveRope(snapshot)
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
        setSos(false)
        setSharing(false)
        membership = null
        storage.membership = null
        storage.inviteCode = ""
        shareNumber = null
        storage.rope = null
        _rope.value = null
        synchronized(lock) {
            reported = emptyList()
            reportedLocations = emptyList()
            saidAtMs = emptyMap()
            nearby = emptyMap()
            callingForHelp = emptyMap()
            storage.toldCalls = emptyMap()
        }
        setPositionSent(false)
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

        /** A call for help ends after this long, as does a recording. */
        const val SHARING_HOURS = 12

        /** What Bluetooth last said about a teammate is shown this long. */
        private const val NEARBY_AGE_MS = 30 * 60_000L
        private const val MAX_FIX_AGE_MS = 120_000L
        private val CODE = Regex("[A-HJ-NP-Z2-9]{6}")
    }
}
