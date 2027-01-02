package app.skiresort3d.data.trips

import android.content.Context
import app.skiresort3d.data.db.TrackPointEntity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import java.time.LocalDate
import kotlin.math.cos
import kotlin.math.hypot

/**
 * Runs and lifts that someone filled in for a day because the phone did not record them.
 * The map works out the numbers; they never join the recorded ones. [stops] is the map's own format.
 */
@Serializable
data class AddedDay(
    val date: String,
    val stops: JsonArray = JsonArray(emptyList()),
    val runs: Int = 0,
    val lifts: Int = 0,
    val distanceM: Double = 0.0,
    val dropM: Double = 0.0,
)

/** Kept on this phone only, like the recordings. */
class AddedDays(private val load: () -> Map<String, String>, private val store: (String, String?) -> Unit) {
    private val json = Json { ignoreUnknownKeys = true }
    private val _days = MutableStateFlow(load().mapNotNull { (key, text) -> parse(text)?.let { key to it } }.toMap())

    /** By [key]. */
    val days: StateFlow<Map<String, AddedDay>> = _days.asStateFlow()

    fun changed(resortId: String, text: String) {
        val day = parse(text) ?: return
        val key = key(resortId, day.date)
        _days.value = if (day.stops.isEmpty()) _days.value - key else _days.value + (key to day)
        store(key, text.takeIf { day.stops.isNotEmpty() })
    }

    private fun parse(text: String): AddedDay? =
        runCatching { json.decodeFromString(AddedDay.serializer(), text).also { LocalDate.parse(it.date) } }.getOrNull()

    companion object {
        fun key(resortId: String, date: String) = "$resortId|$date"

        fun onDevice(context: Context): AddedDays {
            val prefs = context.applicationContext.getSharedPreferences("skied_added", Context.MODE_PRIVATE)
            return AddedDays(
                load = { prefs.all.mapNotNull { (key, value) -> (value as? String)?.let { key to it } }.toMap() },
                store = { key, text -> prefs.edit().putString(key, text).apply() },
            )
        }
    }
}

/** One day for the map to show and fill in, or with no [date] a whole trip to look at. */
fun skiedJson(title: String, date: LocalDate?, tracks: List<List<TrackPointEntity>>, added: List<AddedDay>): String {
    val apartM = if (date != null) 12.0 else 30.0
    return buildJsonObject {
        put("title", title)
        date?.let { put("date", it.toString()) }
        putJsonArray("tracks") {
            tracks.flatMap(::atPauses).forEach { part ->
                addJsonArray {
                    thinned(part, apartM).forEach { (lat, lon) ->
                        addJsonArray {
                            add(lat)
                            add(lon)
                        }
                    }
                }
            }
        }
        putJsonArray("added") { added.forEach { day -> day.stops.forEach { add(it) } } }
    }.toString()
}

/** Where someone paused, the way in between is not known. */
private fun atPauses(points: List<TrackPointEntity>): List<List<TrackPointEntity>> {
    val parts = mutableListOf<MutableList<TrackPointEntity>>()
    points.forEach { point ->
        if (parts.isEmpty() || point.isPauseResumeBreak) parts += mutableListOf<TrackPointEntity>()
        parts.last() += point
    }
    return parts
}

private fun thinned(points: List<TrackPointEntity>, apartM: Double): List<Pair<Double, Double>> {
    val kept = mutableListOf<Pair<Double, Double>>()
    points.forEach { point ->
        val last = kept.lastOrNull()
        val far = last == null ||
            hypot((point.lat - last.first) * 110_950, (point.lon - last.second) * 111_320 * cos(Math.toRadians(point.lat))) >= apartM
        // Five decimals are about a metre
        if (far) kept += round5(point.lat) to round5(point.lon)
    }
    return kept
}

private fun round5(value: Double) = Math.round(value * 1e5) / 1e5
