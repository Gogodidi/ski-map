package app.skiresort3d.update

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import app.skiresort3d.MainActivity
import app.skiresort3d.R
import app.skiresort3d.data.repository.SettingsRepository
import app.skiresort3d.ui.update.UpdateStrings
import app.skiresort3d.ui.update.updateStringsFor
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking

internal object UpdateNotifications {
    private const val CHANNEL_ID = "app_updates"
    private const val NOTIFICATION_ID = 5201

    /** Android wants a confirmation: one tap opens the system dialog. */
    fun showConfirm(context: Context, confirm: Intent) {
        val s = strings(context)
        confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        show(context, s, s.confirmTitle, s.confirmBody, confirm)
    }

    fun showReady(context: Context, versionName: String) {
        val s = strings(context)
        show(context, s, s.readyTitle(versionName), s.readyBody, Intent(context, MainActivity::class.java))
    }

    fun showUpdated(context: Context, versionName: String) {
        val s = strings(context)
        show(context, s, s.updatedTitle(versionName), s.updatedBody, Intent(context, MainActivity::class.java))
    }

    private fun strings(context: Context): UpdateStrings = updateStringsFor(
        runBlocking { SettingsRepository(context.applicationContext).settingsFlow.first() }.resolvedLocaleCode(),
    )

    private fun show(context: Context, s: UpdateStrings, title: String, body: String, open: Intent) {
        val nm = context.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, s.channelName, NotificationManager.IMPORTANCE_LOW),
        )
        val tap = PendingIntent.getActivity(
            context, NOTIFICATION_ID, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setContentIntent(tap)
            .build()
        // Without the notification permission, the in-app dialog asks at the next start instead
        runCatching { nm.notify(NOTIFICATION_ID, notification) }
    }
}
