package app.skiresort3d.ui.team

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.team.AvatarLibrary
import app.skiresort3d.data.team.TeamAvatar
import app.skiresort3d.data.team.TeamPhoto
import app.skiresort3d.data.team.TeamProfile
import app.skiresort3d.data.team.TeamRules
import app.skiresort3d.data.team.withPicture
import app.skiresort3d.ui.common.DoneKeyboardOptions
import app.skiresort3d.ui.common.FullScreenPage
import app.skiresort3d.ui.common.dismissKeyboardOnTouch
import app.skiresort3d.ui.common.doneKeyboardActions
import app.skiresort3d.ui.common.keyboardField
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineBorder
import app.skiresort3d.ui.theme.AlpineIce
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val ProfileSaver = Saver<MutableState<TeamProfile>, ArrayList<Any?>>(
    save = { with(it.value) { arrayListOf(name, emoji, photo, picture, pictureBackground) } },
    restore = {
        mutableStateOf(TeamProfile(it[0] as String, it[1] as String, it[2] as ByteArray?, it[3] as String?, it[4] as String?))
    },
)

@Composable
private fun rememberDraft(profile: TeamProfile) = rememberSaveable(saver = ProfileSaver) { mutableStateOf(profile) }

/** The first screen of a new install, and of an update for people who never set a name and avatar. */
@Composable
fun ProfileSetupScreen(profile: TeamProfile, localeCode: String, onDone: (TeamProfile) -> Unit) {
    val t = remember(localeCode) { teamStringsFor(localeCode) }
    val context = LocalContext.current
    var draft by rememberDraft(profile)
    LaunchedEffect(Unit) {
        if (!draft.hasAvatar) AvatarLibrary.get(context).randomPicture()?.let { draft = draft.withPicture(context, it) }
    }
    EditorPage {
        AvatarEditor(draft, { draft = it }, localeCode, t, Modifier.weight(1f)) {
            Text(
                t.setupTitle, fontSize = 26.sp, lineHeight = 32.sp, fontWeight = FontWeight.ExtraBold, color = AlpineInk,
                modifier = Modifier.semantics { heading() },
            )
            Text(t.setupBody, fontSize = 15.sp, lineHeight = 21.sp, color = AlpineMuted)
        }
        Button(
            onClick = { onDone(draft) },
            enabled = draft.name.isNotBlank(),
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp).heightIn(min = 54.dp),
        ) { Text(t.setupDone, fontSize = 17.sp, fontWeight = FontWeight.Bold) }
    }
}

/** Full screen: the library needs the room. */
@Composable
fun ProfileDialog(
    profile: TeamProfile,
    localeCode: String,
    cancelLabel: String,
    t: TeamStrings,
    onDismiss: () -> Unit,
    onSave: (TeamProfile) -> Unit,
) {
    var draft by rememberDraft(profile)
    FullScreenPage {
        BackHandler(onBack = onDismiss)
        EditorPage {
            Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = onDismiss) { Text(cancelLabel, fontSize = 15.sp) }
                Text(
                    t.profileTitle, fontSize = 17.sp, fontWeight = FontWeight.Bold, color = AlpineInk,
                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                    modifier = Modifier.weight(1f).semantics { heading() },
                )
                TextButton(onClick = { onSave(draft) }, enabled = draft.name.isNotBlank()) {
                    Text(t.save, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                }
            }
            AvatarEditor(draft, { draft = it }, localeCode, t, Modifier.weight(1f))
        }
    }
}

@Composable
private fun EditorPage(content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    Box(Modifier.fillMaxSize().background(AlpineIce), contentAlignment = Alignment.TopCenter) {
        Column(
            Modifier
                .widthIn(max = 640.dp)
                .fillMaxSize()
                .dismissKeyboardOnTouch()
                .safeDrawingPadding(),
            content = content,
        )
    }
}

/** Avatar and name on top, and below them the picture library with search and categories. */
@Composable
private fun AvatarEditor(
    draft: TeamProfile,
    onChange: (TeamProfile) -> Unit,
    localeCode: String,
    t: TeamStrings,
    modifier: Modifier = Modifier,
    intro: (@Composable () -> Unit)? = null,
) {
    val context = LocalContext.current
    val library = remember { AvatarLibrary.get(context) }
    var categoryId by rememberSaveable { mutableStateOf(library.categories.firstOrNull()?.id.orEmpty()) }
    var query by rememberSaveable { mutableStateOf("") }
    var searching by remember { mutableStateOf(false) }
    val shown = remember(categoryId, query) {
        if (query.isNotBlank()) library.search(query).map { it.id }
        else library.categories.firstOrNull { it.id == categoryId }?.pictures.orEmpty()
    }
    val grid = rememberLazyGridState()
    // On a low screen or with very large text, the top part would leave no room for the pictures
    val headerScrolls = LocalConfiguration.current.screenHeightDp < 620 || LocalDensity.current.fontScale > 1.5f
    LaunchedEffect(headerScrolls) {
        // To the first picture. Where the search field scrolls too, it must stay in view while the person types
        snapshotFlow { categoryId to query }.drop(1).collect { grid.scrollToItem(if (headerScrolls) 1 else 0) }
    }
    val header: @Composable () -> Unit = {
        Column(Modifier.padding(vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            // While searching, the keyboard needs the room
            if (!searching) intro?.invoke()
            NameRow(draft, onChange, t)
            val picture = draft.picture
            if (picture != null && !searching) {
                Backgrounds(library.backgrounds, draft.pictureBackground, t) {
                    onChange(draft.withPicture(context, picture, it))
                }
            }
        }
    }
    val filters: @Composable () -> Unit = {
        Column(Modifier.padding(bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text(t.searchPictures, fontSize = 15.sp, maxLines = 1) },
                leadingIcon = { Icon(Icons.Rounded.Search, null, tint = AlpineMuted) },
                trailingIcon = if (query.isEmpty()) null else {
                    { IconButton(onClick = { query = "" }) { Icon(Icons.Rounded.Close, t.clearSearch, tint = AlpineMuted) } }
                },
                singleLine = true,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth().keyboardField().onFocusChanged { searching = it.isFocused },
                keyboardOptions = DoneKeyboardOptions,
                keyboardActions = doneKeyboardActions(),
            )
            if (query.isBlank()) {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(library.categories, key = { it.id }) { category ->
                        CategoryChip(category, category.id == categoryId, localeCode) { categoryId = category.id }
                    }
                }
            }
        }
    }

    Column(modifier.padding(horizontal = 16.dp)) {
        if (!headerScrolls) {
            header()
            filters()
        }
        LazyVerticalGrid(
            columns = GridCells.Adaptive(60.dp),
            state = grid,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier.weight(1f).fillMaxWidth(),
        ) {
            if (headerScrolls) {
                item(key = "header", span = { GridItemSpan(maxLineSpan) }) { header() }
                item(key = "filters", span = { GridItemSpan(maxLineSpan) }) { filters() }
            }
            items(shown, key = { it }) { id ->
                val selected = draft.picture == id
                val background = if (selected) draft.pictureBackground else null
                PictureButton(
                    id, library.name(id, localeCode), background ?: library.suggestedBackground(id), selected,
                ) { onChange(draft.withPicture(context, id)) }
            }
            item(key = "footer", span = { GridItemSpan(maxLineSpan) }) {
                Column(Modifier.padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (shown.isEmpty()) Text(t.noPictures, fontSize = 15.sp, color = AlpineInk)
                    Text(t.profileFooter, fontSize = 13.sp, color = AlpineMuted)
                }
            }
        }
    }
}

@Composable
private fun NameRow(draft: TeamProfile, onChange: (TeamProfile) -> Unit, t: TeamStrings) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var photoFailed by remember { mutableStateOf(false) }
    val latest by androidx.compose.runtime.rememberUpdatedState(draft)
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                val made = withContext(Dispatchers.IO) { TeamPhoto.prepare(context, uri) }
                if (made != null) onChange(TeamProfile(latest.name, "", made))
                photoFailed = made == null
            }
        }
    }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        Avatar(draft.name, TeamRules.MEMBER_COLORS[0], TeamAvatar(draft.emoji, draft.photo), 88.dp)
        Column(Modifier.weight(1f)) {
            OutlinedTextField(
                value = draft.name,
                onValueChange = { onChange(draft.withName(it.take(TeamProfile.MAX_NAME_LENGTH))) },
                label = { Text(t.name) },
                placeholder = { Text(t.namePlaceholder, maxLines = 1) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().keyboardField(),
                keyboardOptions = DoneKeyboardOptions,
                keyboardActions = doneKeyboardActions(),
            )
            TextButton(
                onClick = { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
            ) {
                Icon(Icons.Rounded.Image, null, Modifier.size(20.dp))
                Text(t.choosePhoto, fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 6.dp))
            }
            if (photoFailed) Text(t.photoFailed, color = Color(0xFFB42318), fontSize = 13.sp)
        }
    }
}

@Composable
private fun Backgrounds(colors: List<String>, chosen: String?, t: TeamStrings, onPick: (String) -> Unit) {
    LazyRow {
        itemsIndexed(colors) { index, hex ->
            val selected = hex == chosen
            Box(
                Modifier
                    .size(48.dp)
                    .selectable(selected, role = Role.RadioButton) { onPick(hex) }
                    .semantics { contentDescription = "${t.background} ${index + 1}" }
                    .padding(5.dp)
                    .ring(selected)
                    .padding(4.dp)
                    .clip(CircleShape)
                    .background(parse(hex))
                    .border(1.dp, AlpineBorder, CircleShape),
            )
        }
    }
}

@Composable
private fun CategoryChip(category: AvatarLibrary.Category, selected: Boolean, localeCode: String, onClick: () -> Unit) {
    val shape = RoundedCornerShape(999.dp)
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .heightIn(min = 48.dp)
            .clip(shape)
            .background(if (selected) AlpineBlue else Color.White)
            .border(1.dp, if (selected) AlpineBlue else AlpineBorder, shape)
            .selectable(selected, role = Role.Tab, onClick = onClick)
            .padding(start = 6.dp, end = 14.dp),
    ) {
        category.pictures.firstOrNull()?.let { Picture(it, Modifier.size(32.dp)) }
        Text(
            category.title(localeCode), fontSize = 15.sp, fontWeight = FontWeight.SemiBold,
            color = if (selected) Color.White else AlpineInk,
        )
    }
}

@Composable
private fun PictureButton(id: String, name: String, background: String, selected: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .aspectRatio(1f)
            .clip(CircleShape)
            .selectable(selected, role = Role.RadioButton, onClick = onClick)
            .semantics { contentDescription = name }
            .ring(selected)
            .padding(4.dp)
            .clip(CircleShape)
            .background(parse(background)),
    ) { Picture(id, Modifier.fillMaxSize()) }
}

@Composable
private fun Picture(id: String, modifier: Modifier) {
    val context = LocalContext.current
    val image by produceState(AvatarLibrary.cachedImage(id), id) {
        value = withContext(Dispatchers.IO) { AvatarLibrary.image(context, id) }
    }
    val bitmap = remember(image) { image?.asImageBitmap() }
    Box(modifier) { if (bitmap != null) Image(bitmap, null, Modifier.fillMaxSize()) }
}

private fun Modifier.ring(selected: Boolean, width: Dp = 3.dp) =
    if (selected) border(width, AlpineBlue, CircleShape) else this

private fun parse(hex: String) = Color(android.graphics.Color.parseColor(hex))
