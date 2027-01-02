package app.skiresort3d.ui.common

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics

private class FullScreenHost {
    var page by mutableStateOf<(@Composable () -> Unit)?>(null)
}

private val LocalFullScreenHost = staticCompositionLocalOf<FullScreenHost?> { null }

/** The whole app. A [FullScreenPage] from anywhere inside it is drawn on top. */
@Composable
fun FullScreenRoot(content: @Composable () -> Unit) {
    val host = remember { FullScreenHost() }
    CompositionLocalProvider(LocalFullScreenHost provides host) {
        Box(Modifier.fillMaxSize()) {
            // TalkBack must not reach what the page covers
            Box(if (host.page != null) Modifier.fillMaxSize().clearAndSetSemantics {} else Modifier.fillMaxSize()) { content() }
            host.page?.let { page -> Surface(Modifier.fillMaxSize()) { page() } }
        }
    }
}

/**
 * Covers the whole screen while it is in the composition. Not a Dialog: that gets a window of its own, which
 * stays clear of the camera cutout, so that a strip of the app shows beside it when the phone lies on its side.
 */
@Composable
fun FullScreenPage(content: @Composable () -> Unit) {
    val host = LocalFullScreenHost.current ?: return content()
    val latest by rememberUpdatedState(content)
    DisposableEffect(host) {
        host.page = { latest() }
        onDispose { host.page = null }
    }
}
