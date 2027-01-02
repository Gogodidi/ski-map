package app.skiresort3d.data.team

import android.graphics.BitmapFactory
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.put
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.Base64

enum class TeamProblem {
    /** No connection, or the service did not answer. */
    OFFLINE,

    /** The team is gone or this phone was removed from it. */
    NOT_MEMBER,
    TEAM_NOT_FOUND,
    TEAM_FULL,
    SLOW_DOWN,
    ALREADY_IN_TEAM,
    FAILED,
}

class TeamApiException(val problem: TeamProblem) : Exception(problem.name)

@Serializable
data class TeamSnapshot(
    val now: Long,
    val me: String,
    val token: String? = null,
    /** Goes back with each position, so that one arriving after sharing stopped is turned away. */
    val share: Int = 0,
    val team: Team,
    val members: List<Member>,
    val meetups: List<Meetup> = emptyList(),
) {
    @Serializable
    data class Team(val id: String, val code: String, val name: String, val captainId: String, val rope: String? = null)

    @Serializable
    data class Member(
        val id: String,
        val name: String,
        val color: String,
        val emoji: String = "",
        val photo: String = "",
        val location: Location? = null,
        val slot: Int? = null,
        /** Calls the team for help, maybe without a position. */
        val sos: Boolean = false,
        /** When this call began, on the service's clock. 0 without one, or from an older service. */
        val sosAt: Long = 0L,
        /** When the member last shared, called or stopped, on the service's clock. */
        val saidAt: Long = 0L,
    )

    @Serializable
    data class Location(
        val lat: Double,
        val lon: Double,
        val ele: Double? = null,
        val heading: Double? = null,
        val speed: Double? = null,
        val at: Long,
    )
}

/** What goes to the team while this phone shares. */
data class TeamUpload(
    /** [TeamSnapshot.share] of the last answer. */
    val share: Int,
    /** I call for help. Sent each time, so that it gets through without a new position. */
    val sos: Boolean,
    /** null when there is nothing new. */
    val position: LiveMemberLocation?,
    /** Age of the fix instead of a clock time, so a wrong phone clock does no harm. */
    val ageMs: Long,
)

interface TeamApi {
    suspend fun create(teamName: String, profile: TeamProfile): TeamSnapshot
    suspend fun join(code: String, profile: TeamProfile): TeamSnapshot

    suspend fun sync(m: TeamMembership, sent: TeamUpload?): TeamSnapshot
    suspend fun updateProfile(m: TeamMembership, profile: TeamProfile): TeamSnapshot
    suspend fun photo(m: TeamMembership, memberId: String): ByteArray
    suspend fun deleteMyPosition(m: TeamMembership)
    suspend fun leave(m: TeamMembership)
    suspend fun disband(m: TeamMembership)
    suspend fun makeCaptain(m: TeamMembership, memberId: String): TeamSnapshot
    suspend fun remove(m: TeamMembership, memberId: String): TeamSnapshot
    suspend fun saveMeetup(m: TeamMembership, meetup: Meetup): TeamSnapshot
    suspend fun cancelMeetup(m: TeamMembership, id: String): TeamSnapshot

    /** Without an [answer] it only says that this version has arrived. */
    suspend fun answerMeetup(m: TeamMembership, id: String, rev: Int, answer: String?): TeamSnapshot

    /** @return whether the service can really send push messages to this phone. */
    suspend fun registerPush(m: TeamMembership, address: PushAddress): Boolean
    suspend fun removePush(m: TeamMembership)
}

/** Client of the team location service in `/server`. */
class TeamApiClient(private val baseUrl: String) : TeamApi {
    private val json = Json { ignoreUnknownKeys = true }

    override suspend fun create(teamName: String, profile: TeamProfile) =
        snapshot("POST", "teams", null, buildJsonObject { put("name", teamName); put("profile", profileJson(profile)) })

    override suspend fun join(code: String, profile: TeamProfile) =
        snapshot("POST", "teams/$code/members", null, buildJsonObject { put("profile", profileJson(profile)) })

    override suspend fun sync(m: TeamMembership, sent: TeamUpload?) =
        snapshot(
            "POST", "teams/${m.code}/sync", m.token,
            buildJsonObject {
                if (sent != null) {
                    put("share", sent.share)
                    put("sos", sent.sos)
                }
                sent?.position?.let { position ->
                    put(
                        "location",
                        buildJsonObject {
                            put("lat", position.lat)
                            put("lon", position.lon)
                            position.ele?.takeIf { it.isFinite() }?.let { put("ele", it) }
                            position.headingDeg?.takeIf { it.isFinite() }?.let { put("heading", it.toDouble()) }
                            position.speedMps?.takeIf { it.isFinite() }?.let { put("speed", it.toDouble()) }
                            put("ageMs", sent.ageMs)
                        },
                    )
                }
            },
        )

    override suspend fun updateProfile(m: TeamMembership, profile: TeamProfile) =
        snapshot("PUT", "teams/${m.code}/me", m.token, buildJsonObject { put("profile", profileJson(profile)) })

    override suspend fun photo(m: TeamMembership, memberId: String) =
        send("GET", "teams/${m.code}/members/$memberId/photo", m.token, null).also {
            // The service only takes small pictures. A huge one would crash the screen that draws it.
            val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(it, 0, it.size, size)
            if (size.outWidth !in 1..512 || size.outHeight !in 1..512) throw TeamApiException(TeamProblem.FAILED)
        }

    override suspend fun deleteMyPosition(m: TeamMembership) {
        send("DELETE", "teams/${m.code}/me/location", m.token, null)
    }

    override suspend fun leave(m: TeamMembership) {
        send("DELETE", "teams/${m.code}/me", m.token, null)
    }

    override suspend fun disband(m: TeamMembership) {
        send("DELETE", "teams/${m.code}", m.token, null)
    }

    override suspend fun makeCaptain(m: TeamMembership, memberId: String) =
        snapshot("POST", "teams/${m.code}/captain", m.token, buildJsonObject { put("memberId", memberId) })

    override suspend fun remove(m: TeamMembership, memberId: String) =
        snapshot("DELETE", "teams/${m.code}/members/$memberId", m.token, null)

    override suspend fun saveMeetup(m: TeamMembership, meetup: Meetup) =
        snapshot(
            "PUT", "teams/${m.code}/meetups/${meetup.id}", m.token,
            buildJsonObject {
                put("at", meetup.at)
                put("resort", meetup.resort)
                put("place", json.encodeToJsonElement(meetup.place))
                put("invite", JsonArray(meetup.people.map { JsonPrimitive(it.id) }))
            },
        )

    override suspend fun cancelMeetup(m: TeamMembership, id: String) =
        snapshot("DELETE", "teams/${m.code}/meetups/$id", m.token, null)

    override suspend fun answerMeetup(m: TeamMembership, id: String, rev: Int, answer: String?) =
        snapshot(
            "POST", "teams/${m.code}/meetups/$id/answer", m.token,
            buildJsonObject { put("rev", rev); answer?.let { put("answer", it) } },
        )

    override suspend fun registerPush(m: TeamMembership, address: PushAddress): Boolean {
        val bytes = send(
            "PUT", "teams/${m.code}/me/push", m.token,
            buildJsonObject { put("kind", "fcm"); put("token", address.token); put("lang", address.lang); put("tz", address.tz) },
        )
        return runCatching { json.decodeFromString<Map<String, Boolean>>(bytes.decodeToString())["push"] == true }.getOrDefault(false)
    }

    override suspend fun removePush(m: TeamMembership) {
        send("DELETE", "teams/${m.code}/me/push", m.token, null)
    }

    private suspend fun snapshot(method: String, path: String, token: String?, body: JsonObject?): TeamSnapshot {
        val bytes = send(method, path, token, body)
        return runCatching { json.decodeFromString<TeamSnapshot>(bytes.decodeToString()) }
            // For example a hotel or lift Wi-Fi sign-in page answering instead of the service.
            .getOrElse { throw TeamApiException(TeamProblem.OFFLINE) }
    }

    private suspend fun send(method: String, path: String, token: String?, body: JsonObject?): ByteArray =
        callService("$baseUrl/$path", method, token, body) { TeamApiException(teamProblemOf(it)) }
}

internal fun profileJson(profile: TeamProfile): JsonObject = buildJsonObject {
    put("name", profile.name)
    put("emoji", profile.emoji)
    // null removes an earlier photo.
    val photo = profile.photo
    if (photo == null) put("photo", JsonNull) else put("photo", Base64.getEncoder().encodeToString(photo))
}

internal fun teamProblemOf(code: String?): TeamProblem = when (code) {
    null, "server_error", "try_again" -> TeamProblem.OFFLINE
    "not_member" -> TeamProblem.NOT_MEMBER
    "team_not_found" -> TeamProblem.TEAM_NOT_FOUND
    "team_full" -> TeamProblem.TEAM_FULL
    "slow_down" -> TeamProblem.SLOW_DOWN
    else -> TeamProblem.FAILED
}

/**
 * One call to the service in `/server`.
 *
 * @param failure makes the exception from the service's own error code. The code is null without a
 * connection, or when something else answered, such as a Wi-Fi sign-in page.
 */
internal suspend fun callService(
    url: String,
    method: String,
    token: String?,
    body: JsonObject?,
    failure: (code: String?) -> Exception,
): ByteArray = runInterruptible(Dispatchers.IO) {
    val connection = URL(url).openConnection() as HttpURLConnection
    try {
        connection.requestMethod = method
        connection.connectTimeout = 10_000
        connection.readTimeout = 15_000
        connection.useCaches = false
        connection.instanceFollowRedirects = false
        if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
        if (body != null) {
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use { it.write(body.toString().encodeToByteArray()) }
        }
        val status = connection.responseCode
        if (status in 200..299) return@runInterruptible connection.inputStream.use { it.readBytes() }
        val text = connection.errorStream?.use { it.readBytes().decodeToString() }.orEmpty()
        throw failure(runCatching { Json.decodeFromString<Map<String, String>>(text)["error"] }.getOrNull())
    } catch (e: IOException) {
        throw failure(null)
    } finally {
        connection.disconnect()
    }
}
