package app.skiresort3d.data.trips

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/** Somewhere to stay. The same shape as the map uses. */
@Serializable
data class TripPlace(val id: String? = null, val name: String, val lat: Double, val lon: Double)

@Serializable
data class TripRouteStop(
    val kind: String,
    val name: String = "",
    /** As the map counts it: blue is 1.5. */
    val level: Double = 0.0,
    val ids: List<String> = emptyList(),
    val at: String? = null,
)

/** A route planned on the map. Inside a trip it has no start and end: those are where its author stays. */
@Serializable
data class TripRoute(
    val id: String,
    val name: String = "",
    val resortId: String,
    val stops: List<TripRouteStop> = emptyList(),
    val start: TripPlace? = null,
    val end: TripPlace? = null,
    val createdAt: Long = 0L,
    val updatedAt: Long = 0L,
)

@Serializable
private data class SavedRoutes(val routes: List<TripRoute> = emptyList())

private val routesJson = Json { ignoreUnknownKeys = true; coerceInputValues = true }

/** The routes that the map page saved on this phone, the latest first. */
fun savedRoutes(json: String?): List<TripRoute> =
    json?.let { runCatching { routesJson.decodeFromString(SavedRoutes.serializer(), it).routes }.getOrNull() }.orEmpty()
        .sortedByDescending { it.updatedAt }

fun TripRoute.toJson(): String = routesJson.encodeToString(TripRoute.serializer(), this)

/** "Transarc → Arpette", or the name that the person gave it. */
val TripRoute.stopNames: String get() = stops.map { it.name }.filter { it.isNotBlank() }.joinToString(" → ")
val TripRoute.title: String get() = name.ifBlank { stopNames }

/** What the group plans for one day. */
@Serializable
data class TripDay(
    val note: String = "",
    val route: TripRoute? = null,
    val by: String = "",
    /** Goes back with a change, so that nobody replaces a plan they have not seen. */
    val rev: Int = 0,
)

/** The totals of one day on the leaderboard, vertical in metres. What was filled in by hand stays apart. */
@Serializable
data class DayScore(val runs: Int = 0, val drop: Int = 0, val addedRuns: Int = 0, val addedDrop: Int = 0) {
    operator fun plus(other: DayScore) =
        DayScore(runs + other.runs, drop + other.drop, addedRuns + other.addedRuns, addedDrop + other.addedDrop)

    companion object {
        /** The service takes no more than this for a day. */
        const val MAX_RUNS = 500
        const val MAX_DROP_M = 50_000
    }
}

/** What the service in `/server` knows about a trip. */
@Serializable
data class TripSnapshot(
    val me: String,
    val token: String? = null,
    val team: Team,
    val trip: Trip? = null,
    val members: List<Member> = emptyList(),
) {
    @Serializable
    data class Team(val id: String, val code: String, val name: String, val captainId: String)

    /** Dates are calendar days at the resort: `2027-02-13`. */
    @Serializable
    data class Trip(val resort: String, val start: String, val end: String, val days: Map<String, TripDay> = emptyMap())

    @Serializable
    data class Member(
        val id: String,
        val name: String,
        val color: String,
        val emoji: String = "",
        val photo: String = "",
        val stay: TripPlace? = null,
        val stays: Map<String, TripPlace> = emptyMap(),
        /** By date. null: does not take part in the leaderboard. */
        val scores: Map<String, DayScore>? = null,
    ) {
        fun stayOn(date: LocalDate): TripPlace? = stays[date.toString()] ?: stay
    }
}

/** A trip on this phone: the way in, and what the service last said, which also serves without a signal. */
@Serializable
data class SavedTrip(
    val id: String,
    val memberId: String,
    val token: String,
    val snapshot: TripSnapshot,
    /** The name and avatar that the group has, to tell when they have to be sent again. */
    val profileKey: Int = 0,
) {
    private val trip get() = checkNotNull(snapshot.trip)
    val name: String get() = snapshot.team.name
    val code: String get() = snapshot.team.code
    val resortId: String get() = trip.resort
    val start: LocalDate get() = LocalDate.parse(trip.start)
    val end: LocalDate get() = LocalDate.parse(trip.end)
    val members: List<TripSnapshot.Member> get() = snapshot.members
    val me: TripSnapshot.Member? get() = members.firstOrNull { it.id == memberId }
    val isCaptain: Boolean get() = snapshot.team.captainId == memberId
    val dates: List<LocalDate> get() = (0..ChronoUnit.DAYS.between(start, end)).map { start.plusDays(it) }
    fun day(date: LocalDate): TripDay = trip.days[date.toString()] ?: TripDay()
    fun isOver(today: LocalDate): Boolean = end < today
}

/** Shown before joining: no names of people. */
@Serializable
data class TripInvite(val trip: TripSnapshot.Trip? = null, val name: String = "", val members: Int = 0)

/** Trips that are on or still to come, the next one first; then the ones that are over, the latest first. */
fun List<SavedTrip>.inOrder(today: LocalDate): List<SavedTrip> {
    val (over, ahead) = partition { it.isOver(today) }
    return ahead.sortedBy { it.start } + over.sortedByDescending { it.start }
}
