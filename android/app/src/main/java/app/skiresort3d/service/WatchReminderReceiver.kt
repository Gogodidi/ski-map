package app.skiresort3d.service

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import app.skiresort3d.MainActivity
import app.skiresort3d.R
import app.skiresort3d.data.safety.WatchSession
import app.skiresort3d.data.safety.WatchSessionRepository
import app.skiresort3d.data.safety.WatchSessionUtils
import app.skiresort3d.ui.safety.familyStringsFor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object WatchReminderScheduler {
    private const val REQUEST_CODE_REMINDER = 5101
    private const val REQUEST_CODE_REMINDER_IDLE = 5106
    private const val REQUEST_CODE_DUE = 5107
    private const val REQUEST_CODE_DUE_IDLE = 5108

    /** The shortest window Android allows without the exact-alarm permission. */
    private const val REMINDER_WINDOW_MS = 10 * 60_000L

    fun schedule(context: Context, session: WatchSession, nowMs: Long = System.currentTimeMillis()) {
        val triggerAtMs = WatchSessionUtils.computeReminderTriggerMs(
            expectedReturnAtMs = session.expectedReturnAtMs,
            nowMs = nowMs,
        )
        cancel(context)

        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        // On its own, setAndAllowWhileIdle may come up to an hour late, after the planned return. The window
        // keeps the reminder before it; the other alarm is for a phone in deep sleep, where windows wait.
        for ((at, windowCode, idleCode) in listOf(
            Triple(triggerAtMs, REQUEST_CODE_REMINDER, REQUEST_CODE_REMINDER_IDLE),
            Triple(session.expectedReturnAtMs, REQUEST_CODE_DUE, REQUEST_CODE_DUE_IDLE),
        )) {
            if (at == null || at <= nowMs) continue
            fun reminder(requestCode: Int) =
                buildReminderPendingIntent(context, requestCode, session.token, session.expectedReturnAtMs)
            runCatching { am.setWindow(AlarmManager.RTC_WAKEUP, at, REMINDER_WINDOW_MS, reminder(windowCode)) }
            runCatching { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, reminder(idleCode)) }
        }
    }

    /** Whichever alarm comes first shows the reminder, and the other one is dropped. [dueToo]: also those at the planned return. */
    fun cancelAlarms(context: Context, dueToo: Boolean) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val codes = listOf(REQUEST_CODE_REMINDER, REQUEST_CODE_REMINDER_IDLE) +
            if (dueToo) listOf(REQUEST_CODE_DUE, REQUEST_CODE_DUE_IDLE) else emptyList()
        for (requestCode in codes) {
            runCatching { am.cancel(buildReminderPendingIntent(context, requestCode, "", 0L)) }
        }
    }

    fun cancel(context: Context) {
        cancelAlarms(context, dueToo = true)
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        runCatching { nm?.cancel(WatchReminderReceiver.NOTIF_REMINDER_ID) }
    }

    private fun buildReminderPendingIntent(
        context: Context,
        requestCode: Int,
        token: String,
        expectedReturnAtMs: Long,
    ): PendingIntent {
        val intent = Intent(context, WatchReminderReceiver::class.java).apply {
            action = WatchReminderReceiver.ACTION_SHOW_REMINDER
            putExtra(WatchReminderReceiver.EXTRA_TOKEN, token)
            putExtra(WatchReminderReceiver.EXTRA_EXPECTED_RETURN_MS, expectedReturnAtMs)
        }
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}

/**
 * Fires 15 minutes before the Watch Session's expected return time, and again at that time, so the skier
 * can extend (+1h) or mark safely returned directly from the notification shade.
 */
class WatchReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        val appCtx = context.applicationContext
        val repo = WatchSessionRepository.getInstance(appCtx)

        when (action) {
            // Alarms and the location service do not survive a restart, and a cold phone can switch itself off.
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> {
                val active = repo.activeSession.value ?: return
                if (!active.isSos && System.currentTimeMillis() - active.expectedReturnAtMs > WatchSessionRepository.KEEP_MS) {
                    // Forgotten days ago. Its link has expired too.
                    repo.end(safe = false)
                    return
                }
                WatchReminderScheduler.schedule(appCtx, active)
                if (active.expectedReturnAtMs <= System.currentTimeMillis()) showReminderNotification(appCtx, active)
                TeamLocationService.familyStalled(appCtx)
            }

            ACTION_SHOW_REMINDER -> {
                val token = intent.getStringExtra(EXTRA_TOKEN).orEmpty()
                val active = repo.activeSession.value ?: return
                if (!active.isActive || (token.isNotBlank() && active.token != token)) return
                WatchReminderScheduler.cancelAlarms(appCtx, dueToo = System.currentTimeMillis() >= active.expectedReturnAtMs)
                showReminderNotification(appCtx, active)
            }

            ACTION_EXTEND_1H -> {
                val pendingResult = goAsync()
                CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
                    try {
                        withTimeoutOrNull(8_000L) {
                            repo.extendExpectedReturn(60)
                            if (repo.isSharing) TeamLocationService.watchChanged(appCtx)
                            repo.sync()
                        }
                        dismissNotification(appCtx)
                    } finally {
                        pendingResult.finish()
                    }
                }
            }

            ACTION_SAFE_RETURN -> {
                repo.end(safe = true)
                TeamLocationService.watchChanged(appCtx)
                val pendingResult = goAsync()
                CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
                    try {
                        withTimeoutOrNull(8_000L) {
                            repo.finishEndings()
                        }
                        dismissNotification(appCtx)
                    } finally {
                        pendingResult.finish()
                    }
                }
            }
        }
    }

    private fun showReminderNotification(context: Context, session: WatchSession) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val strings = familyStringsFor(session.localeCode).reminder
        nm.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ID,
                strings.channel,
                NotificationManager.IMPORTANCE_HIGH,
            ),
        )

        val timeStr = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(session.expectedReturnAtMs))
        val openIntent = PendingIntent.getActivity(
            context,
            5102,
            Intent(context, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val extendIntent = PendingIntent.getBroadcast(
            context,
            5103,
            Intent(context, WatchReminderReceiver::class.java).apply { action = ACTION_EXTEND_1H },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val safeIntent = PendingIntent.getBroadcast(
            context,
            5104,
            Intent(context, WatchReminderReceiver::class.java).apply { action = ACTION_SAFE_RETURN },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )

        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(
                WatchSessionUtils.minutesUntil(session.expectedReturnAtMs, System.currentTimeMillis())
                    .let { if (it > 0) strings.soon(it) else strings.due },
            )
            .setContentText(strings.body(timeStr))
            .setStyle(NotificationCompat.BigTextStyle().bigText(strings.body(timeStr)))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(openIntent)
            .addAction(0, strings.extend, extendIntent)
            .addAction(0, strings.safe, safeIntent)
            .build()

        runCatching { nm.notify(NOTIF_REMINDER_ID, notif) }
    }

    private fun dismissNotification(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        runCatching { nm?.cancel(NOTIF_REMINDER_ID) }
    }

    companion object {
        const val CHANNEL_ID = "watch_return_reminder"
        const val NOTIF_REMINDER_ID = 5105
        const val ACTION_SHOW_REMINDER = "app.skiresort3d.WATCH_SHOW_REMINDER"
        const val ACTION_EXTEND_1H = "app.skiresort3d.WATCH_EXTEND_1H"
        const val ACTION_SAFE_RETURN = "app.skiresort3d.WATCH_SAFE_RETURN"
        const val EXTRA_TOKEN = "token"
        const val EXTRA_EXPECTED_RETURN_MS = "expected_return_ms"
    }
}
