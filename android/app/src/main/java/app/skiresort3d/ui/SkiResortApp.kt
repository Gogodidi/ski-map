package app.skiresort3d.ui

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.Landscape
import androidx.compose.material.icons.rounded.Timeline
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.skiresort3d.data.repository.versionLabel
import app.skiresort3d.BuildConfig
import app.skiresort3d.data.db.RouteEntity
import app.skiresort3d.data.geo.DemElevationSampler
import app.skiresort3d.data.geo.GeoUtils
import app.skiresort3d.data.model.ResortItem
import app.skiresort3d.data.model.ResortSortMode
import app.skiresort3d.ui.ar.ArPeakFinderScreen
import app.skiresort3d.ui.explore.ExploreScreen
import app.skiresort3d.ui.i18n.appStringsFor
import app.skiresort3d.ui.navigation.NavigationViewModel
import app.skiresort3d.ui.navigation.RoutesToastEvent
import app.skiresort3d.ui.records.RecordsScreen
import app.skiresort3d.ui.records.RecordsToastEvent
import app.skiresort3d.ui.records.RecordsViewModel
import app.skiresort3d.data.tracking.RideLeg
import app.skiresort3d.ui.i18n.rideStringsFor
import app.skiresort3d.ui.records.RunDetailScreen
import app.skiresort3d.ui.records.TrackDetailScreen
import app.skiresort3d.ui.records.runPlace
import app.skiresort3d.ui.resorts.ResortsListScreen
import app.skiresort3d.data.safety.ResortEmergencyDirectory
import app.skiresort3d.data.safety.WatchSessionRepository
import app.skiresort3d.service.TeamLocationBridge
import app.skiresort3d.service.TeamLink
import app.skiresort3d.service.TeamLocationService
import app.skiresort3d.ui.safety.SosSheet
import app.skiresort3d.ui.safety.WatchSessionSheet
import app.skiresort3d.ui.safety.familyStringsFor
import app.skiresort3d.ui.safety.readDeviceBatteryPct
import java.time.LocalDate
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import app.skiresort3d.ui.settings.SettingsSheet
import app.skiresort3d.ui.team.LiveTeamScreen
import app.skiresort3d.ui.team.TeamScreen
import app.skiresort3d.ui.team.teamStringsFor
import app.skiresort3d.ui.trips.DEFAULT_RESORT_ID
import app.skiresort3d.ui.team.MeetupActions
import app.skiresort3d.ui.team.MeetupCard
import app.skiresort3d.ui.team.MeetupDraft
import app.skiresort3d.ui.team.MeetupFlow
import app.skiresort3d.ui.team.MeetupWindows
import app.skiresort3d.ui.team.TeamViewModel
import app.skiresort3d.ui.team.flagsJson
import app.skiresort3d.ui.team.meetupStringsFor
import app.skiresort3d.ui.webview.MapMeetups
import app.skiresort3d.data.team.MeetupState
import app.skiresort3d.service.TeamPush
import app.skiresort3d.data.team.TeamBackendMode
import app.skiresort3d.data.team.TeamProblem
import app.skiresort3d.data.team.TeamQrHelper
import app.skiresort3d.data.team.TeamRules
import app.skiresort3d.service.BleSafetyRopeBridge
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineBorder
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import app.skiresort3d.ui.theme.BcOrangeBg
import app.skiresort3d.ui.theme.LocalBarOverlap
import app.skiresort3d.ui.theme.OfflineGreen
import app.skiresort3d.ui.theme.OfflineGreenBg
import app.skiresort3d.ui.theme.OnlineBlueBg
import app.skiresort3d.ui.theme.barSurface
import app.skiresort3d.ui.theme.canShowGlass
import app.skiresort3d.data.repository.AppUpdateManager
import app.skiresort3d.data.repository.DayRouteRepository
import app.skiresort3d.ui.dayroute.TodayRouteBar
import app.skiresort3d.ui.update.AppUpdateDialog
import app.skiresort3d.ui.update.AutoUpdatePermissionPrompt
import app.skiresort3d.ui.update.WhatsNew
import app.skiresort3d.ui.update.WhatsNewSheet
import app.skiresort3d.data.trips.inOrder
import app.skiresort3d.data.trips.toJson
import app.skiresort3d.ui.trips.LodgingPick
import app.skiresort3d.ui.trips.PlannerHeader
import app.skiresort3d.ui.trips.TripMessage
import app.skiresort3d.ui.trips.TripsTab
import app.skiresort3d.ui.trips.TripsViewModel
import app.skiresort3d.ui.trips.staysForMap
import app.skiresort3d.ui.trips.tripStringsFor
import app.skiresort3d.ui.viewer.ReplaySession
import app.skiresort3d.ui.viewer.Resort3dScreen
import app.skiresort3d.ui.webview.WebSlot
import app.skiresort3d.ui.webview.WebViewPool

enum class AppTab(val icon: ImageVector) {
    RESORTS(Icons.Rounded.Landscape),
    TRIPS(Icons.Rounded.CalendarMonth),
    RECORDS(Icons.Rounded.Timeline),
    TEAM(Icons.Rounded.Groups),
}

private data class ActiveResortOverlay(
    val resortId: String,
    val resortName: String,
    val from: String,
    val replaySession: ReplaySession? = null,
)

private data class PendingResortOpen(
    val resort: ResortItem,
    val from: String = "portal",
    val replaySession: ReplaySession? = null,
)

@Composable
fun SkiResortApp(
    viewModel: MainViewModel,
    recordsViewModel: RecordsViewModel,
    navigationViewModel: NavigationViewModel,
    teamViewModel: TeamViewModel,
    tripsViewModel: TripsViewModel,
    webViewPool: WebViewPool,
    pendingImportUri: Uri?,
    onImportUriHandled: () -> Unit,
    pendingTeamInviteCode: String? = null,
    onTeamInviteHandled: () -> Unit = {},
    /** From a notification about a meeting point. */
    pendingMeetupId: String? = null,
    onMeetupHandled: () -> Unit = {},
    /** A teammate's call for help was tapped. */
    pendingTeam: Boolean = false,
    onTeamOpened: () -> Unit = {},
) {
    val context = LocalContext.current
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val locationEvent by viewModel.locationEvent.collectAsStateWithLifecycle()
    val appUpdateState by viewModel.appUpdateState.collectAsStateWithLifecycle()
    val appUpdateToast by viewModel.appUpdateToast.collectAsStateWithLifecycle()
    val tracks by recordsViewModel.tracks.collectAsStateWithLifecycle()
    val activeRecording by recordsViewModel.activeRecording.collectAsStateWithLifecycle()
    val unfinishedTrack by recordsViewModel.unfinishedTrack.collectAsStateWithLifecycle()
    val selectedDetail by recordsViewModel.selectedDetail.collectAsStateWithLifecycle()
    val garminState by recordsViewModel.garminState.collectAsStateWithLifecycle()
    LifecycleResumeEffect(recordsViewModel) {
        recordsViewModel.syncGarminIfDue()
        onPauseOrDispose {}
    }
    val recordsToast by recordsViewModel.toastEvent.collectAsStateWithLifecycle()

    val savedRoutes by navigationViewModel.routes.collectAsStateWithLifecycle()
    val navState by navigationViewModel.navigationState.collectAsStateWithLifecycle()
    val skiPlanDraft by navigationViewModel.skiPlanDraft.collectAsStateWithLifecycle()
    val routesToast by navigationViewModel.toastEvent.collectAsStateWithLifecycle()

    val teamUiState by teamViewModel.uiState.collectAsStateWithLifecycle()
    val teammatesJson by teamViewModel.teammatesJson.collectAsStateWithLifecycle()
    val mapTeamJson by teamViewModel.teamJson.collectAsStateWithLifecycle()
    val pendingRouteUpdate by teamViewModel.pendingRouteUpdate.collectAsStateWithLifecycle()
    val teamToast by teamViewModel.toastMessage.collectAsStateWithLifecycle()
    val watchRepo = remember(context) { WatchSessionRepository.getInstance(context) }
    val activeWatchSession by watchRepo.activeSession.collectAsStateWithLifecycle()
    val appScope = rememberCoroutineScope()

    val localeCode = state.settings.resolvedLocaleCode()
    val liveDayRoute by remember(context) { DayRouteRepository.getInstance(context) }.live.collectAsStateWithLifecycle()
    val strings = remember(localeCode) { appStringsFor(localeCode) }
    val familyState by watchRepo.family.collectAsStateWithLifecycle()
    val familyStrings = remember(localeCode) { familyStringsFor(localeCode) }
    val snackbarHostState = remember { SnackbarHostState() }
    var watchError by remember { mutableStateOf<String?>(null) }
    // After a restart: family must not keep looking at an old position because the service is gone.
    LaunchedEffect(Unit) {
        if (watchRepo.isSharing && !TeamLocationService.watchChanged(context)) {
            if (TeamLocationService.hasPermission(context)) {
                TeamLocationService.familyStalled(context)
            } else {
                // Location was switched off for the app: family must not wait for positions that never come.
                watchRepo.dropLink()
                TeamLocationService.watchChanged(context)
                watchError = familyStrings.cannotStart
                appScope.launch { snackbarHostState.showSnackbar(familyStrings.cannotStart) }
            }
        }
        watchRepo.finishEndings()
    }
    val teamStrings = remember(localeCode) { teamStringsFor(localeCode) }
    val isLiveTeam = teamUiState.backendMode == TeamBackendMode.AZURE
    val teamProblem by teamViewModel.problem.collectAsStateWithLifecycle()
    var invitedTeamCode by rememberSaveable { mutableStateOf<String?>(null) }

    val tripStrings = remember(localeCode) { tripStringsFor(localeCode) }
    val trips by tripsViewModel.trips.collectAsStateWithLifecycle()
    val scoreSharing by tripsViewModel.scoreSharing.collectAsStateWithLifecycle()
    val tripMessage by tripsViewModel.message.collectAsStateWithLifecycle()
    val ownStays by tripsViewModel.ownStays.collectAsStateWithLifecycle()
    var lodgingPick by remember { mutableStateOf<LodgingPick?>(null) }

    var activeTab by remember { mutableStateOf(AppTab.RESORTS) }
    // The mountain planner is a page behind the trips.
    var showPlanner by remember { mutableStateOf(false) }
    val openPlanner = {
        showPlanner = true
        activeTab = AppTab.TRIPS
    }
    val openTrips = {
        showPlanner = false
        activeTab = AppTab.TRIPS
    }
    // A code can be for a trip or for a plain team, and only the service knows which.
    val useInviteCode: (String) -> Unit = { code ->
        tripsViewModel.lookUp(
            code = code,
            onTrip = openTrips,
            onTeam = {
                activeTab = AppTab.TEAM
                invitedTeamCode = it
            },
        )
    }
    var activeResort by remember { mutableStateOf<ActiveResortOverlay?>(null) }
    var exploreReplaySession by remember { mutableStateOf<ReplaySession?>(null) }
    var showSettings by remember { mutableStateOf(false) }
    var whatsNewPending by remember { mutableStateOf(WhatsNew.shouldShow(context)) }
    var showWhatsNew by remember { mutableStateOf(false) }
    // Someone who came to join a team has a question and a name to fill in; the news waits for the next start.
    var invitedThisTime by rememberSaveable { mutableStateOf(false) }
    var showSosConfirm by remember { mutableStateOf(false) }
    var showSosSheet by remember { mutableStateOf(false) }
    var showArPeakFinder by remember { mutableStateOf(false) }
    val arDemSampler = remember(viewModel.packRepository) { DemElevationSampler(viewModel.packRepository) }
    var showWatchSheet by remember { mutableStateOf(false) }
    var missingPackOpen by remember { mutableStateOf<PendingResortOpen?>(null) }
    var showLocationDisclosure by remember { mutableStateOf(false) }
    var askNotificationsToo by remember { mutableStateOf(false) }
    var pendingNeedsPrecise by remember { mutableStateOf(false) }
    var pendingActionAfterPermission by remember { mutableStateOf<(() -> Unit)?>(null) }
    var mapPermissionAnswer by remember { mutableStateOf<((Boolean) -> Unit)?>(null) }
    val answerMapPermission: (Boolean) -> Unit = { granted ->
        val answer = mapPermissionAnswer
        mapPermissionAnswer = null
        answer?.invoke(granted)
    }

    // Keep off-route threshold synced with Settings
    LaunchedEffect(state.settings.offRouteThresholdM) {
        navigationViewModel.setOffRouteThresholdM(state.settings.offRouteThresholdM)
    }

    // Push live user location into all pooled WebViews AND into NavigationEngine
    val liveLoc = activeRecording.lastLocation ?: state.userLocation
    LaunchedEffect(liveLoc) {
        webViewPool.setUserLocation(liveLoc)
        if (liveLoc != null) {
            navigationViewModel.onLocationUpdate(liveLoc)
        }
    }

    // Push live teammates into BOTH pooled WebViews (Spec §6 cross-engine rendering)
    LaunchedEffect(teammatesJson) {
        webViewPool.setTeammates(teammatesJson)
    }
    LaunchedEffect(mapTeamJson) {
        webViewPool.setTeam(mapTeamJson)
    }

    // Handle skiresort3d://join/<CODE> deep link (Spec §6)
    LaunchedEffect(pendingTeamInviteCode) {
        if (!pendingTeamInviteCode.isNullOrBlank()) {
            navigationViewModel.closeSkiPlan()
            webViewPool.setDrawMode(false)
            webViewPool.clearSkiPlan()
            activeResort = null
            recordsViewModel.closeTrackDetail()
            invitedThisTime = true
            showWhatsNew = false
            // With real teammates a link must not share anything before the person agrees.
            if (isLiveTeam) {
                openTrips()
                useInviteCode(TeamRules.normalizeInviteCode(pendingTeamInviteCode))
            } else {
                activeTab = AppTab.TEAM
                teamViewModel.joinTeam(pendingTeamInviteCode)
            }
            onTeamInviteHandled()
        }
    }

    LaunchedEffect(teamProblem) {
        teamProblem?.let {
            // Cleared afterwards: clearing restarts this effect, which would take the message away at once.
            snackbarHostState.showSnackbar(
                message = teamStrings.problem(it),
                withDismissAction = it == TeamProblem.NOT_MEMBER,
                // Being out of the team also means that nobody sees you any more, so that one waits to be read.
                duration = if (it == TeamProblem.NOT_MEMBER) SnackbarDuration.Indefinite else SnackbarDuration.Long,
            )
            teamViewModel.clearProblem()
        }
    }

    LaunchedEffect(tripMessage) {
        tripMessage?.let {
            snackbarHostState.showSnackbar(
                message = when (it) {
                    is TripMessage.Problem -> tripStrings.problem(it.problem)
                    TripMessage.DayChanged -> tripStrings.changed
                    TripMessage.Removed -> tripStrings.removedFromTrip
                },
                duration = SnackbarDuration.Long,
            )
            tripsViewModel.messageShown()
        }
    }

    // On the map of a trip's resort: where everyone stays. Elsewhere the map shows this phone's own stay.
    val mapResortId = activeResort?.resortId
    LaunchedEffect(mapResortId, trips, ownStays) {
        webViewPool.setStays(staysForMap(mapResortId, trips, ownStays, LocalDate.now()))
    }

    val meetupStrings = remember(localeCode) { meetupStringsFor(localeCode) }
    val meetupFlow = remember { MeetupFlow() }
    val meetupState by (teamViewModel.meetups?.state ?: remember { MutableStateFlow(MeetupState()) }).collectAsStateWithLifecycle()
    val meetupRefused by (teamViewModel.meetups?.refused ?: remember { MutableStateFlow(false) }).collectAsStateWithLifecycle()
    LaunchedEffect(localeCode) {
        TeamPush.setLanguage(context, localeCode)
        TeamPush.start(context)
    }
    LaunchedEffect(mapResortId, meetupState, meetupStrings) {
        webViewPool.setMeetups(meetupState.flagsJson(mapResortId, meetupStrings))
    }
    LaunchedEffect(meetupRefused) {
        if (meetupRefused) {
            snackbarHostState.showSnackbar(meetupStrings.refused, duration = SnackbarDuration.Long)
            teamViewModel.meetups?.refusedShown()
        }
    }
    LaunchedEffect(pendingTeam) {
        if (pendingTeam) {
            activeResort = null
            recordsViewModel.closeTrackDetail()
            activeTab = AppTab.TEAM
            onTeamOpened()
        }
    }
    LaunchedEffect(pendingMeetupId) {
        pendingMeetupId?.let {
            meetupFlow.openId = it
            onMeetupHandled()
        }
    }

    LaunchedEffect(teamToast) {
        teamToast?.let { msg ->
            snackbarHostState.showSnackbar(msg)
            teamViewModel.consumeToast()
        }
    }

    LaunchedEffect(appUpdateToast) {
        when (appUpdateToast) {
            AppUpdateToastEvent.AlreadyUpToDate -> {
                snackbarHostState.showSnackbar(strings.updateAlreadyLatestToast)
                viewModel.consumeAppUpdateToast()
            }
            AppUpdateToastEvent.CheckFailed -> {
                snackbarHostState.showSnackbar(strings.updateCheckFailedToast)
                viewModel.consumeAppUpdateToast()
            }
            AppUpdateToastEvent.InstallLaunchFailed -> {
                snackbarHostState.showSnackbar(strings.updateInstallLaunchFailedToast)
                viewModel.consumeAppUpdateToast()
            }
            null -> Unit
        }
    }

    // Sync active Navigation route overlay to the correct WebView engine (Spec §8)
    LaunchedEffect(navState.isActive, navState.route?.id, navState.route?.updatedAtMs, navState.waypoints, navState.targetIndex) {
        val route = navState.route
        if (!navState.isActive || route == null) {
            webViewPool.setNavigationRoute(null, null)
        } else {
            val navJson = navigationViewModel.buildNavOverlayJson(navState)
            val useThreeJs = route.activityType == "ski" && navigationViewModel.isBundledResort(route.resortId)
            webViewPool.setNavigationRoute(if (useThreeJs) WebSlot.RESORT else WebSlot.EXPLORE, navJson)
        }
    }

    val gpxPlanImportLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            navigationViewModel.importGpxIntoDraft(context, uri) { encodedJson ->
                webViewPool.setSkiPlanWaypoints(encodedJson)
            }
        }
    }

    // Sync ski plan interaction mode (browse / tap / draw) with Three.js
    LaunchedEffect(skiPlanDraft.isOpen, skiPlanDraft.interactionMode, skiPlanDraft.drawMode) {
        val mode = if (skiPlanDraft.isOpen) skiPlanDraft.interactionMode else "browse"
        webViewPool.setPlanInteractionMode(mode)
        if (!skiPlanDraft.isOpen) {
            webViewPool.clearSkiPlan()
        }
    }

    // Handle external "Open with" GPX/FIT/TCX intent
    LaunchedEffect(pendingImportUri) {
        if (pendingImportUri != null) {
            navigationViewModel.closeSkiPlan()
            webViewPool.setDrawMode(false)
            webViewPool.clearSkiPlan()
            activeResort = null
            activeTab = AppTab.RECORDS
            recordsViewModel.importFromUri(pendingImportUri, openAfterImport = true)
            onImportUriHandled()
        }
    }

    LaunchedEffect(recordsToast) {
        when (val evt = recordsToast) {
            is RecordsToastEvent.ImportSuccess -> {
                snackbarHostState.showSnackbar(strings.importSuccessToast(evt.title, evt.pointCount))
                recordsViewModel.consumeToast()
            }
            is RecordsToastEvent.FilledIn -> {
                snackbarHostState.showSnackbar(strings.filledInToast(evt.title))
                recordsViewModel.consumeToast()
            }
            is RecordsToastEvent.AlreadyImported -> {
                snackbarHostState.showSnackbar(strings.alreadyImportedToast(evt.title))
                recordsViewModel.consumeToast()
            }
            RecordsToastEvent.ImportFailed -> {
                snackbarHostState.showSnackbar(strings.importFailedToast)
                recordsViewModel.consumeToast()
            }
            null -> Unit
        }
    }

    LaunchedEffect(routesToast) {
        when (val evt = routesToast) {
            is RoutesToastEvent.Saved -> {
                snackbarHostState.showSnackbar(strings.routeSavedToast(evt.title))
                navigationViewModel.consumeToast()
            }
            RoutesToastEvent.NoRouteToSave -> {
                snackbarHostState.showSnackbar(strings.noExploreRouteToast)
                navigationViewModel.consumeToast()
            }
            RoutesToastEvent.ImportFailed -> {
                snackbarHostState.showSnackbar(strings.importFailedToast)
                navigationViewModel.consumeToast()
            }
            RoutesToastEvent.ExportFailed -> {
                snackbarHostState.showSnackbar(strings.openInBrowserError)
                navigationViewModel.consumeToast()
            }
            RoutesToastEvent.OutOfResortBounds -> {
                snackbarHostState.showSnackbar(strings.navOutOfResortBoundsToast)
                navigationViewModel.consumeToast()
            }
            null -> Unit
        }
    }

    DisposableEffect(exploreReplaySession) {
        val session = exploreReplaySession
        if (session != null) {
            if (session.isMultiReplay) {
                webViewPool.setMultiReplay(WebSlot.EXPLORE, session.replayJson)
            } else {
                webViewPool.setReplayTrack(WebSlot.EXPLORE, session.replayJson)
            }
        }
        onDispose {
            if (session != null) {
                if (session.isMultiReplay) {
                    webViewPool.setMultiReplay(WebSlot.EXPLORE, null)
                } else {
                    webViewPool.setReplayTrack(WebSlot.EXPLORE, null)
                }
            }
        }
    }

    val openResort: (String, String, ReplaySession?) -> Unit = { resortId, from, replay ->
        val resort = state.catalog?.resorts?.firstOrNull { it.id == resortId }
        if (resort != null && !resort.packBundled && !viewModel.packRepository.isPackBundled(resortId)) {
            missingPackOpen = PendingResortOpen(resort = resort, from = from, replaySession = replay)
        } else {
            if (resort != null) viewModel.markResortViewed(resortId)
            val name = resort?.displayName(localeCode) ?: resortId
            activeResort = ActiveResortOverlay(
                resortId = resortId,
                resortName = name,
                from = from,
                replaySession = replay,
            )
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) { grants ->
        val granted = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        val pending = pendingActionAfterPermission
        pendingActionAfterPermission = null
        answerMapPermission(granted)
        when {
            !granted -> viewModel.reportPermissionDenied()
            pendingNeedsPrecise && !viewModel.hasPreciseLocationPermission() -> viewModel.reportPreciseLocationNeeded()
            else -> pending?.invoke()
        }
    }

    val importTrackLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri -> if (uri != null) recordsViewModel.importFromUri(uri, openAfterImport = true) }

    val importRouteLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri -> if (uri != null) navigationViewModel.importGpxRoute(uri) }

    val runWithLocationPermission: (() -> Unit) -> Unit = { action ->
        if (viewModel.hasLocationPermission()) action()
        else {
            pendingActionAfterPermission = action
            pendingNeedsPrecise = false
            askNotificationsToo = false
            showLocationDisclosure = true
        }
    }

    // For what is wrong or empty without a real position: a recording, navigation, sharing where you are
    val runWithPreciseLocation: (() -> Unit) -> Unit = { action ->
        when {
            !viewModel.isLocationEnabled() -> viewModel.reportLocationOff()
            viewModel.hasPreciseLocationPermission() -> action()
            else -> {
                pendingActionAfterPermission = action
                pendingNeedsPrecise = true
                askNotificationsToo = false
                showLocationDisclosure = true
            }
        }
    }

    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) {
        // The action works without notifications too, so a no doesn't stop it
        val pending = pendingActionAfterPermission
        pendingActionAfterPermission = null
        pending?.invoke()
    }

    val needsNotificationPermission: () -> Boolean = {
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
    }

    // For the watch when it is only a timer: its reminder is a notification, and it needs no location
    val runWithNotifications: (() -> Unit) -> Unit = { action ->
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && needsNotificationPermission()) {
            pendingActionAfterPermission = action
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            action()
        }
    }

    // Invitations to meet come as notifications, so being in a team is the moment to ask.
    val liveTeamId = teamUiState.team?.id?.takeIf { isLiveTeam }
    LaunchedEffect(liveTeamId) {
        // Not over another question that is already open.
        if (liveTeamId == null || pendingActionAfterPermission != null || !needsNotificationPermission()) return@LaunchedEffect
        if (TeamPush.isFirstAsk(context, liveTeamId)) runWithNotifications { }
    }

    // For what shows a notification while it runs or sends one later: recording, team sharing, the watch
    val runWithLocationAndNotifications: (() -> Unit) -> Unit = { action ->
        val needsNotifications = needsNotificationPermission()
        when {
            !viewModel.isLocationEnabled() -> viewModel.reportLocationOff()
            !viewModel.hasPreciseLocationPermission() -> {
                pendingActionAfterPermission = action
                pendingNeedsPrecise = true
                askNotificationsToo = needsNotifications
                showLocationDisclosure = true
            }
            needsNotifications -> {
                pendingActionAfterPermission = action
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
            else -> action()
        }
    }

    // Recording with a team also looks for teammates over Bluetooth. A no doesn't stop the recording.
    var afterBluetooth by remember { mutableStateOf<(() -> Unit)?>(null) }
    val bluetoothPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions(),
    ) {
        afterBluetooth?.invoke()
        afterBluetooth = null
    }
    val startRecording: (String, ResortItem?, String?) -> Unit = { mode, resort, resumeTrackId ->
        runWithLocationAndNotifications {
            val start = {
                recordsViewModel.startRecording(
                    context = context,
                    activityType = mode,
                    intervalSec = state.settings.recordingIntervalSec,
                    matchedResort = resort,
                    resumeTrackId = resumeTrackId,
                )
            }
            val needsBluetooth = isLiveTeam && teamUiState.team != null && teamUiState.sharesWhileRecording
            if (needsBluetooth && !BleSafetyRopeBridge.hasBlePermissions(context)) {
                afterBluetooth = start
                bluetoothPermissionLauncher.launch(BleSafetyRopeBridge.requiredPermissions())
            } else {
                start()
            }
        }
    }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        TeamLink.refresh()
        tripsViewModel.sendScores()
    }

    val meetupActions = MeetupActions(
        pickPlace = { resort ->
            val wanted = resort ?: state.userLocation?.let { at ->
                DemElevationSampler.findContainingResort(at.lat, at.lon, state.catalog?.resorts.orEmpty())?.id
            } ?: state.settings.recentResortIds.firstOrNull() ?: DEFAULT_RESORT_ID
            if (activeResort?.resortId == wanted) {
                webViewPool.pickMeetup()
            } else {
                webViewPool.pickMeetupOnMap()
                openResort(wanted, "portal", null)
            }
            // Without the offline map the download question comes first, and nothing opens.
            meetupFlow.choosingPlace = activeResort != null
        },
        send = { draft -> runWithNotifications { meetupFlow.openId = teamViewModel.sendMeetup(draft) } },
        answer = { id, yes ->
            // The answer counts either way; the question is only about the reminders.
            teamViewModel.answerMeetup(id, yes)
            if (yes) runWithNotifications { }
        },
        cancel = teamViewModel::cancelMeetup,
        edit = { m -> meetupFlow.draft = MeetupDraft(m.id, m.resort, m.place, m.at, m.people.map { it.id }.toSet()) },
        show = { m ->
            webViewPool.showPlaceOnMap(m.place.lat, m.place.lon)
            if (activeResort?.resortId == m.resort) webViewPool.showAsked() else openResort(m.resort, "portal", null)
        },
    )

    // The 3D map's own locate key asks through the same explanation as the rest of the app
    DisposableEffect(webViewPool) {
        webViewPool.setLocationPermissionRequester { onResult ->
            if (viewModel.hasLocationPermission()) {
                onResult(true)
            } else {
                answerMapPermission(false)
                mapPermissionAnswer = onResult
                pendingNeedsPrecise = false
                askNotificationsToo = false
                showLocationDisclosure = true
            }
        }
        onDispose { webViewPool.setLocationPermissionRequester(null) }
    }

    val requestLocationFlow: (Boolean, String?) -> Unit = { autoOpenIfClose, activeResortId ->
        runWithLocationPermission {
            viewModel.locateNearestResort(autoOpenIfClose = autoOpenIfClose, activeResortId = activeResortId)
        }
    }

    // A saved "nearest" order needs a location again after a restart
    val needsSortLocation = activeTab == AppTab.RESORTS &&
        state.settings.resortSort == ResortSortMode.NEAREST && state.userLocation == null
    LaunchedEffect(needsSortLocation) {
        if (needsSortLocation) viewModel.locateQuietly()
    }

    val launchNavigationForRoute: (RouteEntity) -> Unit = { route ->
        runWithPreciseLocation {
            navigationViewModel.startNavigationAsync(route, state.settings.offRouteThresholdM) { started ->
                if (started) {
                    if (route.activityType == "ski" && navigationViewModel.isBundledResort(route.resortId)) {
                        openResort(route.resortId!!, "portal", null)
                    } else {
                        activeResort = null
                        openPlanner()
                    }
                }
            }
        }
    }

    LaunchedEffect(locationEvent) {
        val evt = locationEvent
        if (evt is NearestLocationUiEvent.AutoOpenResort) {
            val resort = evt.candidate.resort
            val dStr = GeoUtils.formatDistance(evt.candidate.distanceKm, state.settings.unitSystem)
            val name = resort.displayName(localeCode)
            if (resort.packBundled || viewModel.packRepository.isPackBundled(resort.id)) {
                openResort(resort.id, "portal", null)
                snackbarHostState.showSnackbar(strings.autoOpenedResortToast(name, dStr))
            } else {
                missingPackOpen = PendingResortOpen(resort = resort, from = "portal", replaySession = null)
            }
            viewModel.consumeLocationEvent()
        }
    }

    val matchedResortForDefaultMode = remember(liveLoc, state.catalog) {
        val resorts = state.catalog?.resorts.orEmpty()
        if (liveLoc != null && resorts.isNotEmpty()) {
            DemElevationSampler.findContainingResort(liveLoc.lat, liveLoc.lon, resorts)
        } else null
    }

    // The lists run on under the bars. The planner is a map that ends above them, and so does the offline team demo.
    val canShowGlass = remember { canShowGlass(context) }
    val hazeState = remember { HazeState() }
    val isGlass = canShowGlass && when (activeTab) {
        AppTab.TRIPS -> !showPlanner
        AppTab.TEAM -> isLiveTeam
        else -> true
    }

    Box(modifier = Modifier.fillMaxSize()) {
        Scaffold(
            snackbarHost = { if (activeResort == null && selectedDetail == null) SnackbarHost(hostState = snackbarHostState) },
            bottomBar = {
                Column(Modifier.barSurface(hazeState.takeIf { isGlass })) {
                    TodayRouteBar(live = liveDayRoute, localeCode = localeCode) { live ->
                        webViewPool.openDayRouteOnMap()
                        openResort(live.resortId, "portal", null)
                    }
                NavigationBar(containerColor = Color.Transparent) {
                    AppTab.entries.forEach { tab ->
                        val label = when (tab) {
                            AppTab.RESORTS -> strings.tabResorts
                            AppTab.TRIPS -> tripStrings.tab
                            AppTab.RECORDS -> strings.tabRecords
                            AppTab.TEAM -> strings.tabTeam
                        }
                        NavigationBarItem(
                            selected = activeTab == tab,
                            onClick = {
                                // A second tap goes back to the trips.
                                if (tab == activeTab) showPlanner = false
                                activeTab = tab
                            },
                            icon = { Icon(tab.icon, contentDescription = label) },
                            label = {
                                Text(
                                    text = label,
                                    fontSize = 11.sp,
                                    fontWeight = if (activeTab == tab) FontWeight.Bold else FontWeight.Medium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = AlpineBlue,
                                selectedTextColor = AlpineBlue,
                                unselectedIconColor = AlpineMuted,
                                unselectedTextColor = AlpineMuted,
                                indicatorColor = AlpineBlue.copy(alpha = 0.12f),
                            ),
                        )
                    }
                }
                }
            },
        ) { innerPadding ->
            val coveredByBars = if (isGlass) innerPadding.calculateBottomPadding() else 0.dp
            val direction = LocalLayoutDirection.current
            val pagePadding = PaddingValues(
                start = innerPadding.calculateStartPadding(direction),
                top = innerPadding.calculateTopPadding(),
                end = innerPadding.calculateEndPadding(direction),
                bottom = innerPadding.calculateBottomPadding() - coveredByBars,
            )
            val contentMod = Modifier
                .fillMaxSize()
                .then(if (isGlass) Modifier.hazeSource(hazeState) else Modifier)
                .padding(pagePadding)
                .consumeWindowInsets(pagePadding)
            // The keyboard covers the page, so pages with text fields shrink to stay above it.
            val formMod = contentMod.imePadding()
            val isForm = activeTab == AppTab.RESORTS || activeTab == AppTab.TEAM
            val keyboard = WindowInsets.ime
            val density = LocalDensity.current
            val overlap by remember(isForm, coveredByBars, keyboard, density) {
                derivedStateOf {
                    if (!isForm) return@derivedStateOf coveredByBars
                    (coveredByBars - with(density) { keyboard.getBottom(this).toDp() }).coerceAtLeast(0.dp)
                }
            }

            CompositionLocalProvider(LocalBarOverlap provides overlap) {
                when (activeTab) {
                    AppTab.RESORTS -> ResortsListScreen(
                        state = state,
                        strings = strings,
                        localeCode = localeCode,
                        onSearchChange = viewModel::updateSearchQuery,
                        onTogglePrefecture = viewModel::togglePrefecture,
                        onToggleExpandAll = viewModel::toggleExpandCollapseAll,
                        onOpenResort = { resort -> openResort(resort.id, "portal", null) },
                        onDownloadPack = { resortId, onDone ->
                            viewModel.downloadResortPack(resortId) {
                                webViewPool.invalidateResort(resortId)
                                onDone()
                            }
                        },
                        onDeletePack = { resortId ->
                            viewModel.deleteDownloadedPack(resortId) {
                                webViewPool.invalidateResort(resortId)
                            }
                        },
                        onRequestNearestResort = { requestLocationFlow(true, null) },
                        onSortChange = { mode ->
                            viewModel.setResortSort(mode)
                            if (mode == ResortSortMode.NEAREST && state.userLocation == null) {
                                requestLocationFlow(false, null)
                            }
                        },
                        onRequestSortLocation = { requestLocationFlow(false, null) },
                        onOpenSettings = { showSettings = true },
                        tripResortId = trips.inOrder(LocalDate.now()).firstOrNull { !it.isOver(LocalDate.now()) }?.resortId,
                        modifier = formMod,
                    )

                    AppTab.TRIPS -> if (!showPlanner) TripsTab(
                        viewModel = tripsViewModel,
                        resorts = state.catalog?.resorts.orEmpty(),
                        suggestedResortId = state.settings.recentResortIds.firstOrNull() ?: matchedResortForDefaultMode?.id,
                        tracks = tracks,
                        teamId = teamUiState.team?.id,
                        unitSystem = state.settings.unitSystem,
                        localeCode = localeCode,
                        t = tripStrings,
                        onUseCode = useInviteCode,
                        mapIsOpen = activeResort != null,
                        onOpenMap = { openResort(it, "portal", null) },
                        onPickLodging = { pick ->
                            openResort(pick.resortId, "portal", null)
                            // Without the offline map the download question comes first, and nothing opens.
                            if (activeResort != null) {
                                lodgingPick = pick
                                webViewPool.pickStay(save = pick.tripId == null)
                            }
                        },
                        onShowRoute = { route ->
                            webViewPool.showDayRouteOnMap(route.toJson())
                            openResort(route.resortId, "portal", null)
                        },
                        onNewRoute = { resortId ->
                            webViewPool.openDayPlannerOnMap()
                            openResort(resortId, "portal", null)
                        },
                        onShowSkied = { resortId, json ->
                            webViewPool.showSkiedOnMap(json)
                            openResort(resortId, "portal", null)
                        },
                        onOpenTrack = { recordsViewModel.openTrackDetail(it.id) },
                        onOpenTeam = { activeTab = AppTab.TEAM },
                        onOpenPlanner = openPlanner,
                        onMessage = { message -> appScope.launch { snackbarHostState.showSnackbar(message) } },
                        modifier = contentMod,
                    ) else Column(modifier = contentMod) {
                        PlannerHeader(tripStrings) { showPlanner = false }
                        ExploreScreen(
                            localeCode = localeCode,
                            unitSystem = state.settings.unitSystem,
                            strings = strings,
                            packRepository = viewModel.packRepository,
                            webViewPool = webViewPool,
                            navigationState = navState,
                            keepScreenOnNav = state.settings.keepScreenOnNav,
                            routeUpdateVersion = pendingRouteUpdate?.version,
                            onApplyRouteUpdate = {
                                teamViewModel.acceptPendingRouteUpdate()?.let { updated ->
                                    launchNavigationForRoute(teamViewModel.toRouteEntity(updated))
                                }
                            },
                            onDismissRouteUpdate = teamViewModel::dismissPendingRouteUpdate,
                            onCloseReplay = {
                                exploreReplaySession?.let { sess ->
                                    if (sess.isMultiReplay) {
                                        webViewPool.setMultiReplay(WebSlot.EXPLORE, null)
                                    } else {
                                        webViewPool.setReplayTrack(WebSlot.EXPLORE, null)
                                    }
                                }
                                exploreReplaySession = null
                            },
                            onSkipNavWaypoint = navigationViewModel::skipNextWaypoint,
                            onStopNav = {
                                teamViewModel.onStopNavigatingTeamRoute()
                                navigationViewModel.stopNavigation()
                            },
                            onOpenResortFromExplore = { resortId -> openResort(resortId, "explore", null) },
                            onOpenSos = { showSosConfirm = true },
                            onOpenWatch = {
                                watchError = null
                                showWatchSheet = true
                            },
                            isWatchActive = activeWatchSession?.isActive == true,
                            modifier = Modifier.fillMaxSize(),
                        )
                    }

                    AppTab.RECORDS -> RecordsScreen(
                        tracks = tracks,
                        routes = savedRoutes,
                        activeRecording = activeRecording,
                        unfinishedTrack = unfinishedTrack,
                        selectedActivity = state.settings.recordingActivity,
                        onActivitySelected = viewModel::setRecordingActivity,
                        recordingIntervalSec = state.settings.recordingIntervalSec,
                        unitSystem = state.settings.unitSystem,
                        strings = strings,
                        localeCode = localeCode,
                        sharingNote = teamUiState.team?.takeIf { isLiveTeam && teamUiState.isSharingWithTeam }
                            ?.let { teamStrings.recordingShares(it.name.ifEmpty { it.inviteCode }) },
                        onStartRecording = { mode -> startRecording(mode, matchedResortForDefaultMode, null) },
                        onPauseRecording = { recordsViewModel.pauseRecording(context) },
                        onResumeRecording = { recordsViewModel.resumeRecording(context) },
                        onStopRecording = { recordsViewModel.stopRecording(context) },
                        onResumeUnfinished = { t ->
                            startRecording(t.activityType, state.catalog?.resorts?.firstOrNull { it.id == t.resortId }, t.id)
                        },
                        onFinalizeUnfinished = { t -> recordsViewModel.finalizeUnfinishedTrack(t.id) },
                        onImportClick = { importTrackLauncher.launch(arrayOf("*/*")) },
                        onImportRouteClick = { importRouteLauncher.launch(arrayOf("*/*")) },
                        onOpenTrack = { t -> recordsViewModel.openTrackDetail(t.id) },
                        onNavigateRoute = { r ->
                            teamViewModel.onStopNavigatingTeamRoute()
                            launchNavigationForRoute(r)
                        },
                        onShareRoute = { r -> navigationViewModel.shareRouteGpx(context, r) },
                        onDeleteRoute = { r -> navigationViewModel.deleteRoute(r.id) },
                        modifier = contentMod,
                    )

                    AppTab.TEAM -> if (isLiveTeam) LiveTeamScreen(
                        uiState = teamUiState,
                        userLocation = liveLoc,
                        unitSystem = state.settings.unitSystem,
                        strings = strings,
                        teamStrings = teamStrings,
                        localeCode = localeCode,
                        invitedCode = invitedTeamCode,
                        onInviteHandled = { invitedTeamCode = null },
                        onSaveProfile = teamViewModel::saveProfile,
                        onCreateTeam = teamViewModel::createTeam,
                        isTrip = trips.any { it.id == teamUiState.team?.id },
                        onUseCode = useInviteCode,
                        onStopTrip = teamViewModel::exitTrip,
                        tripStrings = tripStrings,
                        onJoinTeam = teamViewModel::joinTeam,
                        onScanQr = {
                            TeamQrHelper.scanInviteQrCode(
                                context = context,
                                onCodeScanned = useInviteCode,
                                onError = { teamViewModel.showMessage(teamStrings.scanFailed) },
                            )
                        },
                        onShareInvite = { teamUiState.team?.let { teamViewModel.shareInviteLink(context, it) } },
                        recordingStatus = activeRecording.status,
                        onStartRecording = { startRecording("ski", matchedResortForDefaultMode, null) },
                        onSetSharesWhileRecording = teamViewModel::setSharesWhileRecording,
                        onEndSos = { teamViewModel.setSos(false) },
                        onMakeCaptain = teamViewModel::transferCaptain,
                        onRemoveMember = { teamViewModel.kickMember(it, blacklist = false) },
                        onLeaveTeam = { teamViewModel.leaveTeam(context) },
                        onDisbandTeam = { teamViewModel.disbandTeam(context) },
                        onMessage = teamViewModel::showMessage,
                        modifier = formMod,
                        meetups = { MeetupCard(meetupState, teamUiState, meetupStrings, strings.localeCode, meetupActions) },
                    ) else TeamScreen(
                        uiState = teamUiState,
                        userLocation = liveLoc,
                        savedRoutes = savedRoutes,
                        unitSystem = state.settings.unitSystem,
                        strings = strings,
                        onSignInDemo = { name -> teamViewModel.signIn(displayName = name) },
                        onSignInGoogle = { teamViewModel.signInWithGoogle(context) },
                        onSignOut = { teamViewModel.signOut(context) },
                        onCreateTeam = teamViewModel::createTeam,
                        onJoinTeam = teamViewModel::joinTeam,
                        onScanQrToJoin = {
                            TeamQrHelper.scanInviteQrCode(
                                context = context,
                                onCodeScanned = { code -> teamViewModel.joinTeam(code) },
                                onError = { msg -> teamViewModel.showMessage(msg) },
                            )
                        },
                        onLeaveTeam = { teamViewModel.leaveTeam(context) },
                        onDisbandTeam = { teamViewModel.disbandTeam(context) },
                        onShareInvite = { teamUiState.team?.let { teamViewModel.shareInviteLink(context, it) } },
                        onToggleSharing = { enable, interval, autoStop ->
                            if (enable) {
                                runWithLocationAndNotifications {
                                    teamViewModel.toggleLocationSharing(context, true, interval, autoStop)
                                }
                            } else {
                                teamViewModel.toggleLocationSharing(context, false, interval, autoStop)
                            }
                        },
                        onTransferCaptain = teamViewModel::transferCaptain,
                        onKickMember = teamViewModel::kickMember,
                        onOpenNiseko3d = {
                            val activeRouteResortId = teamUiState.team?.activeRouteId
                                ?.let { id -> teamUiState.teamRoutes.firstOrNull { it.id == id }?.resortId }
                                ?.takeIf { it.isNotBlank() }
                            if (activeRouteResortId != null) {
                                openResort(activeRouteResortId, "portal", null)
                            } else {
                                activeTab = AppTab.RESORTS
                            }
                        },
                        onOpenExploreMap = { openPlanner() },
                        onPublishRoute = { r -> teamViewModel.publishRoute(r, setActive = true) },
                        onNavigateTeamRoute = { shared ->
                            teamViewModel.onStartNavigatingTeamRoute(shared)
                            launchNavigationForRoute(teamViewModel.toRouteEntity(shared))
                        },
                        onSaveTeamRouteCopy = teamViewModel::saveCopyToMyRoutes,
                        onBumpTeamRoute = teamViewModel::bumpRouteVersion,
                        onSetActiveTeamRoute = teamViewModel::setActiveTeamRoute,
                        onDeleteTeamRoute = teamViewModel::deleteTeamRoute,
                        onStartGroupSession = { title, mode ->
                            val resortId = matchedResortForDefaultMode?.id
                                ?: teamUiState.team?.activeRouteId
                                    ?.let { id -> teamUiState.teamRoutes.firstOrNull { it.id == id }?.resortId }
                                    ?.takeIf { it.isNotBlank() }
                            teamViewModel.startGroupSession(title, mode, resortId)
                        },
                        onToggleGroupConsent = teamViewModel::setGroupConsent,
                        onStopAndMergeSession = { teamViewModel.stopAndMergeGroupSession(activeRecording.trackId) },
                        onOpenMultiReplay = { sess, selectedUids ->
                            val rs = teamViewModel.buildMultiReplaySession(sess, selectedUids)
                            if (rs != null) {
                                if (rs.useThreeJs && rs.resortId != null) {
                                    openResort(rs.resortId, "portal", rs)
                                } else {
                                    exploreReplaySession = rs
                                    openPlanner()
                                }
                            }
                        },
                        onShareMergedGpx = { sess -> teamViewModel.shareMergedGpx(context, sess) },
                        onShareMemberGpx = { sess, summary -> teamViewModel.shareMemberGpx(context, sess.title, summary) },
                        onDeleteSession = teamViewModel::deleteCompletedSession,
                        modifier = formMod,
                    )
                }
            }
        }

        selectedDetail?.let { detail ->
            val rides = rideStringsFor(localeCode)
            // The 3D map opens on top, so closing the replay comes back to the same day or run.
            val replay: (RideLeg?) -> Unit = { run ->
                val runTitle = run?.let { "${rides.runName(it.runNumber)} · ${runPlace(it, rides)}" }
                val session = recordsViewModel.buildReplaySession(detail, run, runTitle)
                if (session != null) {
                    if (session.useThreeJs && session.resortId != null) {
                        openResort(session.resortId, "portal", session)
                    } else {
                        recordsViewModel.closeTrackDetail()
                        exploreReplaySession = session
                        openPlanner()
                    }
                }
            }
            TrackDetailScreen(
                detail = detail,
                unitSystem = state.settings.unitSystem,
                strings = strings,
                rides = rides,
                onBack = { recordsViewModel.closeTrackDetail() },
                onRename = { name -> recordsViewModel.renameTrack(detail.track.id, name) },
                onSwitchMode = { mode -> recordsViewModel.switchActivityType(detail.track.id, mode) },
                onDelete = { recordsViewModel.deleteTrack(detail.track.id) },
                onShareGpx = { recordsViewModel.exportTrackGpx(context, detail.track.id) },
                onReplay3d = { replay(null) },
                onOpenRun = { recordsViewModel.openRun(it) },
                modifier = Modifier.fillMaxSize(),
                onExportMotion = { recordsViewModel.exportMotion(context, detail) },
                resortName = state.catalog?.resorts?.firstOrNull { it.id == detail.track.resortId }?.displayName(localeCode),
            )
            val analysis = detail.analysis
            val run = analysis?.runs?.firstOrNull { it.runNumber == detail.openRun }
            if (analysis != null && run != null) {
                RunDetailScreen(
                    run = run,
                    analysis = analysis,
                    points = detail.points,
                    unitSystem = state.settings.unitSystem,
                    strings = strings,
                    rides = rides,
                    onBack = { recordsViewModel.openRun(null) },
                    onOpenRun = { recordsViewModel.openRun(it) },
                    onReplay = { replay(run) },
                    modifier = Modifier.fillMaxSize(),
                    turns = detail.turns[run.runNumber],
                )
            }
            // This page covers the message below it, such as "imported" when the import opens the record
            if (activeResort == null) {
                SnackbarHost(
                    hostState = snackbarHostState,
                    modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding(),
                )
            }
        }

        activeResort?.let { overlay ->
            val leaveMap = {
                navigationViewModel.closeSkiPlan()
                webViewPool.setDrawMode(false)
                webViewPool.clearSkiPlan()
                lodgingPick = null
                meetupFlow.choosingPlace = false
                activeResort = null
            }
            Resort3dScreen(
                resortId = overlay.resortId,
                from = overlay.from,
                localeCode = localeCode,
                unitSystem = state.settings.unitSystem,
                strings = strings,
                packRepository = viewModel.packRepository,
                webViewPool = webViewPool,
                replaySession = overlay.replaySession,
                skiPlanDraft = skiPlanDraft,
                resortRoutes = remember(savedRoutes, overlay.resortId) {
                    savedRoutes.filter { it.activityType == "ski" && (it.resortId == null || it.resortId == overlay.resortId) }
                },
                navigationState = navState,
                keepScreenOnNav = state.settings.keepScreenOnNav,
                routeUpdateVersion = pendingRouteUpdate?.version,
                onApplyRouteUpdate = {
                    teamViewModel.acceptPendingRouteUpdate()?.let { updated ->
                        launchNavigationForRoute(teamViewModel.toRouteEntity(updated))
                    }
                },
                onDismissRouteUpdate = teamViewModel::dismissPendingRouteUpdate,
                onCloseReplay = {
                    if (overlay.replaySession != null) {
                        activeResort = null
                    }
                },
                onTogglePlanCollapsed = navigationViewModel::setPlanCollapsed,
                onSetInteractionMode = { mode ->
                    navigationViewModel.setInteractionMode(mode)
                    webViewPool.setPlanInteractionMode(mode)
                },
                onToggleDrawMode = { enabled -> navigationViewModel.setDrawMode(enabled) },
                onUndoPlan = { webViewPool.undoSkiPlan() },
                onReversePlan = {
                    val encoded = navigationViewModel.reverseDraftWaypoints()
                    webViewPool.setSkiPlanWaypoints(encoded)
                },
                onClearPlan = { webViewPool.clearSkiPlan() },
                onPlanTitleChange = navigationViewModel::updateDraftTitle,
                onOpenPlanFromWeb = {
                    if (skiPlanDraft.isOpen && skiPlanDraft.resortId == overlay.resortId) {
                        navigationViewModel.setPlanCollapsed(false)
                    } else {
                        navigationViewModel.openSkiPlan(overlay.resortId, overlay.resortName)
                        webViewPool.setSkiPlanWaypoints("[]")
                    }
                },
                onPlanWaypointsFromWeb = navigationViewModel::onWebWaypointsChanged,
                onPlanImportedFromWeb = { importedTitle, rawJson ->
                    navigationViewModel.importAutoRouteIntoDraft(
                        resortId = overlay.resortId,
                        resortName = overlay.resortName,
                        title = importedTitle,
                        rawJson = rawJson,
                    )?.let { encoded ->
                        webViewPool.setSkiPlanWaypoints(encoded)
                    }
                },
                onUpdatePlanWaypoint = { idx, name, note ->
                    navigationViewModel.updateWaypointMeta(idx, name, note)
                    webViewPool.setSkiPlanWaypoints(navigationViewModel.encodeDraftWaypointsJson())
                },
                onDeletePlanWaypoint = { idx ->
                    navigationViewModel.deleteDraftWaypoint(idx)
                    webViewPool.setSkiPlanWaypoints(navigationViewModel.encodeDraftWaypointsJson())
                },
                onLoadSavedRoute = { route ->
                    val encoded = navigationViewModel.loadSavedRouteIntoDraft(route)
                    webViewPool.setSkiPlanWaypoints(encoded)
                },
                onDeleteSavedRoute = navigationViewModel::deleteRoute,
                onImportGpx = {
                    gpxPlanImportLauncher.launch(arrayOf("application/gpx+xml", "application/xml", "text/xml", "*/*"))
                },
                onSavePlan = { navigationViewModel.saveCurrentSkiPlan(startNavAfter = false) },
                onNavigatePlan = {
                    runWithPreciseLocation {
                        navigationViewModel.saveCurrentSkiPlan(startNavAfter = true)
                    }
                },
                onSharePlanGpx = { navigationViewModel.shareDraftAsGpx(context) },
                onClosePlan = {
                    navigationViewModel.closeSkiPlan()
                    webViewPool.setDrawMode(false)
                    webViewPool.clearSkiPlan()
                },
                onSkipNavWaypoint = navigationViewModel::skipNextWaypoint,
                onStopNav = {
                    teamViewModel.onStopNavigatingTeamRoute()
                    navigationViewModel.stopNavigation()
                },
                onStayPicked = { json ->
                    val pick = lodgingPick
                    lodgingPick = null
                    if (pick != null) {
                        tripsViewModel.lodgingPicked(pick, json)
                        activeResort = null
                    }
                },
                onStayChanged = { resortId, json ->
                    tripsViewModel.ownStayChanged(resortId, json)
                    // The map has just opened: a request made while the page was loading may not have arrived.
                    lodgingPick?.takeIf { !it.mapOpened }?.let {
                        lodgingPick = it.copy(mapOpened = true)
                        webViewPool.pickStay(save = it.tripId == null)
                    }
                },
                meetups = MapMeetups(
                    onNew = {
                        val others = teamUiState.team?.members.orEmpty().any { it.uid != teamUiState.user?.uid }
                        if (isLiveTeam && others) {
                            meetupActions.pickPlace(overlay.resortId)
                        } else {
                            val why = if (teamUiState.team == null) meetupStrings.needTeam else meetupStrings.needPeople
                            appScope.launch { snackbarHostState.showSnackbar(why, duration = SnackbarDuration.Long) }
                        }
                    },
                    onPicked = { json -> meetupFlow.placePicked(json, overlay.resortId) },
                    onTapped = { meetupFlow.openId = it },
                ),
                onSkied = { json ->
                    if (json != null) tripsViewModel.skiedChanged(overlay.resortId, json) else activeResort = null
                },
                onOpenArPeaks = { showArPeakFinder = true },
                onOpenTeam = {
                    leaveMap()
                    activeTab = AppTab.TEAM
                },
                onOpenSos = { showSosConfirm = true },
                onBack = leaveMap,
                modifier = Modifier.fillMaxSize(),
            )
            // The 3D map covers the one below, and "saved" has to be seen or people save twice
            SnackbarHost(
                hostState = snackbarHostState,
                modifier = Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(top = 64.dp),
            )
        }
    }

    MeetupWindows(meetupFlow, meetupState, teamUiState, meetupStrings, meetupActions)

    if (showLocationDisclosure) {
        AlertDialog(
            onDismissRequest = {
                showLocationDisclosure = false
                pendingActionAfterPermission = null
                answerMapPermission(false)
            },
            title = { Text(strings.locationDisclosureTitle, fontWeight = FontWeight.Bold) },
            text = {
                Text(
                    strings.locationDisclosureBody,
                    fontSize = 14.sp,
                    lineHeight = 20.sp,
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showLocationDisclosure = false
                        val perms = buildList {
                            add(Manifest.permission.ACCESS_FINE_LOCATION)
                            add(Manifest.permission.ACCESS_COARSE_LOCATION)
                            if (askNotificationsToo && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                add(Manifest.permission.POST_NOTIFICATIONS)
                            }
                        }.toTypedArray()
                        permissionLauncher.launch(perms)
                    },
                ) {
                    Text(strings.locationDisclosureAgree, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        showLocationDisclosure = false
                        pendingActionAfterPermission = null
                        answerMapPermission(false)
                    },
                ) {
                    Text(strings.locationDisclosureCancel)
                }
            },
        )
    }

    when (val evt = locationEvent) {
        is NearestLocationUiEvent.ShowNearestCandidates -> {
            val radiusText = GeoUtils.formatRadiusLabel(state.settings.nearestRadiusKm, state.settings.unitSystem)
            AlertDialog(
                onDismissRequest = { viewModel.consumeLocationEvent() },
                title = { Text(strings.nearestCandidatesTitle, fontWeight = FontWeight.Bold) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (evt.isOutsideJapan) {
                            Surface(color = BcOrangeBg, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                                Text(
                                    text = strings.outsideJapanNotice,
                                    color = Color(0xFF8A4B00),
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.padding(10.dp),
                                )
                            }
                        } else {
                            Text(strings.nearestCandidatesSubtitle(radiusText), fontSize = 13.sp, color = AlpineMuted)
                        }
                        evt.candidates.forEach { cand ->
                            val resort = cand.resort
                            val dStr = GeoUtils.formatDistance(cand.distanceKm, state.settings.unitSystem)
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = Color.White,
                                border = BorderStroke(1.dp, AlpineBorder),
                                modifier = Modifier.fillMaxWidth().clickable {
                                    viewModel.consumeLocationEvent()
                                    openResort(resort.id, "portal", null)
                                },
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(resort.displayName(localeCode), fontSize = 14.sp, fontWeight = FontWeight.Bold, color = AlpineInk, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(
                                            text = if (resort.packBundled) strings.packReadyBadge else strings.devPackNotBundledBadge,
                                            fontSize = 10.sp,
                                            color = if (resort.packBundled) OfflineGreen else AlpineMuted,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                    Surface(color = if (resort.packBundled) OfflineGreenBg else OnlineBlueBg, shape = RoundedCornerShape(999.dp)) {
                                        Text(
                                            text = dStr,
                                            color = if (resort.packBundled) OfflineGreen else AlpineBlue,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                },
                confirmButton = {
                    TextButton(onClick = { viewModel.consumeLocationEvent() }) { Text(strings.cancelBtn) }
                },
            )
        }

        NearestLocationUiEvent.PermissionDenied, NearestLocationUiEvent.PreciseLocationNeeded -> {
            val denied = evt == NearestLocationUiEvent.PermissionDenied
            AlertDialog(
                onDismissRequest = { viewModel.consumeLocationEvent() },
                title = {
                    Text(
                        if (denied) strings.locationPermissionDeniedTitle else strings.preciseLocationTitle,
                        fontWeight = FontWeight.Bold,
                    )
                },
                text = {
                    Text(
                        if (denied) strings.locationPermissionDeniedBody else strings.preciseLocationBody,
                        fontSize = 14.sp,
                    )
                },
                confirmButton = {
                    TextButton(onClick = {
                        viewModel.consumeLocationEvent()
                        runCatching {
                            context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                                data = Uri.fromParts("package", context.packageName, null)
                            })
                        }
                    }) { Text(strings.openAppSettingsBtn, fontWeight = FontWeight.Bold) }
                },
                dismissButton = { TextButton(onClick = { viewModel.consumeLocationEvent() }) { Text(strings.cancelBtn) } },
            )
        }

        NearestLocationUiEvent.GpsDisabled -> {
            AlertDialog(
                onDismissRequest = { viewModel.consumeLocationEvent() },
                title = { Text(strings.gpsDisabledTitle, fontWeight = FontWeight.Bold) },
                text = { Text(strings.gpsDisabledBody, fontSize = 14.sp) },
                confirmButton = {
                    TextButton(onClick = {
                        viewModel.consumeLocationEvent()
                        runCatching { context.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)) }
                    }) { Text(strings.openLocationSettingsBtn, fontWeight = FontWeight.Bold) }
                },
                dismissButton = { TextButton(onClick = { viewModel.consumeLocationEvent() }) { Text(strings.cancelBtn) } },
            )
        }

        NearestLocationUiEvent.Timeout -> {
            AlertDialog(
                onDismissRequest = { viewModel.consumeLocationEvent() },
                title = { Text(strings.locationTimeoutTitle, fontWeight = FontWeight.Bold) },
                text = { Text(strings.locationTimeoutBody, fontSize = 14.sp) },
                confirmButton = {
                    TextButton(onClick = {
                        viewModel.consumeLocationEvent()
                        requestLocationFlow(activeResort == null, activeResort?.resortId)
                    }) { Text(strings.retryBtn, fontWeight = FontWeight.Bold) }
                },
                dismissButton = { TextButton(onClick = { viewModel.consumeLocationEvent() }) { Text(strings.cancelBtn) } },
            )
        }

        is NearestLocationUiEvent.Error -> {
            AlertDialog(
                onDismissRequest = { viewModel.consumeLocationEvent() },
                title = { Text(strings.locationTimeoutTitle, fontWeight = FontWeight.Bold) },
                text = { Text(evt.message, fontSize = 14.sp) },
                confirmButton = { TextButton(onClick = { viewModel.consumeLocationEvent() }) { Text(strings.cancelBtn, fontWeight = FontWeight.Bold) } },
            )
        }

        is NearestLocationUiEvent.OutOfResortRange -> {
            val resortName = state.catalog?.resorts
                ?.firstOrNull { it.id == evt.resortId }
                ?.displayName(localeCode)
                ?: activeResort?.resortName
                ?: evt.resortId
            val distText = GeoUtils.formatDistance(evt.distanceKm, state.settings.unitSystem)
            val limitText = GeoUtils.formatRadiusLabel(evt.limitKm, state.settings.unitSystem)
            AlertDialog(
                onDismissRequest = { viewModel.consumeLocationEvent() },
                title = { Text(strings.outOfResortRangeTitle, fontWeight = FontWeight.Bold) },
                text = { Text(strings.outOfResortRangeBody(resortName, distText, limitText), fontSize = 14.sp) },
                confirmButton = {
                    TextButton(onClick = { viewModel.consumeLocationEvent() }) {
                        Text(strings.cancelBtn, fontWeight = FontWeight.Bold)
                    }
                },
            )
        }

        is NearestLocationUiEvent.AutoOpenResort, null -> Unit
    }

    // Starts with the question, so the position is often there when the page opens
    var sosLocating by remember { mutableStateOf(false) }
    val sosNeedsLocation = showSosConfirm || showSosSheet
    var locationAllowed by remember { mutableStateOf(viewModel.hasLocationPermission()) }
    LaunchedEffect(sosNeedsLocation) { locationAllowed = viewModel.hasLocationPermission() }
    // The system's question and its settings page both come back through here
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { locationAllowed = viewModel.hasLocationPermission() }
    val mayLocateForSos = sosNeedsLocation && locationAllowed
    LaunchedEffect(mayLocateForSos) {
        sosLocating = mayLocateForSos
        if (mayLocateForSos) viewModel.followLocationForSos { sosLocating = false }
    }

    if (showSosConfirm) {
        AlertDialog(
            onDismissRequest = { showSosConfirm = false },
            title = { Text(strings.sosConfirmTitle, fontWeight = FontWeight.ExtraBold, color = Color(0xFFDC2626)) },
            text = { Text(strings.sosConfirmBody, fontSize = 14.sp, lineHeight = 20.sp) },
            confirmButton = {
                TextButton(
                    onClick = {
                        showSosConfirm = false
                        showSosSheet = true
                    },
                ) {
                    Text(strings.sosConfirmOpenBtn, fontWeight = FontWeight.ExtraBold, color = Color(0xFFDC2626))
                }
            },
            dismissButton = {
                // The 3D map has no key of its own for the live-tracking page, so it opens from here
                TextButton(
                    onClick = {
                        showSosConfirm = false
                        watchError = null
                        showWatchSheet = true
                    },
                ) {
                    Text(if (activeWatchSession?.isActive == true) strings.watchActivePill else strings.watchBtnLabel)
                }
                TextButton(onClick = { showSosConfirm = false }) {
                    Text(strings.cancelBtn)
                }
            },
        )
    }

    if (showArPeakFinder) {
        val arResortId = activeResort?.resortId ?: matchedResortForDefaultMode?.id
        val arResortItem = state.catalog?.resorts?.firstOrNull { it.id == arResortId }
        val arResortName = activeResort?.resortName ?: arResortItem?.displayName(localeCode)
        val obsLat = liveLoc?.lat ?: arResortItem?.lat ?: 36.700
        val obsLon = liveLoc?.lon ?: arResortItem?.lon ?: 137.818
        val obsEle = liveLoc?.ele?.takeIf { it > 1.0 } ?: arResortItem?.midEle ?: 1200.0
        ArPeakFinderScreen(
            resortId = arResortId,
            resortName = arResortName,
            observerLat = obsLat,
            observerLon = obsLon,
            observerEleM = obsEle,
            localeCode = localeCode,
            packRepository = viewModel.packRepository,
            demSampler = arDemSampler,
            onClose = { showArPeakFinder = false },
            modifier = Modifier.fillMaxSize(),
        )
    }

    if (showSosSheet) {
        val sosLoc = listOfNotNull(activeRecording.lastLocation, state.userLocation).maxByOrNull { it.timestampMs }
        val sosResorts = state.catalog?.resorts.orEmpty()
        val sosResortId = ResortEmergencyDirectory.resortIdFor(
            location = sosLoc?.let { it.lat to it.lon },
            openResortId = activeResort?.resortId,
            resorts = sosResorts,
        )
        // The message names a resort only when the rider is in it, or when there is no position to go by
        val sosResortName = if (sosLoc != null) {
            DemElevationSampler.findContainingResort(sosLoc.lat, sosLoc.lon, sosResorts)?.displayName(localeCode)
        } else {
            activeResort?.resortName
        }
        SosSheet(
            resortId = sosResortId,
            resortName = sosResortName,
            location = sosLoc,
            locating = sosLocating,
            onAllowLocation = if (locationAllowed) null else ({ runWithLocationPermission { locationAllowed = true } }),
            localeCode = localeCode,
            strings = strings,
            activeWatchShareUrl = activeWatchSession?.family?.let { watchRepo.shareUrl() },
            onMarkWatchSos = activeWatchSession?.family?.let {
                {
                    watchRepo.setSos(true)
                    appScope.launch { watchRepo.sync() }
                }
            },
            teamSos = if (isLiveTeam && teamUiState.team != null) teamUiState.isSos else null,
            teamSosDelivery = teamUiState.sosDelivery,
            onSetTeamSos = { on ->
                // Without the permission the team still gets what Bluetooth can tell.
                teamViewModel.setSos(on)
                if (on) {
                    // Bluetooth first: it also works without a signal and without a position.
                    val locate = { runWithLocationAndNotifications { TeamLink.refresh() } }
                    if (BleSafetyRopeBridge.hasBlePermissions(context) || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
                        locate()
                    } else {
                        afterBluetooth = {
                            TeamLink.refresh()
                            locate()
                        }
                        bluetoothPermissionLauncher.launch(BleSafetyRopeBridge.requiredPermissions())
                    }
                }
            },
            onDismiss = { showSosSheet = false },
        )
    }

    if (showWatchSheet) {
        val targetResortName = activeResort?.resortName ?: ""
        val startWatch = { skierName: String, expectedReturnAtMs: Long, bufferMinutes: Int, note: String, share: Boolean ->
            watchRepo.startSession(skierName, targetResortName, expectedReturnAtMs, bufferMinutes, note, share, localeCode)
            watchError = null
            if (!TeamLocationService.watchChanged(context)) {
                watchRepo.dropLink()
                watchError = familyStrings.cannotStart
            }
            appScope.launch { snackbarHostState.showSnackbar(familyStrings.started) }
            Unit
        }
        val endWatch = { safe: Boolean ->
            watchRepo.end(safe)
            TeamLocationService.watchChanged(context)
            showWatchSheet = false
            appScope.launch {
                watchRepo.finishEndings()
                if (safe) snackbarHostState.showSnackbar(if (watchRepo.family.value.safeUntold) familyStrings.safeUntold else familyStrings.finished)
            }
        }
        WatchSessionSheet(
            activeSession = activeWatchSession,
            canShare = watchRepo.canShare,
            shareUrl = activeWatchSession?.family?.let { watchRepo.shareUrl() },
            family = familyState,
            familyStrings = familyStrings,
            defaultSkierName = teamUiState.user?.displayName ?: "Skier",
            resortName = targetResortName.ifBlank { null },
            errorText = watchError,
            strings = strings,
            onStartSession = { skierName, expectedReturnAtMs, bufferMinutes, note, share ->
                val start = { startWatch(skierName, expectedReturnAtMs, bufferMinutes, note, share) }
                if (share) runWithLocationAndNotifications(start) else runWithNotifications(start)
            },
            onStartSharing = {
                runWithLocationAndNotifications {
                    watchRepo.startSharing()
                    watchError = null
                    if (!TeamLocationService.watchChanged(context)) {
                        watchRepo.dropLink()
                        watchError = familyStrings.cannotStart
                    }
                }
            },
            onStopSharing = {
                watchRepo.dropLink()
                TeamLocationService.watchChanged(context)
                appScope.launch { watchRepo.finishEndings() }
            },
            onClearSos = {
                watchRepo.setSos(false)
                appScope.launch { watchRepo.sync() }
            },
            onExtendReturn = { addMinutes ->
                watchRepo.extendExpectedReturn(addMinutes)?.let { updated ->
                    val t = java.text.SimpleDateFormat("HH:mm", java.util.Locale.getDefault())
                        .format(java.util.Date(updated.expectedReturnAtMs))
                    appScope.launch { watchRepo.sync() }
                    appScope.launch { snackbarHostState.showSnackbar(strings.watchExtendedToast(t)) }
                }
            },
            onMarkSafeReturned = { endWatch(true) },
            onDeleteSession = { endWatch(false) },
            onDismiss = { showWatchSheet = false },
        )
    }

    if (showSettings) {
        SettingsSheet(
            settings = state.settings,
            strings = strings,
            packMode = state.catalog?.packBundleMode ?: BuildConfig.PACK_BUNDLE_MODE,
            bundledPacks = state.catalog?.bundledPacks ?: 0,
            totalResorts = state.catalog?.totalResorts ?: 0,
            onLocaleSelected = viewModel::setLocale,
            onUnitSelected = viewModel::setUnitSystem,
            onNearestRadiusSelected = viewModel::setNearestRadiusKm,
            onRecordingIntervalSelected = viewModel::setRecordingIntervalSec,
            onOffRouteThresholdSelected = viewModel::setOffRouteThresholdM,
            onKeepScreenOnChanged = viewModel::setKeepScreenOnNav,
            shareScores = scoreSharing.on.takeIf { tripsViewModel.available },
            onShareScoresChanged = tripsViewModel::shareScores,
            isCheckingUpdate = appUpdateState.isChecking,
            onCheckForUpdate = { viewModel.checkForAppUpdateManually() },
            onShowWhatsNew = {
                showSettings = false
                showWhatsNew = true
            },
            garmin = garminState,
            onConnectGarmin = recordsViewModel::connectGarmin,
            onSyncGarmin = recordsViewModel::syncGarmin,
            onDisconnectGarmin = recordsViewModel::disconnectGarmin,
            onDismiss = { showSettings = false },
        )
    }

    // Nothing may cover a map, SOS or the safety watch, so the news waits until the lists are in view
    val whatsNewMayShow = whatsNewPending && !invitedThisTime && activeResort == null && !showSettings && !showSosConfirm &&
        !showSosSheet && !showWatchSheet && !showArPeakFinder && missingPackOpen == null &&
        !showLocationDisclosure && appUpdateState.availableUpdate == null
    LaunchedEffect(whatsNewMayShow) {
        if (whatsNewMayShow) {
            delay(500)
            whatsNewPending = false
            showWhatsNew = true
            WhatsNew.markSeen(context)
        }
    }
    if (showWhatsNew) {
        WhatsNewSheet(localeCode = localeCode, onDismiss = { showWhatsNew = false })
    }

    if (AppUpdateManager.ENABLED && appUpdateState.availableUpdate == null && !whatsNewPending && !showWhatsNew) {
        AutoUpdatePermissionPrompt(localeCode = localeCode)
    }

    appUpdateState.availableUpdate?.let { remote ->
        AppUpdateDialog(
            remote = remote,
            releaseNotes = remote.notesFor(localeCode),
            currentVersionName = versionLabel(BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE),
            downloadStatus = appUpdateState.downloadStatus,
            strings = strings,
            canInstallPackages = { viewModel.appUpdateManager.canRequestPackageInstalls() },
            onOpenInstallPermissionSettings = {
                runCatching {
                    context.startActivity(viewModel.appUpdateManager.buildUnknownSourcesSettingsIntent())
                }.onFailure {
                    viewModel.reportInstallLaunchFailed()
                }
            },
            onStartDownload = viewModel::startAppUpdateDownload,
            onCancelDownload = viewModel::cancelAppUpdateDownload,
            onLaunchInstall = { apkFile ->
                runCatching {
                    context.startActivity(viewModel.appUpdateManager.buildInstallApkIntent(apkFile))
                }.onFailure {
                    viewModel.reportInstallLaunchFailed()
                }
            },
            onSkipVersion = viewModel::skipAvailableUpdate,
            onDismiss = viewModel::dismissAppUpdateDialog,
        )
    }

    missingPackOpen?.let { pending ->
        val resort = pending.resort
        val status = state.packDownloadStatuses[resort.id]
            ?: app.skiresort3d.data.repository.PackDownloadStatus.Idle
        app.skiresort3d.ui.resorts.PackDownloadDialog(
            resort = resort,
            localeCode = localeCode,
            downloadStatus = status,
            sizeBytes = state.packSizesBytes[resort.id],
            onStartDownload = {
                viewModel.downloadResortPack(resort.id) {
                    webViewPool.invalidateResort(resort.id)
                    missingPackOpen = null
                    openResort(resort.id, pending.from, pending.replaySession)
                }
            },
            onDismiss = { missingPackOpen = null },
        )
    }
}
