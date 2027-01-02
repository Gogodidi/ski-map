package app.skiresort3d

import app.skiresort3d.data.model.AndroidResortCatalog
import app.skiresort3d.data.safety.ResortEmergencyDirectory
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ParadiskiTest {
    private val assets = listOf(File("src/main/assets"), File("app/src/main/assets")).first { it.isDirectory }

    @Test
    fun frenchEmergencyNumbersReplaceJapaneseOnes() {
        val info = ResortEmergencyDirectory.lookup("paradiski")
        assertEquals("+33479078566", info.patrolPhone)
        assertEquals("112", info.emergencyPhone)
        assertNull(info.policePhone)
        assertEquals(listOf("+33479096760"), info.otherContacts.map { it.second })
        assertEquals(listOf("112"), ResortEmergencyDirectory.lookup(null).otherContacts.map { it.second })
        assertTrue(ResortEmergencyDirectory.lookup("naeba").otherContacts.isEmpty())
    }

    @Test
    fun everyFrenchResortShows112AndNeverTheJapaneseNumbers() {
        val french = Json { ignoreUnknownKeys = true }
            .decodeFromString<AndroidResortCatalog>(File(assets, "catalog/android_resorts_catalog.json").readText())
            .resorts.filter { it.regionName.startsWith("法國") }
        assertEquals(9, french.size)
        for (resort in french) {
            val info = ResortEmergencyDirectory.lookup(resort.id)
            assertEquals(resort.id, "112", info.emergencyPhone)
            assertNull(resort.id, info.policePhone)
            val patrols = listOfNotNull(info.patrolPhone) + info.otherContacts.map { it.second }
            assertTrue(resort.id, patrols.all { Regex("\\+33[1-9]\\d{8}").matches(it) })
        }
    }

    @Test
    fun emergencyNumbersFollowThePhoneNotTheOpenMap() {
        val resorts = Json { ignoreUnknownKeys = true }
            .decodeFromString<AndroidResortCatalog>(File(assets, "catalog/android_resorts_catalog.json").readText()).resorts
        fun id(location: Pair<Double, Double>?, open: String?) = ResortEmergencyDirectory.resortIdFor(location, open, resorts)
        val niseko = 42.86 to 140.70
        assertEquals("119", ResortEmergencyDirectory.lookup(id(niseko, "paradiski")).emergencyPhone)
        assertEquals("paradiski", id(45.57 to 6.80, "niseko-united"))
        assertEquals("paradiski", id(null, "paradiski"))
        assertEquals("far from every resort, the open map is the best guess", "paradiski", id(48.86 to 2.35, "paradiski"))
        assertNull(id(null, null))
    }

    @Test
    fun paradiskiIsBundledAndLabelledAsFrance() {
        val catalog = Json { ignoreUnknownKeys = true }
            .decodeFromString<AndroidResortCatalog>(File(assets, "catalog/android_resorts_catalog.json").readText())
        val resort = catalog.resorts.first { it.id == "paradiski" }
        assertTrue(resort.packBundled)
        assertTrue(File(assets, "web/packs/paradiski/near.bin").isFile)
        val region = catalog.prefectures.first { it.regionName == resort.regionName }
        assertEquals("Savoie, France", resort.displaySubtitle(region, "en"))
    }
}
