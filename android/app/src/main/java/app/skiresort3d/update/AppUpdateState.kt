package app.skiresort3d.update

import android.content.Context

/** What the background updater has to remember between runs. */
class AppUpdateState(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("app_update_state", Context.MODE_PRIVATE)

    val lastUsedAtMs: Long get() = prefs.getLong("last_used_at_ms", 0L)

    fun markUsed(nowMs: Long) = prefs.edit().putLong("last_used_at_ms", nowMs).apply()

    /** The version that Android wants the user to confirm, or that failed to install by itself. */
    var needsAttentionVersion: Int
        get() = prefs.getInt("needs_attention_version", 0)
        set(value) = prefs.edit().putInt("needs_attention_version", value).apply()

    var askedForPermission: Boolean
        get() = prefs.getBoolean("asked_for_permission", false)
        set(value) = prefs.edit().putBoolean("asked_for_permission", value).apply()

    fun firstSeenAtMs(versionCode: Int, nowMs: Long): Long {
        if (prefs.getInt("seen_version", 0) != versionCode) {
            prefs.edit().putInt("seen_version", versionCode).putLong("seen_at_ms", nowMs).apply()
            return nowMs
        }
        return prefs.getLong("seen_at_ms", nowMs)
    }

    fun shouldPrompt(versionCode: Int, canInstallSilently: Boolean, nowMs: Long): Boolean =
        shouldPrompt(versionCode, canInstallSilently, needsAttentionVersion, firstSeenAtMs(versionCode, nowMs), nowMs)

    companion object {
        private const val PROMPT_AFTER_MS = 2L * 24 * 60 * 60 * 1000
        private const val QUIET_MS = 60L * 60 * 1000

        @Volatile
        var appVisible: Boolean = false

        /** Ask only when the background update can't finish alone, or hasn't for two days (no Wi-Fi, for example). */
        fun shouldPrompt(
            versionCode: Int,
            canInstallSilently: Boolean,
            needsAttentionVersion: Int,
            firstSeenAtMs: Long,
            nowMs: Long,
        ): Boolean = !canInstallSilently ||
            needsAttentionVersion == versionCode ||
            nowMs - firstSeenAtMs >= PROMPT_AFTER_MS

        /** Installing stops the app, so never do it during a recording, location sharing or a recent use. */
        fun isInUse(
            appVisible: Boolean,
            hasForegroundService: Boolean,
            hasWatchSession: Boolean,
            lastUsedAtMs: Long,
            nowMs: Long,
        ): Boolean = appVisible || hasForegroundService || hasWatchSession || nowMs - lastUsedAtMs in 0 until QUIET_MS
    }
}
