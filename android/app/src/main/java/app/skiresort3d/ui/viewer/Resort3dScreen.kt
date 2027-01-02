package app.skiresort3d.ui.viewer

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.db.RouteEntity
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.data.navigation.NavigationState
import app.skiresort3d.data.repository.PackRepository
import app.skiresort3d.data.repository.WebEngineView
import app.skiresort3d.ui.i18n.AppStrings
import app.skiresort3d.ui.navigation.NavigationHud
import app.skiresort3d.ui.navigation.SkiPlanDraftState
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineIce
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import app.skiresort3d.ui.theme.SosRed
import app.skiresort3d.ui.webview.MAP_CHECK_MS
import app.skiresort3d.ui.webview.MapChrome
import app.skiresort3d.ui.webview.MapMeetups
import app.skiresort3d.ui.webview.PooledSkiResortWebView
import app.skiresort3d.ui.webview.WebSlot
import app.skiresort3d.ui.webview.WebViewPool
import kotlin.math.roundToInt
import kotlinx.coroutines.delay

@Composable
fun Resort3dScreen(
    resortId: String,
    from: String?,
    localeCode: String,
    unitSystem: UnitSystem,
    strings: AppStrings,
    packRepository: PackRepository,
    webViewPool: WebViewPool,
    replaySession: ReplaySession? = null,
    skiPlanDraft: SkiPlanDraftState = SkiPlanDraftState(),
    resortRoutes: List<RouteEntity> = emptyList(),
    navigationState: NavigationState = NavigationState(),
    keepScreenOnNav: Boolean = true,
    routeUpdateVersion: Int? = null,
    onApplyRouteUpdate: () -> Unit = {},
    onDismissRouteUpdate: () -> Unit = {},
    onCloseReplay: (() -> Unit)? = null,
    onTogglePlanCollapsed: (Boolean) -> Unit = {},
    onSetInteractionMode: (String) -> Unit = {},
    onToggleDrawMode: (Boolean) -> Unit = {},
    onUndoPlan: () -> Unit = {},
    onReversePlan: () -> Unit = {},
    onClearPlan: () -> Unit = {},
    onPlanTitleChange: (String) -> Unit = {},
    onOpenPlanFromWeb: () -> Unit = {},
    onPlanWaypointsFromWeb: (String) -> Unit = {},
    onPlanImportedFromWeb: (String, String) -> Unit = { _, _ -> },
    onUpdatePlanWaypoint: (Int, String, String) -> Unit = { _, _, _ -> },
    onDeletePlanWaypoint: (Int) -> Unit = {},
    onLoadSavedRoute: (RouteEntity) -> Unit = {},
    onDeleteSavedRoute: (String) -> Unit = {},
    onImportGpx: () -> Unit = {},
    onSavePlan: () -> Unit = {},
    onNavigatePlan: () -> Unit = {},
    onSharePlanGpx: () -> Unit = {},
    onClosePlan: () -> Unit = {},
    onSkipNavWaypoint: () -> Unit = {},
    onStopNav: () -> Unit = {},
    onOpenArPeaks: () -> Unit = {},
    onOpenTeam: () -> Unit = {},
    onStayPicked: (String) -> Unit = {},
    onStayChanged: (String, String) -> Unit = { _, _ -> },
    meetups: MapMeetups = MapMeetups(),
    onSkied: (String?) -> Unit = {},
    onOpenSos: () -> Unit = {},
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    BackHandler { webViewPool.handleMapBack { handled -> if (!handled) onBack() } }

    DisposableEffect(replaySession) {
        if (replaySession != null && replaySession.useThreeJs) {
            if (replaySession.isMultiReplay) {
                webViewPool.setMultiReplay(WebSlot.RESORT, replaySession.replayJson)
            } else {
                webViewPool.setReplayTrack(WebSlot.RESORT, replaySession.replayJson)
            }
        }
        onDispose {
            if (replaySession != null) {
                if (replaySession.isMultiReplay) {
                    webViewPool.setMultiReplay(WebSlot.RESORT, null)
                } else {
                    webViewPool.setReplayTrack(WebSlot.RESORT, null)
                }
            }
        }
    }

    val url = remember(packRepository, resortId, from, localeCode) {
        packRepository.getWebAssetUri(
            view = WebEngineView.RESORT,
            resortId = resortId,
            from = from,
            localeCode = localeCode,
        )
    }
    val showPlanToolbar = skiPlanDraft.isOpen && skiPlanDraft.resortId == resortId && replaySession == null
    val showNavHud = navigationState.isActive && navigationState.route?.activityType == "ski" &&
        navigationState.route.resortId == resortId

    val insets = WindowInsets.systemBars.union(WindowInsets.displayCutout)
    val density = LocalDensity.current
    val direction = LocalLayoutDirection.current
    var navHeightPx by remember { mutableIntStateOf(0) }
    var planHeightPx by remember { mutableIntStateOf(0) }
    val chrome = with(density) {
        fun dp(px: Int) = px.toDp().value.roundToInt()
        val top = dp(insets.getTop(density))
        val bottom = dp(insets.getBottom(density))
        MapChrome(
            top = if (showNavHud) top + MAP_KEYS_HEIGHT.value.roundToInt() + dp(navHeightPx) else 0,
            bottom = if (showPlanToolbar) bottom + dp(planHeightPx) else 0,
            sheetHidden = showPlanToolbar,
            safe = listOf(top, dp(insets.getRight(density, direction)), bottom, dp(insets.getLeft(density, direction))),
        )
    }
    LaunchedEffect(chrome) { webViewPool.setMapChrome(chrome) }
    LaunchedEffect(webViewPool) {
        while (true) {
            delay(MAP_CHECK_MS)
            webViewPool.checkMapAlive()
        }
    }

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(AlpineIce),
    ) {
        PooledSkiResortWebView(
            slot = WebSlot.RESORT,
            pool = webViewPool,
            url = url,
            localeCode = localeCode,
            modifier = Modifier.fillMaxSize(),
            onRequestOpenExplore = onBack,
            onRequestOpenPortal = onBack,
            onOpenSkiPlan = onOpenPlanFromWeb,
            onSkiPlanChanged = onPlanWaypointsFromWeb,
            onSkiPlanImported = onPlanImportedFromWeb,
            onCloseReplay = { onCloseReplay?.invoke() },
            onOpenSos = onOpenSos,
            onBack = onBack,
            onOpenAr = onOpenArPeaks,
            onOpenTeam = onOpenTeam,
            onStayPicked = onStayPicked,
            onStayChanged = onStayChanged,
            meetups = meetups,
            onSkied = onSkied,
        )

        // The page draws these itself. Until it does, or after it crashed, they must still be there.
        if (!webViewPool.isMapChromeReady) {
            MapFallbackKeys(
                backLabel = strings.backBtn,
                sosLabel = strings.sosBtnLabel,
                onBack = onBack,
                onSos = onOpenSos,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .windowInsetsPadding(insets.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)),
            )
        }

        if (showNavHud) {
            Column(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .windowInsetsPadding(insets.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))
                    .padding(top = MAP_KEYS_HEIGHT)
                    .onSizeChanged { navHeightPx = it.height },
            ) {
                NavigationHud(
                    state = navigationState,
                    unitSystem = unitSystem,
                    keepScreenOn = keepScreenOnNav,
                    strings = strings,
                    onSkipNext = onSkipNavWaypoint,
                    onStop = onStopNav,
                )
                if (routeUpdateVersion != null) {
                    Surface(
                        color = Color(0xFFFEF3C7),
                        shadowElevation = 4.dp,
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        ) {
                            Text(
                                text = strings.teamRouteUpdatedBanner(routeUpdateVersion),
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF92400E),
                                modifier = Modifier.weight(1f),
                            )
                            androidx.compose.material3.TextButton(onClick = onDismissRouteUpdate) {
                                Text(strings.cancelBtn, fontSize = 13.sp, color = Color(0xFF92400E))
                            }
                            androidx.compose.material3.Button(
                                onClick = onApplyRouteUpdate,
                                colors = androidx.compose.material3.ButtonDefaults.buttonColors(containerColor = AlpineBlue),
                                shape = RoundedCornerShape(8.dp),
                                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                            ) {
                                Text(strings.teamApplyUpdateBtn, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }

        if (showPlanToolbar) {
            SkiPlanToolbar(
                draft = skiPlanDraft,
                unitSystem = unitSystem,
                strings = strings,
                resortRoutes = resortRoutes,
                onToggleCollapsed = onTogglePlanCollapsed,
                onSetInteractionMode = onSetInteractionMode,
                onToggleDrawMode = onToggleDrawMode,
                onUndo = onUndoPlan,
                onReverse = onReversePlan,
                onClear = onClearPlan,
                onTitleChange = onPlanTitleChange,
                onUpdateWaypoint = onUpdatePlanWaypoint,
                onDeleteWaypoint = onDeletePlanWaypoint,
                onLoadSavedRoute = onLoadSavedRoute,
                onDeleteSavedRoute = onDeleteSavedRoute,
                onImportGpx = onImportGpx,
                onSave = onSavePlan,
                onNavigate = onNavigatePlan,
                onShareGpx = onSharePlanGpx,
                onClose = onClosePlan,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .then(
                        // Fills the strip behind the system bar under the open panel
                        if (skiPlanDraft.isCollapsed) Modifier
                        else Modifier.background(Color.White, RoundedCornerShape(topStart = 18.dp, topEnd = 18.dp)),
                    )
                    .windowInsetsPadding(insets.only(WindowInsetsSides.Bottom + WindowInsetsSides.Horizontal))
                    .onSizeChanged { planHeightPx = it.height },
            )
        }
    }
}

/** Space the Back and SOS keys take below the status bar. */
private val MAP_KEYS_HEIGHT = 64.dp

/** Same place and size as the page's own keys, so nothing moves when the page takes over. */
@Composable
private fun MapFallbackKeys(
    backLabel: String,
    sosLabel: String,
    onBack: () -> Unit,
    onSos: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp),
    ) {
        // Arrow only, 34 dp to see and 44 dp to touch, so it is not pressed by accident
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .offset(x = (-5).dp, y = 6.dp)
                .size(44.dp)
                .clip(CircleShape)
                .clickable(role = Role.Button, onClick = onBack)
                .semantics { contentDescription = backLabel },
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(34.dp)
                    .background(Color.White.copy(alpha = 0.7f), CircleShape)
                    .border(1.dp, AlpineInk.copy(alpha = 0.12f), CircleShape),
            ) {
                Icon(
                    Icons.AutoMirrored.Rounded.ArrowBack,
                    contentDescription = null,
                    tint = AlpineMuted,
                    modifier = Modifier.size(18.dp),
                )
            }
        }
        Surface(
            onClick = onSos,
            color = SosRed,
            contentColor = Color.White,
            border = BorderStroke(2.dp, Color.White),
            shadowElevation = 3.dp,
            shape = CircleShape,
            modifier = Modifier
                .align(Alignment.TopEnd)
                .size(56.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Text(sosLabel, fontSize = 17.sp, fontWeight = FontWeight.ExtraBold, maxLines = 1)
            }
        }
    }
}
