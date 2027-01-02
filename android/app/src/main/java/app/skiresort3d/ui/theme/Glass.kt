package app.skiresort3d.ui.theme

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect

/** How much of the bottom of a page the glass bars cover. Lists add it to their end. */
val LocalBarOverlap = compositionLocalOf { 0.dp }

/** The padding of a list, with room at the end so its last row stops above the glass bars. */
@Composable
fun listPadding(horizontal: Dp, top: Dp, bottom: Dp) =
    PaddingValues(start = horizontal, end = horizontal, top = top, bottom = bottom + LocalBarOverlap.current)

private const val MIN_MEMORY_BYTES = 3_500_000_000L

/** Blur needs Android 12, and costs too much on phones with little memory. Those keep solid bars. */
fun canShowGlass(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return false
    val manager = context.getSystemService(ActivityManager::class.java) ?: return false
    val memory = ActivityManager.MemoryInfo().also(manager::getMemoryInfo)
    return !manager.isLowRamDevice && memory.totalMem >= MIN_MEMORY_BYTES
}

// The same white and blur as the panels on the 3D map (web: glass.css)
private val BarGlass = HazeStyle(
    backgroundColor = Color.White,
    tint = HazeTint(Color.White.copy(alpha = 0.74f)),
    blurRadius = 24.dp,
    noiseFactor = 0f,
)

/**
 * Glass over what [source] draws, or solid white without one. The white stays under the glass too: the blur
 * thins out at its edges, where the sharp text of the list would show through.
 */
fun Modifier.barSurface(source: HazeState?): Modifier =
    background(Color.White).then(if (source == null) Modifier else Modifier.hazeEffect(source, BarGlass))
