package app.skiresort3d.data.repository

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject

/** The route being skied today, as the map page saved it. The app reads only what its shortcut shows. */
data class LiveDayRoute(
    val title: String,
    val resortId: String,
    /** After this moment (ms since 1970) the day is over. */
    val untilMs: Long,
    val now: String,
    val next: String,
) {
    /** "Transarc → Arpette"; the route's own name when the map has not said where you are yet. */
    val line: String
        get() = listOf(now, next).filter { it.isNotBlank() }.joinToString(" → ").ifBlank { title }
}

/**
 * Keeps a copy of the routes planned on the map page. A WebView can lose its own storage, and a route
 * planned at home has to be there on the mountain. The page owns the format, so the text is kept as it is.
 */
class DayRouteRepository private constructor(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("day_routes", Context.MODE_PRIVATE)

    var json: String? = prefs.getString(KEY, null)
        private set

    private val _text = MutableStateFlow(json)

    /** The page's own text, for who wants to read more of it than [live]. */
    val text: StateFlow<String?> = _text.asStateFlow()

    private val _live = MutableStateFlow(json?.let(::readLiveDayRoute))
    val live: StateFlow<LiveDayRoute?> = _live.asStateFlow()

    fun save(newJson: String) {
        if (!isDayRouteStore(newJson)) return
        json = newJson
        _text.value = newJson
        prefs.edit().putString(KEY, newJson).apply()
        _live.value = readLiveDayRoute(newJson)
    }

    companion object {
        private const val KEY = "json"

        @Volatile
        private var instance: DayRouteRepository? = null

        fun getInstance(context: Context): DayRouteRepository =
            instance ?: synchronized(this) {
                instance ?: DayRouteRepository(context).also { instance = it }
            }
    }
}

internal fun isDayRouteStore(json: String): Boolean =
    runCatching { JSONObject(json).getLong("savedAt") }.isSuccess

internal fun readLiveDayRoute(json: String): LiveDayRoute? = runCatching {
    val live = JSONObject(json).getJSONObject("live")
    LiveDayRoute(
        title = live.optString("title"),
        resortId = live.getString("resortId"),
        untilMs = live.getLong("until"),
        now = live.optString("now"),
        next = live.optString("next"),
    )
}.getOrNull()
