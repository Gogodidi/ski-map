package app.skiresort3d

import app.skiresort3d.ui.help.HelpCards
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class HelpCardsTest {
    private val json = JSONObject(File("../../web/public/help/cards.json").readText())

    @Test
    fun everyButtonHasACardInEveryLanguage() {
        val topics = Regex("""HelpButton\((?:if \(subTab == 0\) "(\S+)" else )?"(\S+?)"""")
        val used = File("src/main/java").walk().filter { it.extension == "kt" }
            .flatMap { file -> topics.findAll(file.readText()).flatMap { it.groupValues.drop(1).filter(String::isNotEmpty) } }
            .toSet()
        assertTrue("found $used", used.containsAll(listOf("recording", "routes", "sos", "rope-android")))
        for (topic in used) for (locale in listOf("zh-TW", "ja", "en", "fr")) {
            assertNotNull("$topic $locale", HelpCards.parse(json, topic, locale))
        }
    }

    @Test
    fun putsTheTitleInTheButtonsLabel() {
        assertEquals("說明：SOS 求救", HelpCards.parse(json, "sos", "zh-TW")?.openLabel)
        assertNull(HelpCards.parse(json, "no-such-feature", "en"))
    }
}
