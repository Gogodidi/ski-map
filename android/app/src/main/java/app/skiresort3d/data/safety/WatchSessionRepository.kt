package app.skiresort3d.data.safety

import android.content.Context
import app.skiresort3d.BuildConfig
import app.skiresort3d.service.WatchReminderScheduler
import app.skiresort3d.ui.safety.readDeviceBatteryPct
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.util.TimeZone

interface WatchStorage {
    var session: WatchSession?
    var endings: List<WatchEnding>
}

/** Left out of backups (see res/xml): a restored phone must not act for this one. */
class DeviceWatchStorage(context: Context) : WatchStorage {
    private val prefs = context.applicationContext.getSharedPreferences("ski_resort_watch_session", Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true }

    override var session: WatchSession?
        get() = read<WatchSession>(SESSION)?.takeIf { it.isActive }
        set(value) = write(SESSION, value?.let { json.encodeToString(it) })

    override var endings: List<WatchEnding>
        get() = read<List<WatchEnding>>(ENDINGS).orEmpty()
        set(value) = write(ENDINGS, value.takeIf { it.isNotEmpty() }?.let { json.encodeToString(it) })

    private inline fun <reified T> read(key: String): T? =
        prefs.getString(key, null)?.let { runCatching { json.decodeFromString<T>(it) }.getOrNull() }

    private fun write(key: String, value: String?) = prefs.edit().putString(key, value).apply()

    private companion object {
        const val SESSION = "active_watch_session_json"
        const val ENDINGS = "watch_endings_json"
    }
}

/** How sending to family is going, so the person skiing knows what family can see. */
data class FamilySendState(
    /** When the service last confirmed anything; null until then. */
    val sentAtMs: Long? = null,
    /** When the phone was at the position family sees; null while they see none. */
    val positionAtMs: Long? = null,
    val failing: Boolean = false,
    /** A link was turned off here, but the service has not confirmed it yet. */
    val removing: Boolean = false,
    /** The service says the link no longer works, though it was not turned off here. */
    val ended: Boolean = false,
)

/**
 * The safety watch: a timer on this phone, and if wanted a link with which family sees the last
 * position on a web page. Only the last position is sent, never a route.
 *
 * @param api null in builds without the service: the watch is then only a timer.
 */
class WatchSessionRepository(
    private val storage: WatchStorage,
    private val api: FamilyWatchApi?,
    private val apiUrl: String,
    private val reminders: Reminders,
    private val batteryPct: () -> Int? = { null },
    private val timeZone: () -> String = { TimeZone.getDefault().id },
    private val now: () -> Long = System::currentTimeMillis,
) {
    interface Reminders {
        fun schedule(session: WatchSession)
        fun cancel()

        /** Turns links off as soon as there is a connection, also when the app is closed. */
        fun finishEndingsLater()
    }

    private val _activeSession = MutableStateFlow(storage.session)
    val activeSession: StateFlow<WatchSession?> = _activeSession.asStateFlow()

    private val _family = MutableStateFlow(FamilySendState(removing = storage.endings.isNotEmpty()))
    val family: StateFlow<FamilySendState> = _family.asStateFlow()

    private val sending = Mutex()
    private val ending = Mutex()

    @Volatile private var lastFix: WatchLastLocation? = null
    private var triedAtMs = 0L

    /** The state at the last answer: anything else is news and goes out at once. */
    private var sentSession: WatchSession? = null

    val canShare: Boolean get() = api != null
    val isSharing: Boolean get() = _activeSession.value?.family != null

    fun shareUrl(): String? = _activeSession.value?.family?.url(apiUrl)

    private fun save(session: WatchSession?) {
        _activeSession.value = session
        storage.session = session
    }

    @Synchronized
    private fun change(edit: (WatchSession) -> WatchSession): WatchSession? {
        val next = edit(_activeSession.value ?: return null)
        save(next)
        return next
    }

    fun startSession(
        skierName: String,
        resortName: String,
        expectedReturnAtMs: Long,
        bufferMinutes: Int,
        note: String,
        shareWithFamily: Boolean,
        localeCode: String = "",
    ): WatchSession {
        end(safe = false)
        val link = if (shareWithFamily && canShare) newLink() else null
        val session = WatchSession(
            token = FamilyLink.create().viewKey,
            skierName = skierName.trim().ifBlank { "Skier" },
            resortName = resortName.trim(),
            startedAtMs = now(),
            expectedReturnAtMs = expectedReturnAtMs,
            bufferMinutes = bufferMinutes.coerceIn(5, 180),
            note = note.trim().take(200),
            localeCode = localeCode,
            family = link,
        )
        save(session)
        reminders.schedule(session)
        return session
    }

    /** Every link is new: one that was turned off never works again. */
    private fun newLink(): FamilyLink {
        sentSession = null
        triedAtMs = 0
        lastFix = null
        _family.update { FamilySendState(removing = it.removing) }
        return FamilyLink.create()
    }

    fun startSharing() {
        if (!canShare || isSharing) return
        val link = newLink()
        change { it.copy(family = link) }
    }

    /** The timer goes on; the link stops working and the position is deleted. */
    suspend fun stopSharing() {
        dropLink()
        finishEndings()
    }

    /** The part of [stopSharing] that needs no connection. The rest follows on its own when there is one. */
    fun dropLink() {
        queueEnding(safe = false)
        change { it.copy(family = null, status = WatchSession.STATUS_ACTIVE) }
    }

    /** Ends the watch on this phone at once; [finishEndings] then tells the service. [safe]: family sees "back safely". */
    fun end(safe: Boolean) {
        queueEnding(safe)
        save(null)
        reminders.cancel()
    }

    /** Written down before the session forgets its link, so that the position is deleted whatever happens next. */
    @Synchronized
    private fun queueEnding(safe: Boolean) {
        val link = _activeSession.value?.family ?: return
        storage.endings += WatchEnding(link, safe, now())
        lastFix = null
        _family.value = FamilySendState(removing = true)
        reminders.finishEndingsLater()
    }

    /** @return false when some links still have to be turned off. */
    suspend fun finishEndings(): Boolean = ending.withLock {
        for (item in storage.endings) {
            // By then the service has deleted it on its own.
            val done = now() - item.sinceMs > ENDING_TTL_MS || try {
                api?.end(item.family, item.safe)
                true
            } catch (e: FamilyWatchException) {
                e.problem == FamilyWatchException.Problem.ENDED
            }
            if (done) synchronized(this) { storage.endings = storage.endings.filter { it.family != item.family } }
        }
        val done = storage.endings.isEmpty()
        _family.update { it.copy(removing = !done) }
        done
    }

    fun extendExpectedReturn(addMinutes: Int): WatchSession? = change {
        // The service takes at most a day ahead.
        val next = WatchSessionUtils.computeExtendedReturnMs(it.expectedReturnAtMs, now(), addMinutes)
        it.copy(expectedReturnAtMs = minOf(next, now() + MAX_AHEAD_MS))
    }?.also(reminders::schedule)

    fun setSos(on: Boolean): WatchSession? =
        change { it.copy(status = if (on) WatchSession.STATUS_SOS else WatchSession.STATUS_ACTIVE) }

    /** Keeps the fix for the next upload. Positions from before sharing began, such as at the hotel, are not sent. */
    fun updateLocation(location: WatchLastLocation) {
        if (!isSharing || now() - location.updatedAtMs > MAX_FIRST_FIX_AGE_MS) return
        if ((lastFix?.updatedAtMs ?: 0L) < location.updatedAtMs) lastFix = location
    }

    /**
     * Sends what family should see, if it is time: every minute, and at once when the plan changed or the
     * first position is in. Call it often. Nothing is sent for a watch that is only a timer.
     */
    suspend fun sync() {
        val api = api ?: return
        if (storage.endings.isNotEmpty()) finishEndings()
        sending.withLock {
            val session = _activeSession.value ?: return
            val link = session.family ?: return
            if (now() - session.expectedReturnAtMs >= KEEP_MS) {
                stopSharing()
                return
            }
            val fix = lastFix
            val state = _family.value
            val news = session != sentSession || (fix != null && state.positionAtMs == null)
            val waited = now() - triedAtMs
            if (waited in 0 until (if (news || state.failing) RETRY_MS else SEND_EVERY_MS) && triedAtMs != 0L) return
            triedAtMs = now()
            try {
                api.send(
                    link,
                    FamilyWatchUpdate(
                        name = session.skierName,
                        note = session.note,
                        timeZone = timeZone(),
                        dueInMs = session.expectedReturnAtMs - now(),
                        graceMinutes = session.bufferMinutes,
                        sos = session.isSos,
                        batteryPct = batteryPct(),
                        location = fix,
                        locationAgeMs = fix?.let { (now() - it.updatedAtMs).coerceIn(0, KEEP_MS) } ?: 0,
                    ),
                )
                if (_activeSession.value?.family != link) return
                sentSession = session
                _family.update { it.copy(sentAtMs = now(), positionAtMs = fix?.updatedAtMs, failing = false) }
            } catch (e: FamilyWatchException) {
                if (_activeSession.value?.family != link) return
                val ended = e.problem == FamilyWatchException.Problem.ENDED
                if (ended) change { it.copy(family = null) }
                _family.update { it.copy(failing = true, ended = ended) }
            }
        }
    }

    companion object {
        const val SEND_EVERY_MS = 60_000L
        const val RETRY_MS = 15_000L

        /** As on the service: how long after the planned return the link keeps working. */
        const val KEEP_MS = 24 * 60 * 60_000L
        private const val MAX_AHEAD_MS = KEEP_MS - 60_000L
        private const val MAX_FIRST_FIX_AGE_MS = 2 * 60_000L
        private const val ENDING_TTL_MS = 2 * KEEP_MS

        @Volatile private var instance: WatchSessionRepository? = null

        fun getInstance(context: Context): WatchSessionRepository {
            val appContext = context.applicationContext
            return instance ?: synchronized(this) {
                instance ?: WatchSessionRepository(
                    storage = DeviceWatchStorage(appContext),
                    api = BuildConfig.TEAM_API_URL.takeIf { it.isNotEmpty() }?.let(::FamilyWatchClient),
                    apiUrl = BuildConfig.TEAM_API_URL,
                    reminders = object : Reminders {
                        override fun schedule(session: WatchSession) = WatchReminderScheduler.schedule(appContext, session)
                        override fun cancel() = WatchReminderScheduler.cancel(appContext)
                        override fun finishEndingsLater() = WatchEndingWorker.schedule(appContext)
                    },
                    batteryPct = { readDeviceBatteryPct(appContext) },
                ).also { instance = it }
            }
        }
    }
}
