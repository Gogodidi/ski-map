package app.skiresort3d.data.model

import java.util.Locale

enum class AppLocale(val storageValue: String) {
    SYSTEM("system"),
    ZH_TW("zh-TW"),
    JA("ja"),
    EN("en"),
    FR("fr");

    fun resolveLocaleCode(systemLocale: Locale = Locale.getDefault()): String = when (this) {
        ZH_TW -> "zh-TW"
        JA -> "ja"
        EN -> "en"
        FR -> "fr"
        SYSTEM -> {
            val lang = systemLocale.language.lowercase(Locale.ROOT)
            when {
                lang.startsWith("ja") -> "ja"
                lang.startsWith("zh") -> "zh-TW"
                lang.startsWith("fr") -> "fr"
                else -> "en"
            }
        }
    }

    companion object {
        fun fromStorage(value: String?): AppLocale =
            entries.firstOrNull { it.storageValue == value } ?: SYSTEM
    }
}

enum class UnitSystem(val storageValue: String) {
    METRIC("metric"),
    IMPERIAL("imperial");

    companion object {
        fun fromStorage(value: String?): UnitSystem =
            entries.firstOrNull { it.storageValue == value } ?: METRIC
    }
}

/** The activity chosen on the record card. Skiing until the person picks something else. */
object RecordingActivity {
    const val SKI = "ski"
    const val HIKE = "hike"

    fun fromStorage(value: String?): String = if (value == HIKE) HIKE else SKI
}

data class AppSettings(
    val locale: AppLocale = AppLocale.SYSTEM,
    val unitSystem: UnitSystem = UnitSystem.METRIC,
    val nearestRadiusKm: Double = 5.0,
    val recordingIntervalSec: Int = 1, // 1 = standard (1s), 4 = battery saver (4s)
    val offRouteThresholdM: Int = 50, // 30 / 50 / 100 m (Spec §8)
    val keepScreenOnNav: Boolean = true, // Spec §8 default on
    val skippedUpdateVersionCode: Int = 0,
    val lastUpdateCheckAtMs: Long = 0L,
    val resortSort: ResortSortMode = ResortSortMode.REGION,
    val recentResortIds: List<String> = emptyList(), // newest first
    val recordingActivity: String = RecordingActivity.SKI, // last choice on the record card
) {
    fun resolvedLocaleCode(): String = locale.resolveLocaleCode()
}
