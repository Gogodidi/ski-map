package app.skiresort3d

import app.skiresort3d.data.repository.PackDownloadException
import app.skiresort3d.data.repository.PackDownloadFailure
import app.skiresort3d.data.repository.RemotePacksManifest
import app.skiresort3d.data.repository.packFailureReason
import app.skiresort3d.data.repository.withFreshManifestRetry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.IOException
import java.net.UnknownHostException

class PackDownloadRetryTest {
    private val old = RemotePacksManifest(tag = "old", baseUrl = "https://example.com")
    private val new = old.copy(tag = "new")
    private val stale = PackDownloadException(PackDownloadFailure.DAMAGED, "Checksum mismatch", mayBeStale = true)
    private var refreshes = 0
    private val tried = mutableListOf<String>()

    private fun download(stored: RemotePacksManifest?, result: (RemotePacksManifest) -> String) = runBlocking {
        withFreshManifestRetry(stored, { refreshes++; new }) { tried += it.tag; result(it) }
    }

    @Test
    fun packsUploadedAgain_getsTheNewListAndDownloadsOnceMore() {
        assertEquals("ok", download(old) { if (it.tag == "old") throw stale else "ok" })
        assertEquals(listOf("old", "new"), tried)
    }

    @Test
    fun storedListStillRight_isNotFetchedAgain() {
        assertEquals("ok", download(old) { "ok" })
        assertEquals(0, refreshes)
    }

    @Test
    fun stillWrongAfterTheNewList_stopsAfterOneRetry() {
        assertThrows(PackDownloadException::class.java) { download(old) { throw stale } }
        assertEquals(listOf("old", "new"), tried)
    }

    @Test
    fun noConnection_isNotRetried() {
        assertThrows(UnknownHostException::class.java) { download(old) { throw UnknownHostException("github.com") } }
        assertEquals(listOf("old"), tried)
    }

    @Test
    fun failuresAreNamedForThePerson() {
        assertEquals(PackDownloadFailure.DAMAGED, packFailureReason(stale))
        assertEquals(PackDownloadFailure.NO_CONNECTION, packFailureReason(UnknownHostException("github.com")))
        assertEquals(PackDownloadFailure.NO_SPACE, packFailureReason(IOException("write failed: ENOSPC (No space left on device)")))
        assertEquals(PackDownloadFailure.OTHER, packFailureReason(IOException("odd")))
    }
}
