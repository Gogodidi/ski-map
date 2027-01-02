package app.skiresort3d.ui.common

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** A text field without `keyboardField()` loses its focus as soon as the finger lifts, so nobody can type in it. */
class KeyboardFieldTest {
    @Test
    fun everyTextFieldIsMarked() {
        val sources = File("src/main/java").walk().filter { it.extension == "kt" }.toList()
        val field = Regex("""\b(Outlined|Basic)?TextField\(""")
        var found = 0
        val unmarked = sources.flatMap { file ->
            val text = file.readText()
            field.findAll(text).filter { match ->
                found++
                ".keyboardField()" !in text.callFrom(match.range.last)
            }.map { "${file.name}:${text.take(it.range.first).count { c -> c == '\n' } + 1}" }.toList()
        }
        assertTrue("No text fields found", found > 0)
        assertEquals(emptyList<String>(), unmarked)
    }

    /** The text from the opening parenthesis at [open] to the one that closes it. */
    private fun String.callFrom(open: Int): String {
        var depth = 0
        for (i in open until length) {
            if (this[i] == '(') depth++
            if (this[i] == ')' && --depth == 0) return substring(open, i + 1)
        }
        return substring(open)
    }
}
