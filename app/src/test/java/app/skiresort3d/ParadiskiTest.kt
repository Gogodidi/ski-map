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
