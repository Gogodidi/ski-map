package app.skiresort3d.data.safety

import app.skiresort3d.data.team.callService
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class FamilyWatchException(val problem: Problem) : Exception(problem.name) {
    enum class Problem {
        /** No connection, or the service did not answer. */
        OFFLINE,

        /** The link no longer works, so there is nothing left to send to. */
        ENDED,
        FAILED,
    }
}

/** The whole state of a watch. Sent in full each time, so that it can simply be sent again. */
data class FamilyWatchUpdate(
    val name: String,
    val note: String,
    val timeZone: String,
    /** Time left and age instead of clock times, so a wrong phone clock does no harm. */
    val dueInMs: Long,
    val graceMinutes: Int,
    val sos: Boolean,
    val batteryPct: Int?,
    val location: WatchLastLocation?,
    val locationAgeMs: Long,
)

interface FamilyWatchApi {
    suspend fun send(link: FamilyLink, update: FamilyWatchUpdate)

    /** Deletes the position. [safe] tells family that [name] is back; otherwise the link just stops. */
    suspend fun end(link: FamilyLink, safe: Boolean, name: String)
}

/** Client of the family page's service in `/server`. */
class FamilyWatchClient(private val baseUrl: String) : FamilyWatchApi {
    override suspend fun send(link: FamilyLink, update: FamilyWatchUpdate) {
        val body = buildJsonObject {
            put("name", update.name)
            put("note", update.note)
            put("tz", update.timeZone)
            put("dueInMs", update.dueInMs)
            put("graceMin", update.graceMinutes)
            put("sos", update.sos)
            update.batteryPct?.let { put("battery", it) }
            update.location?.let { spot ->
                put(
                    "location",
                    buildJsonObject {
                        put("lat", spot.lat)
                        put("lon", spot.lon)
                        spot.ele?.takeIf { it.isFinite() }?.let { put("ele", it) }
                        spot.accuracyM?.takeIf { it.isFinite() }?.let { put("accuracy", it.toDouble()) }
                        put("ageMs", update.locationAgeMs)
                    },
                )
            }
        }
        callService("$baseUrl/watch/${link.id}", "PUT", link.ownerToken, body, ::failure)
    }

    override suspend fun end(link: FamilyLink, safe: Boolean, name: String) {
        val body = buildJsonObject {
            put("safe", safe)
            if (safe) put("name", name)
        }
        callService("$baseUrl/watch/${link.id}/end", "POST", link.ownerToken, body, ::failure)
    }

    private fun failure(code: String?) = FamilyWatchException(
        when (code) {
            null, "server_error", "try_again", "slow_down" -> FamilyWatchException.Problem.OFFLINE
            "watch_ended", "not_owner" -> FamilyWatchException.Problem.ENDED
            else -> FamilyWatchException.Problem.FAILED
        },
    )
}
