package app.skiresort3d

import android.content.Intent
import android.net.Uri
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.skiresort3d.data.db.takePersistableReadPermission
import app.skiresort3d.service.MeetupNotifier
import app.skiresort3d.service.TeamLink
import app.skiresort3d.ui.MainViewModel
import app.skiresort3d.ui.SkiResortApp
import app.skiresort3d.ui.common.FullScreenRoot
import app.skiresort3d.ui.navigation.NavigationViewModel
import app.skiresort3d.ui.records.RecordsViewModel
import app.skiresort3d.ui.team.ProfileSetupScreen
import app.skiresort3d.ui.team.TeamViewModel
import app.skiresort3d.ui.theme.SkiResortTheme
import app.skiresort3d.ui.webview.WebViewPool
import app.skiresort3d.update.AppUpdateState

class MainActivity : ComponentActivity() {
    private val viewModel: MainViewModel by viewModels()
    private val recordsViewModel: RecordsViewModel by viewModels()
    private val navigationViewModel: NavigationViewModel by viewModels()
    private val teamViewModel: TeamViewModel by viewModels()
    private val tripsViewModel: app.skiresort3d.ui.trips.TripsViewModel by viewModels()
    private lateinit var webViewPool: WebViewPool
    private var pendingImportUri by mutableStateOf<Uri?>(null)
    private var pendingTeamInviteCode by mutableStateOf<String?>(null)
    private var pendingMeetupId by mutableStateOf<String?>(null)
    private var pendingTeam by mutableStateOf(false)
    private var activeFileChooserResult: ((List<Uri>) -> Unit)? = null

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments(),
    ) { uris ->
        uris.forEach { uri -> takePersistableReadPermission(this, uri) }
        val cb = activeFileChooserResult
        activeFileChooserResult = null
        cb?.invoke(uris)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webViewPool = WebViewPool(this).apply {
            setFileChooserHandler { mimeTypes, onPicked ->
                activeFileChooserResult?.invoke(emptyList())
                activeFileChooserResult = onPicked
                runCatching {
                    fileChooserLauncher.launch(mimeTypes)
                }.onFailure {
                    activeFileChooserResult?.invoke(emptyList())
                    activeFileChooserResult = null
                }
            }
        }
        if (savedInstanceState == null) {
            handleViewIntent(intent)
        }
        // Every screen is light, also when the phone is in dark mode, so the system icons must stay dark
        val bars = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
        setContent {
            SkiResortTheme {
                // Links and files that opened the app wait here until it is done
                if (teamViewModel.profileSetupOpen) {
                    val state by viewModel.uiState.collectAsStateWithLifecycle()
                    ProfileSetupScreen(
                        profile = teamViewModel.currentProfile,
                        localeCode = state.settings.resolvedLocaleCode(),
                        onDone = teamViewModel::finishProfileSetup,
                    )
                } else FullScreenRoot {
                    SkiResortApp(
                        viewModel = viewModel,
                        recordsViewModel = recordsViewModel,
                        navigationViewModel = navigationViewModel,
                        teamViewModel = teamViewModel,
                        tripsViewModel = tripsViewModel,
                        webViewPool = webViewPool,
                        pendingImportUri = pendingImportUri,
                        onImportUriHandled = { pendingImportUri = null },
                        pendingTeamInviteCode = pendingTeamInviteCode,
                        onTeamInviteHandled = { pendingTeamInviteCode = null },
                        pendingMeetupId = pendingMeetupId,
                        onMeetupHandled = { pendingMeetupId = null },
                        pendingTeam = pendingTeam,
                        onTeamOpened = { pendingTeam = false },
                    )
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        AppUpdateState.appVisible = true
    }

    override fun onStop() {
        AppUpdateState.appVisible = false
        AppUpdateState(this).markUsed(System.currentTimeMillis())
        super.onStop()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleViewIntent(intent)
    }

    private fun handleViewIntent(intent: Intent?) {
        if (intent?.action == TeamLink.OPEN_TEAM) pendingTeam = true
        if (intent?.action == MeetupNotifier.OPEN) pendingMeetupId = intent.data?.schemeSpecificPart
        if (intent?.action == Intent.ACTION_VIEW) {
            intent.data?.let { uri ->
                if (uri.scheme.equals("skiresort3d", ignoreCase = true) &&
                    uri.host.equals("join", ignoreCase = true)
                ) {
                    val code = uri.lastPathSegment?.trim().orEmpty()
                    if (code.isNotEmpty()) pendingTeamInviteCode = code
                } else {
                    pendingImportUri = uri
                }
            }
        }
    }

    override fun onDestroy() {
        activeFileChooserResult?.invoke(emptyList())
        activeFileChooserResult = null
        if (::webViewPool.isInitialized) {
            webViewPool.setFileChooserHandler(null)
            webViewPool.destroyAll()
        }
        super.onDestroy()
    }
}
