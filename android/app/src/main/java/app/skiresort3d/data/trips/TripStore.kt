package app.skiresort3d.data.trips

import android.content.Context
import app.skiresort3d.data.team.TeamApiException
import app.skiresort3d.data.team.TeamProblem
import app.skiresort3d.data.team.TeamProfile
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json

interface TripStorage {
    var trips: String?
    var shareScores: Boolean
    var scoresExplained: Boolean
}

/** Whoever is in a trip shares totals with the others in it, once they have been told, unless they turn it off. */
data class ScoreSharing(val on: Boolean, val explained: Boolean)

/** App-private and left out of backups, like the team: whoever has the token is that member. */
class DeviceTripStorage(context: Context) : TripStorage {
    private val prefs = context.applicationContext.getSharedPreferences("trips_v1", Context.MODE_PRIVATE)
    override var trips: String?
        get() = prefs.getString("trips", null)
        set(value) = prefs.edit().putString("trips", value).apply()
    override var shareScores: Boolean
        get() = prefs.getBoolean("share_scores", true)
        set(value) = prefs.edit().putBoolean("share_scores", value).apply()
    override var scoresExplained: Boolean
        get() = prefs.getBoolean("scores_explained", false)
        set(value) = prefs.edit().putBoolean("scores_explained", value).apply()
}

/**
 * The ski trips this phone is in. Every change goes to the service first, so what is shown is what the
 * group sees; without a signal the last known plan stays readable. Calls throw [TeamApiException].
 */
class TripStore(
    private val api: TripApi,
    private val storage: TripStorage,
    private val profile: () -> TeamProfile,
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val type = ListSerializer(SavedTrip.serializer())
    private val calls = Mutex()
    private val _trips = MutableStateFlow(
        storage.trips?.let { runCatching { json.decodeFromString(type, it) }.getOrNull() }.orEmpty().filter { it.snapshot.trip != null },
    )
    val trips: StateFlow<List<SavedTrip>> = _trips.asStateFlow()
    private val _sharing = MutableStateFlow(ScoreSharing(storage.shareScores, storage.scoresExplained))
    val sharing: StateFlow<ScoreSharing> = _sharing.asStateFlow()

    /** @param on null leaves it as it is: the person has only read what is shared. */
    fun scoresExplained(on: Boolean? = null) {
        on?.let { storage.shareScores = it }
        storage.scoresExplained = true
        _sharing.value = ScoreSharing(storage.shareScores, explained = true)
    }

    fun trip(id: String?): SavedTrip? = _trips.value.firstOrNull { it.id == id }

    suspend fun invite(code: String): TripInvite = api.invite(code)

    /** @return the trip's id */
    suspend fun create(name: String, trip: TripSnapshot.Trip): String = calls.withLock { enter(profile()) { api.create(name, trip, it) } }

    suspend fun join(code: String): String = calls.withLock {
        _trips.value.firstOrNull { it.code == code }?.id ?: enter(profile()) { api.join(code, it) }
    }

    private suspend fun enter(profile: TeamProfile, request: suspend (TeamProfile) -> TripSnapshot): String {
        val snapshot = request(profile)
        val token = snapshot.token ?: throw TeamApiException(TeamProblem.FAILED)
        if (snapshot.trip == null) throw TeamApiException(TeamProblem.FAILED)
        val saved = SavedTrip(snapshot.team.id, snapshot.me, token, snapshot.copy(token = null), profile.hashCode())
        save(_trips.value + saved)
        // The answer to joining has no days yet. This also tells the service that its answer arrived.
        runCatching { put(saved, api.get(saved)) }
        return saved.id
    }

    /** @return ids of trips that are gone, or that this phone was removed from. */
    suspend fun refresh(): List<String> = calls.withLock {
        val gone = mutableListOf<String>()
        var offline: TeamApiException? = null
        for (trip in _trips.value) {
            try {
                val profile = profile()
                if (profile.name.isNotBlank() && profile.hashCode() != trip.profileKey) {
                    api.updateProfile(trip, profile)
                    save(_trips.value.map { if (it.id == trip.id) it.copy(profileKey = profile.hashCode()) else it })
                }
                put(trip, api.get(trip))
            } catch (e: TeamApiException) {
                if (e.problem == TeamProblem.NOT_MEMBER) {
                    drop(trip.id)
                    gone += trip.id
                } else {
                    offline = e
                }
            }
        }
        offline?.let { throw it }
        gone
    }

    suspend fun change(id: String, name: String, trip: TripSnapshot.Trip) = update(id) { api.change(it, name, trip) }

    suspend fun saveDay(id: String, date: String, day: TripDay) = update(id) {
        try {
            api.saveDay(it, date, day)
        } catch (e: TripDayChangedException) {
            // Show what the other person wrote before anyone replaces it.
            runCatching { put(it, api.get(it)) }
            throw e
        }
    }

    /** What changed of a day and of where I stay that night. */
    suspend fun saveDay(id: String, date: String, before: TripDay, day: TripDay, night: TripPlace?) {
        // The night first: it can be sent twice, while the day would then count as changed by someone else.
        if (night != trip(id)?.me?.stays?.get(date)) saveLodging(id, night, date)
        if (day != before) saveDay(id, date, day)
    }

    /** @param date null for the whole trip, otherwise only that night. */
    suspend fun saveLodging(id: String, place: TripPlace?, date: String? = null) = update(id) {
        val me = it.me ?: throw TeamApiException(TeamProblem.NOT_MEMBER)
        if (date == null) api.saveLodging(it, place, me.stays)
        else api.saveLodging(it, me.stay, if (place == null) me.stays - date else me.stays + (date to place))
    }

    /**
     * Brings what the service has in line with this phone: the totals where they changed, or nothing when
     * sharing is off. What fails is done the next time.
     * @return false when something failed
     */
    suspend fun syncScores(scoresOf: (SavedTrip) -> TripScores): Boolean = calls.withLock {
        var done = true
        for (trip in _trips.value) {
            val (on, explained) = _sharing.value
            val sent = trip.me?.let { me -> me.scores?.let { TripScores(it, me.seasons) } }
            val scores = if (on && explained) scoresOf(trip) else null
            if (scores == sent || (scores == null && on)) continue
            try {
                put(trip, if (scores == null) api.deleteScores(trip) else api.saveScores(trip, scores, join = sent == null))
            } catch (_: TeamApiException) {
                // A trip that is gone is dropped by the next refresh, which also tells the person.
                done = false
            }
        }
        done
    }

    suspend fun removeMember(id: String, memberId: String) = update(id) {
        api.removeMember(it, memberId)
        api.get(it)
    }

    suspend fun leave(id: String) = end(id) { api.leave(it) }

    suspend fun delete(id: String) = end(id) { api.delete(it) }

    private suspend fun end(id: String, request: suspend (SavedTrip) -> Unit) = calls.withLock {
        val trip = trip(id) ?: return@withLock
        try {
            request(trip)
        } catch (e: TeamApiException) {
            if (e.problem != TeamProblem.NOT_MEMBER) throw e
        }
        drop(id)
    }

    private suspend fun update(id: String, request: suspend (SavedTrip) -> TripSnapshot) = calls.withLock {
        val trip = trip(id) ?: throw TeamApiException(TeamProblem.NOT_MEMBER)
        try {
            put(trip, request(trip))
        } catch (e: TeamApiException) {
            if (e.problem == TeamProblem.NOT_MEMBER) drop(id)
            throw e
        }
    }

    private fun put(trip: SavedTrip, snapshot: TripSnapshot) {
        if (snapshot.trip == null) return
        save(_trips.value.map { if (it.id == trip.id) it.copy(snapshot = snapshot.copy(token = null)) else it })
    }

    private fun drop(id: String) = save(_trips.value.filterNot { it.id == id })

    private fun save(trips: List<SavedTrip>) {
        _trips.value = trips
        storage.trips = json.encodeToString(type, trips)
    }
}
