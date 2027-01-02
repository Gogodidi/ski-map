package app.skiresort3d.data.garmin

import android.content.Context
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.runInterruptible
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import java.io.ByteArrayInputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneOffset
import java.util.zip.ZipInputStream

/** A recording in someone's Garmin Connect account. */
@Serializable
data class GarminActivity(
    val activityId: Long,
    val activityName: String? = null,
    val activityType: Kind? = null,
    /** "2027-02-14 08:12:00", in UTC. */
    val startTimeGMT: String? = null,
    val duration: Double? = null,
    val elapsedDuration: Double? = null,
) {
    @Serializable
    data class Kind(val typeKey: String = "")

    /** Downhill and backcountry, on skis or a snowboard. Cross-country has no runs to count. */
    val isSkiing: Boolean
        get() {
            val key = activityType?.typeKey?.lowercase().orEmpty()
            return ("ski" in key || "snowboard" in key) && listOf("cross_country", "skate", "water", "jet").none { it in key }
        }

    /** From start to end in milliseconds, pauses included. */
    val span: LongRange?
        get() {
            val start = runCatching { LocalDateTime.parse(startTimeGMT!!.take(19).replace(' ', 'T')) }.getOrNull() ?: return null
            val startMs = start.toInstant(ZoneOffset.UTC).toEpochMilli()
            return startMs..startMs + (maxOf(duration ?: 0.0, elapsedDuration ?: 0.0, 0.0) * 1000).toLong()
        }

    /** [count] is how many the page held, readable or not. */
    class Page(val activities: List<GarminActivity>, val count: Int)

    companion object {
        private val json = Json { ignoreUnknownKeys = true }

        fun page(text: String): Page {
            val root = runCatching { json.parseToJsonElement(text) }.getOrNull()
            val items = root as? JsonArray ?: (root as? JsonObject)?.get("activityList") as? JsonArray
                ?: throw GarminException(GarminProblem.UNEXPECTED)
            return Page(items.mapNotNull { runCatching { json.decodeFromJsonElement(serializer(), it) }.getOrNull() }, items.size)
        }
    }
}

enum class GarminProblem {
    /** Mistyped, expired, or deleted in Garmin Connect. */
    BAD_KEY,
    TOO_MANY_REQUESTS,
    OFFLINE,
    UNEXPECTED,
}

class GarminException(val problem: GarminProblem) : Exception(problem.name)

interface GarminApi {
    suspend fun token(key: String): String
    suspend fun activities(token: String, from: LocalDate, to: LocalDate, start: Int, limit: Int): GarminActivity.Page

    /** A ZIP archive with the file that the watch wrote. */
    suspend fun download(token: String, id: Long): ByteArray
}

/** Garmin's Personal API: https://developer.garmin.com/gc-developer-program/personal/personal-api */
class GarminApiClient(private val baseUrl: String = "https://personal.connectapi.garmin.com") : GarminApi {
    override suspend fun token(key: String): String {
        val token = send("POST", "personalapitoken-service/personal-api/personal-api-key/token", "ApiKey $key").decodeToString().trim()
        // A JWT; a Wi-Fi sign-in page would be something else.
        if (token.split('.').size != 3 || token.any { it.isWhitespace() }) throw GarminException(GarminProblem.UNEXPECTED)
        return token
    }

    override suspend fun activities(token: String, from: LocalDate, to: LocalDate, start: Int, limit: Int) = GarminActivity.page(
        send(
            "GET",
            "activitylist-service/activities/search/activities?start=$start&limit=$limit&startDate=$from&endDate=$to",
            "Bearer $token",
        ).decodeToString(),
    )

    override suspend fun download(token: String, id: Long) = send("GET", "download-service/files/activity/$id", "Bearer $token")

    private suspend fun send(method: String, path: String, authorization: String): ByteArray = runInterruptible(Dispatchers.IO) {
        val connection = URL("$baseUrl/$path").openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = 15_000
            connection.readTimeout = 30_000
            connection.useCaches = false
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("Authorization", authorization)
            connection.setRequestProperty("Accept", "*/*")
            if (method == "POST") {
                connection.doOutput = true
                connection.setFixedLengthStreamingMode(0)
                connection.outputStream.close()
            }
            when (connection.responseCode) {
                in 200..299 -> connection.inputStream.use { it.readBytes() }
                401, 403 -> throw GarminException(GarminProblem.BAD_KEY)
                429 -> throw GarminException(GarminProblem.TOO_MANY_REQUESTS)
                else -> throw GarminException(GarminProblem.UNEXPECTED)
            }
        } catch (e: IOException) {
            throw GarminException(GarminProblem.OFFLINE)
        } finally {
            connection.disconnect()
        }
    }
}

enum class GarminImportOutcome {
    ADDED,
    /** The phone recorded that time too, and got the parts it lacked. */
    FILLED_IN,
    ALREADY_RECORDED,
    NOTHING_TO_SHOW,
    /** The phone is still recording that time. */
    WAITING,
}

interface GarminImporter {
    /** Whether the phone is still recording that time. Only its whole recording shows what it lacks. */
    fun mustWait(span: LongRange): Boolean
    suspend fun add(zip: ByteArray, activity: GarminActivity): GarminImportOutcome
}

/** The first track file in a ZIP archive with its name, or null without one. */
fun trackFileInZip(zip: ByteArray): Pair<String, ByteArray>? = ZipInputStream(ByteArrayInputStream(zip)).use { input ->
    generateSequence { input.nextEntry }
        .firstOrNull { it.name.substringAfterLast('.').lowercase() in setOf("fit", "tcx", "gpx") }
        ?.let { it.name.substringAfterLast('/') to input.readBytes() }
}

interface GarminStorage {
    var key: String?
    var lastSyncMs: Long

    /** Activities that are in the records or were. One that someone deleted here does not come back. */
    var done: Set<Long>
}

/** App-private and left out of backups: whoever has the key can read the account. */
class DeviceGarminStorage(context: Context) : GarminStorage {
    private val prefs = context.applicationContext.getSharedPreferences("garmin_v1", Context.MODE_PRIVATE)
    override var key: String?
        get() = prefs.getString("key", null)
        set(value) = prefs.edit().putString("key", value).apply()
    override var lastSyncMs: Long
        get() = prefs.getLong("lastSyncMs", 0L)
        set(value) = prefs.edit().putLong("lastSyncMs", value).apply()
    override var done: Set<Long>
        get() = prefs.getStringSet("done", null).orEmpty().mapNotNull { it.toLongOrNull() }.toSet()
        set(value) = prefs.edit().putStringSet("done", value.map { it.toString() }.toSet()).apply()
}

data class GarminResult(
    val added: Int = 0,
    val filledIn: Int = 0,
    val alreadyRecorded: Int = 0,
    val waiting: Int = 0,
    val unreadable: Int = 0,
)

data class GarminState(
    val isConnected: Boolean = false,
    val isSyncing: Boolean = false,
    val problem: GarminProblem? = null,
    val lastResult: GarminResult? = null,
    val lastSyncMs: Long = 0L,
)

/**
 * Brings the ski days that a Garmin watch recorded into the records, by way of the person's own
 * Garmin Connect account. Call it from one thread, such as the main one.
 */
class GarminConnect(
    private val api: GarminApi,
    private val importer: GarminImporter,
    private val storage: GarminStorage,
    private val now: () -> Long = System::currentTimeMillis,
    private val today: () -> LocalDate = LocalDate::now,
) {
    private val _state = MutableStateFlow(GarminState(isConnected = storage.key != null, lastSyncMs = storage.lastSyncMs))
    val state: StateFlow<GarminState> = _state.asStateFlow()
    private var token: String? = null
    private var lastTryMs: Long? = null

    /** Checks the key with Garmin before it is kept. */
    suspend fun connect(typed: String) {
        val key = typed.trim()
        if (key.isEmpty() || _state.value.isSyncing) return
        _state.update { it.copy(isSyncing = true, problem = null) }
        try {
            if (key.any { it !in '!'..'~' }) throw GarminException(GarminProblem.BAD_KEY)
            token = api.token(key)
            storage.key = key
            _state.update { it.copy(isConnected = true) }
        } catch (e: GarminException) {
            _state.update { it.copy(problem = e.problem) }
            return
        } finally {
            _state.update { it.copy(isSyncing = false) }
        }
        sync()
    }

    fun disconnect() {
        storage.key = null
        storage.lastSyncMs = 0L
        token = null
        lastTryMs = null
        // A sync that is still running ends by itself.
        _state.update { GarminState(isSyncing = it.isSyncing) }
    }

    suspend fun syncIfDue() {
        val state = _state.value
        if (!state.isConnected || state.problem == GarminProblem.BAD_KEY) return
        if (lastTryMs?.let { now() - it < AUTO_INTERVAL_MS } == true) return
        sync()
    }

    /** What had to wait for the phone's recording comes in now. */
    suspend fun recordingEnded() {
        if ((_state.value.lastResult?.waiting ?: 0) > 0) sync()
    }

    suspend fun sync() {
        val key = storage.key ?: return
        if (_state.value.isSyncing) return
        lastTryMs = now()
        _state.update { it.copy(isSyncing = true, problem = null) }
        var result = GarminResult()
        try {
            for (activity in skiing(key)) {
                if (activity.activityId in storage.done) continue
                val span = activity.span
                if (span != null && importer.mustWait(span)) {
                    result = result.copy(waiting = result.waiting + 1)
                    continue
                }
                val zip = withToken(key) { api.download(it, activity.activityId) }
                if (storage.key == null) return
                val outcome = try {
                    importer.add(zip, activity)
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    // One broken file must not hold up the others.
                    null
                }
                when (outcome) {
                    GarminImportOutcome.ADDED -> result = result.copy(added = result.added + 1)
                    GarminImportOutcome.ALREADY_RECORDED -> result = result.copy(alreadyRecorded = result.alreadyRecorded + 1)
                    GarminImportOutcome.FILLED_IN -> result = result.copy(filledIn = result.filledIn + 1)
                    GarminImportOutcome.WAITING -> result = result.copy(waiting = result.waiting + 1)
                    GarminImportOutcome.NOTHING_TO_SHOW -> Unit
                    null -> result = result.copy(unreadable = result.unreadable + 1)
                }
                if (outcome != null && outcome != GarminImportOutcome.WAITING) {
                    storage.done += activity.activityId
                }
            }
            if (storage.key == null) return
            storage.lastSyncMs = now()
            _state.update { it.copy(lastSyncMs = storage.lastSyncMs, lastResult = result) }
        } catch (e: GarminException) {
            if (storage.key != null) _state.update { it.copy(problem = e.problem, lastResult = result) }
        } finally {
            _state.update { it.copy(isSyncing = false) }
        }
    }

    /** This season's, oldest first. */
    private suspend fun skiing(key: String): List<GarminActivity> {
        val today = today()
        val found = mutableListOf<GarminActivity>()
        var start = 0
        do {
            // To tomorrow: where the watch is, it may be a day later than here.
            val page = withToken(key) { api.activities(it, seasonStart(today), today.plusDays(1), start, PAGE_SIZE) }
            found += page.activities
            start += PAGE_SIZE
        } while (page.count >= PAGE_SIZE)
        return found.filter { it.isSkiing }.sortedBy { it.startTimeGMT.orEmpty() }
    }

    /** Tokens last a day, and less when the key itself runs out. */
    private suspend fun <T> withToken(key: String, call: suspend (String) -> T): T {
        token?.let { known ->
            try {
                return call(known)
            } catch (e: GarminException) {
                if (e.problem != GarminProblem.BAD_KEY) throw e
                token = null
            }
        }
        val fresh = api.token(key)
        token = fresh
        return call(fresh)
    }

    companion object {
        const val KEY_PAGE = "https://connect.garmin.com/app/settings/personalApiToken"
        private const val PAGE_SIZE = 100
        private const val AUTO_INTERVAL_MS = 15 * 60_000L

        fun seasonStart(today: LocalDate): LocalDate = LocalDate.of(if (today.monthValue >= 9) today.year else today.year - 1, 9, 1)
    }
}
