package app.skiresort3d.ui.resorts

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Sort
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Clear
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Landscape
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.UnfoldLess
import androidx.compose.material.icons.rounded.UnfoldMore
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.geo.GeoUtils
import app.skiresort3d.data.model.PrefectureItem
import app.skiresort3d.data.model.ResortItem
import app.skiresort3d.data.model.ResortSortMode
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.data.model.sortResorts
import app.skiresort3d.data.model.verticalDropM
import app.skiresort3d.data.repository.PackDownloadStatus
import app.skiresort3d.ui.ResortsUiState
import app.skiresort3d.ui.common.DoneKeyboardOptions
import app.skiresort3d.ui.common.dismissKeyboardOnTouch
import app.skiresort3d.ui.common.doneKeyboardActions
import app.skiresort3d.ui.common.keyboardField
import app.skiresort3d.ui.help.HelpButton
import app.skiresort3d.ui.i18n.AppStrings
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineBorder
import app.skiresort3d.ui.theme.AlpineIce
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import app.skiresort3d.ui.theme.BcOrange
import app.skiresort3d.ui.theme.OfflineGreen
import app.skiresort3d.ui.theme.OfflineGreenBg
import app.skiresort3d.ui.theme.OnlineBlueBg
import coil.compose.AsyncImage
import app.skiresort3d.ui.theme.listPadding
import java.util.Locale
import kotlin.math.roundToInt

/** The resort this build was made for: shown first, as a large card, until there is a trip. */
private const val DEFAULT_TRIP_RESORT_ID = "paradiski"

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ResortsListScreen(
    state: ResortsUiState,
    strings: AppStrings,
    localeCode: String,
    onSearchChange: (String) -> Unit,
    onTogglePrefecture: (String) -> Unit,
    onToggleExpandAll: () -> Unit,
    onOpenResort: (ResortItem) -> Unit,
    onDownloadPack: (String, () -> Unit) -> Unit,
    onDeletePack: (String) -> Unit,
    onRequestNearestResort: () -> Unit,
    onSortChange: (ResortSortMode) -> Unit,
    onRequestSortLocation: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
    /** The resort of the next trip. */
    tripResortId: String? = null,
) {
    val isSearching = state.searchQuery.trim().isNotEmpty()
    val sortMode = state.settings.resortSort
    val sortStrings = resortSortStringsFor(localeCode)
    val listState = rememberLazyListState()
    var shownSortMode by remember { mutableStateOf(sortMode) }
    LaunchedEffect(sortMode) {
        if (shownSortMode != sortMode) {
            shownSortMode = sortMode
            listState.scrollToItem(0)
        }
    }
    var updatePackResort by remember { mutableStateOf<ResortItem?>(null) }
    var deletePackResort by remember { mutableStateOf<ResortItem?>(null) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AlpineIce)
            .dismissKeyboardOnTouch(),
    ) {
        TopAppBar(
            windowInsets = WindowInsets(0),
            colors = TopAppBarDefaults.topAppBarColors(
                containerColor = AlpineIce,
                titleContentColor = AlpineInk,
            ),
            title = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = strings.tabResorts,
                        fontWeight = FontWeight.Bold,
                        fontSize = 24.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    HelpButton("resorts", strings.localeCode)
                }
            },
            actions = {
                IconButton(
                    onClick = onRequestNearestResort,
                    enabled = !state.isLocating,
                    modifier = Modifier.size(48.dp),
                ) {
                    if (state.isLocating) {
                        CircularProgressIndicator(
                            color = AlpineBlue,
                            strokeWidth = 2.dp,
                            modifier = Modifier.size(20.dp),
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Rounded.MyLocation,
                            contentDescription = strings.nearestResortBtn,
                            tint = AlpineInk,
                        )
                    }
                }
                IconButton(onClick = onOpenSettings) {
                    Icon(
                        imageVector = Icons.Rounded.Settings,
                        contentDescription = strings.settingsTitle,
                        tint = AlpineInk,
                    )
                }
            },
        )

        // Search
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedTextField(
                value = state.searchQuery,
                onValueChange = onSearchChange,
                modifier = Modifier.weight(1f).keyboardField(),
                singleLine = true,
                placeholder = {
                    Text(
                        text = strings.searchPlaceholder,
                        fontSize = 16.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                },
                leadingIcon = {
                    Icon(
                        imageVector = Icons.Rounded.Search,
                        contentDescription = null,
                        tint = AlpineMuted,
                    )
                },
                trailingIcon = {
                    if (state.searchQuery.isNotEmpty()) {
                        IconButton(onClick = { onSearchChange("") }) {
                            Icon(
                                imageVector = Icons.Rounded.Clear,
                                contentDescription = strings.clearSearch,
                                tint = AlpineMuted,
                            )
                        }
                    }
                },
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = Color.White,
                    unfocusedContainerColor = Color.White,
                    focusedBorderColor = AlpineBlue,
                    unfocusedBorderColor = Color.Transparent,
                ),
                keyboardOptions = DoneKeyboardOptions,
                keyboardActions = doneKeyboardActions(),
            )
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .padding(horizontal = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            SortMenu(
                mode = sortMode,
                strings = sortStrings,
                onSelect = onSortChange,
                modifier = Modifier.weight(1f, fill = false),
            )
            if (sortMode == ResortSortMode.REGION && !isSearching) {
                IconButton(onClick = onToggleExpandAll) {
                    Icon(
                        imageVector = if (state.allExpanded) Icons.Rounded.UnfoldLess else Icons.Rounded.UnfoldMore,
                        contentDescription = if (state.allExpanded) strings.collapseAll else strings.expandAll,
                        tint = AlpineBlue,
                    )
                }
            }
        }

        if (state.filteredGroups.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(32.dp),
                contentAlignment = Alignment.Center,
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = strings.noSearchResultsTitle,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = AlpineInk,
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = strings.noSearchResultsBody,
                        style = MaterialTheme.typography.bodyMedium,
                        color = AlpineMuted,
                    )
                }
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = listPadding(horizontal = 16.dp, top = 6.dp, bottom = 6.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                val trip = if (isSearching) null else state.filteredGroups.firstNotNullOfOrNull { group ->
                    group.resorts.firstOrNull { it.id == (tripResortId ?: DEFAULT_TRIP_RESORT_ID) }
                }
                if (trip != null) {
                    item(key = "trip") {
                        TripCard(
                            resort = trip,
                            localeCode = localeCode,
                            unitSystem = state.settings.unitSystem,
                            strings = strings,
                            detail = when (sortMode) {
                                ResortSortMode.NEAREST -> state.distanceByResortId[trip.id]?.let {
                                    strings.distanceAway(GeoUtils.formatDistance(it, state.settings.unitSystem))
                                }
                                ResortSortMode.VERTICAL_DROP ->
                                    sortStrings.verticalDrop(formatElevation(trip.verticalDropM, state.settings.unitSystem))
                                else -> null
                            },
                            onClick = { onOpenResort(trip) },
                        )
                    }
                }
                // The trip's resort has its card above, so don't list it twice
                val groups = state.filteredGroups.mapNotNull { group ->
                    group.copy(resorts = group.resorts.filter { it != trip }).takeIf { it.resorts.isNotEmpty() }
                }
                if (sortMode == ResortSortMode.REGION) {
                    items(
                        items = groups,
                        key = { it.prefecture.regionName },
                    ) { group ->
                        val isExpanded = isSearching || group.prefecture.regionName !in state.collapsedPrefectures
                        PrefectureSection(
                            prefecture = group.prefecture,
                            resorts = group.resorts,
                            distanceByResortId = state.distanceByResortId,
                            packSizesBytes = state.packSizesBytes,
                            downloadedPackIds = state.downloadedPackIds,
                            updatablePackIds = state.updatablePackIds,
                            isExpanded = isExpanded,
                            localeCode = localeCode,
                            unitSystem = state.settings.unitSystem,
                            strings = strings,
                            onToggle = {
                                if (!isSearching) onTogglePrefecture(group.prefecture.regionName)
                            },
                            onResortClick = onOpenResort,
                            onUpdatePack = { resort -> updatePackResort = resort },
                            onDeletePack = { resort -> deletePackResort = resort },
                        )
                    }
                } else {
                    val sections = sortResorts(
                        groups = groups,
                        mode = sortMode,
                        recentIds = state.settings.recentResortIds,
                        distanceByResortId = state.distanceByResortId,
                        localeCode = localeCode,
                    )
                    if (sortMode == ResortSortMode.NEAREST && state.distanceByResortId.isEmpty() && !state.isLocating) {
                        item(key = "hint") {
                            SortHint(sortStrings.locationNeeded, sortStrings.useLocation, onRequestSortLocation)
                        }
                    }
                    if (sortMode == ResortSortMode.RECENT && !isSearching && state.settings.recentResortIds.isEmpty()) {
                        item(key = "hint") { SortHint(sortStrings.recentEmpty) }
                    }
                    sections.forEach { section ->
                        item(key = "section_${section.kind}") {
                            SortedSectionHeader(sortStrings.sections.getValue(section.kind), section.resorts.size)
                        }
                        items(items = section.resorts, key = { it.resort.id }) { (resort, prefecture) ->
                            ResortCard(
                                resort = resort,
                                prefecture = prefecture,
                                distanceKm = state.distanceByResortId[resort.id],
                                verticalDropText = if (sortMode == ResortSortMode.VERTICAL_DROP) {
                                    sortStrings.verticalDrop(formatElevation(resort.verticalDropM, state.settings.unitSystem))
                                } else {
                                    null
                                },
                                localeCode = localeCode,
                                unitSystem = state.settings.unitSystem,
                                strings = strings,
                                sizeBytes = state.packSizesBytes[resort.id],
                                isDownloaded = resort.id in state.downloadedPackIds,
                                hasUpdate = resort.id in state.updatablePackIds,
                                onClick = { onOpenResort(resort) },
                                onUpdatePack = { updatePackResort = resort },
                                onDeletePack = { deletePackResort = resort },
                            )
                        }
                    }
                }
                item(key = "bottom_spacer") {
                    Spacer(modifier = Modifier.height(12.dp))
                }
            }
        }
    }

    updatePackResort?.let { resort ->
        val status = state.packDownloadStatuses[resort.id] ?: PackDownloadStatus.Idle
        PackDownloadDialog(
            resort = resort,
            localeCode = localeCode,
            downloadStatus = status,
            sizeBytes = state.packSizesBytes[resort.id],
            isUpdate = true,
            onStartDownload = {
                onDownloadPack(resort.id) {
                    updatePackResort = null
                }
            },
            onDismiss = { updatePackResort = null },
        )
    }

    deletePackResort?.let { resort ->
        val resortName = resort.displayName(localeCode)
        val (title, body, deleteLabel, cancelLabel) = when (localeCode) {
            "ja" -> listOf(
                "オフライン3Dマップを削除",
                "「$resortName」のオフライン3Dマップデータを削除しますか？削除後もいつでも再ダウンロードできます。",
                "削除",
                "キャンセル",
            )
            "en" -> listOf(
                "Delete Offline 3D Map",
                "Delete the offline 3D map pack for $resortName? You can re-download it anytime.",
                "Delete",
                "Cancel",
            )
            "fr" -> listOf(
                "Supprimer la carte 3D",
                "Supprimer la carte 3D hors ligne de $resortName ? Vous pourrez la télécharger à nouveau.",
                "Supprimer",
                "Annuler",
            )
            else -> listOf(
                "刪除 3D 雪場離線地圖",
                "確定要刪除「$resortName」的 3D 雪場離線地圖嗎？刪除後仍可隨時重新下載。",
                "刪除",
                "取消",
            )
        }
        AlertDialog(
            onDismissRequest = { deletePackResort = null },
            title = { Text(text = title, fontWeight = FontWeight.Bold) },
            text = { Text(text = body) },
            dismissButton = {
                TextButton(onClick = { deletePackResort = null }) {
                    Text(text = cancelLabel)
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val id = resort.id
                        deletePackResort = null
                        onDeletePack(id)
                    },
                ) {
                    Text(
                        text = deleteLabel,
                        color = Color(0xFFDC2626),
                        fontWeight = FontWeight.Bold,
                    )
                }
            },
        )
    }
}

@Composable
private fun SortMenu(
    mode: ResortSortMode,
    strings: ResortSortStrings,
    onSelect: (ResortSortMode) -> Unit,
    modifier: Modifier = Modifier,
) {
    var open by remember { mutableStateOf(false) }
    Box(modifier = modifier) {
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(10.dp))
                .clickable(role = Role.Button) { open = true }
                .heightIn(min = 48.dp)
                .padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Rounded.Sort,
                contentDescription = strings.sortBy,
                tint = AlpineBlue,
                modifier = Modifier.size(20.dp),
            )
            Text(
                text = strings.modes.getValue(mode),
                color = AlpineBlue,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false),
            )
            Icon(
                imageVector = Icons.Rounded.ExpandMore,
                contentDescription = null,
                tint = AlpineBlue,
                modifier = Modifier.size(20.dp),
            )
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }, containerColor = Color.White) {
            ResortSortMode.entries.forEach { option ->
                DropdownMenuItem(
                    text = {
                        Text(
                            text = strings.modes.getValue(option),
                            fontSize = 16.sp,
                            color = AlpineInk,
                            fontWeight = if (option == mode) FontWeight.SemiBold else FontWeight.Normal,
                        )
                    },
                    trailingIcon = {
                        if (option == mode) {
                            Icon(imageVector = Icons.Rounded.Check, contentDescription = null, tint = AlpineBlue)
                        }
                    },
                    modifier = Modifier.semantics {
                        role = Role.RadioButton
                        selected = option == mode
                    },
                    onClick = {
                        open = false
                        if (option != mode) onSelect(option)
                    },
                )
            }
        }
    }
}

@Composable
private fun SortedSectionHeader(title: String, count: Int) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .padding(horizontal = 4.dp)
            .semantics(mergeDescendants = true) { heading() },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = title,
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
            color = AlpineInk,
            modifier = Modifier.weight(1f, fill = false),
        )
        Text(text = "$count", color = AlpineMuted, fontSize = 15.sp)
    }
}

@Composable
private fun SortHint(text: String, actionLabel: String? = null, onAction: () -> Unit = {}) {
    Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp)) {
        Text(text = text, fontSize = 15.sp, color = AlpineMuted)
        if (actionLabel != null) {
            TextButton(onClick = onAction) {
                Text(text = actionLabel, color = AlpineBlue, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
private fun PrefectureSection(
    prefecture: PrefectureItem,
    resorts: List<ResortItem>,
    distanceByResortId: Map<String, Double>,
    packSizesBytes: Map<String, Long>,
    downloadedPackIds: Set<String>,
    updatablePackIds: Set<String>,
    isExpanded: Boolean,
    localeCode: String,
    unitSystem: UnitSystem,
    strings: AppStrings,
    onToggle: () -> Unit,
    onResortClick: (ResortItem) -> Unit,
    onUpdatePack: (ResortItem) -> Unit,
    onDeletePack: (ResortItem) -> Unit,
) {
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .clickable(onClick = onToggle)
                .heightIn(min = 48.dp)
                .padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.weight(1f),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = when (localeCode) {
                        "ja" -> prefecture.jaName
                        "en", "fr" -> prefecture.enName
                        else -> prefecture.regionName
                    },
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    color = AlpineInk,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                Text(
                    text = "${resorts.size}",
                    color = AlpineMuted,
                    fontSize = 15.sp,
                )
            }
            Icon(
                imageVector = if (isExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                contentDescription = null,
                tint = AlpineMuted,
            )
        }

        AnimatedVisibility(visible = isExpanded) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                resorts.forEach { resort ->
                    ResortCard(
                        resort = resort,
                        prefecture = prefecture,
                        distanceKm = distanceByResortId[resort.id],
                        localeCode = localeCode,
                        unitSystem = unitSystem,
                        strings = strings,
                        sizeBytes = packSizesBytes[resort.id],
                        isDownloaded = resort.id in downloadedPackIds,
                        hasUpdate = resort.id in updatablePackIds,
                        onClick = { onResortClick(resort) },
                        onUpdatePack = { onUpdatePack(resort) },
                        onDeletePack = { onDeletePack(resort) },
                    )
                }
            }
        }
    }
}

@Composable
private fun TripCard(
    resort: ResortItem,
    localeCode: String,
    unitSystem: UnitSystem,
    strings: AppStrings,
    detail: String?,
    onClick: () -> Unit,
) {
    Card(
        onClick = onClick,
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        AsyncImage(
            model = "file:///android_asset/${resort.imagePath}",
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .background(Color(0xFFDCE9F3)),
        )
        Column(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = when (localeCode) {
                    "ja" -> "今回の旅行"
                    "en" -> "This trip"
                    "fr" -> "Ce séjour"
                    else -> "本次行程"
                },
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = AlpineBlue,
            )
            Text(
                text = resort.displayName(localeCode),
                fontSize = 22.sp,
                lineHeight = 28.sp,
                fontWeight = FontWeight.Bold,
                color = AlpineInk,
            )
            Text(
                text = buildList {
                    add(formatElevationRange(resort.botEle, resort.topEle, unitSystem))
                    if (resort.packBundled) add(strings.packReadyBadge)
                    if (detail != null) add(detail)
                }.joinToString("  ·  "),
                fontSize = 15.sp,
                color = AlpineMuted,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ResortCard(
    resort: ResortItem,
    prefecture: PrefectureItem,
    distanceKm: Double?,
    verticalDropText: String? = null,
    localeCode: String,
    unitSystem: UnitSystem,
    strings: AppStrings,
    sizeBytes: Long?,
    isDownloaded: Boolean,
    hasUpdate: Boolean,
    onClick: () -> Unit,
    onUpdatePack: () -> Unit,
    onDeletePack: () -> Unit,
) {
    val elevationText = formatElevationRange(resort.botEle, resort.topEle, unitSystem)

    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .width(112.dp)
                    .aspectRatio(4f / 3f)
                    .clip(RoundedCornerShape(10.dp))
                    .background(Color(0xFFDCE9F3)),
            ) {
                if (resort.imagePath.isNotBlank()) {
                    AsyncImage(
                        model = "file:///android_asset/${resort.imagePath}",
                        contentDescription = resort.displayName(localeCode),
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
                if (resort.isBackcountry) {
                    Surface(
                        color = BcOrange,
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(4.dp),
                    ) {
                        Text(
                            text = strings.bcBadge,
                            color = Color.White,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.ExtraBold,
                            modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp),
                        )
                    }
                }
            }

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Text(
                    text = resort.displayName(localeCode),
                    fontSize = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = AlpineInk,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = resort.displaySubtitle(prefecture, localeCode),
                    fontSize = 13.sp,
                    color = AlpineMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(modifier = Modifier.height(2.dp))
                FlowRow(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Surface(
                        color = if (resort.packBundled) OfflineGreenBg else OnlineBlueBg,
                        shape = RoundedCornerShape(6.dp),
                    ) {
                        val badgeLabel = if (resort.packBundled) {
                            strings.packReadyBadge
                        } else {
                            val mbStr = sizeBytes?.let { String.format(Locale.US, "%.1f MB", it / (1024.0 * 1024.0)) }
                            if (mbStr != null) {
                                when (localeCode) {
                                    "ja" -> "DL可 ($mbStr)"
                                    "en" -> "Download ($mbStr)"
                                    "fr" -> "Télécharger ($mbStr)"
                                    else -> "可下載 ($mbStr)"
                                }
                            } else {
                                strings.devPackNotBundledBadge
                            }
                        }
                        Text(
                            text = badgeLabel,
                            color = if (resort.packBundled) OfflineGreen else AlpineBlue,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                        )
                    }
                    if (hasUpdate) {
                        val mbStr = sizeBytes?.let { String.format(Locale.US, "%.1f MB", it / (1024.0 * 1024.0)) }
                        val updateLabel = if (mbStr != null) {
                            when (localeCode) {
                                "ja" -> "更新可 ($mbStr)"
                                "en" -> "Update ($mbStr)"
                                "fr" -> "Mise à jour ($mbStr)"
                                else -> "可更新 ($mbStr)"
                            }
                        } else {
                            when (localeCode) {
                                "ja" -> "更新可"
                                "en" -> "Update"
                                "fr" -> "Mise à jour"
                                else -> "可更新"
                            }
                        }
                        Surface(
                            color = OnlineBlueBg,
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .clickable(onClick = onUpdatePack),
                        ) {
                            Text(
                                text = updateLabel,
                                color = AlpineBlue,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    }
                    if (verticalDropText != null) {
                        Surface(
                            color = OnlineBlueBg,
                            shape = RoundedCornerShape(6.dp),
                        ) {
                            Text(
                                text = verticalDropText,
                                color = AlpineBlue,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    }
                    if (distanceKm != null && verticalDropText == null) {
                        Surface(
                            color = OnlineBlueBg,
                            shape = RoundedCornerShape(6.dp),
                        ) {
                            Text(
                                text = strings.distanceAway(GeoUtils.formatDistance(distanceKm, unitSystem)),
                                color = AlpineBlue,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    } else {
                        Text(
                            text = elevationText,
                            fontSize = 13.sp,
                            color = AlpineMuted,
                            maxLines = 1,
                            modifier = Modifier.padding(vertical = 3.dp),
                        )
                    }
                    if (isDownloaded) {
                        Text(
                            text = when (localeCode) {
                                "ja" -> "削除"
                                "en" -> "Delete"
                                "fr" -> "Supprimer"
                                else -> "刪除"
                            },
                            color = AlpineMuted,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .clickable(onClick = onDeletePack)
                                .padding(horizontal = 8.dp, vertical = 8.dp),
                        )
                    }
                }
            }
        }
    }
}

private fun formatElevation(meters: Double, unitSystem: UnitSystem): String =
    if (unitSystem == UnitSystem.IMPERIAL) "${(meters * 3.28084).roundToInt()} ft" else "${meters.roundToInt()} m"

private fun formatElevationRange(botM: Double, topM: Double, unitSystem: UnitSystem): String {
    return if (unitSystem == UnitSystem.IMPERIAL) {
        val botFt = (botM * 3.28084).roundToInt()
        val topFt = (topM * 3.28084).roundToInt()
        "$botFt–$topFt ft"
    } else {
        "${botM.roundToInt()}–${topM.roundToInt()} m"
    }
}
