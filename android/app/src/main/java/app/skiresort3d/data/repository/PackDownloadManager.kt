package app.skiresort3d.data.repository

import android.content.Context
import android.util.Log
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlin.coroutines.coroutineContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.security.MessageDigest
import java.util.zip.ZipInputStream
import javax.net.ssl.SSLException

@Serializable
data class RemotePacksManifest(
    val schemaVersion: Int = 1,
    val tag: String = "",
    val baseUrl: String,
    val totalPacks: Int = 0,
    val packs: Map<String, RemotePackEntry> = emptyMap(),
)

@Serializable
data class RemotePackEntry(
    val file: String,
    val sizeBytes: Long,
    val sha256: String = "",
)

/** True for packs that are not next to the Japanese ones: their entry holds the whole address. */
private val RemotePackEntry.hasOwnAddress: Boolean get() = file.startsWith("https://")

internal fun RemotePacksManifest.urlOf(entry: RemotePackEntry): String =
    if (entry.hasOwnAddress) entry.file else "${baseUrl.trimEnd('/')}/${entry.file}"

/**
 * One list from the two places that publish packs. When one of them can't be reached, what is stored
 * from it stays. Null when neither answered.
 */
internal fun mergePackLists(
    japan: RemotePacksManifest?,
    france: RemotePacksManifest?,
    stored: RemotePacksManifest?,
): RemotePacksManifest? {
    if (japan == null && france == null) return null
    val french = france?.let { list -> list.packs.mapValues { (_, e) -> e.copy(file = list.urlOf(e)) } }
        ?: stored?.packs.orEmpty().filterValues { it.hasOwnAddress }
    val japanese = japan?.packs ?: stored?.packs.orEmpty().filterValues { !it.hasOwnAddress }
    val packs = japanese + french
    return (japan ?: stored ?: france!!).copy(packs = packs, totalPacks = packs.size)
}

sealed interface PackDownloadStatus {
    data object Idle : PackDownloadStatus
    data class Downloading(val progress: Float, val downloadedBytes: Long, val totalBytes: Long) : PackDownloadStatus
    data object Extracting : PackDownloadStatus
    data class Error(val reason: PackDownloadFailure) : PackDownloadStatus
}

/** Why a map pack could not be downloaded. The dialog turns it into words in the app's language. */
enum class PackDownloadFailure { NO_CONNECTION, NOT_AVAILABLE, DAMAGED, NO_SPACE, OTHER }

internal class PackDownloadException(
    val reason: PackDownloadFailure,
    message: String,
    /** True when the stored list of packs may be out of date, so a fresh list can fix it. */
    val mayBeStale: Boolean = false,
) : IOException(message)

internal fun packFailureReason(error: Throwable): PackDownloadFailure = when {
    error is PackDownloadException -> error.reason
    generateSequence(error) { it.cause }.any { it.message?.contains("ENOSPC") == true } -> PackDownloadFailure.NO_SPACE
    error is UnknownHostException || error is SocketException || error is SocketTimeoutException ||
        error is SSLException -> PackDownloadFailure.NO_CONNECTION
    else -> PackDownloadFailure.OTHER
}

/**
 * Runs [attempt] with the stored list of packs. The packs can be uploaded again at any time, which
 * changes their checksums, so when that may be why it failed, it gets a fresh list and tries once more.
 */
internal suspend fun <T> withFreshManifestRetry(
    stored: RemotePacksManifest?,
    refresh: suspend () -> RemotePacksManifest,
    attempt: suspend (RemotePacksManifest) -> T,
): T {
    val first = stored ?: refresh()
    return try {
        attempt(first)
    } catch (e: PackDownloadException) {
        if (!e.mayBeStale) throw e
        attempt(refresh())
    }
}

class PackDownloadManager(
    private val context: Context,
) {
    private val json = Json { ignoreUnknownKeys = true }

    @Volatile
    private var cachedManifest: RemotePacksManifest? = null

    private val localManifestFile: File
        get() = File(context.filesDir, "packs_manifest.json")

    fun packsRootDir(): File = File(context.filesDir, "packs")

    fun getCachedManifest(): RemotePacksManifest? {
        cachedManifest?.let { return it }
        if (localManifestFile.isFile) {
            runCatching {
                val parsed = json.decodeFromString<RemotePacksManifest>(localManifestFile.readText(Charsets.UTF_8))
                cachedManifest = parsed
                return parsed
            }
        }
        return null
    }

    suspend fun fetchManifest(forceRefresh: Boolean = false): Result<RemotePacksManifest> = withContext(Dispatchers.IO) {
        if (!forceRefresh) {
            cachedManifest?.let { return@withContext Result.success(it) }
        }
        val japan = fetchList(MANIFEST_URL)
        val france = fetchList(FRANCE_MANIFEST_URL)
        val merged = mergePackLists(japan.getOrNull(), france.getOrNull(), getCachedManifest())
            ?: return@withContext Result.failure(
                japan.exceptionOrNull() ?: IllegalStateException("Failed to fetch packs_manifest.json"),
            )
        runCatching { localManifestFile.writeText(json.encodeToString(merged), Charsets.UTF_8) }
        cachedManifest = merged
        Result.success(merged)
    }

    private fun fetchList(url: String): Result<RemotePacksManifest> = try {
        val conn = openConnectionFollowingRedirects(url)
        try {
            val code = conn.responseCode
            if (code !in 200..299) error("HTTP $code fetching packs_manifest.json from $url")
            val text = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            Result.success(json.decodeFromString<RemotePacksManifest>(text))
        } finally {
            conn.disconnect()
        }
    } catch (ce: CancellationException) {
        throw ce
    } catch (e: Exception) {
        Log.w("PackDownload", "No list of packs from $url", e)
        Result.failure(e)
    }

    suspend fun downloadPack(
        resortId: String,
        onStatus: (PackDownloadStatus) -> Unit,
    ): Result<Unit> = withContext(Dispatchers.IO) {
        if (!isValidResortId(resortId)) {
            val err = IllegalArgumentException("Invalid resortId: $resortId")
            onStatus(PackDownloadStatus.Error(PackDownloadFailure.NOT_AVAILABLE))
            return@withContext Result.failure(err)
        }
        val cacheZip = File(context.cacheDir, "${resortId}.zip.part")
        val packsDir = packsRootDir().apply { mkdirs() }
        val stagingDir = File(packsDir, ".tmp_$resortId")
        val backupDir = File(packsDir, ".bak_$resortId")
        try {
            val actualHex = withFreshManifestRetry(
                stored = getCachedManifest(),
                refresh = { fetchManifest(forceRefresh = true).getOrThrow() },
            ) { manifest -> downloadZip(resortId, manifest, cacheZip, onStatus) }

            onStatus(PackDownloadStatus.Extracting)
            if (stagingDir.exists()) stagingDir.deleteRecursively()
            stagingDir.mkdirs()

            ZipInputStream(BufferedInputStream(cacheZip.inputStream())).use { zis ->
                val buffer = ByteArray(32 * 1024)
                val stagingCanonical = stagingDir.canonicalPath
                val stagingPrefix = if (stagingCanonical.endsWith(File.separator)) {
                    stagingCanonical
                } else {
                    "$stagingCanonical${File.separator}"
                }
                while (true) {
                    coroutineContext.ensureActive()
                    val zipEntry = zis.nextEntry ?: break
                    val outFile = File(stagingDir, zipEntry.name)
                    val outCanonical = outFile.canonicalPath
                    if (outCanonical != stagingCanonical && !outCanonical.startsWith(stagingPrefix)) {
                        zis.closeEntry()
                        error("Invalid zip entry path: ${zipEntry.name}")
                    }
                    if (zipEntry.isDirectory) {
                        outFile.mkdirs()
                    } else {
                        outFile.parentFile?.mkdirs()
                        FileOutputStream(outFile).use { fos ->
                            while (true) {
                                coroutineContext.ensureActive()
                                val read = zis.read(buffer)
                                if (read <= 0) break
                                fos.write(buffer, 0, read)
                            }
                        }
                    }
                    zis.closeEntry()
                }
            }

            File(stagingDir, SHA256_MARKER_FILE).writeText(actualHex, Charsets.UTF_8)

            val targetDir = File(packsDir, resortId)
            if (backupDir.exists()) backupDir.deleteRecursively()
            val backedUp = targetDir.exists() && targetDir.renameTo(backupDir)
            try {
                if (targetDir.exists()) targetDir.deleteRecursively()
                if (!stagingDir.renameTo(targetDir)) {
                    stagingDir.copyRecursively(targetDir, overwrite = true)
                    stagingDir.deleteRecursively()
                }
                if (backedUp) backupDir.deleteRecursively()
            } catch (t: Throwable) {
                if (backedUp) {
                    if (targetDir.exists()) targetDir.deleteRecursively()
                    backupDir.renameTo(targetDir)
                }
                throw t
            }
            PackRepository.invalidateCatalogCache()
            onStatus(PackDownloadStatus.Idle)
            Result.success(Unit)
        } catch (ce: CancellationException) {
            onStatus(PackDownloadStatus.Idle)
            throw ce
        } catch (err: Exception) {
            Log.w("PackDownload", "Downloading $resortId failed", err)
            onStatus(PackDownloadStatus.Error(packFailureReason(err)))
            Result.failure(err)
        } finally {
            if (cacheZip.exists()) cacheZip.delete()
            if (stagingDir.exists()) stagingDir.deleteRecursively()
        }
    }

    /** Downloads the pack of [resortId] into [cacheZip] and returns its SHA-256 once that matches the list. */
    private suspend fun downloadZip(
        resortId: String,
        manifest: RemotePacksManifest,
        cacheZip: File,
        onStatus: (PackDownloadStatus) -> Unit,
    ): String {
        val entry = manifest.packs[resortId] ?: throw PackDownloadException(
            PackDownloadFailure.NOT_AVAILABLE,
            "Resort pack '$resortId' not found in remote manifest",
            mayBeStale = true,
        )
        val downloadUrl = manifest.urlOf(entry)

        if (cacheZip.exists()) cacheZip.delete()

        onStatus(PackDownloadStatus.Downloading(0f, 0L, entry.sizeBytes))
        val conn = openConnectionFollowingRedirects(downloadUrl)
        val digest = MessageDigest.getInstance("SHA-256")
        try {
            val code = conn.responseCode
            if (code !in 200..299) {
                val missing = code == HttpURLConnection.HTTP_NOT_FOUND || code == HttpURLConnection.HTTP_GONE
                throw PackDownloadException(
                    if (missing) PackDownloadFailure.NOT_AVAILABLE else PackDownloadFailure.OTHER,
                    "HTTP $code downloading ${entry.file}",
                    mayBeStale = missing,
                )
            }
            val totalBytes = conn.contentLengthLong.takeIf { it > 0 } ?: entry.sizeBytes
            var downloaded = 0L
            val buffer = ByteArray(64 * 1024)
            var lastEmitNs = 0L
            var lastEmitProgress = -1f

            BufferedInputStream(conn.inputStream, 64 * 1024).use { input ->
                BufferedOutputStream(FileOutputStream(cacheZip), 64 * 1024).use { output ->
                    while (true) {
                        coroutineContext.ensureActive()
                        val read = input.read(buffer)
                        if (read <= 0) break
                        output.write(buffer, 0, read)
                        digest.update(buffer, 0, read)
                        downloaded += read
                        val progress = if (totalBytes > 0) {
                            (downloaded.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f)
                        } else {
                            0f
                        }
                        val nowNs = System.nanoTime()
                        if (nowNs - lastEmitNs >= 80_000_000L ||
                            progress - lastEmitProgress >= 0.01f ||
                            (totalBytes > 0 && downloaded >= totalBytes)
                        ) {
                            lastEmitNs = nowNs
                            lastEmitProgress = progress
                            onStatus(PackDownloadStatus.Downloading(progress, downloaded, totalBytes))
                        }
                    }
                }
            }
            val finalProgress = if (totalBytes > 0) {
                (downloaded.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f)
            } else {
                1f
            }
            onStatus(PackDownloadStatus.Downloading(finalProgress, downloaded, totalBytes))
        } finally {
            conn.disconnect()
        }

        val actualHex = digest.digest().joinToString("") { "%02x".format(it) }
        if (entry.sha256.isNotBlank() && !actualHex.equals(entry.sha256, ignoreCase = true)) {
            throw PackDownloadException(
                PackDownloadFailure.DAMAGED,
                "Checksum mismatch for $resortId",
                mayBeStale = true,
            )
        }
        return actualHex
    }

    fun getLocalPackSha256(resortId: String): String? {
        if (!isValidResortId(resortId)) return null
        val marker = File(packsRootDir(), "$resortId/$SHA256_MARKER_FILE")
        if (!marker.isFile) return null
        return runCatching { marker.readText(Charsets.UTF_8).trim() }
            .getOrNull()
            ?.takeIf { it.isNotBlank() }
    }

    fun hasUpdateAvailable(resortId: String, manifest: RemotePacksManifest?): Boolean {
        if (!isValidResortId(resortId)) return false
        if (!File(packsRootDir(), "$resortId/near.bin").isFile) return false
        val remoteSha = manifest?.packs?.get(resortId)?.sha256?.trim().orEmpty()
        if (remoteSha.isBlank()) return false
        val localSha = getLocalPackSha256(resortId)
        return !remoteSha.equals(localSha, ignoreCase = true)
    }

    fun deleteDownloadedPack(resortId: String): Boolean {
        if (!isValidResortId(resortId)) return false
        val dir = File(packsRootDir(), resortId)
        val deleted = if (dir.exists()) dir.deleteRecursively() else false
        if (deleted) {
            PackRepository.invalidateCatalogCache()
        }
        return deleted
    }

    fun pruneOrphanedPacks(validResortIds: Set<String>): Int {
        if (validResortIds.isEmpty()) return 0
        val root = packsRootDir()
        if (!root.isDirectory) return 0
        var removed = 0
        root.listFiles()?.forEach { child ->
            if (!child.isDirectory) return@forEach
            val name = child.name
            if (name.startsWith(".tmp_") || name.startsWith(".bak_")) return@forEach
            if (name !in validResortIds && child.deleteRecursively()) {
                removed++
            }
        }
        if (removed > 0) {
            PackRepository.invalidateCatalogCache()
        }
        return removed
    }

    private fun openConnectionFollowingRedirects(startUrl: String, maxRedirects: Int = 8): HttpURLConnection {
        var currentUrl = startUrl
        repeat(maxRedirects) {
            val parsedUrl = URL(currentUrl)
            if (!parsedUrl.protocol.equals("https", ignoreCase = true)) {
                error("Refusing non-HTTPS URL during pack download: $currentUrl")
            }
            val conn = (parsedUrl.openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = 15_000
                readTimeout = 60_000
                useCaches = false
                setRequestProperty("Cache-Control", "no-cache")
                setRequestProperty("User-Agent", "SkiResort3D-Android")
            }
            val code = try {
                conn.responseCode
            } catch (t: Throwable) {
                conn.disconnect()
                throw t
            }
            if (code == HttpURLConnection.HTTP_MOVED_PERM ||
                code == HttpURLConnection.HTTP_MOVED_TEMP ||
                code == HttpURLConnection.HTTP_SEE_OTHER ||
                code == 307 ||
                code == 308
            ) {
                val location = conn.getHeaderField("Location")
                conn.disconnect()
                if (location.isNullOrBlank()) {
                    error("Redirect without Location header from $currentUrl")
                }
                currentUrl = URL(URL(currentUrl), location).toString()
            } else {
                return conn
            }
        }
        error("Too many redirects from $startUrl")
    }

    companion object {
        private val RESORT_ID_REGEX = Regex("^[a-z0-9][a-z0-9_-]*$")
        fun isValidResortId(resortId: String): Boolean = RESORT_ID_REGEX.matches(resortId)
        const val SHA256_MARKER_FILE = ".sha256"
        const val MANIFEST_URL =
            "https://github.com/cheanlee0321/3d_ski_resort_map_android-releases/releases/download/maps-v1/packs_manifest.json"

        /** The French packs, which the original author does not publish. */
        const val FRANCE_MANIFEST_URL =
            "https://github.com/Gogodidi/ski-map/releases/download/maps-france-v1/packs_manifest.json"
    }
}
