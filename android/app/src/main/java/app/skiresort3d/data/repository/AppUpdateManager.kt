package app.skiresort3d.data.repository

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import app.skiresort3d.BuildConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlin.coroutines.coroutineContext

/** Several builds can share a version, so people see both numbers. */
fun versionLabel(name: String, code: Int) = "$name ($code)"

@Serializable
data class RemoteAppVersion(
    val schemaVersion: Int = 1,
    val tag: String = "",
    val versionCode: Int,
    val versionName: String,
    val apkUrl: String = "",
    val sizeBytes: Long = 0L,
    val sha256: String = "",
    val releaseNotes: String = "",
    val releaseNotesByLocale: Map<String, String> = emptyMap(),
) {
    val label: String get() = versionLabel(versionName, versionCode)

    fun notesFor(localeCode: String): String = releaseNotesByLocale[localeCode] ?: releaseNotes
}

sealed interface AppUpdateDownloadStatus {
    data object Idle : AppUpdateDownloadStatus
    data class Downloading(val progress: Float, val downloadedBytes: Long, val totalBytes: Long) : AppUpdateDownloadStatus
    data object Verifying : AppUpdateDownloadStatus
    data class ReadyToInstall(val apkFile: File) : AppUpdateDownloadStatus
    data class Error(val message: String) : AppUpdateDownloadStatus
}

class AppUpdateManager(
    private val context: Context,
) {
    fun updatesDir(): File = File(context.cacheDir, "updates")

    suspend fun fetchLatestVersion(
        connectTimeoutMs: Int = 5_000,
        readTimeoutMs: Int = 8_000,
    ): Result<RemoteAppVersion> = withContext(Dispatchers.IO) {
        try {
            val conn = openConnectionFollowingRedirects(
                startUrl = VERSION_JSON_URL,
                connectTimeoutMs = connectTimeoutMs,
                readTimeoutMs = readTimeoutMs,
            )
            try {
                val code = conn.responseCode
                if (code !in 200..299) {
                    error("HTTP $code fetching app_version.json")
                }
                val text = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                Result.success(parseVersionJson(text))
            } finally {
                conn.disconnect()
            }
        } catch (ce: CancellationException) {
            throw ce
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun downloadApk(
        remote: RemoteAppVersion,
        onStatus: (AppUpdateDownloadStatus) -> Unit,
    ): Result<File> = downloadMutex.withLock { downloadApkLocked(remote, onStatus) }

    private suspend fun downloadApkLocked(
        remote: RemoteAppVersion,
        onStatus: (AppUpdateDownloadStatus) -> Unit,
    ): Result<File> = withContext(Dispatchers.IO) {
        val dir = updatesDir().apply { mkdirs() }
        val targetFile = File(dir, "app-update-${remote.versionCode}.apk")
        val partFile = File(dir, "app-update-${remote.versionCode}.apk.part")
        try {
            val downloadUrl = resolveApkUrl(remote)

            if (targetFile.isFile) {
                onStatus(AppUpdateDownloadStatus.Verifying)
                val existingSha = computeFileSha256(targetFile)
                if (verifySha256(existingSha, remote.sha256)) {
                    verifyArchive(targetFile, remote)
                    onStatus(AppUpdateDownloadStatus.ReadyToInstall(targetFile))
                    return@withContext Result.success(targetFile)
                } else {
                    targetFile.delete()
                }
            }

            if (partFile.exists()) partFile.delete()
            onStatus(AppUpdateDownloadStatus.Downloading(0f, 0L, remote.sizeBytes))

            val conn = openConnectionFollowingRedirects(
                startUrl = downloadUrl,
                connectTimeoutMs = 15_000,
                readTimeoutMs = 60_000,
            )
            val digest = MessageDigest.getInstance("SHA-256")
            try {
                val code = conn.responseCode
                if (code !in 200..299) {
                    error("HTTP $code downloading APK")
                }
                val totalBytes = conn.contentLengthLong.takeIf { it > 0 } ?: remote.sizeBytes
                var downloaded = 0L
                val buffer = ByteArray(64 * 1024)
                var lastEmitNs = 0L
                var lastEmitProgress = -1f

                BufferedInputStream(conn.inputStream, 64 * 1024).use { input ->
                    BufferedOutputStream(FileOutputStream(partFile), 64 * 1024).use { output ->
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
                                onStatus(AppUpdateDownloadStatus.Downloading(progress, downloaded, totalBytes))
                            }
                        }
                    }
                }
                val finalProgress = if (totalBytes > 0) {
                    (downloaded.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f)
                } else {
                    1f
                }
                onStatus(AppUpdateDownloadStatus.Downloading(finalProgress, downloaded, totalBytes))
            } finally {
                conn.disconnect()
            }

            onStatus(AppUpdateDownloadStatus.Verifying)
            val actualHex = digest.digest().joinToString("") { "%02x".format(it) }
            if (!verifySha256(actualHex, remote.sha256)) {
                partFile.delete()
                error("APK SHA-256 checksum mismatch")
            }

            try {
                verifyArchive(partFile, remote)
            } catch (e: Exception) {
                partFile.delete()
                throw e
            }

            if (targetFile.exists()) targetFile.delete()
            if (!partFile.renameTo(targetFile)) {
                partFile.copyTo(targetFile, overwrite = true)
                partFile.delete()
            }

            dir.listFiles()?.forEach { file ->
                if (file.isFile && file.name != targetFile.name && file.name.endsWith(".apk")) {
                    file.delete()
                }
            }

            onStatus(AppUpdateDownloadStatus.ReadyToInstall(targetFile))
            Result.success(targetFile)
        } catch (ce: CancellationException) {
            if (partFile.exists()) partFile.delete()
            onStatus(AppUpdateDownloadStatus.Idle)
            throw ce
        } catch (err: Exception) {
            if (partFile.exists()) partFile.delete()
            onStatus(AppUpdateDownloadStatus.Error(err.message ?: "Download failed"))
            Result.failure(err)
        }
    }

    fun cleanupStaleUpdateApks(currentVersionCode: Int = BuildConfig.VERSION_CODE) {
        // A running background download owns the .part file
        if (!downloadMutex.tryLock()) return
        try {
            deleteStaleUpdateApks(currentVersionCode)
        } finally {
            downloadMutex.unlock()
        }
    }

    private fun deleteStaleUpdateApks(currentVersionCode: Int) {
        val dir = updatesDir()
        if (!dir.isDirectory) return
        dir.listFiles()?.forEach { file ->
            if (!file.isFile) return@forEach
            val name = file.name
            if (name.endsWith(".part")) {
                file.delete()
                return@forEach
            }
            val match = UPDATE_APK_REGEX.matchEntire(name)
            if (match != null) {
                val cachedCode = match.groupValues[1].toIntOrNull() ?: return@forEach
                if (cachedCode <= currentVersionCode) {
                    file.delete()
                }
            }
        }
    }

    /**
     * Android refuses an update signed with another key, but only after asking the user.
     * Checking first means a bad file is never offered.
     */
    private fun verifyArchive(apk: File, remote: RemoteAppVersion) {
        val pm = context.packageManager
        val archive = pm.getPackageArchiveInfo(apk.path, signatureFlags) ?: error("Not a readable APK")
        val problem = archiveProblem(
            packageName = archive.packageName,
            versionCode = PackageInfoCompat.getLongVersionCode(archive),
            signers = signerDigests(archive),
            expectedPackageName = context.packageName,
            expectedVersionCode = remote.versionCode.toLong(),
            installedSigners = signerDigests(pm.getPackageInfo(context.packageName, signatureFlags)),
        )
        if (problem != null) error(problem)
    }

    @Suppress("DEPRECATION")
    private val signatureFlags: Int =
        if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES

    @Suppress("DEPRECATION")
    private fun signerDigests(info: PackageInfo): Set<String> {
        val signatures = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
        return signatures.orEmpty().filterNotNull().map { signature ->
            MessageDigest.getInstance("SHA-256").digest(signature.toByteArray()).joinToString("") { "%02x".format(it) }
        }.toSet()
    }

    fun canRequestPackageInstalls(): Boolean = context.packageManager.canRequestPackageInstalls()

    fun buildUnknownSourcesSettingsIntent(): Intent = Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:${context.packageName}"),
    )

    fun buildInstallApkIntent(apkFile: File): Intent {
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile,
        )
        return Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
    }

    private fun computeFileSha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(32 * 1024)
        BufferedInputStream(file.inputStream()).use { input ->
            while (true) {
                val read = input.read(buffer)
                if (read <= 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun openConnectionFollowingRedirects(
        startUrl: String,
        connectTimeoutMs: Int,
        readTimeoutMs: Int,
        maxRedirects: Int = 8,
    ): HttpURLConnection {
        var currentUrl = startUrl
        repeat(maxRedirects) {
            val parsedUrl = URL(currentUrl)
            if (!parsedUrl.protocol.equals("https", ignoreCase = true)) {
                error("Refusing non-HTTPS URL during update check/download: $currentUrl")
            }
            val conn = (parsedUrl.openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                useCaches = false
                setRequestProperty("User-Agent", "SkiMap-Android")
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
        val ENABLED: Boolean = BuildConfig.UPDATE_BASE_URL.isNotBlank()

        private val FEED_PREFIX = "${BuildConfig.UPDATE_BASE_URL}/"
        private val VERSION_JSON_URL = "${FEED_PREFIX}app_version.json"
        const val AUTO_CHECK_INTERVAL_MS = 12L * 60L * 60L * 1000L

        /** One download at a time: the dialog and the background worker share the same files. */
        private val downloadMutex = Mutex()

        private val UPDATE_APK_REGEX = Regex("^app-update-(\\d+)\\.apk$")
        private val json = Json { ignoreUnknownKeys = true }

        fun parseVersionJson(raw: String): RemoteAppVersion =
            json.decodeFromString<RemoteAppVersion>(raw)

        fun isUpdateAvailable(remote: RemoteAppVersion, currentVersionCode: Int): Boolean =
            remote.versionCode > currentVersionCode

        fun isTrustedApkUrl(url: String, feedPrefix: String = FEED_PREFIX): Boolean =
            feedPrefix.startsWith("https://") && url.startsWith(feedPrefix) && ".." !in url

        fun resolveApkUrl(remote: RemoteAppVersion, feedPrefix: String = FEED_PREFIX): String {
            val candidate = remote.apkUrl.trim()
            if (!isTrustedApkUrl(candidate, feedPrefix)) {
                throw IllegalArgumentException("Untrusted APK URL: $candidate")
            }
            return candidate
        }

        fun verifySha256(actualHex: String, expectedHex: String): Boolean {
            val trimmed = expectedHex.trim()
            return trimmed.isNotEmpty() && actualHex.equals(trimmed, ignoreCase = true)
        }

        /** Returns why the APK must not be installed, or null when it is a genuine update of this app. */
        fun archiveProblem(
            packageName: String?,
            versionCode: Long,
            signers: Set<String>,
            expectedPackageName: String,
            expectedVersionCode: Long,
            installedSigners: Set<String>,
        ): String? = when {
            packageName != expectedPackageName -> "APK is for another app"
            versionCode != expectedVersionCode -> "APK version does not match the release feed"
            // Some Android versions can't read a file's signers. The system still checks them on install.
            signers.isNotEmpty() && signers != installedSigners -> "APK is signed with another key"
            else -> null
        }
    }
}
