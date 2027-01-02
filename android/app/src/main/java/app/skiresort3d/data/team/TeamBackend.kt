package app.skiresort3d.data.team

import android.content.Context
import app.skiresort3d.BuildConfig
import app.skiresort3d.data.db.RouteEntity
import app.skiresort3d.service.TeamLink
import app.skiresort3d.service.MeetupAlarms
import app.skiresort3d.service.MeetupNotifier
import app.skiresort3d.service.TeamPush
import app.skiresort3d.data.model.RouteWaypoint
import com.google.firebase.FirebaseApp
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

sealed interface TeamOpResult<out T> {
    data class Success<T>(val value: T) : TeamOpResult<T>
    data class Error(val message: String) : TeamOpResult<Nothing>
}

interface TeamBackend {
    val backendMode: TeamBackendMode
    val currentUser: StateFlow<TeamUser?>
    val currentTeam: StateFlow<TeamInfo?>
    val liveLocations: StateFlow<List<LiveMemberLocation>>
    val teamRoutes: StateFlow<List<TeamSharedRoute>>
    val activeSession: StateFlow<GroupRecordingSession?>
    val completedSessions: StateFlow<List<GroupRecordingSession>>

    suspend fun signIn(displayNameOverride: String? = null, idToken: String? = null): TeamOpResult<TeamUser>
    suspend fun signOut()

    suspend fun createTeam(name: String): TeamOpResult<TeamInfo>
    suspend fun joinTeam(inviteCode: String): TeamOpResult<TeamInfo>
    suspend fun leaveTeam(): TeamOpResult<Unit>

    /** Shares positions with the people of a trip, who are a team already. */
    suspend fun enterTrip(membership: TeamMembership, inviteCode: String, name: String): TeamOpResult<Unit> =
        TeamOpResult.Error("Not available")

    /** Stops that, and stays in the trip. */
    suspend fun exitTrip(): TeamOpResult<Unit> = leaveTeam()
    suspend fun disbandTeam(): TeamOpResult<Unit>
    suspend fun transferCaptain(targetUid: String): TeamOpResult<Unit>
    suspend fun kickMember(targetUid: String, blacklist: Boolean): TeamOpResult<Unit>

    suspend fun publishLiveLocation(location: LiveMemberLocation)
    suspend fun clearMyLiveLocation()

    suspend fun publishTeamRoute(route: RouteEntity, setActive: Boolean): TeamOpResult<TeamSharedRoute>
    suspend fun bumpTeamRouteVersion(
        routeId: String,
        updatedWaypoints: List<RouteWaypoint>,
        newTitle: String? = null,
    ): TeamOpResult<TeamSharedRoute>
    suspend fun setActiveTeamRoute(routeId: String?): TeamOpResult<Unit>
    suspend fun deleteTeamRoute(routeId: String): TeamOpResult<Unit>

    suspend fun startGroupSession(
        title: String,
        activityType: String,
        resortId: String?,
    ): TeamOpResult<GroupRecordingSession>
    suspend fun setGroupSessionConsent(sessionId: String, optIn: Boolean): TeamOpResult<Unit>
    fun bufferCaptainProxyPoint(uid: String, point: RawTrackPoint)
    suspend fun stopAndMergeGroupSession(
        myLocalTrackPoints: List<RawTrackPoint>?,
    ): TeamOpResult<GroupRecordingSession>
    suspend fun deleteCompletedSession(sessionId: String): TeamOpResult<Unit>

    fun destroy()

    // Used by the Azure backend; the others keep these defaults.
    val profile: StateFlow<TeamProfile> get() = NO_PROFILE
    val avatars: StateFlow<Map<String, TeamAvatar>> get() = NO_AVATARS
    val connection: StateFlow<TeamConnection> get() = ONLINE
    /** Sharing is off, but the service has not confirmed yet that my last position is gone. */
    val removingPosition: StateFlow<Boolean> get() = NOT_REMOVING
    val problem: StateFlow<TeamProblem?> get() = NO_PROBLEM

    /** null when sharing is simply whether the location service runs. */
    val sharingWithTeam: StateFlow<Boolean?> get() = SAME_AS_SERVICE

    /** The person's own switch for what recording shares. */
    val sharesWhileRecording: StateFlow<Boolean> get() = ALWAYS
    fun setSharesWhileRecording(on: Boolean) = Unit

    /** I call my team for help: my position goes out also without a recording. */
    val sos: StateFlow<Boolean> get() = NOT_REMOVING
    fun setSos(on: Boolean) = Unit
    val sosDelivery: StateFlow<SosDelivery> get() = SOS_SENDING
    fun clearProblem() = Unit

    /** null where the team has no service that can pass them on. */
    val meetups: MeetupCenter? get() = null
    suspend fun saveProfile(profile: TeamProfile) = Unit
}

enum class TeamConnection { CONNECTING, ONLINE, OFFLINE }

private val NO_PROFILE = MutableStateFlow(TeamProfile())
private val NO_AVATARS = MutableStateFlow(emptyMap<String, TeamAvatar>())
private val ONLINE = MutableStateFlow(TeamConnection.ONLINE)
private val ALWAYS = MutableStateFlow(true)
private val SOS_SENDING = MutableStateFlow(SosDelivery.SENDING)
private val NOT_REMOVING = MutableStateFlow(false)
private val NO_PROBLEM = MutableStateFlow<TeamProblem?>(null)
private val SAME_AS_SERVICE = MutableStateFlow<Boolean?>(null)

object TeamBackendFactory {
    private var azure: AzureTeamBackend? = null

    fun create(context: Context): TeamBackend {
        val appContext = context.applicationContext
        if (BuildConfig.TEAM_API_URL.isNotEmpty()) {
            return synchronized(this) {
                azure ?: AzureTeamBackend(
                    api = TeamApiClient(BuildConfig.TEAM_API_URL),
                    storage = DeviceTeamStorage(appContext),
                    meetups = MeetupCenter(
                        storage = DeviceMeetupStorage(appContext),
                        onReminders = { MeetupAlarms.set(appContext, it) },
                        onNews = { news, state -> MeetupNotifier.tell(appContext, news, state) },
                        pushAddress = { TeamPush.address(appContext) },
                    ),
                ).also {
                    azure = it
                    TeamLink.connect(appContext, it)
                }
            }
        }
        val firebaseReady = runCatching {
            FirebaseApp.getApps(appContext).isNotEmpty() || FirebaseApp.initializeApp(appContext) != null
        }.getOrDefault(false)
        return if (firebaseReady) {
            FirebaseTeamBackend(appContext)
        } else {
            LocalDemoTeamBackend()
        }
    }
}
