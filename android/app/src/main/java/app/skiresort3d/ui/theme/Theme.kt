package app.skiresort3d.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// Shared design tokens 1.0 (web: src/tokens.css)
val AlpineBlue = Color(0xFF0A5BD0)
val AlpineBlueDark = Color(0xFF0847A3)
val AlpineIce = Color(0xFFF3F5F8)
val AlpineSurface = Color(0xFFFFFFFF)
val AlpineInk = Color(0xFF0E1621)
val AlpineMuted = Color(0xFF5A6676)
val AlpineBorder = Color(0xFFD3D9E1)
val BcOrange = Color(0xFFE07B00)
val BcOrangeBg = Color(0xFFFFF3E0)
val OfflineGreen = Color(0xFF146C33)
val OfflineGreenBg = Color(0xFFE8F7EE)
val OnlineBlueBg = Color(0xFFE3ECFA)
val SosRed = Color(0xFFC8211A)

private val LightAlpineColors = lightColorScheme(
    primary = AlpineBlue,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFE3ECFA),
    onPrimaryContainer = AlpineInk,
    secondary = BcOrange,
    onSecondary = Color.White,
    secondaryContainer = OnlineBlueBg,
    onSecondaryContainer = AlpineBlueDark,
    background = AlpineIce,
    onBackground = AlpineInk,
    surface = AlpineSurface,
    onSurface = AlpineInk,
    surfaceVariant = Color(0xFFEEF1F5),
    onSurfaceVariant = AlpineMuted,
    outline = AlpineBorder,
    // Dialogs, menus and the calendar; the defaults are purple.
    surfaceContainerLow = AlpineSurface,
    surfaceContainer = AlpineSurface,
    surfaceContainerHigh = AlpineSurface,
    surfaceContainerHighest = Color(0xFFEEF1F5),
)

@Composable
fun SkiResortTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = LightAlpineColors,
        content = content,
    )
}
