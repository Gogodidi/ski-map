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

    /** The shortest window Android allows without the exact-alarm permission. */
    private const val REMINDER_WINDOW_MS = 10 * 60_000L

    fun schedule(context: Context, session: WatchSession, nowMs: Long = System.currentTimeMillis()) {
        val triggerAtMs = WatchSessionUtils.computeReminderTriggerMs(
            expectedReturnAtMs = session.expectedReturnAtMs,
            nowMs = nowMs,
        )
        cancel(context)
        if (triggerAtMs == null) return

        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        fun reminder(requestCode: Int) =
            buildReminderPendingIntent(context, requestCode, session.token, session.expectedReturnAtMs)
        // On its own, setAndAllowWhileIdle may come up to an hour late, after the planned return. The window
        // keeps the reminder before it; the other alarm is for a phone in deep sleep, where windows wait.
        runCatching {
            am.setWindow(AlarmManager.RTC_WAKEUP, triggerAtMs, REMINDER_WINDOW_MS, reminder(REQUEST_CODE_REMINDER))
        }
        runCatching {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, reminder(REQUEST_CODE_REMINDER_IDLE))
        }
    }

    /** Whichever alarm comes first shows the reminder, and the other one is dropped. */
    fun cancelAlarms(context: Context) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        for (requestCode in listOf(REQUEST_CODE_REMINDER, REQUEST_CODE_REMINDER_IDLE)) {
            runCatching { am.cancel(buildReminderPendingIntent(context, requestCode, "", 0L)) }
        }
    }

    fun cancel(context: Context) {
        cancelAlarms(context)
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
 * Fires 15 minutes before the Watch Session's expected return time so the skier
 * can extend (+1h) or mark safely returned directly from the notification shade.
 */
class WatchReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        val appCtx = context.applicationContext
        val repo = WatchSessionRepository.getInstance(appCtx)

        when (action) {
            ACTION_SHOW_REMINDER -> {
                val token = intent.getStringExtra(EXTRA_TOKEN).orEmpty()
                val active = repo.activeSession.value ?: return
                if (!active.isActive || (token.isNotBlank() && active.token != token)) return
                WatchReminderScheduler.cancelAlarms(appCtx)
                showReminderNotification(appCtx, active)
            }

            ACTION_EXTEND_1H -> {
                val pendingResult = goAsync()
                CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
                    try {
                        withTimeoutOrNull(8_000L) {
                            repo.extendExpectedReturn(60)
                        }
                        dismissNotification(appCtx)
                    } finally {
                        pendingResult.finish()
                    }
                }
            }

            ACTION_SAFE_RETURN -> {
                val pendingResult = goAsync()
                CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
                    try {
                        withTimeoutOrNull(8_000L) {
                            repo.markSafeReturned()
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
        nm.createNotificationChannel(
            NotificationChannel(
                CHANNEL_ID,
                "Watch Session Return Reminder",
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
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(
                WatchSessionUtils.minutesUntil(session.expectedReturnAtMs, System.currentTimeMillis())
                    .let { if (it > 0) "離預計收工時間還有 $it 分鐘" else "已到預計收工時間" },
            )
            .setContentText("預計 $timeStr 收工（+${session.bufferMinutes}m 緩衝）。要延長時間或標記已平安下山？")
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .bigText("預計 $timeStr 收工（+${session.bufferMinutes}m 緩衝）。若行程延長請點「延長 +1 小時」，已下山請點「我已平安下山」。"),
            )
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(openIntent)
            .addAction(0, "延長 +1 小時", extendIntent)
            .addAction(0, "我已平安下山", safeIntent)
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
