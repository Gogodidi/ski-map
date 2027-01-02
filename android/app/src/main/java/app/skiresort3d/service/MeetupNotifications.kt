package app.skiresort3d.service

import android.app.ActivityManager
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.skiresort3d.MainActivity
import app.skiresort3d.R
import app.skiresort3d.data.team.AzureTeamBackend
import app.skiresort3d.data.team.Meetup
import app.skiresort3d.data.team.MeetupCenter
import app.skiresort3d.data.team.MeetupNews
import app.skiresort3d.data.team.MeetupState
import app.skiresort3d.data.team.PushAddress
import app.skiresort3d.data.team.TeamBackendFactory
import app.skiresort3d.data.team.TeamConnection
import app.skiresort3d.ui.team.MeetupStrings
import app.skiresort3d.ui.team.meetupStringsFor
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

/** Reminders of meeting points: alarms of this phone, so they ring without a connection and with the app closed. */
object MeetupAlarms {
    /** The alarms that should exist: when, and for which meeting point and version of its time. */
    data class Alarm(val id: String, val atTime: Boolean, val ringAt: Long)

    fun due(state: MeetupState, now: Long): List<Alarm> = state.shown.filter { it.concerns(state.me) }.flatMap { m ->
        listOf(Alarm(m.id, false, m.at - MeetupCenter.REMIND_BEFORE_MS), Alarm(m.id, true, m.at))
    }.filter { it.ringAt > now }

    fun set(context: Context, state: MeetupState, now: Long = System.currentTimeMillis()) {
        val manager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val wanted = due(state, now)
        val keys = wanted.map { key(it.id, it.atTime) }.toSet()
        for (old in prefs.getStringSet("set", emptySet()).orEmpty() - keys) {
            manager.cancel(intent(context, old.substringBefore('/'), old.endsWith("/now")))
        }
        for (alarm in wanted) ring(manager, alarm.ringAt, intent(context, alarm.id, alarm.atTime))
        prefs.edit().putStringSet("set", keys).apply()
        MeetupNotifier.clearOldReminders(context, state)
    }

    private fun ring(manager: AlarmManager, at: Long, what: PendingIntent) {
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
        try {
            if (exact) return manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, what)
        } catch (_: SecurityException) {
            // The permission went away in this moment: a few minutes late is better than not at all.
        }
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, what)
    }

    private fun key(id: String, atTime: Boolean) = "$id/${if (atTime) "now" else "soon"}"

    private fun intent(context: Context, id: String, atTime: Boolean) = PendingIntent.getBroadcast(
        context,
        0,
        // The address tells alarms apart; extras alone would not.
        Intent(context, MeetupReceiver::class.java).setAction(MeetupReceiver.REMIND).setData(Uri.parse("skimeet:${key(id, atTime)}")),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private const val PREFS = "meetup_alarms"
}

class MeetupReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val app = context.applicationContext
        val backend = TeamBackendFactory.create(app)
        val center = backend.meetups ?: return
        when (intent?.action) {
            // Alarms do not survive a restart or an update.
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED, Intent.ACTION_TIME_CHANGED -> center.remindAgain()
            REMIND -> {
                val (id, kind) = intent.data?.schemeSpecificPart.orEmpty().split('/').takeIf { it.size == 2 } ?: return
                val state = center.state.value
                // Asked again here: it may have been cancelled or moved since the alarm was set.
                val meetup = state.shown.firstOrNull { it.id == id && it.concerns(state.me) } ?: return
                MeetupNotifier.remind(app, meetup, atTime = kind == "now")
            }
            ANSWER -> {
                val id = intent.data?.schemeSpecificPart.orEmpty().substringBefore('/')
                center.answer(id, yes = intent.data?.schemeSpecificPart.orEmpty().endsWith("/yes"))
                MeetupNotifier.dismiss(app, id)
                TeamSyncWorker.schedule(app)
                val pending = goAsync()
                CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
                    try {
                        withTimeoutOrNull(8_000L) { (backend as? AzureTeamBackend)?.syncOnce() }
                    } finally {
                        pending.finish()
                    }
                }
            }
        }
    }

    companion object {
        const val REMIND = "app.skiresort3d.MEETUP_REMIND"
        const val ANSWER = "app.skiresort3d.MEETUP_ANSWER"
    }
}

object MeetupNotifier {
    private const val NEWS = "meetup_news"
    private const val REMINDER = "meetup_reminder"
    private const val NEWS_ID = 5201
    private const val REMINDER_ID = 5202
    private const val AT = "meetup_at"

    fun enabled(context: Context) = NotificationManagerCompat.from(context).areNotificationsEnabled()

    fun tell(context: Context, news: MeetupNews, state: MeetupState) {
        val t = meetupStringsFor(TeamPush.language(context))
        val m = news.meetup
        fun name(id: String) = state.names[id]?.ifBlank { null } ?: t.someone
        // The open app asks for the answer itself.
        if (news is MeetupNews.Invited && isOpen()) return
        val title = when (news) {
            is MeetupNews.Invited -> t.newsInvited(name(m.by))
            is MeetupNews.Changed -> t.newsChanged(name(m.by))
            is MeetupNews.Cancelled -> t.newsCancelled(name(m.by))
            is MeetupNews.Answered -> if (news.yes) t.newsYes(name(news.who)) else t.newsNo(name(news.who))
        }
        val note = note(context, NEWS, t.channelNews, t, m, title)
        if (news is MeetupNews.Invited) {
            note.addAction(0, t.accept, answer(context, m.id, "yes")).addAction(0, t.decline, answer(context, m.id, "no"))
        }
        // One per meeting point, so that the newest state replaces what is out of date. Each answer stands alone.
        show(context, if (news is MeetupNews.Answered) "${m.id}/${news.who}" else m.id, NEWS_ID, note)
    }

    fun remind(context: Context, meetup: Meetup, atTime: Boolean) {
        val t = meetupStringsFor(TeamPush.language(context))
        val minutes = ((meetup.at - System.currentTimeMillis() + 59_999) / 60_000).toInt()
        val title = if (atTime || minutes <= 0) t.remindNow else t.remindSoon(minutes)
        val note = note(context, REMINDER, t.channelReminder, t, meetup, title)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setOnlyAlertOnce(false)
            .addExtras(Bundle().apply { putLong(AT, meetup.at) })
        show(context, meetup.id, REMINDER_ID, note)
    }

    /** A reminder that already rang must not stay when its meeting point is cancelled or moved. */
    fun clearOldReminders(context: Context, state: MeetupState) {
        val manager = context.getSystemService(NotificationManager::class.java)
        val times = state.shown.filter { it.concerns(state.me) }.associate { it.id to it.at }
        for (note in manager.activeNotifications.filter { it.id == REMINDER_ID }) {
            if (times[note.tag] != note.notification.extras.getLong(AT)) manager.cancel(note.tag, REMINDER_ID)
        }
    }

    fun openSettings(context: Context) {
        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        runCatching { context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
    }

    fun dismiss(context: Context, id: String) = NotificationManagerCompat.from(context).cancel(id, NEWS_ID)

    private fun note(context: Context, channel: String, channelName: String, t: MeetupStrings, m: Meetup, title: String): NotificationCompat.Builder {
        context.getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(channel, channelName, NotificationManager.IMPORTANCE_HIGH))
        val text = "${t.moment(m.at)}　${m.place.name}"
        return NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(
                PendingIntent.getActivity(
                    context,
                    0,
                    Intent(context, MainActivity::class.java).setAction(OPEN).setData(Uri.parse("skimeet:${m.id}")),
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
                ),
            )
    }

    private fun answer(context: Context, id: String, answer: String) = PendingIntent.getBroadcast(
        context,
        0,
        Intent(context, MeetupReceiver::class.java).setAction(MeetupReceiver.ANSWER).setData(Uri.parse("skimeet:$id/$answer")),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun show(context: Context, tag: String, id: Int, note: NotificationCompat.Builder) {
        try {
            NotificationManagerCompat.from(context).notify(tag, id, note.build())
        } catch (_: SecurityException) {
            // Notifications are switched off. The Team tab says so.
        }
    }

    private fun isOpen(): Boolean {
        val info = ActivityManager.RunningAppProcessInfo()
        ActivityManager.getMyMemoryState(info)
        return info.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
    }

    /** Opens the app at one meeting point. */
    const val OPEN = "app.skiresort3d.MEETUP_OPEN"
}

/** Push messages carry nothing but "ask the service". Without google-services.json in the build there are none. */
object TeamPush {
    private const val PREFS = "team_push"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** The language chosen in the app, for notifications written while it is closed. */
    fun language(context: Context): String = prefs(context).getString("lang", null) ?: Locale.getDefault().toLanguageTag()

    fun setLanguage(context: Context, localeCode: String) = prefs(context).edit().putString("lang", localeCode).apply()

    /** Once for each team: true the first time, so the question about notifications does not come back at every start. */
    fun isFirstAsk(context: Context, teamId: String): Boolean {
        if (prefs(context).getString("asked", null) == teamId) return false
        prefs(context).edit().putString("asked", teamId).apply()
        return true
    }

    fun setToken(context: Context, token: String) = prefs(context).edit().putString("token", token).apply()

    fun address(context: Context): PushAddress? {
        val token = prefs(context).getString("token", null) ?: return null
        val lang = language(context).lowercase().let { if (it.startsWith("zh")) "zh" else if (it.startsWith("ja")) "ja" else if (it.startsWith("fr")) "fr" else "en" }
        return PushAddress(token, lang, TimeZone.getDefault().id)
    }

    /** Asks Google for this phone's address. It arrives a moment later and goes along with the next sync. */
    fun start(context: Context) {
        val app = context.applicationContext
        if (FirebaseApp.getApps(app).isEmpty()) return
        FirebaseMessaging.getInstance().token.addOnSuccessListener { setToken(app, it) }
    }

    /** Something has changed: a few seconds are enough to fetch it, and otherwise it is done once there is a connection. */
    suspend fun fetch(context: Context, sosFrom: String? = null, call: String? = null) {
        val backend = TeamBackendFactory.create(context) as? AzureTeamBackend ?: return
        val answered = withTimeoutOrNull(12_000L) { backend.syncOnce() } != null && backend.connection.value == TeamConnection.ONLINE
        if (answered) return
        // A call for help is told even when the service can't be asked. Its end, "<time>-end", waits for the service.
        val sosAt = call?.toLongOrNull()
        if (sosFrom != null && sosAt != null) backend.heardCall(sosFrom, sosAt)
        TeamSyncWorker.schedule(context)
    }
}

/** Sends what was done without a connection, and fetches news, also when the app is not opened again. */
class TeamSyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val backend = TeamBackendFactory.create(applicationContext) as? AzureTeamBackend ?: return Result.success()
        backend.syncOnce()
        val done = backend.currentTeam.value == null ||
            (backend.meetups?.hasWaiting != true && backend.connection.value == TeamConnection.ONLINE)
        return if (done) Result.success() else Result.retry()
    }

    companion object {
        fun schedule(context: Context) {
            val request = OneTimeWorkRequestBuilder<TeamSyncWorker>()
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.LINEAR, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork("team-sync", ExistingWorkPolicy.REPLACE, request)
        }
    }
}
