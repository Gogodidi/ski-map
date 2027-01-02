package app.skiresort3d

import app.skiresort3d.ui.update.WhatsNew
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class WhatsNewTest {
    private val android = generateSequence(File(".").absoluteFile) { it.parentFile }.first { File(it, "release-notes").isDirectory }

    @Test
    fun showsOnceAfterAnUpdateAndNeverOnANewInstall() {
        assertFalse(WhatsNew.shouldShow(null, 5, firstInstallMs = 100, lastUpdateMs = 100))
        assertTrue(WhatsNew.shouldShow(null, 5, firstInstallMs = 100, lastUpdateMs = 200))
        assertTrue(WhatsNew.shouldShow(4, 5, firstInstallMs = 100, lastUpdateMs = 200))
        assertFalse(WhatsNew.shouldShow(5, 5, firstInstallMs = 100, lastUpdateMs = 200))
    }

    /** A build without its notes and pictures must not ship. */
    @Test
    fun thisBuildHasNotesAndPictures() {
        val version = BuildConfig.RELEASE_NAME
        val json = File(android, "release-notes/$version.json").readText()
        val counts = listOf("zh-TW", "ja", "en", "fr").map { code ->
            WhatsNew.parseNotes(json, code).also { assertTrue("$code is empty", it.isNotEmpty()) }.size
        }
        assertEquals("every language lists the same changes", 1, counts.toSet().size)
        listOf("", "-dark", "-art", "-art-dark").forEach {
            assertTrue("release-cards/$version$it.png is missing", File(android, "release-cards/$version$it.png").isFile)
        }
    }
}
