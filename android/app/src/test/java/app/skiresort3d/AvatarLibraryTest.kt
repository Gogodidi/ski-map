package app.skiresort3d

import app.skiresort3d.data.team.AvatarLibrary
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class AvatarLibraryTest {
    private val folder = generateSequence(File(".").absoluteFile) { it.parentFile }
        .map { File(it, "avatars/library") }.first { it.isDirectory }
    private val library = AvatarLibrary.parse(File(folder, "index.json").readText())

    @Test
    fun everyPictureHasAFileAndACategory() {
        val ids = library.pictures.map { it.id }.toSet()
        assertTrue(ids.size > 500)
        assertEquals(ids, library.categories.flatMap { it.pictures }.toSet())
        assertEquals(ids, folder.listFiles { f -> f.extension == "webp" }!!.map { it.nameWithoutExtension }.toSet())
        library.categories.forEach { assertEquals(it.id, it.pictures.size, it.pictures.toSet().size) }
        assertTrue("the licenses go with the pictures", File(folder, "LICENSES.txt").isFile)
    }

    @Test
    fun searchWorksInEveryLanguage() {
        for (word in listOf("狐狸", "キツネ", "fox", " FOX ", "renard")) {
            assertTrue(word, library.search(word).any { it.id == "1f98a" })
        }
        assertFalse(library.search("ox").any { it.id == "1f98a" })
        assertTrue(library.search("no such picture").isEmpty())
        assertTrue(library.search("  ").isEmpty())
    }
}
