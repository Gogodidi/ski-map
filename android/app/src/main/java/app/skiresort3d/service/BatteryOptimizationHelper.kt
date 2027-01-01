package app.skiresort3d.service

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings

object BatteryOptimizationHelper {
    fun isIgnoringBatteryOptimizations(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true
        return runCatching {
            val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
            pm?.isIgnoringBatteryOptimizations(context.packageName) == true
        }.getOrDefault(false)
    }

    /** Opens the system list; asking directly needs a permission that Google Play restricts. */
    fun requestIgnoreBatteryOptimizations(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return
        val newTaskFlag = if (context !is Activity) Intent.FLAG_ACTIVITY_NEW_TASK else 0
        val packageUri = Uri.parse("package:${context.packageName}")

        val candidates = listOf(
            Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri),
        )

        for (intent in candidates) {
            if (newTaskFlag != 0) {
                intent.addFlags(newTaskFlag)
            }
            val launched = runCatching {
                context.startActivity(intent)
            }.isSuccess
            if (launched) return
        }
    }
}
