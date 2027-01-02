package app.skiresort3d.ui.trips

import android.annotation.SuppressLint
import android.content.Context
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import android.webkit.WebViewClient
import app.skiresort3d.data.repository.PackRepository
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.json.Json
import kotlin.coroutines.resume

private const val READ_STAYS =
    "Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith('ski3d.stay.v1.')).map(k => [k.slice(14), localStorage.getItem(k)]))"

/**
 * Reads the stays that the map keeps in its page storage, without opening the map. Before 1.4.0 only the map knew them.
 * Call on the main thread.
 * @return by resort, as the map would have told it; null when the storage could not be read
 */
@SuppressLint("SetJavaScriptEnabled")
internal suspend fun readMapStays(context: Context): Map<String, String>? {
    val page = runCatching { WebView(context) }.getOrNull() ?: return null
    return try {
        suspendCancellableCoroutine { done ->
            fun finish(stays: Map<String, String>?) {
                if (done.isActive) done.resume(stays)
            }
            page.settings.javaScriptEnabled = true
            page.settings.domStorageEnabled = true
            page.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String?) =
                    view.evaluateJavascript(READ_STAYS) { finish(mapStays(it)) }

                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                    finish(null)
                    return true
                }
            }
            // An empty page at the map's address sees the same storage.
            page.loadDataWithBaseURL("https://${PackRepository.ASSET_HOST}/", "<!doctype html>", "text/html", "utf-8", null)
        }
    } finally {
        page.destroy()
    }
}

internal fun mapStays(json: String?): Map<String, String>? =
    runCatching { Json.decodeFromString<Map<String, String>>(json.orEmpty()) }.getOrNull()
