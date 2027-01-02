package app.skiresort3d.update

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.util.Log
import androidx.core.content.IntentCompat
import app.skiresort3d.data.repository.versionLabel
import app.skiresort3d.BuildConfig

/** Result of an install that [AppUpdateInstaller] started. */
class InstallStatusReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val versionCode = intent.getIntExtra(EXTRA_VERSION_CODE, 0)
        // After a successful update this already runs in the new version
        if (versionCode <= BuildConfig.VERSION_CODE) return
        when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_SUCCESS -> Unit
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                AppUpdateState(context).needsAttentionVersion = versionCode
                IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java)
                    ?.let { UpdateNotifications.showConfirm(context, it) }
            }
            else -> {
                Log.w("AppUpdate", "Install failed: $status ${intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
                AppUpdateState(context).needsAttentionVersion = versionCode
            }
        }
    }

    companion object {
        const val EXTRA_VERSION_CODE = "app.skiresort3d.UPDATE_VERSION_CODE"
    }
}

/** Runs in the new version right after an update. */
class AppReplacedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        AppUpdateState(context).needsAttentionVersion = 0
        UpdateNotifications.showUpdated(context, versionLabel(BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE))
    }
}
