package app.skiresort3d

import app.skiresort3d.data.repository.isDayRouteStore
import app.skiresort3d.data.repository.readLiveDayRoute
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DayRouteRepositoryTest {
    private fun store(live: String) = """{"v":1,"savedAt":1000,"routes":[],"live":$live}"""

    private fun live(now: String, next: String) =
        """{"routeId":"r1","title":"藍線一日","resortId":"paradiski","stops":[],"at":0,"until":1900000000000,"now":"$now","next":"$next"}"""

    @Test
    fun readsTheRouteBeingSkied() {
        val route = readLiveDayRoute(store(live("Transarc", "Arpette")))!!
        assertEquals("paradiski", route.resortId)
        assertEquals(1_900_000_000_000L, route.untilMs)
        assertEquals("Transarc → Arpette", route.line)
    }

    @Test
    fun lineFallsBackToTheLastStopOrTheTitle() {
        assertEquals("Arpette", readLiveDayRoute(store(live("Arpette", "")))!!.line)
        assertEquals("藍線一日", readLiveDayRoute(store(live("", "")))!!.line)
    }

    @Test
    fun noShortcutWithoutALiveRoute() {
        assertNull(readLiveDayRoute(store("null")))
        assertNull(readLiveDayRoute("not json"))
    }

    @Test
    fun onlyAStoreReplacesTheSavedCopy() {
        assertTrue(isDayRouteStore(store("null")))
        assertFalse(isDayRouteStore(""))
        assertFalse(isDayRouteStore("[]"))
        assertFalse(isDayRouteStore("""{"v":1}"""))
    }
}
