package app.skiresort3d.data.trips

import app.skiresort3d.data.team.TeamApiException
import app.skiresort3d.data.team.TeamProblem
import app.skiresort3d.data.team.TeamProfile
import app.skiresort3d.data.team.callService
import app.skiresort3d.data.team.profileJson
import app.skiresort3d.data.team.teamProblemOf
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject

/** Someone else changed the day in the meantime. */
class TripDayChangedException : Exception("changed")

interface TripApi {
    suspend fun invite(code: String): TripInvite
    suspend fun create(name: String, trip: TripSnapshot.Trip, profile: TeamProfile): TripSnapshot
    suspend fun join(code: String, profile: TeamProfile): TripSnapshot
    suspend fun get(t: SavedTrip): TripSnapshot
    suspend fun change(t: SavedTrip, name: String, trip: TripSnapshot.Trip): TripSnapshot
    suspend fun saveDay(t: SavedTrip, date: String, day: TripDay): TripSnapshot
    suspend fun saveLodging(t: SavedTrip, stay: TripPlace?, days: Map<String, TripPlace>): TripSnapshot
    /** @param join starts sharing; otherwise only someone who shares is updated. */
    suspend fun saveScores(t: SavedTrip, scores: TripScores, join: Boolean): TripSnapshot
    suspend fun deleteScores(t: SavedTrip): TripSnapshot
    suspend fun updateProfile(t: SavedTrip, profile: TeamProfile)
    suspend fun leave(t: SavedTrip)
    suspend fun delete(t: SavedTrip)
    suspend fun removeMember(t: SavedTrip, memberId: String)
}

class TripApiClient(private val baseUrl: String) : TripApi {
    private val json = Json { ignoreUnknownKeys = true }

    override suspend fun invite(code: String) = call("GET", "invite/$code", null, null, TripInvite.serializer())

    override suspend fun create(name: String, trip: TripSnapshot.Trip, profile: TeamProfile) = snapshot("POST", "teams", null) {
        put("name", name)
        put("profile", profileJson(profile))
        putJsonObject("trip") { putDates(trip) }
    }

    override suspend fun join(code: String, profile: TeamProfile) =
        snapshot("POST", "teams/$code/members", null) {
            put("profile", profileJson(profile))
            // Says that this app knows trips. The service turns older ones away.
            put("trip", true)
        }

    override suspend fun get(t: SavedTrip) = call("GET", "teams/${t.id}/trip", t.token, null, TripSnapshot.serializer())

    override suspend fun change(t: SavedTrip, name: String, trip: TripSnapshot.Trip) = snapshot("PUT", "teams/${t.id}/trip", t.token) {
        put("name", name)
        putDates(trip)
    }

    override suspend fun saveDay(t: SavedTrip, date: String, day: TripDay) = snapshot("PUT", "teams/${t.id}/trip/days/$date", t.token) {
        put("note", day.note)
        put("rev", day.rev)
        put("route", day.route?.let { json.encodeToJsonElement(TripRoute.serializer(), it) } ?: JsonNull)
    }

    override suspend fun saveLodging(t: SavedTrip, stay: TripPlace?, days: Map<String, TripPlace>) =
        snapshot("PUT", "teams/${t.id}/me/lodging", t.token) {
            put("stay", stay?.let { json.encodeToJsonElement(TripPlace.serializer(), it) } ?: JsonNull)
            putJsonObject("days") { days.forEach { (date, place) -> put(date, json.encodeToJsonElement(TripPlace.serializer(), place)) } }
        }

    override suspend fun saveScores(t: SavedTrip, scores: TripScores, join: Boolean) =
        snapshot("PUT", "teams/${t.id}/me/scores", t.token) {
            if (join) put("join", true)
            putJsonObject("days") {
                scores.days.forEach { (date, day) ->
                    putJsonObject(date) {
                        putTotals(day)
                        put("addedRuns", day.addedRuns)
                        put("addedDrop", day.addedDrop)
                    }
                }
            }
            putJsonObject("seasons") {
                scores.seasons.forEach { (year, season) ->
                    putJsonObject(year) {
                        put("days", season.days)
                        put("bestDrop", season.bestDrop)
                        put("bestDistance", season.bestDistance)
                        putTotals(season)
                    }
                }
            }
        }

    /** Written out one by one: the serializer leaves out zeros. */
    private fun JsonObjectBuilder.putTotals(score: DayScore) {
        put("runs", score.runs)
        put("drop", score.drop)
        put("distance", score.distance)
        put("time", score.time)
        put("speed", score.speed)
    }

    override suspend fun deleteScores(t: SavedTrip) = call("DELETE", "teams/${t.id}/me/scores", t.token, null, TripSnapshot.serializer())

    override suspend fun updateProfile(t: SavedTrip, profile: TeamProfile) {
        send("PUT", "teams/${t.id}/me", t.token, buildJsonObject { put("profile", profileJson(profile)) })
    }

    override suspend fun leave(t: SavedTrip) {
        send("DELETE", "teams/${t.id}/me", t.token, null)
    }

    override suspend fun delete(t: SavedTrip) {
        send("DELETE", "teams/${t.id}", t.token, null)
    }

    override suspend fun removeMember(t: SavedTrip, memberId: String) {
        send("DELETE", "teams/${t.id}/members/$memberId", t.token, null)
    }

    private fun JsonObjectBuilder.putDates(trip: TripSnapshot.Trip) {
        put("resort", trip.resort)
        put("start", trip.start)
        put("end", trip.end)
    }

    private suspend fun snapshot(method: String, path: String, token: String?, body: JsonObjectBuilder.() -> Unit) =
        call(method, path, token, buildJsonObject(body), TripSnapshot.serializer())

    private suspend fun <T> call(method: String, path: String, token: String?, body: JsonObject?, type: DeserializationStrategy<T>): T {
        val bytes = send(method, path, token, body)
        return runCatching { json.decodeFromString(type, bytes.decodeToString()) }
            // For example a hotel or lift Wi-Fi sign-in page answering instead of the service.
            .getOrElse { throw TeamApiException(TeamProblem.OFFLINE) }
    }

    private suspend fun send(method: String, path: String, token: String?, body: JsonObject?): ByteArray =
        callService("$baseUrl/$path", method, token, body) { code ->
            if (code == "changed") TripDayChangedException() else TeamApiException(teamProblemOf(code))
        }
}
