package app.skiresort3d.ui.update

import android.content.Context
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.produceState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.BuildConfig
import app.skiresort3d.data.repository.versionLabel
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineIce
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.OnlineBlueBg
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * What changed in this version, shown once after an update. The text and the pictures come from
 * `release-notes/` and `release-cards/`, which the build copies into the assets.
 */
object WhatsNew {
    private const val NOTES = "whats_new/notes.json"
    private const val SEEN = "seen_version_code"

    private fun prefs(context: Context) = context.getSharedPreferences("whats_new", Context.MODE_PRIVATE)

    /** Versions before 1.2.0 stored nothing, so there Android's own install times tell an update from a new install. */
    fun shouldShow(seenVersionCode: Int?, currentVersionCode: Int, firstInstallMs: Long, lastUpdateMs: Long): Boolean =
        if (seenVersionCode != null) seenVersionCode < currentVersionCode else lastUpdateMs > firstInstallMs

    fun shouldShow(context: Context): Boolean {
        val seen = prefs(context).let { if (it.contains(SEEN)) it.getInt(SEEN, 0) else null }
        val info = context.packageManager.getPackageInfo(context.packageName, 0)
        val show = shouldShow(seen, BuildConfig.VERSION_CODE, info.firstInstallTime, info.lastUpdateTime) &&
            notes(context, "en").isNotEmpty()
        if (!show) markSeen(context)
        return show
    }

    fun markSeen(context: Context) {
        prefs(context).edit().putInt(SEEN, BuildConfig.VERSION_CODE).apply()
    }

    fun notes(context: Context, localeCode: String): List<String> = runCatching {
        parseNotes(context.assets.open(NOTES).bufferedReader().use { it.readText() }, localeCode)
    }.getOrDefault(emptyList())

    /** One line per change. */
    fun parseNotes(json: String, localeCode: String): List<String> {
        val all = JSONObject(json)
        return all.optString(localeCode).ifBlank { all.optString("en") }.lines().map { it.trim() }.filter { it.isNotEmpty() }
    }

    /** The app has one light look, so it shows the light picture. */
    internal fun art(context: Context): ImageBitmap? = runCatching {
        context.assets.open("whats_new/art.png").use {
            BitmapFactory.decodeStream(it).asImageBitmap()
        }
    }.getOrNull()
}

internal data class WhatsNewStrings(val title: String, val version: String, val done: String)

internal fun whatsNewStringsFor(localeCode: String): WhatsNewStrings = when (localeCode) {
    "ja" -> WhatsNewStrings("このバージョンの新機能", "バージョン", "OK")
    "en" -> WhatsNewStrings("What’s New", "Version", "Got It")
    "fr" -> WhatsNewStrings("Nouveautés", "Version", "Compris")
    else -> WhatsNewStrings("這版新功能", "版本", "知道了")
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WhatsNewSheet(localeCode: String, onDismiss: () -> Unit) {
    val context = LocalContext.current
    val s = whatsNewStringsFor(localeCode)
    val notes = remember(localeCode) { WhatsNew.notes(context, localeCode) }
    val art by produceState<ImageBitmap?>(null) { value = withContext(Dispatchers.IO) { WhatsNew.art(context) } }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = Color.White) {
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 20.dp)) {
            // The text scrolls and the button stays reachable, also in landscape or with large type
            Column(
                modifier = Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // On its side, a phone is too low for the whole picture and the text
                val low = LocalConfiguration.current.screenHeightDp < 480
                val frame = Modifier.widthIn(max = if (low) 150.dp else 480.dp).fillMaxWidth().aspectRatio(1.5f)
                    .clip(RoundedCornerShape(20.dp)).background(AlpineIce)
                art?.let { Image(it, contentDescription = null, contentScale = ContentScale.Crop, modifier = frame) }
                    ?: Column(frame) {}
                Text(
                    text = "${s.version} ${versionLabel(BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE)}",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = AlpineBlue,
                    modifier = Modifier.clip(RoundedCornerShape(50)).background(OnlineBlueBg)
                        .padding(horizontal = 12.dp, vertical = 5.dp),
                )
                Text(
                    text = s.title,
                    fontSize = 24.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = AlpineInk,
                    modifier = Modifier.semantics { heading() },
                )
                notes.forEach { line ->
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("•", fontSize = 16.sp, lineHeight = 24.sp, fontWeight = FontWeight.Bold, color = AlpineBlue)
                        Text(line, fontSize = 16.sp, lineHeight = 24.sp, color = AlpineInk)
                    }
                }
            }
            Button(
                onClick = { scope.launch { sheetState.hide() }.invokeOnCompletion { onDismiss() } },
                colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
                modifier = Modifier.fillMaxWidth().padding(top = 20.dp).heightIn(min = 52.dp),
            ) { Text(s.done, fontSize = 16.sp, fontWeight = FontWeight.Bold) }
        }
    }
}

@Composable
fun WhatsNewSettingsRow(localeCode: String, onClick: () -> Unit) {
    TextButton(onClick = onClick) { Text(whatsNewStringsFor(localeCode).title, fontWeight = FontWeight.Bold) }
}
