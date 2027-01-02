package app.skiresort3d.ui.webview

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Message
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import android.widget.Toast
import android.os.SystemClock
import androidx.core.content.ContextCompat
import androidx.webkit.ScriptHandler
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebMessagePortCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import app.skiresort3d.BuildConfig
import app.skiresort3d.data.db.ReliveProjectEntity
import app.skiresort3d.data.db.SkiResortDatabase
import app.skiresort3d.data.geo.UserLocation
import app.skiresort3d.data.repository.DayRouteRepository
import app.skiresort3d.data.repository.PackRepository
import app.skiresort3d.export.ReliveExportBridge
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject

private const val TAG = "SkiResortWebView"
private const val LOCALE_STORAGE_KEY = "ski3d.locale"
private const val BACK_TIMEOUT_MS = 500L

/** A page that leaves a question unanswered this long counts as hanging. */
const val MAP_CHECK_MS = 2_000L

enum class WebSlot {
    EXPLORE,
    RESORT,
}

/** What the map tells about meeting points. */
class MapMeetups(
    /** The person wants a new one. Goes on with [WebViewPool.pickMeetup]. */
    val onNew: () -> Unit = {},
    /** The chosen place as JSON, empty when nothing was chosen. */
    val onPicked: (String) -> Unit = {},
    val onTapped: (String) -> Unit = {},
)

class PoolCallbacks(
    var onHistoryUrlChanged: ((Uri) -> Unit)? = null,
    var onRequestOpenResort: (String, String?) -> Unit = { _, _ -> },
    var onRequestOpenExplore: () -> Unit = {},
    var onRequestOpenPortal: () -> Unit = {},
    var onOpenSkiPlan: () -> Unit = {},
    var onSkiPlanChanged: (String) -> Unit = {},
    var onSkiPlanImported: (String, String) -> Unit = { _, _ -> },
    var onCloseReplay: () -> Unit = {},
    var onOpenWatch: () -> Unit = {},
    var onOpenSos: () -> Unit = {},
    var onBack: () -> Unit = {},
    var onOpenAr: () -> Unit = {},
    /** The team list on the map: leave for the app's own team page. */
    var onOpenTeam: () -> Unit = {},
    /** The place chosen after [WebViewPool.pickStay] as JSON, empty when nothing was chosen. */
    var onStayPicked: (String) -> Unit = {},
    /** Resort id and the stay saved on this phone as JSON, empty without one. */
    var onStayChanged: (String, String) -> Unit = { _, _ -> },
    var meetups: MapMeetups = MapMeetups(),
    /** A day as JSON after something was filled in by hand, null when they are done with it. */
    var onSkied: (String?) -> Unit = {},
)

/**
 * What the app draws over the 3D map, in dp (the page's px), so the page keeps its own keys clear.
 *
 * @property top lower edge of the navigation prompt, 0 without one
 * @property bottom height of the app's bottom panel, system bar included
 * @property safe system bars and cutout as top, right, bottom, left
 */
data class MapChrome(
    val top: Int = 0,
    val bottom: Int = 0,
    val sheetHidden: Boolean = false,
    val safe: List<Int> = listOf(0, 0, 0, 0),
) {
    fun toScript(): String {
        val sheet = if (sheetHidden) "hidden" else "auto"
        return "window.skiResortApp={v:2,top:$top,bottom:$bottom,sheet:'$sheet',safe:[${safe.joinToString(",")}]};" +
            "window.dispatchEvent(new Event('skiresort:chrome'));"
    }
}

/**
 * Activity-scoped pool preserving live WebView instances for MapLibre Explore and Three.js Resort 3D
 * so tab switches never destroy/reload WebGL contexts or trigger renderer teardown churn.
 */
/** Allows a few restarts in a short time, so a map that can't fit in memory doesn't loop. */
internal class RendererRecovery {
    private val restarts = ArrayDeque<Long>()

    fun shouldRestart(nowMs: Long): Boolean {
        while (restarts.isNotEmpty() && nowMs - restarts.first() > WINDOW_MS) restarts.removeFirst()
        if (restarts.size >= MAX_RESTARTS) return false
        restarts.addLast(nowMs)
        return true
    }

    companion object {
        const val MAX_RESTARTS = 2
        const val WINDOW_MS = 120_000L
    }
}

/**
 * Tells whether the page still answers. A page that hangs keeps its Back and SOS keys on screen, but
 * they do nothing, so the app has to show its own.
 */
internal class PageWatchdog {
    private var waiting = false
    var isHanging = false
        private set

    /** Call at a steady pace. True means: send the page a question now. */
    fun tick(): Boolean {
        if (waiting) {
            isHanging = true
            return false
        }
        waiting = true
        return true
    }

    fun answered() {
        waiting = false
        isHanging = false
    }
}

class WebViewPool(
    private val context: Context,
) {
    private class SlotEntry(
        val webView: WebView,
        val callbacks: PoolCallbacks,
        var lastUrl: String? = null,
        var lastLocale: String? = null,
        var localeScriptHandler: ScriptHandler? = null,
        var exportPort: WebMessagePortCompat? = null,
        var isAttached: Boolean = false,
    )

    private val dayRoutes = DayRouteRepository.getInstance(context)
    /** What the map has to show of the day routes once it is open: the name of a bridge call and its argument. */
    private var dayRouteAsk: Pair<String, String>? = null
    private var exploreSlot: SlotEntry? = null
    private var resortSlot: SlotEntry? = null
    private val generations = WebSlot.entries.associateWith { mutableIntStateOf(0) }
    private val recoveries = WebSlot.entries.associateWith { RendererRecovery() }
    private val mapChromeReady = mutableStateOf(false)
    private val mapHanging = mutableStateOf(false)
    private var mapWatchdog = PageWatchdog()
    private var latestMapChrome = MapChrome()
    private var locationPermissionRequester: (((Boolean) -> Unit) -> Unit)? = null
    private var latestUserLocation: UserLocation? = null
    private var latestReplayTrackJson: String? = null
    private var latestReplaySlot: WebSlot? = null
    private var latestMultiReplaySlot: WebSlot? = null
    private var latestMultiReplayJson: String? = null
    private var latestTeammatesJson: String = "[]"
    private var latestStaysJson: String = "[]"
    private var latestMeetupsJson = "[]"
    private var latestTeamJson = "null"
    private var latestDrawMode: Boolean = false
    private var latestInteractionMode: String = "browse"
    private var latestSkiPlanJson: String? = null
    private var latestNavSlot: WebSlot? = null
    private var latestNavJson: String? = null
    private var latestWatchActive: Boolean = false
    private val reliveExportBridge = ReliveExportBridge(context)
    private val reliveProjectDao by lazy { SkiResortDatabase.getInstance(context).reliveProjectDao() }
    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var jsSeqCounter: Long = 0L
    private var pendingFileCallback: ValueCallback<Array<Uri>>? = null
    private var fileChooserHandler: ((Array<String>, (List<Uri>) -> Unit) -> Unit)? = null

    fun setFileChooserHandler(handler: ((Array<String>, (List<Uri>) -> Unit) -> Unit)?) {
        fileChooserHandler = handler
    }

    /** Asks the user for the location permission when the map's own locate key needs it. */
    fun setLocationPermissionRequester(requester: (((Boolean) -> Unit) -> Unit)?) {
        locationPermissionRequester = requester
    }

    /** False while the 3D page's Back and SOS keys are missing or dead: the app then shows its own. */
    val isMapChromeReady: Boolean get() = mapChromeReady.value && !mapHanging.value

    /** Call every [MAP_CHECK_MS] while the 3D map is on screen. */
    fun checkMapAlive() {
        val wv = resortSlot?.webView ?: return
        val watchdog = mapWatchdog
        if (watchdog.tick()) {
            wv.evaluateJavascript("1") {
                watchdog.answered()
                if (watchdog === mapWatchdog) mapHanging.value = false
            }
        }
        mapHanging.value = watchdog.isHanging
    }

    private fun resetMapState() {
        mapChromeReady.value = false
        mapHanging.value = false
        mapWatchdog = PageWatchdog()
    }

    fun setMapChrome(chrome: MapChrome) {
        if (latestMapChrome == chrome) return
        latestMapChrome = chrome
        resortSlot?.webView?.let(::pushMapChromeTo)
    }

    private fun pushMapChromeTo(webView: WebView) {
        webView.post { webView.evaluateJavascript(latestMapChrome.toScript(), null) }
    }

    /**
     * Lets the 3D page close its top panel first. [onResult] gets false when nothing was open, or
     * when the page doesn't answer, so Back always works.
     */
    fun handleMapBack(onResult: (Boolean) -> Unit) {
        val wv = resortSlot?.webView
        if (wv == null || !mapChromeReady.value) {
            onResult(false)
            return
        }
        var answered = false
        val answer = { handled: Boolean ->
            if (!answered) {
                answered = true
                onResult(handled)
            }
        }
        wv.evaluateJavascript(
            "!!(window.SkiResortBridge&&window.SkiResortBridge.handleBack&&window.SkiResortBridge.handleBack())",
        ) { raw -> answer(raw == "true") }
        wv.postDelayed({ answer(false) }, BACK_TIMEOUT_MS)
    }

    private fun launchFileChooser(
        mimeTypes: Array<String>,
        callback: ValueCallback<Array<Uri>>?,
    ): Boolean {
        val handler = fileChooserHandler ?: return false
        pendingFileCallback?.onReceiveValue(null)
        pendingFileCallback = callback
        handler(mimeTypes) { uris ->
            val cb = pendingFileCallback
            pendingFileCallback = null
            cb?.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
        }
        return true
    }

    private fun attachReliveExportPort(entry: SlotEntry) {
        val webView = entry.webView
        runCatching { entry.exportPort?.close() }
        entry.exportPort = null
        if (
            !WebViewFeature.isFeatureSupported(WebViewFeature.CREATE_WEB_MESSAGE_CHANNEL) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_PORT_SET_MESSAGE_CALLBACK) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.POST_WEB_MESSAGE) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)
        ) {
            return
        }
        runCatching {
            val channel = WebViewCompat.createWebMessageChannel(webView)
            val nativePort = channel[0]
            val jsPort = channel[1]
            entry.exportPort = nativePort
            nativePort.setWebMessageCallback(object : WebMessagePortCompat.WebMessageCallbackCompat() {
                override fun onMessage(port: WebMessagePortCompat, message: WebMessageCompat?) {
                    val msg = message ?: return
                    when (msg.type) {
                        WebMessageCompat.TYPE_STRING -> {
                            val text = msg.data ?: return
                            val obj = runCatching { JSONObject(text) }.getOrNull() ?: return
                            when (obj.optString("type")) {
                                "start" -> runCatching { reliveExportBridge.start(text) }
                                    .onFailure { err -> Log.w(TAG, "Relive export port start failed: ${err.message}") }
                                "finish" -> webView.post {
                                    runCatching { reliveExportBridge.finishAndShare() }
                                        .onFailure { err -> Log.w(TAG, "Relive export port finish failed: ${err.message}") }
                                }
                                "abort" -> runCatching { reliveExportBridge.abort() }
                                    .onFailure { err -> Log.w(TAG, "Relive export port abort failed: ${err.message}") }
                            }
                        }
                        WebMessageCompat.TYPE_ARRAY_BUFFER -> {
                            msg.arrayBuffer?.let { bytes ->
                                runCatching { reliveExportBridge.appendBytes(bytes) }
                                    .onFailure { err -> Log.w(TAG, "Relive export port append failed: ${err.message}") }
                            }
                        }
                    }
                }
            })
            WebViewCompat.postWebMessage(
                webView,
                WebMessageCompat("relive-export-port", arrayOf(jsPort)),
                Uri.parse("https://${PackRepository.ASSET_HOST}"),
            )
        }.onFailure { err ->
            runCatching { entry.exportPort?.close() }
            entry.exportPort = null
            Log.w(TAG, "Failed to attach relive export WebMessagePort: ${err.message}")
        }
    }

    fun acquireExploreWebView(
        url: String,
        localeCode: String,
        callbacks: PoolCallbacks,
    ): WebView {
        val entry = exploreSlot ?: createSlot(WebSlot.EXPLORE, localeCode).also { exploreSlot = it }
        entry.isAttached = true
        entry.webView.onResume()
        acquireAndTrack(WebSlot.EXPLORE, entry, url, localeCode, callbacks)
        return entry.webView
    }

    fun syncExploreWebView(
        url: String,
        localeCode: String,
        callbacks: PoolCallbacks,
    ) {
        val entry = exploreSlot ?: return
        acquireAndTrack(WebSlot.EXPLORE, entry, url, localeCode, callbacks)
    }

    fun releaseExploreWebView(webView: WebView) {
        exploreSlot?.takeIf { it.webView === webView }?.let {
            it.isAttached = false
            resetCallbacks(it.callbacks)
            it.webView.onPause()
        }
    }

    fun acquireResortWebView(
        url: String,
        localeCode: String,
        callbacks: PoolCallbacks,
    ): WebView {
        val entry = resortSlot ?: createSlot(WebSlot.RESORT, localeCode).also { resortSlot = it }
        entry.isAttached = true
        entry.webView.onResume()
        acquireAndTrack(WebSlot.RESORT, entry, url, localeCode, callbacks)
        return entry.webView
    }

    fun syncResortWebView(
        url: String,
        localeCode: String,
        callbacks: PoolCallbacks,
    ) {
        val entry = resortSlot ?: return
        acquireAndTrack(WebSlot.RESORT, entry, url, localeCode, callbacks)
    }

    fun releaseResortWebView(webView: WebView) {
        resortSlot?.takeIf { it.webView === webView }?.let {
            it.isAttached = false
            resetCallbacks(it.callbacks)
            it.webView.onPause()
        }
    }

    /** Changes when a slot needs a new WebView, so the screen that shows it asks for one. */
    fun generation(slot: WebSlot): Int = generations.getValue(slot).intValue

    /**
     * Android ends the renderer when a map uses too much memory, and that WebView can't be used
     * again. Replace it up to [RendererRecovery.MAX_RESTARTS] times, then leave the map closed
     * until the user opens it again. Without this the whole app closes.
     */
    private fun onRendererGone(slot: WebSlot, gone: WebView) {
        val entry = (if (slot == WebSlot.EXPLORE) exploreSlot else resortSlot)
            ?.takeIf { it.webView === gone }
        if (entry != null) {
            runCatching { entry.exportPort?.close() }
            if (slot == WebSlot.EXPLORE) exploreSlot = null else resortSlot = null
            if (slot == WebSlot.RESORT) resetMapState()
        }
        (gone.parent as? ViewGroup)?.removeView(gone)
        gone.destroy()
        if (entry == null || !entry.isAttached) return
        if (recoveries.getValue(slot).shouldRestart(SystemClock.elapsedRealtime())) {
            generations.getValue(slot).intValue++
        } else {
            val message = when (entry.lastLocale?.take(2)) {
                "zh" -> "手機記憶體不足，地圖已停止。請關閉其他 App 後再開啟地圖。"
                "ja" -> "メモリが不足したため、地図が停止しました。ほかのアプリを閉じてから、もう一度開いてください。"
                else -> "Your phone ran low on memory and stopped the map. Close other apps, then open the map again."
            }
            Toast.makeText(context, message, Toast.LENGTH_LONG).show()
        }
    }

    private fun resetCallbacks(callbacks: PoolCallbacks) {
        callbacks.onHistoryUrlChanged = null
        callbacks.onRequestOpenResort = { _, _ -> }
        callbacks.onRequestOpenExplore = {}
        callbacks.onRequestOpenPortal = {}
        callbacks.onOpenSkiPlan = {}
        callbacks.onSkiPlanChanged = {}
        callbacks.onSkiPlanImported = { _, _ -> }
        callbacks.onCloseReplay = {}
        callbacks.onOpenWatch = {}
        callbacks.onOpenSos = {}
        callbacks.onBack = {}
        callbacks.onOpenAr = {}
        callbacks.onOpenTeam = {}
        callbacks.onStayPicked = {}
        callbacks.onStayChanged = { _, _ -> }
        callbacks.meetups = MapMeetups()
        callbacks.onSkied = {}
    }

    fun setUserLocation(location: UserLocation?) {
        latestUserLocation = location
        if (exploreSlot?.isAttached == true) {
            pushUserLocationTo(exploreSlot?.webView, location)
        }
        if (resortSlot?.isAttached == true) {
            pushUserLocationTo(resortSlot?.webView, location)
        }
    }

    fun setReplayTrack(slot: WebSlot?, json: String?) {
        latestReplaySlot = slot
        latestReplayTrackJson = json
        when (slot) {
            WebSlot.RESORT -> {
                pushReplayTrackTo(resortSlot?.webView, json)
                if (json != null) pushReplayTrackTo(exploreSlot?.webView, null)
            }
            WebSlot.EXPLORE -> {
                pushReplayTrackTo(exploreSlot?.webView, json)
                if (json != null) pushReplayTrackTo(resortSlot?.webView, null)
            }
            null -> {
                pushReplayTrackTo(resortSlot?.webView, null)
                pushReplayTrackTo(exploreSlot?.webView, null)
            }
        }
    }

    fun setTeammates(json: String) {
        val safe = json.ifBlank { "[]" }
        latestTeammatesJson = safe
        if (exploreSlot?.isAttached == true) {
            pushTeammatesTo(exploreSlot?.webView, safe)
        }
        if (resortSlot?.isAttached == true) {
            pushTeammatesTo(resortSlot?.webView, safe)
        }
    }

    fun setMultiReplay(slot: WebSlot?, json: String?) {
        latestMultiReplaySlot = slot
        latestMultiReplayJson = json
        when (slot) {
            WebSlot.RESORT -> {
                pushMultiReplayTo(resortSlot?.webView, json)
                if (json != null) pushMultiReplayTo(exploreSlot?.webView, null)
            }
            WebSlot.EXPLORE -> {
                pushMultiReplayTo(exploreSlot?.webView, json)
                if (json != null) pushMultiReplayTo(resortSlot?.webView, null)
            }
            null -> {
                pushMultiReplayTo(resortSlot?.webView, null)
                pushMultiReplayTo(exploreSlot?.webView, null)
            }
        }
    }

    fun controlReplay(action: String, value: Double? = null) {
        val targetSlot = latestMultiReplaySlot?.takeIf { latestMultiReplayJson != null } ?: latestReplaySlot
        val target = when (targetSlot) {
            WebSlot.RESORT -> resortSlot?.webView
            WebSlot.EXPLORE -> exploreSlot?.webView
            null -> null
        } ?: return
        val cmd = JSONObject().apply {
            put("action", action)
            if (value != null && value.isFinite()) put("value", value)
        }.toString()
        target.post {
            target.evaluateJavascript(
                "try { window.SkiResortBridge && window.SkiResortBridge.controlReplay($cmd); } catch (e) {}",
                null,
            )
        }
    }

    fun setDrawMode(enabled: Boolean) {
        setPlanInteractionMode(if (enabled) "draw" else "browse")
    }

    fun setPlanInteractionMode(mode: String) {
        val safe = if (mode == "tap" || mode == "draw") mode else "browse"
        latestInteractionMode = safe
        latestDrawMode = safe == "draw"
        val wv = resortSlot?.webView ?: return
        val quoted = JSONObject.quote(safe)
        val drawBool = latestDrawMode
        evalBridgeRetry(
            wv,
            "im",
            "if(b.setPlanInteractionMode){b.setPlanInteractionMode($quoted);return true;}if(b.setDrawMode){b.setDrawMode($drawBool);return true;}return false;",
        )
    }

    fun setSkiPlanWaypoints(json: String) {
        latestSkiPlanJson = json
        val wv = resortSlot?.webView ?: return
        val expr = jsJsonExpr(json, "[]")
        evalBridgeRetry(
            wv,
            "plan",
            "if(b.setSkiPlanWaypoints){b.setSkiPlanWaypoints($expr);return true;}return false;",
        )
    }

    fun undoSkiPlan() {
        val wv = resortSlot?.webView ?: return
        wv.post {
            wv.evaluateJavascript(
                "try { window.SkiResortBridge && window.SkiResortBridge.undoSkiPlan(); } catch (e) {}",
                null,
            )
        }
    }

    fun reverseSkiPlan() {
        val wv = resortSlot?.webView ?: return
        wv.post {
            wv.evaluateJavascript(
                "try { window.SkiResortBridge && window.SkiResortBridge.reverseSkiPlan(); } catch (e) {}",
                null,
            )
        }
    }

    fun clearSkiPlan() {
        latestSkiPlanJson = null
        val wv = resortSlot?.webView ?: return
        wv.post {
            wv.evaluateJavascript(
                "try { window.SkiResortBridge && window.SkiResortBridge.clearSkiPlan(); } catch (e) {}",
                null,
            )
        }
    }

    fun setWatchActive(active: Boolean) {
        latestWatchActive = active
        pushWatchActiveTo(exploreSlot?.webView, active)
    }

    private fun pushWatchActiveTo(webView: WebView?, active: Boolean) {
        val wv = webView ?: return
        val flag = if (active) "true" else "false"
        evalBridgeRetry(
            wv,
            "watch",
            "if(b.setWatchActive){b.setWatchActive($flag);return true;}return false;",
        )
    }

    fun setNavigationRoute(slot: WebSlot?, json: String?) {
        latestNavSlot = slot
        latestNavJson = json
        when (slot) {
            WebSlot.RESORT -> {
                pushNavRouteTo(resortSlot?.webView, json)
                if (json != null) pushNavRouteTo(exploreSlot?.webView, null)
            }
            WebSlot.EXPLORE -> {
                pushNavRouteTo(exploreSlot?.webView, json)
                if (json != null) pushNavRouteTo(resortSlot?.webView, null)
            }
            null -> {
                pushNavRouteTo(resortSlot?.webView, null)
                pushNavRouteTo(exploreSlot?.webView, null)
            }
        }
    }

    fun exportExploreRouteJson(onResult: (String?) -> Unit) {
        val wv = exploreSlot?.webView
        if (wv == null) {
            onResult(null)
            return
        }
        wv.post {
            wv.evaluateJavascript(
                "(function(){try{var r=window.SkiResortBridge&&window.SkiResortBridge.exportRouteJson();return r?JSON.stringify(r):null;}catch(e){return null;}})()",
            ) { raw ->
                if (raw.isNullOrBlank() || raw == "null") {
                    onResult(null)
                } else {
                    // evaluateJavascript returns a JSON-encoded string literal for string results
                    val unquoted = runCatching { org.json.JSONTokener(raw).nextValue()?.toString() }.getOrNull()
                    onResult(unquoted?.takeIf { it != "null" && it.isNotBlank() })
                }
            }
        }
    }

    fun invalidateResort(resortId: String) {
        val entry = resortSlot ?: return
        val encoded = runCatching { java.net.URLEncoder.encode(resortId, "UTF-8") }.getOrDefault(resortId)
        val last = entry.lastUrl
        if (last != null && (last.contains("resort=$encoded") || last.contains("resort=$resortId"))) {
            entry.lastUrl = null
        }
        entry.webView.post {
            entry.webView.clearCache(true)
        }
    }

    fun resetExploreTo(url: String) {
        val entry = exploreSlot ?: return
        entry.lastUrl = url
        entry.webView.post {
            entry.webView.loadUrl(url)
        }
    }

    fun destroyAll() {
        pendingFileCallback?.onReceiveValue(null)
        pendingFileCallback = null
        reliveExportBridge.abort()
        ioScope.cancel()
        listOf(exploreSlot, resortSlot).forEach { entry ->
            if (entry != null) {
                runCatching { entry.exportPort?.close() }
                entry.exportPort = null
                entry.webView.let { wv ->
                    (wv.parent as? ViewGroup)?.removeView(wv)
                    wv.stopLoading()
                    wv.destroy()
                }
            }
        }
        exploreSlot = null
        resortSlot = null
    }

    private fun acquireAndTrack(
        slot: WebSlot,
        entry: SlotEntry,
        url: String,
        localeCode: String,
        callbacks: PoolCallbacks,
    ) {
        entry.callbacks.onHistoryUrlChanged = callbacks.onHistoryUrlChanged
        entry.callbacks.onRequestOpenResort = callbacks.onRequestOpenResort
        entry.callbacks.onRequestOpenExplore = callbacks.onRequestOpenExplore
        entry.callbacks.onRequestOpenPortal = callbacks.onRequestOpenPortal
        entry.callbacks.onOpenSkiPlan = callbacks.onOpenSkiPlan
        entry.callbacks.onSkiPlanChanged = callbacks.onSkiPlanChanged
        entry.callbacks.onSkiPlanImported = callbacks.onSkiPlanImported
        entry.callbacks.onCloseReplay = callbacks.onCloseReplay
        entry.callbacks.onOpenWatch = callbacks.onOpenWatch
        entry.callbacks.onOpenSos = callbacks.onOpenSos
        entry.callbacks.onBack = callbacks.onBack
        entry.callbacks.onOpenAr = callbacks.onOpenAr
        entry.callbacks.onOpenTeam = callbacks.onOpenTeam
        entry.callbacks.onStayPicked = callbacks.onStayPicked
        entry.callbacks.onStayChanged = callbacks.onStayChanged
        entry.callbacks.meetups = callbacks.meetups
        entry.callbacks.onSkied = callbacks.onSkied

        val wv = entry.webView
        val localeChanged = entry.lastLocale != localeCode
        val needsReload = entry.lastUrl != url || localeChanged
        entry.lastLocale = localeCode
        if (localeChanged) {
            updateDocumentStartLocaleScript(entry, localeCode)
        }
        if (needsReload) {
            entry.lastUrl = url
            if (slot == WebSlot.RESORT) resetMapState()
            syncLocaleStorage(wv, localeCode)
            wv.loadUrl(url)
        } else {
            pushUserLocationTo(wv, latestUserLocation)
            pushTeammatesTo(wv, latestTeammatesJson)
            pushStaysTo(wv, latestStaysJson)
            pushMeetupsTo(wv, latestMeetupsJson)
            if (slot == WebSlot.RESORT) pushTeamTo(wv, latestTeamJson)
            if (slot == WebSlot.RESORT) showDayRouteIfAsked(wv)
            if (latestReplaySlot == slot && latestReplayTrackJson != null) {
                pushReplayTrackTo(wv, latestReplayTrackJson)
            }
            if (latestMultiReplaySlot == slot && latestMultiReplayJson != null) {
                pushMultiReplayTo(wv, latestMultiReplayJson)
            }
            if (latestNavSlot == slot && latestNavJson != null) {
                pushNavRouteTo(wv, latestNavJson)
            }
            if (slot == WebSlot.RESORT) {
                setPlanInteractionMode(latestInteractionMode)
                latestSkiPlanJson?.let { setSkiPlanWaypoints(it) }
            } else if (slot == WebSlot.EXPLORE) {
                pushWatchActiveTo(wv, latestWatchActive)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createSlot(slot: WebSlot, initialLocale: String): SlotEntry {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        val callbacks = PoolCallbacks()
        lateinit var entry: SlotEntry

        val webView = WebView(context).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            )
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            setBackgroundColor(android.graphics.Color.parseColor("#F2F7FB"))
            isFocusable = true
            isFocusableInTouchMode = true

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                setGeolocationEnabled(true)
                allowFileAccess = false
                allowContentAccess = false
                mediaPlaybackRequiresUserGesture = false
                setSupportMultipleWindows(true)
                javaScriptCanOpenWindowsAutomatically = true
                loadWithOverviewMode = true
                useWideViewPort = true
                mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                cacheMode = WebSettings.LOAD_DEFAULT
            }

            addJavascriptInterface(
                AndroidHostBridge(
                    onRequestOpenResort = { id, from -> post { callbacks.onRequestOpenResort(id, from) } },
                    onRequestOpenExplore = { post { callbacks.onRequestOpenExplore() } },
                    onRequestOpenPortal = { post { callbacks.onRequestOpenPortal() } },
                    onOpenSkiPlan = { post { callbacks.onOpenSkiPlan() } },
                    onSkiPlanChanged = { planJson ->
                        post {
                            latestSkiPlanJson = planJson
                            callbacks.onSkiPlanChanged(planJson)
                        }
                    },
                    onSkiPlanImported = { title, planJson -> post { callbacks.onSkiPlanImported(title, planJson) } },
                    onPickReliveMedia = {
                        post {
                            launchFileChooser(arrayOf("image/*", "video/*"), null)
                        }
                    },
                    onSaveReliveProject = { projectJson ->
                        ioScope.launch {
                            runCatching {
                                val obj = JSONObject(projectJson)
                                val now = System.currentTimeMillis()
                                val id = obj.optString("id").ifBlank { "relive-$now" }
                                val entity = ReliveProjectEntity(
                                    id = id,
                                    title = obj.optString("title", "Replay"),
                                    engineHint = obj.optString("engineHint", "maplibre"),
                                    resortId = if (obj.has("resortId") && !obj.isNull("resortId")) obj.optString("resortId") else null,
                                    projectJson = projectJson,
                                    mediaUrisJson = obj.optJSONArray("mediaItems")?.toString() ?: "[]",
                                    createdAtMs = obj.optLong("createdAtMs", now),
                                    updatedAtMs = now,
                                )
                                reliveProjectDao.upsert(entity)
                            }.onFailure { err ->
                                Log.w(TAG, "Failed to save relive project: ${err.message}")
                            }
                        }
                    },
                    onLoadReliveProjects = {
                        runCatching {
                            runBlocking(Dispatchers.IO) {
                                val arr = JSONArray()
                                reliveProjectDao.getAll().forEach { row ->
                                    runCatching { JSONObject(row.projectJson) }.getOrNull()?.let { arr.put(it) }
                                }
                                arr.toString()
                            }
                        }.getOrDefault("[]")
                    },
                    onDeleteReliveProject = { id ->
                        ioScope.launch {
                            runCatching { reliveProjectDao.deleteById(id) }
                        }
                    },
                    onReliveExportStart = { metaJson ->
                        runCatching { reliveExportBridge.start(metaJson) }
                            .onFailure { err -> Log.w(TAG, "Relive export start failed: ${err.message}") }
                    },
                    onReliveExportChunk = { base64Chunk ->
                        runCatching { reliveExportBridge.appendBase64Chunk(base64Chunk) }
                            .onFailure { err -> Log.w(TAG, "Relive export chunk failed: ${err.message}") }
                    },
                    onReliveExportFinish = {
                        post {
                            runCatching { reliveExportBridge.finishAndShare() }
                                .onFailure { err -> Log.w(TAG, "Relive export finish failed: ${err.message}") }
                        }
                    },
                    onCloseReplay = { post { callbacks.onCloseReplay() } },
                    onOpenWatch = { post { callbacks.onOpenWatch() } },
                    onOpenSos = { post { callbacks.onOpenSos() } },
                    onBack = { post { callbacks.onBack() } },
                    onOpenAr = { post { callbacks.onOpenAr() } },
                    onOpenTeam = { post { callbacks.onOpenTeam() } },
                    onStayPicked = { json -> post { callbacks.onStayPicked(json) } },
                    onStayChanged = { id, json -> post { callbacks.onStayChanged(id, json) } },
                    onMeetupNew = { post { callbacks.meetups.onNew() } },
                    onMeetupPicked = { json -> post { callbacks.meetups.onPicked(json) } },
                    onMeetupTapped = { id -> post { callbacks.meetups.onTapped(id) } },
                    onChromeReady = { ready ->
                        post { if (slot == WebSlot.RESORT) mapChromeReady.value = ready }
                    },
                    onDayRoutesChanged = { json -> post { dayRoutes.save(json) } },
                    onSkied = { json -> post { callbacks.onSkied(json) } },
                ),
                "AndroidHost",
            )

            webViewClient = AssetWebViewClient(
                context = context,
                onHistoryUrlChanged = { uri -> callbacks.onHistoryUrlChanged?.invoke(uri) },
                onPageFinishedCallback = {
                    val activeLocale = entry.lastLocale ?: initialLocale
                    syncLocaleStorage(this, activeLocale)
                    pushUserLocationTo(this, latestUserLocation)
                    pushTeammatesTo(this, latestTeammatesJson)
                    pushStaysTo(this, latestStaysJson)
                    pushMeetupsTo(this, latestMeetupsJson)
                    if (slot == WebSlot.RESORT) pushTeamTo(this, latestTeamJson)
                    pushDayRoutesTo(this)
                    if (slot == WebSlot.RESORT) showDayRouteIfAsked(this)
                    if (latestReplaySlot == slot && latestReplayTrackJson != null) {
                        pushReplayTrackTo(this, latestReplayTrackJson)
                    }
                    if (latestMultiReplaySlot == slot && latestMultiReplayJson != null) {
                        pushMultiReplayTo(this, latestMultiReplayJson)
                    }
                    if (latestNavSlot == slot && latestNavJson != null) {
                        pushNavRouteTo(this, latestNavJson)
                    }
                    if (slot == WebSlot.RESORT) {
                        pushMapChromeTo(this)
                        setPlanInteractionMode(latestInteractionMode)
                        latestSkiPlanJson?.let { setSkiPlanWaypoints(it) }
                    } else if (slot == WebSlot.EXPLORE) {
                        pushWatchActiveTo(this, latestWatchActive)
                    }
                    attachReliveExportPort(entry)
                },
                onRendererGone = { gone -> onRendererGone(slot, gone) },
            )

            webChromeClient = object : WebChromeClient() {
                override fun onGeolocationPermissionsShowPrompt(
                    origin: String?,
                    callback: GeolocationPermissions.Callback?,
                ) {
                    val hasLocationPerm =
                        ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                        ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                    val parsedOrigin = origin?.let { runCatching { Uri.parse(it) }.getOrNull() }
                    val isAllowedOrigin = parsedOrigin != null &&
                        parsedOrigin.scheme.equals("https", ignoreCase = true) &&
                        parsedOrigin.host.equals(PackRepository.ASSET_HOST, ignoreCase = true)
                    val requester = locationPermissionRequester
                    if (isAllowedOrigin && !hasLocationPerm && requester != null) {
                        requester { granted -> callback?.invoke(origin, granted, false) }
                    } else {
                        callback?.invoke(origin, hasLocationPerm && isAllowedOrigin, false)
                    }
                }

                override fun onConsoleMessage(consoleMessage: ConsoleMessage): Boolean {
                    val level = consoleMessage.messageLevel()
                    val msg = "[${consoleMessage.sourceId()}:${consoleMessage.lineNumber()}] ${consoleMessage.message()}"
                    when (level) {
                        ConsoleMessage.MessageLevel.ERROR -> Log.e(TAG, msg)
                        ConsoleMessage.MessageLevel.WARNING -> Log.w(TAG, msg)
                        else -> if (BuildConfig.DEBUG) Log.d(TAG, msg)
                    }
                    return true
                }

                override fun onCreateWindow(
                    view: WebView?,
                    isDialog: Boolean,
                    isUserGesture: Boolean,
                    resultMsg: Message?,
                ): Boolean {
                    val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                    var destroyed = false
                    val tempWebView = WebView(context).apply {
                        webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(
                                v: WebView,
                                request: WebResourceRequest,
                            ): Boolean {
                                ExternalLinkLauncher.openInCustomTab(context, request.url.toString())
                                if (!destroyed) {
                                    destroyed = true
                                    v.post { v.destroy() }
                                }
                                return true
                            }
                        }
                    }
                    tempWebView.postDelayed({
                        if (!destroyed) {
                            destroyed = true
                            tempWebView.destroy()
                        }
                    }, 10_000L)
                    transport.webView = tempWebView
                    resultMsg.sendToTarget()
                    return true
                }

                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?,
                ): Boolean {
                    val accepted = fileChooserParams?.acceptTypes
                        ?.map { it.trim() }
                        ?.filter { it.isNotEmpty() && !it.startsWith(".") }
                        ?.toTypedArray()
                        ?.takeIf { it.isNotEmpty() }
                        ?: arrayOf("*/*")
                    return launchFileChooser(accepted, filePathCallback)
                }
            }
        }

        entry = SlotEntry(webView = webView, callbacks = callbacks, lastLocale = initialLocale)
        updateDocumentStartLocaleScript(entry, initialLocale)
        return entry
    }

    private fun updateDocumentStartLocaleScript(entry: SlotEntry, localeCode: String) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return
        entry.localeScriptHandler?.remove()
        val safeLocale = JSONObject.quote(localeCode)
        val script = """
            try {
                window.localStorage.setItem('$LOCALE_STORAGE_KEY', $safeLocale);
            } catch (e) {}
        """.trimIndent()
        entry.localeScriptHandler = WebViewCompat.addDocumentStartJavaScript(
            entry.webView,
            script,
            setOf("https://${PackRepository.ASSET_HOST}"),
        )
    }

    private fun jsJsonExpr(json: String?, fallback: String = "null"): String {
        if (json.isNullOrBlank()) return fallback
        val quoted = JSONObject.quote(json)
            .replace("\u2028", "\\u2028")
            .replace("\u2029", "\\u2029")
        return "JSON.parse($quoted)"
    }

    private fun syncLocaleStorage(webView: WebView, localeCode: String) {
        val safeLocale = JSONObject.quote(localeCode)
        webView.evaluateJavascript(
            "try { window.localStorage.setItem('$LOCALE_STORAGE_KEY', $safeLocale); } catch (e) {}",
            null,
        )
    }

    private fun evalBridgeRetry(webView: WebView, channel: String, invokeBody: String) {
        val seq = ++jsSeqCounter
        val chKey = JSONObject.quote(channel)
        webView.post {
            webView.evaluateJavascript(
                "(function(){var s=(window.__skiSeq=window.__skiSeq||{});s[$chKey]=$seq;(function r(n){try{if(s[$chKey]!==$seq)return;var b=window.SkiResortBridge;if(b){if((function(){$invokeBody})())return;}if(n>0){setTimeout(function(){r(n-1)},200);}}catch(e){}})(30);})();",
                null,
            )
        }
    }

    private fun pushUserLocationTo(webView: WebView?, location: UserLocation?) {
        if (webView == null) return
        val payload = if (location == null || !location.lat.isFinite() || !location.lon.isFinite()) {
            "null"
        } else {
            JSONObject().apply {
                put("lat", location.lat)
                put("lon", location.lon)
                location.ele?.let { if (it.isFinite()) put("ele", it) }
                location.heading?.let { if (it.isFinite()) put("heading", it.toDouble()) }
                location.accuracy?.let { if (it.isFinite()) put("accuracy", it.toDouble()) }
            }.toString()
        }
        evalBridgeRetry(
            webView,
            "loc",
            "if(b.setUserLocation){b.setUserLocation($payload);return true;}return false;",
        )
    }

    private fun pushReplayTrackTo(webView: WebView?, json: String?) {
        if (webView == null) return
        val expr = jsJsonExpr(json, "null")
        evalBridgeRetry(
            webView,
            "replay",
            "if(b.setReplayTrack){b.setReplayTrack($expr);return true;}return false;",
        )
    }

    private fun pushNavRouteTo(webView: WebView?, json: String?) {
        if (webView == null) return
        val expr = jsJsonExpr(json, "null")
        evalBridgeRetry(
            webView,
            "nav",
            "if(b.setNavigationRoute){b.setNavigationRoute($expr);return true;}return false;",
        )
    }

    /** Call before opening the map: it then shows the route being skied. */
    fun openDayRouteOnMap() {
        dayRouteAsk = "openDayRoute" to ""
    }

    /** Call before opening the map: it then starts a new route. */
    fun openDayPlannerOnMap() {
        dayRouteAsk = "openDayPlanner" to ""
    }

    /** Call before opening the map: it then shows this route, which need not be one of the saved ones. */
    fun showDayRouteOnMap(json: String) {
        dayRouteAsk = "showDayRoute" to jsText(json)
    }

    /** Call before opening the map: it then shows where someone skied. See [app.skiresort3d.data.trips.skiedJson]. */
    fun showSkiedOnMap(json: String) {
        dayRouteAsk = "showSkied" to jsText(json)
    }

    // The page parses the text itself, so it travels as one JavaScript string.
    private fun jsText(text: String) = JSONObject.quote(text).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")

    /** For a map that is open already. */
    fun showAsked() {
        resortSlot?.webView?.let(::showDayRouteIfAsked)
    }

    private fun showDayRouteIfAsked(webView: WebView) {
        val (call, argument) = dayRouteAsk ?: return
        dayRouteAsk = null
        evalBridgeRetry(webView, "dayroute", "if(b.$call){b.$call($argument);return true;}return false;")
    }

    /** Gives a page that lost its storage the app's copy. The page keeps the newer of the two. */
    private fun pushDayRoutesTo(webView: WebView) {
        val json = dayRoutes.json ?: return
        val text = jsText(json)
        evalBridgeRetry(
            webView,
            "dayroutes",
            "if(b.setDayRoutes){b.setDayRoutes($text);return true;}return false;",
        )
    }

    private fun pushTeammatesTo(webView: WebView?, json: String) {
        if (webView == null) return
        val expr = jsJsonExpr(json, "[]")
        evalBridgeRetry(
            webView,
            "team",
            "if(b.setTeammates){b.setTeammates($expr);return true;}return false;",
        )
    }

    /**
     * Opens the page to choose a place to stay. The answer comes through [PoolCallbacks.onStayPicked].
     * With [save] the place also becomes the stay saved on this phone.
     */
    fun pickStay(save: Boolean = false) {
        val webView = resortSlot?.webView ?: return
        evalBridgeRetry(webView, "pickStay", "if(b.pickStay){b.pickStay($save);return true;}return false;")
    }

    /** Marks where the members of a ski trip stay; `[]` brings back the stay saved on this phone. */
    fun setStays(json: String) {
        latestStaysJson = json.ifBlank { "[]" }
        pushStaysTo(resortSlot?.webView, latestStaysJson)
    }

    /** Flags of meeting points on the map. */
    fun setMeetups(json: String) {
        latestMeetupsJson = json.ifBlank { "[]" }
        pushMeetupsTo(resortSlot?.webView, latestMeetupsJson)
    }

    private fun pushMeetupsTo(webView: WebView?, json: String) {
        if (webView == null) return
        val expr = jsJsonExpr(json, "[]")
        evalBridgeRetry(webView, "meetups", "if(b.setMeetups){b.setMeetups($expr);return true;}return false;")
    }

    /** Everyone in the team for the list on the map; `null` without a team. */
    fun setTeam(json: String) {
        latestTeamJson = json.ifBlank { "null" }
        pushTeamTo(resortSlot?.webView, latestTeamJson)
    }

    private fun pushTeamTo(webView: WebView?, json: String) {
        if (webView == null) return
        val expr = jsJsonExpr(json, "null")
        evalBridgeRetry(webView, "teamList", "if(b.setTeam){b.setTeam($expr);return true;}return false;")
    }

    /** Lets the open map ask where to meet. */
    fun pickMeetup() {
        val webView = resortSlot?.webView ?: return
        evalBridgeRetry(webView, "pickMeetup", "if(b.pickMeetup){b.pickMeetup();return true;}return false;")
    }

    /** Call before opening the map: it then asks where to meet. */
    fun pickMeetupOnMap() {
        dayRouteAsk = "pickMeetup" to ""
    }

    /** Call before opening the map: it then moves to this place. */
    fun showPlaceOnMap(lat: Double, lon: Double) {
        dayRouteAsk = "showPlace" to "{lat:$lat,lon:$lon}"
    }

    private fun pushStaysTo(webView: WebView?, json: String) {
        if (webView == null) return
        val expr = jsJsonExpr(json, "[]")
        evalBridgeRetry(webView, "stays", "if(b.setStays){b.setStays($expr);return true;}return false;")
    }

    private fun pushMultiReplayTo(webView: WebView?, json: String?) {
        if (webView == null) return
        val expr = jsJsonExpr(json, "null")
        evalBridgeRetry(
            webView,
            "mreplay",
            "if(b.setMultiReplay){b.setMultiReplay($expr);return true;}return false;",
        )
    }
}
