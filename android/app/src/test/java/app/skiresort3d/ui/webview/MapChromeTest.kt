package app.skiresort3d.ui.webview

import org.junit.Assert.assertEquals
import org.junit.Test

class MapChromeTest {
    @Test
    fun scriptMatchesThePageContract() {
        val script = MapChrome(top = 230, bottom = 96, sheetHidden = true, safe = listOf(32, 0, 24, 0)).toScript()
        assertEquals(
            "window.skiResortApp={v:2,top:230,bottom:96,sheet:'hidden',safe:[32,0,24,0]};" +
                "window.dispatchEvent(new Event('skiresort:chrome'));",
            script,
        )
    }
}
