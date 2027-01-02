package app.skiresort3d.data.team

import app.skiresort3d.data.model.RouteWaypoint
import kotlinx.serialization.Serializable
import kotlin.random.Random

enum class TeamBackendMode {
    DEMO,
    FIREBASE,
    AZURE,
}

@Serializable
data class TeamUser(
    val uid: String,
    val displayName: String,
    val email: String = "",
    val photoUrl: String? = null,
)

@Serializable
data class TeamMember(
    val uid: String,
    val displayName: String,
    val colorHex: String,
    val isCaptain: Boolean = false,
    val joinedAtMs: Long = 0L,
    /** Number of this member in Bluetooth packets, given by the team service. */
    val slot: Int? = null,
    /** Calls the team for help. */
    val isSos: Boolean = false,
    /** When that call began, as the service numbers it. 0 when only Bluetooth has said so. */
    val sosAt: Long = 0L,
)

@Serializable
data class TeamInfo(
    val id: String,
    val name: String,
    val inviteCode: String,
    val captainUid: String,
    val members: List<TeamMember> = emptyList(),
    val bannedUids: List<String> = emptyList(),
    val activeRouteId: String? = null,
    val activeSessionId: String? = null,
    val createdAtMs: Long = 0L,
)

@Serializable
data class LiveMemberLocation(
    val uid: String,
    val displayName: String,
    val colorHex: String,
    val lat: Double,
    val lon: Double,
    val ele: Double? = null,
    val headingDeg: Float? = null,
    val speedMps: Float? = null,
    val updatedAtMs: Long = 0L,
    val isSos: Boolean = false,
    /** Heard over Bluetooth instead of from the service. */
    val isNearby: Boolean = false,
)

/** What is needed to find the team over Bluetooth, kept on the phone for where there is no signal. */
@Serializable
data class TeamRope(
    val key: String,
    /** My own number. */
    val slot: Int,
    val people: List<Person>,
) {
    @Serializable
    data class Person(
        val id: String,
        val name: String,
        val color: String,
        val emoji: String,
        val isLeader: Boolean,
        val slot: Int?,
    )
}

/** How far my call for help got. */
enum class SosDelivery {
    /** The service does not have it yet, for example without a connection. Bluetooth may still reach someone near. */
    SENDING,
    WITHOUT_POSITION,
    DELIVERED,
    /** Taken back here, but the service may not know it yet. */
    ENDING,
    ENDED,
}

/** What a teammate's phone last said over Bluetooth. */
data class NearbyReport(
    val heardAtMs: Long,
    val isSos: Boolean,
    val position: Position?,
    /** The teammate stopped sharing. */
    val hasLeft: Boolean = false,
) {
    data class Position(val lat: Double, val lon: Double, val ele: Double?, val atMs: Long)
}

@Serializable
data class TeamSharedRoute(
    val id: String,
    val teamId: String,
    val title: String,
    val activityType: String = "ski",
    val resortId: String? = null,
    val locationLabel: String? = null,
    val waypoints: List<RouteWaypoint> = emptyList(),
    val version: Int = 1,
    val updatedByName: String = "",
    val updatedAtMs: Long = 0L,
)

@Serializable
data class MemberTrackSummary(
    val uid: String,
    val displayName: String,
    val colorHex: String,
    val distanceM: Double,
    val verticalDropM: Double,
    val maxSpeedKmh: Double,
    val avgPaceSecPerKm: Double?,
    val pointCount: Int,
    val sourceLabel: String, // "1s High-Freq", "1s + 5s Merged", "5s Proxy"
    val gpxContent: String = "",
)

@Serializable
data class GroupRecordingSession(
    val id: String,
    val teamId: String,
    val title: String,
    val activityType: String = "ski",
    val resortId: String? = null,
    val status: String = "active", // "active" | "completed"
    val startedByUid: String = "",
    val startedAtMs: Long = 0L,
    val endedAtMs: Long? = null,
    val consentedUids: List<String> = emptyList(),
    val memberSummaries: List<MemberTrackSummary> = emptyList(),
    val mergedGpx: String = "",
    val multiReplayJson: String = "",
)

data class MergedGroupRecording(
    val sessionId: String,
    val title: String,
    val activityType: String,
    val resortId: String?,
    val startMs: Long,
    val endMs: Long,
    val summaries: List<MemberTrackSummary>,
    val mergedGpx: String,
    val multiReplayJson: String,
)

sealed interface JoinValidationResult {
    data object Allowed : JoinValidationResult
    data object AlreadyMember : JoinValidationResult
    data object Banned : JoinValidationResult
    data object TeamFull : JoinValidationResult
}

sealed interface LeaveValidationResult {
    data object Allowed : LeaveValidationResult
    data object CaptainMustTransferOrDisband : LeaveValidationResult
}

object TeamRules {
    const val MAX_MEMBERS = 20
    const val DEMO_INVITE_CODE = "DEMO26"
    private const val CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    private val INVITE_LINK = Regex("""join[/#]([A-Za-z0-9]{6})""", RegexOption.IGNORE_CASE)
    val MEMBER_COLORS = listOf(
        "#0284c7", // Sky blue
        "#7c3aed", // Violet
        "#e11d48", // Rose
        "#d97706", // Amber
        "#059669", // Emerald
        "#0891b2", // Cyan
        "#4f46e5", // Indigo
        "#c026d3", // Fuchsia
    )

    fun generateInviteCode(random: Random = Random.Default): String =
        buildString(6) {
            repeat(6) {
                append(CODE_ALPHABET[random.nextInt(CODE_ALPHABET.length)])
            }
        }

    fun normalizeInviteCode(raw: String): String {
        val trimmed = raw.trim()
        val fromLink = INVITE_LINK
            .find(trimmed)
            ?.groupValues
            ?.getOrNull(1)
        val candidate = (fromLink ?: trimmed)
            .uppercase()
            .filter { it.isLetterOrDigit() }
        return if (candidate.length >= 6) candidate.take(6) else candidate
    }

    fun pickMemberColor(index: Int): String =
        MEMBER_COLORS[Math.floorMod(index, MEMBER_COLORS.size)]

    fun validateJoin(team: TeamInfo, uid: String): JoinValidationResult {
        if (team.members.any { it.uid == uid }) return JoinValidationResult.AlreadyMember
        if (team.bannedUids.contains(uid)) return JoinValidationResult.Banned
        if (team.members.size >= MAX_MEMBERS) return JoinValidationResult.TeamFull
        return JoinValidationResult.Allowed
    }

    fun validateLeave(team: TeamInfo, uid: String): LeaveValidationResult {
        val isCaptain = team.captainUid == uid
        val hasOthers = team.members.any { it.uid != uid }
        return if (isCaptain && hasOthers) {
            LeaveValidationResult.CaptainMustTransferOrDisband
        } else {
            LeaveValidationResult.Allowed
        }
    }

    fun isInviteLink(text: String): Boolean = INVITE_LINK.containsMatchIn(text)

    /**
     * For a trip or a team. Opens in any browser, so it also helps someone who does not have the app yet.
     * Without a service (the demo team) there is no such page, and only the app can open the link.
     */
    fun buildInviteLink(apiUrl: String, code: String): String =
        if (apiUrl.isEmpty()) "skiresort3d://join/${code.uppercase()}" else "$apiUrl/join#${code.uppercase()}"
}
