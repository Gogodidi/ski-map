package app.skiresort3d

import app.skiresort3d.data.safety.FamilyLink
import app.skiresort3d.data.safety.WatchSession
import app.skiresort3d.data.safety.WatchSessionUtils
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class WatchSessionTest {

    @Test
    fun watchSessionJsonRoundTripsCleanly() {
        val json = Json { ignoreUnknownKeys = true }
        val original = WatchSession(
            token = "tok_test_0123456789abc",
            skierName = "Che-An",
            resortName = "白馬八方尾根",
            startedAtMs = 1_735_430_400_000L,
            expectedReturnAtMs = 1_735_455_600_000L,
            note = "滑黑菱與兔平",
            family = FamilyLink("view", "owner"),
        )
        val encoded = json.encodeToString(original)
        val decoded = json.decodeFromString<WatchSession>(encoded)
        assertEquals(original, decoded)
        assertTrue(decoded.isActive)
        // A watch that was running before the update goes on as a timer.
        val old = """{"token":"t","ownerUid":"demo_local_uid","skierName":"Mei","startedAtMs":1,"expectedReturnAtMs":2,"patrolPhone":null}"""
        assertEquals(null, json.decodeFromString<WatchSession>(old).family)
    }

    @Test
    fun extendReturnAndPreReturnReminderComputationsHandleBeforeAndAfterDeadline() {
        val now = 10_000_000L
        val futureExpected = now + 60 * 60_000L // +1h from now
        // Extending before deadline adds onto existing expectedReturnAtMs
        assertEquals(
            futureExpected + 60 * 60_000L,
            WatchSessionUtils.computeExtendedReturnMs(futureExpected, now, 60),
        )
        assertEquals(
            futureExpected + 120 * 60_000L,
            WatchSessionUtils.computeExtendedReturnMs(futureExpected, now, 120),
        )

        // Extending when already past deadline extends from now (exits overdue)
        val pastExpected = now - 30 * 60_000L
        assertEquals(
            now + 60 * 60_000L,
            WatchSessionUtils.computeExtendedReturnMs(pastExpected, now, 60),
        )

        // Reminder fires 15 minutes before expectedReturnAtMs
        assertEquals(
            futureExpected - 15 * 60_000L,
            WatchSessionUtils.computeReminderTriggerMs(futureExpected, now, 15),
        )
        // If less than 15 minutes remain, reminder trigger is null (already passed)
        assertEquals(
            null,
            WatchSessionUtils.computeReminderTriggerMs(now + 10 * 60_000L, now, 15),
        )
    }

    @Test
    fun minutesUntilReturnRoundUpAndStopAtZero() {
        val now = 1_000_000_000L
        assertEquals(15L, WatchSessionUtils.minutesUntil(now + 15 * 60_000L, now))
        assertEquals(6L, WatchSessionUtils.minutesUntil(now + 5 * 60_000L + 1, now))
        assertEquals(0L, WatchSessionUtils.minutesUntil(now - 60_000L, now))
    }
}
