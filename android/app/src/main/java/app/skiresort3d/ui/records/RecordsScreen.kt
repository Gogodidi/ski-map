package app.skiresort3d.ui.records

import android.text.format.DateFormat
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.layout.Layout
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BatteryChargingFull
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.DownhillSkiing
import androidx.compose.material.icons.rounded.FileUpload
import androidx.compose.material.icons.rounded.Hiking
import androidx.compose.material.icons.rounded.Navigation
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.RadioButtonChecked
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import app.skiresort3d.data.db.RouteEntity
import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.service.ActiveRecordingState
import app.skiresort3d.service.BatteryOptimizationHelper
import app.skiresort3d.service.RecordingStatus
import app.skiresort3d.ui.help.HelpButton
import app.skiresort3d.ui.i18n.AppStrings
import app.skiresort3d.ui.i18n.RideStrings
import app.skiresort3d.ui.i18n.rideStringsFor
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineBorder
import app.skiresort3d.ui.theme.AlpineIce
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import app.skiresort3d.ui.theme.BcOrange
import app.skiresort3d.ui.theme.BcOrangeBg
import app.skiresort3d.ui.theme.OfflineGreen
import app.skiresort3d.ui.theme.OfflineGreenBg
import app.skiresort3d.ui.theme.OnlineBlueBg
import app.skiresort3d.ui.theme.listPadding
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RecordsScreen(
    tracks: List<TrackEntity>,
    routes: List<RouteEntity>,
    activeRecording: ActiveRecordingState,
    unfinishedTrack: TrackEntity?,
    selectedActivity: String,
    onActivitySelected: (String) -> Unit,
    recordingIntervalSec: Int,
    unitSystem: UnitSystem,
    strings: AppStrings,
    localeCode: String,
    /** Says that the team sees this recording's position. null while it does not. */
    sharingNote: String? = null,
    onStartRecording: (String) -> Unit,
    onPauseRecording: () -> Unit,
    onResumeRecording: () -> Unit,
    onStopRecording: () -> Unit,
    onResumeUnfinished: (TrackEntity) -> Unit,
    onFinalizeUnfinished: (TrackEntity) -> Unit,
    onImportClick: () -> Unit,
    onImportRouteClick: () -> Unit,
    onOpenTrack: (TrackEntity) -> Unit,
    onNavigateRoute: (RouteEntity) -> Unit,
    onShareRoute: (RouteEntity) -> Unit,
    onDeleteRoute: (RouteEntity) -> Unit,
    modifier: Modifier = Modifier,
) {
    var subTab by remember { mutableIntStateOf(0) } // 0 = Tracks, 1 = Routes
    val days = remember(tracks) { groupByDay(tracks) }
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var isIgnoringBatteryOpt by remember {
        mutableStateOf(BatteryOptimizationHelper.isIgnoringBatteryOptimizations(context))
    }
    var batteryBannerDismissed by rememberSaveable { mutableStateOf(false) }

    DisposableEffect(lifecycleOwner, context) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                isIgnoringBatteryOpt = BatteryOptimizationHelper.isIgnoringBatteryOptimizations(context)
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AlpineIce),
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
                        text = strings.recordsTitle,
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 19.sp,
                    )
                    HelpButton(if (subTab == 0) "recording" else "routes", strings.localeCode)
                }
            },
            actions = {
                val importName = if (subTab == 0) strings.importTrackBtn else strings.importRouteGpxBtn
                // With large text on a small phone the name would push the page title away.
                val iconOnly = LocalConfiguration.current.let { it.screenWidthDp / it.fontScale } < 300f
                OutlinedButton(
                    onClick = if (subTab == 0) onImportClick else onImportRouteClick,
                    shape = RoundedCornerShape(999.dp),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                    modifier = Modifier.padding(end = 10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.FileUpload,
                        contentDescription = importName.takeIf { iconOnly },
                        modifier = Modifier.size(if (iconOnly) 22.dp else 16.dp),
                    )
                    if (!iconOnly) {
                        Spacer(modifier = Modifier.size(4.dp))
                        Text(text = importName, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    }
                }
            },
        )

        // Sub-tab switcher: Tracks | Routes (Spec §15)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            FilterChip(
                selected = subTab == 0,
                onClick = { subTab = 0 },
                label = { Text("${strings.tracksSubTab} (${tracks.size})", fontWeight = FontWeight.Bold) },
            )
            FilterChip(
                selected = subTab == 1,
                onClick = { subTab = 1 },
                label = { Text("${strings.routesSubTab} (${routes.size})", fontWeight = FontWeight.Bold) },
            )
        }

        if (subTab == 0) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = listPadding(horizontal = 14.dp, top = 8.dp, bottom = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (unfinishedTrack != null && activeRecording.status == RecordingStatus.IDLE) {
                    item(key = "unfinished_banner") {
                        Surface(
                            color = BcOrangeBg,
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, BcOrange.copy(alpha = 0.4f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(Icons.Rounded.Warning, null, tint = BcOrange, modifier = Modifier.size(18.dp))
                                    Text(strings.unfinishedTrackTitle, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
                                }
                                Text(unfinishedTrack.title, fontSize = 12.sp, color = AlpineMuted)
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    TextButton(onClick = { onResumeUnfinished(unfinishedTrack) }) {
                                        Text(strings.unfinishedTrackResume, fontWeight = FontWeight.Bold)
                                    }
                                    TextButton(onClick = { onFinalizeUnfinished(unfinishedTrack) }) {
                                        Text(strings.unfinishedTrackFinish)
                                    }
                                }
                            }
                        }
                    }
                }

                if (!isIgnoringBatteryOpt && !batteryBannerDismissed) {
                    item(key = "battery_opt_banner") {
                        Surface(
                            color = BcOrangeBg,
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, BcOrange.copy(alpha = 0.4f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(
                                        Icons.Rounded.BatteryChargingFull,
                                        contentDescription = null,
                                        tint = BcOrange,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Text(
                                        strings.batteryOptBannerTitle,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = AlpineInk,
                                    )
                                }
                                Spacer(modifier = Modifier.height(2.dp))
                                Text(
                                    strings.batteryOptBannerBody,
                                    fontSize = 12.sp,
                                    color = AlpineMuted,
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    TextButton(
                                        onClick = {
                                            BatteryOptimizationHelper.requestIgnoreBatteryOptimizations(context)
                                        },
                                    ) {
                                        Text(strings.batteryOptActionBtn, fontWeight = FontWeight.Bold)
                                    }
                                    TextButton(onClick = { batteryBannerDismissed = true }) {
                                        Text(strings.batteryOptDismissBtn)
                                    }
                                }
                            }
                        }
                    }
                }

                item(key = "recording_card") {
                    RecordingControlCard(
                        activeRecording = activeRecording,
                        selectedMode = selectedActivity,
                        recordingIntervalSec = recordingIntervalSec,
                        unitSystem = unitSystem,
                        strings = strings,
                        rides = rideStringsFor(localeCode),
                        onModeSelected = onActivitySelected,
                        sharingNote = sharingNote,
                        onStart = { onStartRecording(selectedActivity) },
                        onPause = onPauseRecording,
                        onResume = onResumeRecording,
                        onStop = onStopRecording,
                    )
                }

                if (tracks.isEmpty()) {
                    item(key = "empty_tracks") {
                        Card(
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(containerColor = Color.White),
                            border = BorderStroke(1.dp, AlpineBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(28.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Text(strings.emptyTracksTitle, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(strings.emptyTracksBody, fontSize = 12.sp, color = AlpineMuted)
                            }
                        }
                    }
                } else {
                    for ((day, dayTracks) in days) {
                        item(key = "day_$day") { DayHeader(day, dayTracks, unitSystem, localeCode) }
                        items(dayTracks, key = { it.id }) { track ->
                            TrackHistoryCard(
                                track = track,
                                unitSystem = unitSystem,
                                strings = strings,
                                rides = rideStringsFor(localeCode),
                                onClick = { onOpenTrack(track) },
                            )
                        }
                    }
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = listPadding(horizontal = 14.dp, top = 8.dp, bottom = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (routes.isEmpty()) {
                    item(key = "empty_routes") {
                        Card(
                            shape = RoundedCornerShape(16.dp),
                            colors = CardDefaults.cardColors(containerColor = Color.White),
                            border = BorderStroke(1.dp, AlpineBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.fillMaxWidth().padding(28.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Text(strings.emptyRoutesTitle, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(strings.emptyRoutesBody, fontSize = 12.sp, color = AlpineMuted)
                            }
                        }
                    }
                } else {
                    items(routes, key = { it.id }) { route ->
                        SavedRouteCard(
                            route = route,
                            unitSystem = unitSystem,
                            strings = strings,
                            onNavigate = { onNavigateRoute(route) },
                            onShare = { onShareRoute(route) },
                            onDelete = { onDeleteRoute(route) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SavedRouteCard(
    route: RouteEntity,
    unitSystem: UnitSystem,
    strings: AppStrings,
    onNavigate: () -> Unit,
    onShare: () -> Unit,
    onDelete: () -> Unit,
) {
    val isSki = route.activityType == "ski"
    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(1.dp, AlpineBorder),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Surface(
                    color = if (isSki) OnlineBlueBg else OfflineGreenBg,
                    shape = RoundedCornerShape(6.dp),
                ) {
                    Text(
                        text = if (isSki) strings.modeSki else strings.modeHike,
                        color = if (isSki) AlpineBlue else OfflineGreen,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                }
                Text(
                    text = route.title,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = AlpineInk,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(formatDist(route.totalDistanceM, unitSystem), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk)
                Text("+${formatEle(route.totalAscentM, unitSystem)} / -${formatEle(route.totalDescentM, unitSystem)}", fontSize = 12.sp, color = AlpineMuted)
                Text("~${formatDuration(route.estimatedDurationSec)}", fontSize = 12.sp, color = AlpineMuted)
            }

            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Button(
                    onClick = onNavigate,
                    shape = RoundedCornerShape(999.dp),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
                ) {
                    Icon(Icons.Rounded.Navigation, null, Modifier.size(15.dp))
                    Spacer(modifier = Modifier.size(4.dp))
                    Text(strings.navStartBtn, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
                Spacer(modifier = Modifier.weight(1f))
                IconButton(onClick = onShare, modifier = Modifier.size(34.dp)) {
                    Icon(Icons.Rounded.Share, contentDescription = strings.exportGpxBtn, tint = AlpineBlue, modifier = Modifier.size(18.dp))
                }
                IconButton(onClick = onDelete, modifier = Modifier.size(34.dp)) {
                    Icon(Icons.Rounded.Delete, contentDescription = strings.deleteBtn, tint = Color(0xFFDC2626), modifier = Modifier.size(18.dp))
                }
            }
        }
    }
}

@Composable
private fun RecordingControlCard(
    activeRecording: ActiveRecordingState,
    selectedMode: String,
    recordingIntervalSec: Int,
    unitSystem: UnitSystem,
    strings: AppStrings,
    rides: RideStrings,
    onModeSelected: (String) -> Unit,
    sharingNote: String?,
    onStart: () -> Unit,
    onPause: () -> Unit,
    onResume: () -> Unit,
    onStop: () -> Unit,
) {
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(
            width = if (activeRecording.status == RecordingStatus.RECORDING) 2.dp else 1.dp,
            color = if (activeRecording.status == RecordingStatus.RECORDING) Color(0xFFDC2626) else AlpineBorder,
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (activeRecording.status == RecordingStatus.IDLE) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    FilterChip(
                        selected = selectedMode == "ski",
                        onClick = { onModeSelected("ski") },
                        leadingIcon = { Icon(Icons.Rounded.DownhillSkiing, null, Modifier.size(16.dp)) },
                        label = { Text(strings.modeSki, fontWeight = FontWeight.Bold) },
                    )
                    FilterChip(
                        selected = selectedMode == "hike",
                        onClick = { onModeSelected("hike") },
                        leadingIcon = { Icon(Icons.Rounded.Hiking, null, Modifier.size(16.dp)) },
                        label = { Text(strings.modeHike, fontWeight = FontWeight.Bold) },
                    )
                    Spacer(modifier = Modifier.weight(1f))
                    Surface(color = AlpineIce, shape = RoundedCornerShape(999.dp)) {
                        Text(
                            text = "${recordingIntervalSec}s",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = AlpineMuted,
                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                        )
                    }
                }

                Button(
                    onClick = onStart,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
                ) {
                    Icon(Icons.Rounded.RadioButtonChecked, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.size(6.dp))
                    Text(strings.startRecordingBtn, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                }
            } else {
                val isPaused = activeRecording.status == RecordingStatus.PAUSED
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.RadioButtonChecked,
                        contentDescription = null,
                        tint = if (isPaused) BcOrange else Color(0xFFDC2626),
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = (if (activeRecording.activityType == "ski") strings.modeSki else strings.modeHike) +
                            " · ${activeRecording.pointCount} pts",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = AlpineInk,
                    )
                }
                sharingNote?.let { Text(it, fontSize = 13.sp, color = AlpineMuted) }

                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LiveMetricBox(
                        label = if (activeRecording.activityType == "hike") strings.metricPace else strings.metricSpeed,
                        value = if (activeRecording.activityType == "hike") {
                            formatPace(activeRecording.currentSpeedKmh, unitSystem)
                        } else {
                            formatSpeed(activeRecording.currentSpeedKmh, unitSystem)
                        },
                        modifier = Modifier.weight(1f),
                    )
                    LiveMetricBox(
                        label = strings.metricAltitude,
                        value = activeRecording.currentElevationM?.let { formatEle(it, unitSystem) } ?: "—",
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LiveMetricBox(
                        label = strings.metricDistance,
                        value = formatDist(activeRecording.distanceM, unitSystem),
                        modifier = Modifier.weight(1f),
                    )
                    LiveMetricBox(
                        label = strings.metricTime,
                        value = formatDuration(activeRecording.elapsedSec),
                        modifier = Modifier.weight(1f),
                    )
                }
                if (activeRecording.activityType == "ski") {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        LiveMetricBox(
                            label = rides.runs,
                            value = activeRecording.runCount.toString(),
                            modifier = Modifier.weight(1f),
                        )
                        LiveMetricBox(
                            label = rides.drop,
                            value = formatEle(activeRecording.dropM, unitSystem),
                            modifier = Modifier.weight(1f),
                        )
                    }
                }

                RecordingButtons(isPaused, strings, onPauseOrResume = if (isPaused) onResume else onPause, onStop = onStop)
            }
        }
    }
}

/**
 * Pause and stop of a running recording. Side by side while both names fit whole, otherwise stacked.
 * Keep in step with ios/.../UI/RecordingButtons.swift.
 */
@Composable
internal fun RecordingButtons(isPaused: Boolean, strings: AppStrings, onPauseOrResume: () -> Unit, onStop: () -> Unit) {
    val padding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)
    Layout(
        modifier = Modifier.fillMaxWidth(),
        content = {
            OutlinedButton(
                onClick = onPauseOrResume,
                modifier = Modifier.heightIn(min = 46.dp),
                shape = RoundedCornerShape(12.dp),
                contentPadding = padding,
            ) {
                Icon(if (isPaused) Icons.Rounded.PlayArrow else Icons.Rounded.Pause, null)
                Spacer(modifier = Modifier.size(4.dp))
                Text(if (isPaused) strings.resumeBtn else strings.pauseBtn, fontWeight = FontWeight.Bold)
            }
            Button(
                onClick = onStop,
                modifier = Modifier.heightIn(min = 46.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFDC2626)),
                contentPadding = padding,
            ) {
                Icon(Icons.Rounded.Stop, null)
                Spacer(modifier = Modifier.size(4.dp))
                Text(strings.stopSaveBtn, fontWeight = FontWeight.Bold)
            }
        },
    ) { (pause, stop), limits ->
        val gap = 10.dp.roundToPx()
        val width = limits.maxWidth
        val stopNeeds = stop.maxIntrinsicWidth(Constraints.Infinity)
        val pauseNeeds = pause.maxIntrinsicWidth(Constraints.Infinity)
        fun exactly(w: Int) = Constraints(minWidth = w, maxWidth = w)
        if (pauseNeeds + gap + stopNeeds <= width) {
            // Equal halves, unless one name needs more than that.
            val stopWidth = ((width - gap) / 2).coerceIn(stopNeeds, width - gap - pauseNeeds)
            val height = maxOf(pause.maxIntrinsicHeight(width), stop.maxIntrinsicHeight(width))
            val right = stop.measure(exactly(stopWidth).copy(minHeight = height))
            val left = pause.measure(exactly(width - gap - stopWidth).copy(minHeight = height))
            layout(width, maxOf(left.height, right.height)) {
                left.placeRelative(0, 0)
                right.placeRelative(width - stopWidth, 0)
            }
        } else {
            val top = pause.measure(exactly(width))
            val bottom = stop.measure(exactly(width))
            layout(width, top.height + gap + bottom.height) {
                top.placeRelative(0, 0)
                bottom.placeRelative(0, top.height + gap)
            }
        }
    }
}

@Composable
private fun LiveMetricBox(label: String, value: String, modifier: Modifier = Modifier) {
    Surface(color = AlpineIce, shape = RoundedCornerShape(12.dp), modifier = modifier) {
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            Text(label, fontSize = 13.sp, color = AlpineMuted)
            Text(value, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, color = AlpineInk)
        }
    }
}

/** Local start day (midnight, ms) to its tracks, newest first. */
internal fun groupByDay(tracks: List<TrackEntity>): List<Pair<Long, List<TrackEntity>>> =
    tracks.sortedByDescending { it.startedAtMs }
        .groupBy { t ->
            Calendar.getInstance().apply {
                timeInMillis = t.startedAtMs
                set(Calendar.HOUR_OF_DAY, 0)
                set(Calendar.MINUTE, 0)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
            }.timeInMillis
        }
        .toList()

/** "1月2日 週六" with the day's runs, drop and top speed across its ski recordings. */
@Composable
private fun DayHeader(day: Long, tracks: List<TrackEntity>, unitSystem: UnitSystem, localeCode: String) {
    val rides = rideStringsFor(localeCode)
    val label = remember(day, localeCode) {
        val locale = Locale.forLanguageTag(localeCode)
        SimpleDateFormat(DateFormat.getBestDateTimePattern(locale, "MMMdEEE"), locale).format(Date(day))
    }
    val ski = tracks.filter { it.activityType == "ski" && it.skiRunCount > 0 }
    Column(modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) {
        Text(label, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = AlpineInk)
        if (ski.isNotEmpty()) {
            Text(
                listOf(
                    rides.runsCount(ski.sumOf { it.skiRunCount }),
                    rides.dayDrop(formatEle(ski.sumOf { it.skiVerticalDropM }, unitSystem)),
                    rides.dayTopSpeed(formatSpeed(ski.maxOf { it.maxSpeedKmh }, unitSystem)),
                ).joinToString(" · "),
                fontSize = 13.sp,
                color = AlpineMuted,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TrackHistoryCard(
    track: TrackEntity,
    unitSystem: UnitSystem,
    strings: AppStrings,
    rides: RideStrings,
    onClick: () -> Unit,
) {
    val dateStr = remember(track.startedAtMs) {
        track.endedAtMs?.let { "${clockTime(track.startedAtMs)}–${clockTime(it)}" } ?: clockTime(track.startedAtMs)
    }
    val isSki = track.activityType == "ski"

    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(1.dp, AlpineBorder),
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            // With large text the time goes below the badges.
            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Surface(
                        color = if (isSki) OnlineBlueBg else OfflineGreenBg,
                        shape = RoundedCornerShape(6.dp),
                    ) {
                        Text(
                            text = if (isSki) strings.modeSki else strings.modeHike,
                            color = if (isSki) AlpineBlue else OfflineGreen,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                        )
                    }
                    if (track.demCorrected) {
                        Surface(color = AlpineIce, shape = RoundedCornerShape(6.dp)) {
                            Text(
                                text = strings.demCorrectedBadge,
                                color = AlpineMuted,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    }
                    if (track.source == "imported") {
                        Surface(color = BcOrangeBg, shape = RoundedCornerShape(6.dp)) {
                            Text(
                                text = strings.importedBadge,
                                color = Color(0xFF8A4B00),
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    }
                }
                Text(dateStr, fontSize = 13.sp, color = AlpineMuted, softWrap = false)
            }

            Text(
                text = track.title,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = AlpineInk,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )

            FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(formatDist(track.totalDistanceM, unitSystem), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk)
                if (isSki) {
                    Text("${rides.runsCount(track.skiRunCount)} · −${formatEle(track.skiVerticalDropM, unitSystem)}", fontSize = 12.sp, color = AlpineMuted)
                } else {
                    Text("+${formatEle(track.hikeAscentM, unitSystem)} / -${formatEle(track.hikeDescentM, unitSystem)}", fontSize = 12.sp, color = AlpineMuted)
                }
                Text(formatDuration(track.durationSec), fontSize = 12.sp, color = AlpineMuted)
            }
        }
    }
}

internal fun formatDist(meters: Double, unitSystem: UnitSystem): String {
    if (!meters.isFinite()) return "—"
    return if (unitSystem == UnitSystem.IMPERIAL) {
        String.format(Locale.US, "%.2f mi", meters / 1609.344)
    } else {
        String.format(Locale.US, "%.2f km", meters / 1000.0)
    }
}

internal fun formatEle(meters: Double, unitSystem: UnitSystem): String {
    if (!meters.isFinite()) return "—"
    return if (unitSystem == UnitSystem.IMPERIAL) {
        "${(meters * 3.28084).roundToInt()} ft"
    } else {
        "${meters.roundToInt()} m"
    }
}

internal fun formatSpeed(kmh: Double, unitSystem: UnitSystem): String {
    if (!kmh.isFinite()) return "—"
    return if (unitSystem == UnitSystem.IMPERIAL) {
        String.format(Locale.US, "%.1f mph", kmh * 0.621371)
    } else {
        String.format(Locale.US, "%.1f km/h", kmh)
    }
}

internal fun formatPace(kmh: Double, unitSystem: UnitSystem): String {
    if (!kmh.isFinite() || kmh < 0.5) return "—:—"
    val spd = if (unitSystem == UnitSystem.IMPERIAL) kmh * 0.621371 else kmh
    val unit = if (unitSystem == UnitSystem.IMPERIAL) "/mi" else "/km"
    val minPerUnit = 60.0 / spd
    val mins = minPerUnit.toInt()
    val secs = ((minPerUnit - mins) * 60.0).roundToInt().coerceIn(0, 59)
    return String.format(Locale.US, "%d:%02d%s", mins, secs, unit)
}

internal fun formatDuration(totalSec: Long): String {
    val h = totalSec / 3600
    val m = (totalSec % 3600) / 60
    val s = totalSec % 60
    return if (h > 0) {
        String.format(Locale.US, "%d:%02d:%02d", h, m, s)
    } else {
        String.format(Locale.US, "%02d:%02d", m, s)
    }
}
