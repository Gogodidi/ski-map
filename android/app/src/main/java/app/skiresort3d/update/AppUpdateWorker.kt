package app.skiresort3d.update

import android.app.ActivityManager
import android.content.Context
import android.util.Log
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import app.skiresort3d.BuildConfig
import app.skiresort3d.data.repository.AppUpdateManager
import app.skiresort3d.data.safety.WatchSessionRepository
import java.util.concurrent.TimeUnit

/** Checks twice a day on Wi-Fi, downloads a new version and installs it while the app is not in use. */
class AppUpdateWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        if (!AppUpdateManager.ENABLED) return Result.success()
        val context = applicationContext
        val manager = AppUpdateManager(context)
        val state = AppUpdateState(context)

        val remote = manager.fetchLatestVersion().getOrElse { return retryOrWait(it) }
        if (!AppUpdateManager.isUpdateAvailable(remote, BuildConfig.VERSION_CODE)) return Result.success()
        state.firstSeenAtMs(remote.versionCode, System.currentTimeMillis())
        // The user has already been asked about this version; opening the app asks again
        if (state.needsAttentionVersion == remote.versionCode) return Result.success()

        val apk = manager.downloadApk(remote) {}.getOrElse { return retryOrWait(it) }
        if (!manager.canRequestPackageInstalls()) {
            state.needsAttentionVersion = remote.versionCode
            UpdateNotifications.showReady(context, remote.versionName)
            return Result.success()
        }
        if (isInUse(context, state)) return Result.retry()

        return try {
            AppUpdateInstaller(context).install(apk, remote.versionCode)
            Result.success()
        } catch (e: Exception) {
            Log.w("AppUpdate", "Could not start the install", e)
            state.needsAttentionVersion = remote.versionCode
            Result.success()
        }
    }

    private fun retryOrWait(cause: Throwable): Result {
        Log.w("AppUpdate", "Update check failed", cause)
        return if (runAttemptCount < 3) Result.retry() else Result.success()
    }

    private fun isInUse(context: Context, state: AppUpdateState): Boolean {
        val activityManager = context.getSystemService(ActivityManager::class.java)
        // Deprecated for other apps' services; it still lists our own
        @Suppress("DEPRECATION")
        val hasForegroundService = activityManager.getRunningServices(50)
            .any { it.foreground && it.service.packageName == context.packageName }
        return AppUpdateState.isInUse(
            appVisible = AppUpdateState.appVisible,
            hasForegroundService = hasForegroundService,
            hasWatchSession = WatchSessionRepository.getInstance(context).activeSession.value?.isActive == true,
            lastUsedAtMs = state.lastUsedAtMs,
            nowMs = System.currentTimeMillis(),
        )
    }

    companion object {
        private const val WORK_NAME = "app-auto-update"

        fun schedule(context: Context) {
            if (!AppUpdateManager.ENABLED) return
            val request = PeriodicWorkRequestBuilder<AppUpdateWorker>(12, TimeUnit.HOURS)
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.UNMETERED)
                        .setRequiresBatteryNotLow(true)
                        .build(),
                )
                .setBackoffCriteria(BackoffPolicy.LINEAR, 30, TimeUnit.MINUTES)
                .build()
            WorkManager.getInstance(context)
                .enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, request)
        }
    }
}
