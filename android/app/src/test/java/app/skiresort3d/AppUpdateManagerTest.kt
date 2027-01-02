package app.skiresort3d

import app.skiresort3d.data.repository.AppUpdateManager
import app.skiresort3d.data.repository.RemoteAppVersion
import app.skiresort3d.update.AppUpdateState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AppUpdateManagerTest {

    @Test
    fun parseVersionJson_parsesValidPayloadAndIgnoresUnknownKeys() {
        val raw = """
            {
              "schemaVersion": 1,
              "tag": "v1.0.7",
              "versionCode": 12,
              "versionName": "1.0.7",
              "apkUrl": "https://feed.example/ski-map-1.0.7.apk",
              "sizeBytes": 56400000,
              "sha256": "abcdef0123456789",
              "releaseNotes": "Bug fixes and performance improvements",
              "extraFutureField": true
            }
        """.trimIndent()

        val parsed = AppUpdateManager.parseVersionJson(raw)
        assertEquals(1, parsed.schemaVersion)
        assertEquals("v1.0.7", parsed.tag)
        assertEquals(12, parsed.versionCode)
        assertEquals("1.0.7", parsed.versionName)
        assertEquals("1.0.7 (${parsed.versionCode})", parsed.label)
        assertEquals(56_400_000L, parsed.sizeBytes)
        assertEquals("abcdef0123456789", parsed.sha256)
        assertEquals("Bug fixes and performance improvements", parsed.releaseNotes)
    }

    @Test
    fun isUpdateAvailable_comparesVersionCodeStrictly() {
        val remote = RemoteAppVersion(versionCode = 12, versionName = "1.0.7")
        assertTrue(AppUpdateManager.isUpdateAvailable(remote, currentVersionCode = 11))
        assertFalse(AppUpdateManager.isUpdateAvailable(remote, currentVersionCode = 12))
        assertFalse(AppUpdateManager.isUpdateAvailable(remote, currentVersionCode = 13))
    }

    private val feed = "https://feed.example/"

    private fun remote(url: String) = RemoteAppVersion(versionCode = 12, versionName = "1.0.7", apkUrl = url)

    @Test
    fun resolveApkUrl_acceptsOnlyTheAppsOwnFeed() {
        val own = "${feed}ski-map-1.0.7.apk"
        assertEquals(own, AppUpdateManager.resolveApkUrl(remote(" $own "), feed))
        for (bad in listOf("", "https://example.com/evil.apk", "http://feed.example/a.apk",
            "https://feed.example.evil.com/a.apk", "https://feed.example/../a.apk")) {
            assertTrue(bad, runCatching { AppUpdateManager.resolveApkUrl(remote(bad), feed) }.isFailure)
        }
        // A build without a feed trusts nothing
        assertFalse(AppUpdateManager.isTrustedApkUrl("/a.apk", "/"))
    }

    @Test
    fun verifySha256_isCaseInsensitiveAndNeverAcceptsAMissingHash() {
        assertTrue(AppUpdateManager.verifySha256("abcdef1234", "  ABCDEF1234  "))
        assertFalse(AppUpdateManager.verifySha256("abcdef1234", "0000000000"))
        assertFalse(AppUpdateManager.verifySha256("abcdef1234", "   "))
    }

    @Test
    fun archiveProblem_rejectsOtherAppsVersionsAndKeys() {
        fun check(pkg: String = "me", code: Long = 2, signers: Set<String> = setOf("k")) =
            AppUpdateManager.archiveProblem(pkg, code, signers, "me", 2, setOf("k"))
        assertNull(check())
        assertNull(check(signers = emptySet()))
        assertNotNull(check(pkg = "other"))
        assertNotNull(check(code = 3))
        assertNotNull(check(signers = setOf("x")))
        assertNotNull(check(signers = setOf("k", "x")))
    }

    @Test
    fun notesFor_fallsBackToTheDefaultNotes() {
        val r = RemoteAppVersion(versionCode = 2, versionName = "1", releaseNotes = "d", releaseNotesByLocale = mapOf("ja" to "j"))
        assertEquals("j", r.notesFor("ja"))
        assertEquals("d", r.notesFor("en"))
    }

    @Test
    fun promptsOnlyWhenTheBackgroundUpdateCannotDoTheJob() {
        val day = 24L * 60 * 60 * 1000
        fun prompt(silent: Boolean = true, attention: Int = 0, age: Long = 0) =
            AppUpdateState.shouldPrompt(3, silent, attention, firstSeenAtMs = 1000, nowMs = 1000 + age)
        assertFalse(prompt())
        assertTrue(prompt(silent = false))
        assertTrue(prompt(attention = 3))
        assertFalse(prompt(attention = 2))
        assertFalse(prompt(age = day))
        assertTrue(prompt(age = 2 * day))
    }

    @Test
    fun neverReplacesTheAppWhileItIsInUse() {
        val hour = 60L * 60 * 1000
        fun busy(visible: Boolean = false, service: Boolean = false, watch: Boolean = false, idle: Long = 2 * hour) =
            AppUpdateState.isInUse(visible, service, watch, lastUsedAtMs = 0, nowMs = idle)
        assertFalse(busy())
        assertTrue(busy(visible = true))
        assertTrue(busy(service = true))
        assertTrue(busy(watch = true))
        assertTrue(busy(idle = hour / 2))
    }
}
