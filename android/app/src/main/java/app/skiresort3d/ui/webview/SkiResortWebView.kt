package app.skiresort3d.ui.webview

import android.net.Uri
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.widget.FrameLayout
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.delay

class AndroidHostBridge(
    private val onRequestOpenResort: (String, String?) -> Unit,
    private val onRequestOpenExplore: () -> Unit,
    private val onRequestOpenPortal: () -> Unit,
    private val onOpenSkiPlan: () -> Unit = {},
    private val onSkiPlanChanged: (String) -> Unit = {},
    private val onSkiPlanImported: (String, String) -> Unit = { _, _ -> },
    private val onPickReliveMedia: () -> Unit = {},
    private val onSaveReliveProject: (String) -> Unit = {},
    private val onLoadReliveProjects: () -> String = { "[]" },
    private val onDeleteReliveProject: (String) -> Unit = {},
    private val onReliveExportStart: (String) -> Unit = {},
    private val onReliveExportChunk: (String) -> Unit = {},
    private val onReliveExportFinish: () -> Unit = {},
    private val onCloseReplay: () -> Unit = {},
    private val onOpenWatch: () -> Unit = {},
    private val onOpenSos: () -> Unit = {},
    private val onBack: () -> Unit = {},
    private val onOpenAr: () -> Unit = {},
    private val onOpenTeam: () -> Unit = {},
    private val onStayPicked: (String) -> Unit = {},
    private val onStayChanged: (String, String) -> Unit = { _, _ -> },
    private val onMeetupNew: () -> Unit = {},
    private val onMeetupPicked: (String) -> Unit = {},
    private val onMeetupTapped: (String) -> Unit = {},
    private val onChromeReady: (Boolean) -> Unit = {},
    private val onDayRoutesChanged: (String) -> Unit = {},
    private val onSkied: (String?) -> Unit = {},
) {
    @JavascriptInterface
    fun openView(view: String, resortId: String?) {
        when (view) {
            "resort" -> if (!resortId.isNullOrBlank()) onRequestOpenResort(resortId, "explore")
            "explore" -> onRequestOpenExplore()
            "portal" -> onRequestOpenPortal()
        }
    }

    @JavascriptInterface
    fun onOpenSkiPlan() {
        onOpenSkiPlan.invoke()
    }

    @JavascriptInterface
    fun onSkiPlanChanged(json: String) {
        onSkiPlanChanged.invoke(json)
    }

    @JavascriptInterface
    fun onSkiPlanImported(title: String, json: String) {
        onSkiPlanImported.invoke(title, json)
    }

    @JavascriptInterface
    fun onPickReliveMedia() {
        onPickReliveMedia.invoke()
    }

    @JavascriptInterface
    fun onSaveReliveProject(projectJson: String) {
        onSaveReliveProject.invoke(projectJson)
    }

    @JavascriptInterface
    fun onLoadReliveProjects(): String {
        return onLoadReliveProjects.invoke()
    }

    @JavascriptInterface
    fun onDeleteReliveProject(id: String) {
        onDeleteReliveProject.invoke(id)
    }

    @JavascriptInterface
    fun onReliveExportStart(metaJson: String) {
        onReliveExportStart.invoke(metaJson)
    }

    @JavascriptInterface
    fun onReliveExportChunk(base64Chunk: String) {
        onReliveExportChunk.invoke(base64Chunk)
    }

    @JavascriptInterface
    fun onReliveExportFinish() {
        onReliveExportFinish.invoke()
    }

    @JavascriptInterface
    fun onCloseReplay() {
        onCloseReplay.invoke()
    }

    @JavascriptInterface
    fun onOpenWatch() {
        onOpenWatch.invoke()
    }

    @JavascriptInterface
    fun onOpenSos() {
        onOpenSos.invoke()
    }

    @JavascriptInterface
    fun onBack() {
        onBack.invoke()
    }

    @JavascriptInterface
    fun onOpenAr() {
        onOpenAr.invoke()
    }

    @JavascriptInterface
    fun onOpenTeam() {
        onOpenTeam.invoke()
    }

    /** The place to stay chosen after `pickStay`, as JSON; empty when nothing was chosen. */
    @JavascriptInterface
    fun onStayPicked(json: String) {
        onStayPicked.invoke(json)
    }

    /** The stay saved on this phone for a resort, sent when its map opens and after each change. */
    @JavascriptInterface
    fun onStayChanged(resortId: String, json: String) {
        onStayChanged.invoke(resortId, json)
    }

    /** The person wants to plan a meeting point; the page waits for `pickMeetup`. */
    @JavascriptInterface
    fun onMeetupNew() {
        onMeetupNew.invoke()
    }

    /** The place chosen after `pickMeetup`, as JSON; empty when nothing was chosen. */
    @JavascriptInterface
    fun onMeetupPicked(json: String) {
        onMeetupPicked.invoke(json)
    }

    @JavascriptInterface
    fun onMeetupTapped(id: String) {
        onMeetupTapped.invoke(id)
    }

    /** True once the page draws its own Back and SOS keys, false when they go away. */
    @JavascriptInterface
    fun onChromeReady(ready: Boolean) {
        onChromeReady.invoke(ready)
    }

    /** The planned routes, or the one being skied, changed on the map page. */
    @JavascriptInterface
    fun onDayRoutesChanged(json: String) {
        onDayRoutesChanged.invoke(json)
    }

    /** Someone filled in a run that the phone did not record, or took one away again. */
    @JavascriptInterface
    fun onSkiedChanged(json: String) {
        onSkied.invoke(json)
    }

    /** They are done looking at where they skied. */
    @JavascriptInterface
    fun onSkiedClosed() {
        onSkied.invoke(null)
    }
}

// Back closes the keyboard but leaves the page's field focused, and the page can't see the keyboard go.
private const val LEAVE_FIELD_JS = "document.activeElement?.matches('input, textarea') && document.activeElement.blur()"

/**
 * Lightweight Compose host attaching a persistent WebView from [WebViewPool] without destroying it on dispose.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PooledSkiResortWebView(
    slot: WebSlot,
    pool: WebViewPool,
    url: String,
    localeCode: String,
    modifier: Modifier = Modifier,
    onHistoryUrlChanged: ((Uri) -> Unit)? = null,
    onRequestOpenResort: (String, String?) -> Unit = { _, _ -> },
    onRequestOpenExplore: () -> Unit = {},
    onRequestOpenPortal: () -> Unit = {},
    onOpenSkiPlan: () -> Unit = {},
    onSkiPlanChanged: (String) -> Unit = {},
    onSkiPlanImported: (String, String) -> Unit = { _, _ -> },
    onCloseReplay: () -> Unit = {},
    onOpenWatch: () -> Unit = {},
    onOpenSos: () -> Unit = {},
    onBack: () -> Unit = {},
    onOpenAr: () -> Unit = {},
    onOpenTeam: () -> Unit = {},
    onStayPicked: (String) -> Unit = {},
    onStayChanged: (String, String) -> Unit = { _, _ -> },
    meetups: MapMeetups = MapMeetups(),
    onSkied: (String?) -> Unit = {},
) {
    val currentMeetups by rememberUpdatedState(meetups)
    val currentHistoryCallback by rememberUpdatedState(onHistoryUrlChanged)
    val currentOpenResort by rememberUpdatedState(onRequestOpenResort)
    val currentOpenExplore by rememberUpdatedState(onRequestOpenExplore)
    val currentOpenPortal by rememberUpdatedState(onRequestOpenPortal)
    val currentOpenSkiPlan by rememberUpdatedState(onOpenSkiPlan)
    val currentPlanChanged by rememberUpdatedState(onSkiPlanChanged)
    val currentPlanImported by rememberUpdatedState(onSkiPlanImported)
    val currentCloseReplay by rememberUpdatedState(onCloseReplay)
    val currentOpenWatch by rememberUpdatedState(onOpenWatch)
    val currentOpenSos by rememberUpdatedState(onOpenSos)
    val currentBack by rememberUpdatedState(onBack)
    val currentOpenAr by rememberUpdatedState(onOpenAr)
    val currentOpenTeam by rememberUpdatedState(onOpenTeam)
    val currentStayPicked by rememberUpdatedState(onStayPicked)
    val currentStayChanged by rememberUpdatedState(onStayChanged)
    val currentSkied by rememberUpdatedState(onSkied)

    val callbacks = remember {
        PoolCallbacks(
            onHistoryUrlChanged = { uri -> currentHistoryCallback?.invoke(uri) },
            onRequestOpenResort = { id, from -> currentOpenResort(id, from) },
            onRequestOpenExplore = { currentOpenExplore() },
            onRequestOpenPortal = { currentOpenPortal() },
            onOpenSkiPlan = { currentOpenSkiPlan() },
            onSkiPlanChanged = { json -> currentPlanChanged(json) },
            onSkiPlanImported = { title, json -> currentPlanImported(title, json) },
            onCloseReplay = { currentCloseReplay() },
            onOpenWatch = { currentOpenWatch() },
            onOpenSos = { currentOpenSos() },
            onBack = { currentBack() },
            onOpenAr = { currentOpenAr() },
            onOpenTeam = { currentOpenTeam() },
            onStayPicked = { json -> currentStayPicked(json) },
            onStayChanged = { id, json -> currentStayChanged(id, json) },
            meetups = MapMeetups({ currentMeetups.onNew() }, { currentMeetups.onPicked(it) }, { currentMeetups.onTapped(it) }),
            onSkied = { json -> currentSkied(json) },
        )
    }

    val webView = remember(slot, pool, pool.generation(slot)) {
        when (slot) {
            WebSlot.EXPLORE -> pool.acquireExploreWebView(url, localeCode, callbacks)
            WebSlot.RESORT -> pool.acquireResortWebView(url, localeCode, callbacks)
        }
    }

    LaunchedEffect(slot, pool, url, localeCode) {
        when (slot) {
            WebSlot.EXPLORE -> pool.syncExploreWebView(url, localeCode, callbacks)
            WebSlot.RESORT -> pool.syncResortWebView(url, localeCode, callbacks)
        }
    }

    DisposableEffect(slot, pool, webView) {
        onDispose {
            (webView.parent as? ViewGroup)?.removeView(webView)
            when (slot) {
                WebSlot.EXPLORE -> pool.releaseExploreWebView(webView)
                WebSlot.RESORT -> pool.releaseResortWebView(webView)
            }
        }
    }

    val keyboardShown = WindowInsets.isImeVisible
    val wasShown = remember(webView) { booleanArrayOf(false) }
    LaunchedEffect(keyboardShown, webView) {
        if (keyboardShown) {
            wasShown[0] = true
        } else if (wasShown[0]) {
            // Turning the phone hides it for a moment
            delay(400)
            wasShown[0] = false
            webView.evaluateJavascript(LEAVE_FIELD_JS, null)
        }
    }

    AndroidView(
        factory = { ctx ->
            FrameLayout(ctx).apply {
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                )
                (webView.parent as? ViewGroup)?.removeView(webView)
                addView(
                    webView,
                    FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT,
                    ),
                )
            }
        },
        update = { container ->
            if (webView.parent !== container) {
                (webView.parent as? ViewGroup)?.removeView(webView)
                container.removeAllViews()
                container.addView(
                    webView,
                    FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT,
                    ),
                )
            }
        },
        modifier = modifier,
    )
}
