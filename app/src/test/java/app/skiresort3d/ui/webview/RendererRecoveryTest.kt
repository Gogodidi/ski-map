package app.skiresort3d.ui.webview

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RendererRecoveryTest {
    @Test
    fun restartsTwiceThenStops() {
        val recovery = RendererRecovery()
        assertTrue(recovery.shouldRestart(0))
        assertTrue(recovery.shouldRestart(5_000))
        assertFalse(recovery.shouldRestart(10_000))
    }

    @Test
    fun oldRestartsStopCounting() {
        val recovery = RendererRecovery()
        recovery.shouldRestart(0)
        recovery.shouldRestart(1_000)
        assertTrue(recovery.shouldRestart(200_000))
    }
}
