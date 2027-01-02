package app.skiresort3d.ui.help

import android.content.Context
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.HelpOutline
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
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
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

data class HelpCard(
    val title: String,
    val what: String,
    val how: List<String>,
    val know: List<String>,
    /** "About {title}", read out for the button. */
    val openLabel: String,
    val howLabel: String,
    val knowLabel: String,
    val closeLabel: String,
    val art: String?,
)

/** Texts of the help cards, from the same bundled file as the 3D map page (`web/public/help/cards.json`). */
object HelpCards {
    private const val FOLDER = "web/help"

    @Volatile
    private var file: JSONObject? = null

    fun load(context: Context, topic: String, localeCode: String): HelpCard? = runCatching {
        val json = file ?: JSONObject(context.assets.open("$FOLDER/cards.json").bufferedReader().use { it.readText() })
            .also { file = it }
        parse(json, topic, localeCode)
    }.getOrNull()

    fun parse(json: JSONObject, topic: String, localeCode: String): HelpCard? {
        val card = json.getJSONObject("cards").optJSONObject(topic) ?: return null
        val code = if (card.has(localeCode)) localeCode else "en"
        val text = card.getJSONObject(code)
        val ui = json.getJSONObject("ui").getJSONObject(code)
        val title = text.getString("title")
        return HelpCard(
            title = title,
            what = text.getString("what"),
            how = text.getJSONArray("how").lines(),
            know = text.getJSONArray("know").lines(),
            openLabel = ui.getString("open").replace("{title}", title),
            howLabel = ui.getString("how"),
            knowLabel = ui.getString("know"),
            closeLabel = ui.getString("close"),
            art = card.optString("art").ifBlank { null },
        )
    }

    private fun JSONArray.lines() = List(length()) { getString(it) }

    /** The app has one light look, so it shows the light picture. */
    internal fun art(context: Context, name: String): ImageBitmap? = runCatching {
        context.assets.open("$FOLDER/$name-light.webp").use { BitmapFactory.decodeStream(it).asImageBitmap() }
    }.getOrNull()
}

/**
 * The small "?" next to a feature's title. Opens the card that explains the feature.
 * [openOnceIn]: preferences file of a card that also opens by itself, the first time only.
 */
@Composable
fun HelpButton(
    topic: String,
    localeCode: String,
    modifier: Modifier = Modifier,
    tint: Color = AlpineMuted,
    openOnceIn: String? = null,
) {
    val context = LocalContext.current
    val card = remember(topic, localeCode) { HelpCards.load(context, topic, localeCode) } ?: return
    var open by rememberSaveable(topic) { mutableStateOf(false) }
    LaunchedEffect(openOnceIn) {
        val prefs = openOnceIn?.let { context.getSharedPreferences(it, Context.MODE_PRIVATE) } ?: return@LaunchedEffect
        if (!prefs.getBoolean("seen", false)) {
            prefs.edit().putBoolean("seen", true).apply()
            open = true
        }
    }
    IconButton(onClick = { open = true }, modifier = modifier.size(48.dp)) {
        Icon(Icons.AutoMirrored.Rounded.HelpOutline, contentDescription = card.openLabel, tint = tint, modifier = Modifier.size(20.dp))
    }
    if (open) HelpCardSheet(card, onDismiss = { open = false })
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HelpCardSheet(card: HelpCard, onDismiss: () -> Unit) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = Color.White) {
        HelpCardContent(card, onClose = { scope.launch { sheetState.hide() }.invokeOnCompletion { onDismiss() } })
    }
}

@Composable
internal fun HelpCardContent(card: HelpCard, onClose: () -> Unit) {
    val context = LocalContext.current
    val art by produceState<ImageBitmap?>(null, card.art) {
        value = card.art?.let { withContext(Dispatchers.IO) { HelpCards.art(context, it) } }
    }
    Column(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(start = 20.dp, end = 8.dp)) {
            Text(
                text = card.title,
                fontSize = 22.sp,
                lineHeight = 28.sp,
                fontWeight = FontWeight.ExtraBold,
                color = AlpineInk,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            IconButton(onClick = onClose, modifier = Modifier.size(48.dp)) {
                Icon(Icons.Rounded.Close, contentDescription = card.closeLabel, tint = AlpineMuted)
            }
        }
        Column(
            modifier = Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(top = 4.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            art?.let {
                // On its side, a phone is too low for the whole picture and the text
                val low = LocalConfiguration.current.screenHeightDp < 480
                Image(
                    bitmap = it,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.padding(bottom = 8.dp).widthIn(max = if (low) 240.dp else 480.dp).fillMaxWidth()
                        .aspectRatio(1.5f).clip(RoundedCornerShape(14.dp)),
                )
            }
            Text(card.what, fontSize = 17.sp, lineHeight = 26.sp, color = AlpineInk)
            Section(card.howLabel, card.how)
            Section(card.knowLabel, card.know)
        }
    }
}

@Composable
private fun Section(title: String, lines: List<String>) {
    Text(
        text = title,
        fontSize = 14.sp,
        fontWeight = FontWeight.Bold,
        color = AlpineMuted,
        modifier = Modifier.padding(top = 8.dp).semantics { heading() },
    )
    lines.forEach { line ->
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("•", fontSize = 16.sp, lineHeight = 24.sp, fontWeight = FontWeight.Bold, color = AlpineBlue)
            Text(line, fontSize = 16.sp, lineHeight = 24.sp, color = AlpineInk)
        }
    }
}
