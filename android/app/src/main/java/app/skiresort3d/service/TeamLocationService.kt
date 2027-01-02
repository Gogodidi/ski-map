package app.skiresort3d.service

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.os.Build
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import app.skiresort3d.MainActivity
import app.skiresort3d.R
import app.skiresort3d.data.safety.WatchLastLocation
import app.skiresort3d.data.safety.WatchSessionRepository
import app.skiresort3d.data.team.LiveMemberLocation
import app.skiresort3d.data.team.TeamBackendFactory
import app.skiresort3d.ui.safety.familyStringsFor
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

data class TeamSharingState(
    val isSharing: Boolean = false,
    val intervalSec: Int = 5,
    val autoStopMinutes: Int = 0, // 0 = manual
    val startedAtMs: Long = 0L,
)

/** Notification text in the app's language. Without it the service uses its English default. */
data class SharingNotice(val title: String, val text: String, val stop: String, val channel: String)

/**
 * In-process bridge letting [TeamLocationService] publish live GPS coordinates
 * to whichever [app.skiresort3d.data.team.TeamBackend] is currently active.
 */
object TeamLocationBridge {
    private val _state = MutableStateFlow(TeamSharingState())
    val state: StateFlow<TeamSharingState> = _state.asStateFlow()

    @Volatile
    var onPublish: (suspend (LiveMemberLocation) -> Unit)? = null

    @Volatile
    var onClear: (suspend () -> Unit)? = null

    @Volatile
    var identityProvider: (() -> Triple<String, String, String>?)? = null

    fun setState(next: TeamSharingState) {
        _state.value = next
    }
}

/**
 * Measures where the phone is while the person calls their team for help, or lets family follow their day.
 * What a recording shares comes from [TrackRecordingService] instead, see [TeamLink].
 */
class TeamLocationService : Service() {
    @OptIn(ExperimentalCoroutinesApi::class)
    private val publishDispatcher = Dispatchers.IO.limitedParallelism(1)
    private val serviceScope = CoroutineScope(SupervisorJob() + publishDispatcher)
    private val publishMutex = Mutex()
    private lateinit var fusedClient: FusedLocationProviderClient
    private val wakeLockGuard = Any()
    private var wakeLock: PowerManager.WakeLock? = null
    private var autoStopJob: Job? = null
    private var watchJob: Job? = null
    private var forTeam = false
    private var intervalSec: Int = 5
    private var autoStopMinutes: Int = 0
    private var teamName: String = "Team"
    private var notice: SharingNotice? = null
    @Volatile private var isStopping: Boolean = false
    @Volatile private var clearedOnStop: Boolean = false
    @Volatile private var sessionGeneration: Long = 0L

    private val locationCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            if (isStopping) return
            val loc = result.lastLocation ?: return
            publish(loc)
        }
    }

    /** To the team and to family, each only if that is on. */
    private fun publish(loc: Location) {
        val at = measuredAt(loc)
        val ele = if (loc.hasAltitude()) loc.altitude else null
        if (watch.isSharing) {
            watch.updateLocation(
                WatchLastLocation(loc.latitude, loc.longitude, ele, if (loc.hasAccuracy()) loc.accuracy else null, at),
            )
            serviceScope.launch { watch.sync() }
        }
        val id = TeamLocationBridge.identityProvider?.invoke() ?: return
        val memberLoc = LiveMemberLocation(
            uid = id.first,
            displayName = id.second,
            colorHex = id.third,
            lat = loc.latitude,
            lon = loc.longitude,
            ele = ele,
            headingDeg = if (loc.hasBearing()) loc.bearing else null,
            speedMps = if (loc.hasSpeed()) loc.speed else null,
            // The last known fix can be hours old.
            updatedAtMs = at,
        )
        serviceScope.launch {
            publishMutex.withLock {
                if (isStopping) return@withLock
                TeamLocationBridge.onPublish?.invoke(memberLoc)
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        fusedClient = LocationServices.getFusedLocationProviderClient(this)
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                forTeam = true
                intervalSec = intent.getIntExtra(EXTRA_INTERVAL_SEC, 5).coerceIn(3, 30)
                autoStopMinutes = intent.getIntExtra(EXTRA_AUTO_STOP_MIN, 0).coerceAtLeast(0)
                teamName = intent.getStringExtra(EXTRA_TEAM_NAME) ?: "Team"
                notice = intent.getStringArrayExtra(EXTRA_NOTICE)?.takeIf { it.size == 4 }
                    ?.let { SharingNotice(it[0], it[1], it[2], it[3]) }
                // Renames the channel too: its name shows in the phone's notification settings.
                createNotificationChannel()
                startSharing()
            }
            // Also the button in the notification. It stops what the notification names: the team first.
            ACTION_STOP -> if (forTeam && watch.isSharing) {
                serviceScope.launch { runCatching { TeamLocationBridge.onClear?.invoke() } }
                continueForWatch()
            } else {
                if (watch.isSharing) {
                    watch.dropLink()
                    CoroutineScope(Dispatchers.IO).launch { watch.finishEndings() }
                }
                stopSharingAndSelf()
            }
            ACTION_TEAM_STOPPED -> if (!isStopping) {
                if (watch.isSharing) continueForWatch() else stopSharingAndSelf()
            }
            ACTION_WATCH -> when {
                forTeam && !isStopping && TeamLocationBridge.state.value.isSharing -> keepWatchInStep()
                watch.isSharing -> continueForWatch()
                else -> stopSharingAndSelf()
            }
            // The system closed the app and now starts the service again.
            null -> when {
                TeamBackendFactory.create(applicationContext).sos.value -> continueForSos()
                watch.isSharing -> continueForWatch()
                else -> stopSelf()
            }
        }
        return if (watch.isSharing || forTeam) START_STICKY else START_NOT_STICKY
    }

    private fun measuredAt(loc: Location): Long =
        System.currentTimeMillis() - (SystemClock.elapsedRealtimeNanos() - loc.elapsedRealtimeNanos) / 1_000_000L

    private val watch by lazy { WatchSessionRepository.getInstance(applicationContext) }

    /** Not through TeamLink: a new foreground start from the background would be refused, this restart is allowed. */
    private fun continueForSos() {
        forTeam = true
        intervalSec = TeamLink.SOS_INTERVAL_SEC
        autoStopMinutes = TeamLink.SOS_MINUTES
        notice = TeamLink.sosNotice()
        createNotificationChannel()
        startSharing()
    }

    /** Only family follows, not the team, so a slower pace will do. */
    private fun continueForWatch() {
        forTeam = false
        intervalSec = 30
        autoStopMinutes = 0
        notice = familyStringsFor(watch.activeSession.value?.localeCode.orEmpty()).notice
        createNotificationChannel()
        startSharing()
    }

    /**
     * Keeps sending also when no new position comes in, so that family can tell a lost GPS from a lost
     * phone, and ends the service once the link no longer works.
     */
    private fun keepWatchInStep() {
        watchJob?.cancel()
        if (!watch.isSharing) return
        watchJob = serviceScope.launch {
            while (watch.isSharing) {
                watch.sync()
                delay(WatchSessionRepository.RETRY_MS)
            }
            withContext(Dispatchers.Main) { if (!forTeam && !isStopping) stopSharingAndSelf() }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    @SuppressLint("MissingPermission")
    private fun startSharing() {
        if (!hasPermission(this)) {
            TeamLocationBridge.setState(TeamSharingState(isSharing = false))
            familyStalled(this)
            clearedOnStop = true
            stopSelf()
            return
        }
        sessionGeneration++
        isStopping = false
        clearedOnStop = false
        val notif = buildNotification()
        val startedForeground = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ServiceCompat.startForeground(
                    this,
                    NOTIF_ID,
                    notif,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION,
                )
            } else {
                startForeground(NOTIF_ID, notif)
            }
        }.isSuccess
        if (!startedForeground) {
            TeamLocationBridge.setState(TeamSharingState(isSharing = false))
            familyStalled(this)
            if (forTeam) TeamLink.sosStalled(this)
            // A call for help stays, and starts again with the app.
            clearedOnStop = true
            stopSelf()
            return
        }
        acquireWakeLock()
        if (watch.isSharing) {
            watch.setStalled(false)
            (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIF_STALLED_ID)
        }
        TeamLocationBridge.setState(
            TeamSharingState(
                isSharing = true,
                intervalSec = intervalSec,
                autoStopMinutes = autoStopMinutes,
                startedAtMs = System.currentTimeMillis(),
            ),
        )
        val req = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, intervalSec * 1000L)
            .setMinUpdateIntervalMillis((intervalSec * 500L).coerceAtLeast(1500L))
            .build()
        runCatching {
            fusedClient.requestLocationUpdates(req, locationCallback, Looper.getMainLooper())
            // Seed immediately from lastLocation for snappy emulator/device feedback
            fusedClient.lastLocation.addOnSuccessListener { loc ->
                if (!isStopping && loc != null) publish(loc)
            }
        }
        keepWatchInStep()
        autoStopJob?.cancel()
        if (autoStopMinutes > 0) {
            autoStopJob = serviceScope.launch(Dispatchers.Default) {
                delay(autoStopMinutes * 60_000L)
                withContext(Dispatchers.Main) {
                    if (watch.isSharing) {
                        serviceScope.launch { runCatching { TeamLocationBridge.onClear?.invoke() } }
                        continueForWatch()
                    } else {
                        stopSharingAndSelf()
                    }
                }
            }
        }
    }

    private fun stopSharingAndSelf() {
        val stopGen = sessionGeneration
        isStopping = true
        autoStopJob?.cancel()
        watchJob?.cancel()
        runCatching { fusedClient.removeLocationUpdates(locationCallback) }
        TeamLocationBridge.setState(TeamSharingState(isSharing = false))
        serviceScope.launch {
            publishMutex.withLock {
                if (isStopping && sessionGeneration == stopGen) {
                    clearedOnStop = true
                    runCatching { TeamLocationBridge.onClear?.invoke() }
                }
            }
            withContext(Dispatchers.Main) {
                if (isStopping && sessionGeneration == stopGen) {
                    // Only now: with the screen locked, deleting my position needs the phone awake.
                    releaseWakeLock()
                    runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
                    stopSelf()
                }
            }
        }
    }

    private fun acquireWakeLock() {
        synchronized(wakeLockGuard) {
            runCatching {
                val lock = wakeLock ?: run {
                    val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
                    pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, WAKE_LOCK_TAG).apply {
                        setReferenceCounted(false)
                        wakeLock = this
                    }
                }
                lock.acquire(WAKE_LOCK_TIMEOUT_MS)
            }
        }
    }

    private fun releaseWakeLock() {
        synchronized(wakeLockGuard) {
            runCatching {
                if (wakeLock?.isHeld == true) {
                    wakeLock?.release()
                }
            }
            wakeLock = null
        }
    }

    override fun onDestroy() {
        isStopping = true
        autoStopJob?.cancel()
        releaseWakeLock()
        runCatching { fusedClient.removeLocationUpdates(locationCallback) }
        TeamLocationBridge.setState(TeamSharingState(isSharing = false))
        if (!clearedOnStop) {
            clearedOnStop = true
            val clearAction = TeamLocationBridge.onClear
            if (clearAction != null) {
                CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
                    runCatching { clearAction.invoke() }
                }
            }
        }
        serviceScope.cancel()
        super.onDestroy()
    }

    private fun createNotificationChannel() {
        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val ch = NotificationChannel(
            CHANNEL_ID,
            notice?.channel ?: "Team Location Sharing",
            NotificationManager.IMPORTANCE_LOW,
        )
        mgr.createNotificationChannel(ch)
    }

    private fun buildNotification(): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, TeamLocationService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val suffix = when {
            autoStopMinutes <= 0 -> ""
            autoStopMinutes < 60 -> " · Auto-off ${autoStopMinutes}m"
            autoStopMinutes % 60 == 0 -> " · Auto-off ${autoStopMinutes / 60}h"
            else -> " · Auto-off ${autoStopMinutes / 60}h${autoStopMinutes % 60}m"
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(notice?.title ?: "Sharing location with $teamName")
            .setContentText(notice?.text ?: "Every ${intervalSec}s$suffix")
            .setOngoing(true)
            .setContentIntent(openIntent)
            .addAction(0, notice?.stop ?: "Stop", stopIntent)
            .build()
    }

    companion object {
        private const val CHANNEL_ID = "team_location_sharing"
        private const val NOTIF_ID = 5001
        private const val STALLED_CHANNEL_ID = "family_updates_stopped"
        private const val NOTIF_STALLED_ID = 5002
        private const val WAKE_LOCK_TAG = "app.skiresort3d:TeamLocationWakeLock"
        private const val WAKE_LOCK_TIMEOUT_MS = 12L * 60L * 60L * 1000L
        private const val ACTION_START = "app.skiresort3d.TEAM_LOC_START"
        private const val ACTION_STOP = "app.skiresort3d.TEAM_LOC_STOP"
        private const val ACTION_TEAM_STOPPED = "app.skiresort3d.TEAM_LOC_TEAM_STOPPED"
        private const val ACTION_WATCH = "app.skiresort3d.TEAM_LOC_WATCH"
        private const val EXTRA_NOTICE = "notice"
        private const val EXTRA_INTERVAL_SEC = "interval_sec"
        private const val EXTRA_AUTO_STOP_MIN = "auto_stop_min"
        private const val EXTRA_TEAM_NAME = "team_name"

        /**
         * Tells the skier that family gets no new positions. Family still sees the last one and its age,
         * but only opening the app gets the updates going again.
         */
        fun familyStalled(context: Context) {
            val watch = WatchSessionRepository.getInstance(context)
            if (!watch.isSharing || TeamLocationBridge.state.value.isSharing) return
            watch.setStalled(true)
            val strings = familyStringsFor(watch.activeSession.value?.localeCode.orEmpty())
            val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            mgr.createNotificationChannel(
                NotificationChannel(STALLED_CHANNEL_ID, strings.title, NotificationManager.IMPORTANCE_HIGH),
            )
            val open = PendingIntent.getActivity(
                context,
                0,
                Intent(context, MainActivity::class.java),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            val notification = NotificationCompat.Builder(context, STALLED_CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(strings.title)
                .setContentText(strings.stalled)
                .setStyle(NotificationCompat.BigTextStyle().bigText(strings.stalled))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(open)
                .build()
            runCatching { mgr.notify(NOTIF_STALLED_ID, notification) }
        }

        fun hasPermission(context: Context) =
            listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION).any {
                ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED
            }

        /** Call when a watch starts or stops being shared with family. @return false when sharing could not start. */
        fun watchChanged(context: Context): Boolean {
            val sharing = WatchSessionRepository.getInstance(context).isSharing
            val intent = Intent(context, TeamLocationService::class.java).apply { action = ACTION_WATCH }
            if (sharing) return hasPermission(context) && runCatching { context.startForegroundService(intent) }.isSuccess
            (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIF_STALLED_ID)
            if (TeamLocationBridge.state.value.isSharing) runCatching { context.startService(intent) }
            return true
        }

        /** @return false when sharing could not start. */
        fun start(
            context: Context,
            teamName: String,
            intervalSec: Int,
            autoStopMinutes: Int,
            notice: SharingNotice? = null,
        ): Boolean {
            if (!hasPermission(context)) {
                TeamLocationBridge.setState(TeamSharingState(isSharing = false))
                return false
            }
            val intent = Intent(context, TeamLocationService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_TEAM_NAME, teamName)
                putExtra(EXTRA_INTERVAL_SEC, intervalSec)
                putExtra(EXTRA_AUTO_STOP_MIN, autoStopMinutes)
                notice?.let { putExtra(EXTRA_NOTICE, arrayOf(it.title, it.text, it.stop, it.channel)) }
            }
            return runCatching { context.startForegroundService(intent) }.isSuccess
        }

        /** Ends the service, unless a safety watch still needs it. */
        fun teamSharingStopped(context: Context) {
            if (!TeamLocationBridge.state.value.isSharing) return
            val intent = Intent(context, TeamLocationService::class.java).apply { action = ACTION_TEAM_STOPPED }
            runCatching { context.startService(intent) }
        }

        fun stop(context: Context) {
            if (!TeamLocationBridge.state.value.isSharing) return
            val intent = Intent(context, TeamLocationService::class.java).apply { action = ACTION_STOP }
            runCatching {
                context.startService(intent)
            }.onFailure {
                runCatching { context.stopService(Intent(context, TeamLocationService::class.java)) }
            }
        }
    }
}
