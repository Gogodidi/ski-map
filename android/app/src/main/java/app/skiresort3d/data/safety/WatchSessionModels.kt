package app.skiresort3d.data.safety

import kotlinx.serialization.Serializable
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

@Serializable
data class WatchLastLocation(
    val lat: Double,
    val lon: Double,
    val ele: Double? = null,
    val accuracyM: Float? = null,
    /** When the phone was there, not when it was sent. */
    val updatedAtMs: Long,
)

/**
 * What makes the link for family work. The phone makes both secrets itself, so the link exists at once,
 * also without a connection.
 */
@Serializable
data class FamilyLink(
    /** In the link. Whoever has it can look, nothing more. */
    val viewKey: String,
    /** Stays on this phone: the only thing that can send positions or turn the link off. */
    val ownerToken: String,
) {
    /** The watch's address on the service. It says nothing about either secret. */
    val id: String get() = MessageDigest.getInstance("SHA-256").digest(viewKey.encodeToByteArray())
        .joinToString("") { "%02x".format(it) }

    /** The key comes after #, which browsers never send to any server. */
    fun url(apiUrl: String) = "${apiUrl.trimEnd('/')}/family#$viewKey"

    companion object {
        private val random = SecureRandom()

        private fun secret(bytes: Int) =
            Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(bytes).also(random::nextBytes))

        fun create() = FamilyLink(viewKey = secret(16), ownerToken = secret(32))
    }
}

@Serializable
data class WatchSession(
    /** Ties a reminder to this watch. */
    val token: String,
    val skierName: String,
    val resortName: String = "",
    val status: String = STATUS_ACTIVE,
    val startedAtMs: Long,
    val expectedReturnAtMs: Long,
    val bufferMinutes: Int = 30,
    val note: String = "",
    /** For the notification that shows while family can follow. */
    val localeCode: String = "",
    /** Null: only this phone's own timer, and no position leaves it. */
    val family: FamilyLink? = null,
) {
    val isActive: Boolean get() = status == STATUS_ACTIVE || status == STATUS_SOS
    val isSos: Boolean get() = status == STATUS_SOS

    companion object {
        const val STATUS_ACTIVE = "active"
        const val STATUS_SOS = "sos"
    }
}

/** A link that must be turned off on the service. Kept until the service has confirmed it. */
@Serializable
data class WatchEnding(val family: FamilyLink, val safe: Boolean, val sinceMs: Long, val name: String = "")

object WatchSessionUtils {
    const val DEFAULT_REMINDER_LEAD_MINUTES = 15

    /**
     * Extends expected return time by [addMinutes]. If [nowMs] is already past
     * [currentExpectedMs], extends from [nowMs] so the session exits overdue immediately.
     */
    fun computeExtendedReturnMs(
        currentExpectedMs: Long,
        nowMs: Long,
        addMinutes: Int,
    ): Long {
        val base = maxOf(currentExpectedMs, nowMs)
        return base + addMinutes.coerceAtLeast(1) * 60_000L
    }

    /** Whole minutes left until [atMs], rounded up; 0 once it has passed. */
    fun minutesUntil(atMs: Long, nowMs: Long): Long = ((atMs - nowMs).coerceAtLeast(0) + 59_999) / 60_000

    /**
     * Computes when the pre-return reminder should fire (default 15 minutes before return).
     * Returns null if the trigger time is already in the past.
     */
    fun computeReminderTriggerMs(
        expectedReturnAtMs: Long,
        nowMs: Long,
        leadMinutes: Int = DEFAULT_REMINDER_LEAD_MINUTES,
    ): Long? {
        val trigger = expectedReturnAtMs - leadMinutes.coerceAtLeast(1) * 60_000L
        return if (trigger > nowMs) trigger else null
    }
}
