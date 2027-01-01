package app.skiresort3d.update

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import java.io.File

/**
 * Hands a verified APK to Android. From Android 12 on, an app that updates itself may skip the
 * confirmation. Android can still ask for it, which [InstallStatusReceiver] handles.
 */
class AppUpdateInstaller(private val context: Context) {

    fun install(apk: File, versionCode: Int) {
        val installer = context.packageManager.packageInstaller
        installer.mySessions.forEach { runCatching { installer.abandonSession(it.sessionId) } }

        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(apk.length())
            if (Build.VERSION.SDK_INT >= 31) {
                setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
            }
        }
        val sessionId = installer.createSession(params)
        try {
            installer.openSession(sessionId).use { session ->
                session.openWrite("base.apk", 0, apk.length()).use { out ->
                    apk.inputStream().use { it.copyTo(out, 256 * 1024) }
                    session.fsync(out)
                }
                session.commit(statusIntent(sessionId, versionCode).intentSender)
            }
        } catch (e: Exception) {
            runCatching { installer.abandonSession(sessionId) }
            throw e
        }
    }

    private fun statusIntent(sessionId: Int, versionCode: Int): PendingIntent = PendingIntent.getBroadcast(
        context,
        sessionId,
        Intent(context, InstallStatusReceiver::class.java)
            .putExtra(InstallStatusReceiver.EXTRA_VERSION_CODE, versionCode),
        // The system fills in the result, so this one has to be mutable
        PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0,
    )

    companion object {
        fun canInstallSilently(context: Context): Boolean =
            Build.VERSION.SDK_INT >= 31 && context.packageManager.canRequestPackageInstalls()
    }
}
