package app.skiresort3d.ui.webview

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PageWatchdogTest {
    @Test
    fun answeringPageIsFine() {
        val watchdog = PageWatchdog()
        repeat(3) {
            assertTrue(watchdog.tick())
            watchdog.answered()
            assertFalse(watchdog.isHanging)
        }
    }

    @Test
    fun silentPageHangsUntilItAnswers() {
        val watchdog = PageWatchdog()
        watchdog.tick()
        assertFalse(watchdog.tick())
        assertTrue(watchdog.isHanging)
        watchdog.answered()
        assertFalse(watchdog.isHanging)
        assertTrue(watchdog.tick())
    }
}
