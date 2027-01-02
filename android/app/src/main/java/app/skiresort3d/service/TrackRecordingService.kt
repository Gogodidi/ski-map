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
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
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
import app.skiresort3d.data.db.SkiResortDatabase
import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.geo.DemElevationSampler
import app.skiresort3d.data.geo.GeoUtils
import app.skiresort3d.data.geo.UserLocation
import app.skiresort3d.data.model.AppSettings
import app.skiresort3d.data.repository.PackRepository
import app.skiresort3d.data.repository.SettingsRepository
import app.skiresort3d.data.repository.TrackRepository
import app.skiresort3d.data.tracking.LiveDayCounter
import app.skiresort3d.data.tracking.LiveDayTotals
import app.skiresort3d.data.tracking.RecordedEdges
import app.skiresort3d.data.tracking.MotionLog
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
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

class TrackRecordingService : Service(), SensorEventListener {
    @OptIn(ExperimentalCoroutinesApi::class)
    private val dbDispatcher = Dispatchers.IO.limitedParallelism(1)
    private val serviceScope = CoroutineScope(SupervisorJob() + dbDispatcher)
    private val dbMutex = Mutex()
    private lateinit var fusedClient: FusedLocationProviderClient
    private lateinit var trackRepository: TrackRepository
    private var sensorManager: SensorManager? = null
    @Volatile private var latestPressureHpa: Double? = null
    private val wakeLockGuard = Any()
    private var wakeLock: PowerManager.WakeLock? = null
    @Volatile private var lastWakeLockRenewMs: Long = 0L

    private var motion: MotionRecorder? = null
    private var timerJob: Job? = null
    @Volatile private var forgotten: ForgottenRecording? = null
    @Volatile private var activeTrackId: String? = null
    @Volatile private var isStarting: Boolean = false
    @Volatile private var isStopping: Boolean = false
    @Volatile private var activeActivityType: String = "ski"
    @Volatile private var samplingIntervalSec: Int = 1
    @Volatile private var isPaused: Boolean = false
    @Volatile private var nextPointIsBreak: Boolean = false
    private var lastSavedLocation: Location? = null

    /** The last point since Start or Resume, and when it was measured by [SystemClock.elapsedRealtime]. */
    @Volatile private var lastPoint: Pair<TrackPointEntity, Long>? = null
    @Volatile private var accumulatedDistM: Double = 0.0
    @Volatile private var activeElapsedSec: Long = 0L
    @Volatile private var baseElapsedSec: Long = 0L
    @Volatile private var segmentStartRealtimeMs: Long = 0L
    @Volatile private var pointCount: Int = 0
    @Volatile private var settings = AppSettings()

    /** Null for a hike. Used only under [dbMutex]. */
    private var counter: LiveDayCounter? = null

    private val locationCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            if (isPaused) return
            for (loc in result.locations) {
                handleNewLocation(loc)
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        fusedClient = LocationServices.getFusedLocationProviderClient(this)
        val db = SkiResortDatabase.getInstance(this)
        val packRepo = PackRepository(this)
        trackRepository = TrackRepository(db.trackDao(), DemElevationSampler(packRepo))
        sensorManager = getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        createNotificationChannel()
        serviceScope.launch {
            SettingsRepository(this@TrackRecordingService).settingsFlow.collect {
                settings = it
                withContext(Dispatchers.Main) { if (activeTrackId != null) updateNotification() }
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action
        if (action == null) {
            if (activeTrackId == null && !isStarting) stopSelf()
            return START_NOT_STICKY
        }
        when (action) {
            ACTION_START -> {
                val activityType = intent.getStringExtra(EXTRA_ACTIVITY_TYPE) ?: "ski"
                val resortId = intent.getStringExtra(EXTRA_RESORT_ID)
                val locationLabel = intent.getStringExtra(EXTRA_LOCATION_LABEL)
                val intervalSec = intent.getIntExtra(EXTRA_INTERVAL_SEC, 1).coerceIn(1, 5)
                val resumeTrackId = intent.getStringExtra(EXTRA_RESUME_TRACK_ID)
                startRecording(activityType, resortId, locationLabel, intervalSec, resumeTrackId)
            }
            ACTION_PAUSE -> {
                if (activeTrackId == null && !isStarting) stopSelf() else pauseRecording()
            }
            ACTION_RESUME -> {
                if (activeTrackId == null && !isStarting) stopSelf() else resumeRecording()
            }
            ACTION_STOP -> stopAndFinalize()
        }
        return START_NOT_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun hasLocationPermission(): Boolean {
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    private fun startRecording(
        activityType: String,
        resortId: String?,
        locationLabel: String?,
        intervalSec: Int,
        resumeTrackId: String?,
    ) {
        if (activeTrackId != null || isStarting) return
        if (!hasLocationPermission()) {
            RecordingController.reset()
            stopSelf()
            return
        }

        activeActivityType = activityType
        samplingIntervalSec = intervalSec
        isPaused = false
        isStopping = false
        isStarting = true

        val notif = buildNotification(ActiveRecordingState(activityType = activityType))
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
            isStarting = false
            RecordingController.reset()
            stopSelf()
            return
        }

        serviceScope.launch {
            val nowMs = System.currentTimeMillis()
            var totals = LiveDayTotals()
            val trackId = dbMutex.withLock {
                counter = null
                if (!resumeTrackId.isNullOrBlank()) {
                    val existing = trackRepository.getTrack(resumeTrackId)
                    if (existing != null) {
                        activeActivityType = existing.activityType
                        val pts = trackRepository.getPoints(existing.id)
                        pointCount = pts.size
                        val (resumedDistM, resumedSec) = computeResumedProgress(pts)
                        accumulatedDistM = maxOf(existing.totalDistanceM, resumedDistM)
                        activeElapsedSec = maxOf(existing.durationSec, resumedSec)
                        nextPointIsBreak = pts.isNotEmpty()
                        lastSavedLocation = null
                        counter = counterFor(existing.activityType, existing.resortId)
                        runCatching { counter?.addAll(pts) }.getOrNull()?.let { totals = it }
                        existing.id
                    } else {
                        createNewTrack(activityType, resortId, locationLabel, nowMs)
                    }
                } else {
                    pointCount = 0
                    accumulatedDistM = 0.0
                    activeElapsedSec = 0L
                    lastSavedLocation = null
                    nextPointIsBreak = false
                    createNewTrack(activityType, resortId, locationLabel, nowMs)
                }.also { if (counter == null) counter = counterFor(activeActivityType, resortId) }
            }
            activeTrackId = trackId
            forgotten = ForgottenRecording(SystemClock.elapsedRealtime())
            baseElapsedSec = activeElapsedSec
            lastPoint = null
            segmentStartRealtimeMs = SystemClock.elapsedRealtime()
            isStarting = false
            if (isStopping) {
                segmentStartRealtimeMs = 0L
                return@launch
            }

            RecordingController.update {
                ActiveRecordingState(
                    status = RecordingStatus.RECORDING,
                    trackId = trackId,
                    activityType = activeActivityType,
                    startedAtMs = nowMs,
                    elapsedSec = activeElapsedSec,
                    distanceM = accumulatedDistM,
                    runCount = totals.runs,
                    dropM = totals.dropM,
                    pointCount = pointCount,
                )
            }

            withContext(Dispatchers.Main) {
                if (!isStopping) {
                    acquireWakeLock()
                    updateNotification()
                    registerBarometer()
                    startMotion()
                    requestUpdates()
                    startElapsedTimer()
                }
            }
        }
    }

    private fun counterFor(activityType: String, resortId: String?): LiveDayCounter? =
        if (activityType == "ski") LiveDayCounter { trackRepository.resortMap(resortId, it) } else null

    private fun computeResumedProgress(pts: List<TrackPointEntity>): Pair<Double, Long> {
        if (pts.size < 2) return 0.0 to 0L
        var distM = 0.0
        var elapsedMs = 0L
        for (i in 1 until pts.size) {
            val prev = pts[i - 1]
            val curr = pts[i]
            val dtMs = curr.timestampMs - prev.timestampMs
            if (curr.isPauseResumeBreak || dtMs <= 0L || dtMs > 30_000L) continue
            distM += GeoUtils.haversineDistanceKm(prev.lat, prev.lon, curr.lat, curr.lon) * 1000.0
            elapsedMs += dtMs
        }
        return distM to (elapsedMs / 1000L)
    }

    private suspend fun createNewTrack(
        activityType: String,
        resortId: String?,
        locationLabel: String?,
        nowMs: Long,
    ): String {
        val id = UUID.randomUUID().toString()
        val timeLabel = SimpleDateFormat("MM/dd HH:mm", Locale.getDefault()).format(Date(nowMs))
        val prefix = if (activityType == "ski") "Ski" else "Hike"
        val title = if (!locationLabel.isNullOrBlank()) "$locationLabel · $timeLabel" else "$prefix · $timeLabel"
        trackRepository.insertTrack(
            TrackEntity(
                id = id,
                title = title,
                activityType = activityType,
                source = "recorded",
                resortId = resortId,
                locationLabel = locationLabel,
                startedAtMs = nowMs,
                isFinished = false,
            ),
        )
        return id
    }

    private fun pauseRecording() {
        if (isPaused || activeTrackId == null) return
        val elapsed = currentElapsedSec()
        markEnd()
        isPaused = true
        forgotten?.paused(true, SystemClock.elapsedRealtime())
        baseElapsedSec = elapsed
        activeElapsedSec = elapsed
        segmentStartRealtimeMs = 0L
        nextPointIsBreak = true
        lastSavedLocation = null
        runCatching { fusedClient.removeLocationUpdates(locationCallback) }
        sensorManager?.unregisterListener(this)
        stopMotion()
        latestPressureHpa = null
        releaseWakeLock()
        RecordingController.update {
            it.copy(
                status = RecordingStatus.PAUSED,
                elapsedSec = elapsed,
                currentSpeedKmh = 0.0,
            )
        }
        updateNotification()
        // Everything skied up to the pause, not only up to the last count.
        serviceScope.launch { dbMutex.withLock { runCatching { counter?.count() }.getOrNull() }?.let(::show) }
    }

    private fun show(totals: LiveDayTotals) {
        if (activeTrackId == null || isStopping) return
        RecordingController.update { it.copy(runCount = totals.runs, dropM = totals.dropM) }
        updateNotification()
    }

    private fun resumeRecording() {
        if (!isPaused || activeTrackId == null) return
        isPaused = false
        forgotten?.paused(false, SystemClock.elapsedRealtime())
        segmentStartRealtimeMs = SystemClock.elapsedRealtime()
        acquireWakeLock()
        if (hasLocationPermission()) {
            registerBarometer()
            startMotion()
            requestUpdates()
        }
        RecordingController.update { it.copy(status = RecordingStatus.RECORDING) }
        updateNotification()
    }

    private fun stopAndFinalize() {
        markEnd()
        isStopping = true
        isPaused = true
        segmentStartRealtimeMs = 0L
        baseElapsedSec = 0L
        timerJob?.cancel()
        releaseWakeLock()
        runCatching { fusedClient.removeLocationUpdates(locationCallback) }
        sensorManager?.unregisterListener(this)
        stopMotion()

        // Serialized with dbMutex so createNewTrack / insertPoint suspend calls complete before finalization.
        serviceScope.launch {
            dbMutex.withLock {
                val finishedId = activeTrackId
                activeTrackId = null
                if (finishedId != null) {
                    trackRepository.recomputeAndSaveStats(finishedId, markFinished = true)
                }
            }
            RecordingController.reset()
            withContext(Dispatchers.Main) {
                runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
                stopSelf()
            }
        }
    }

    /** Pause or Stop was pressed: the recording ran until now, not only until the last position. */
    private fun markEnd() {
        val (point, measuredAt) = lastPoint ?: return
        lastPoint = null
        RecordedEdges.end(point, SystemClock.elapsedRealtime() - measuredAt)?.let(::save)
    }

    private fun save(pt: TrackPointEntity) {
        serviceScope.launch {
            val totals = dbMutex.withLock {
                trackRepository.insertPoint(pt)
                // A broken map file must not end the recording.
                runCatching { counter?.add(pt) }.getOrNull()
            }
            totals?.let(::show)
        }
    }

    private fun handleNewLocation(loc: Location) {
        val trackId = activeTrackId ?: return
        forgotten?.moved(loc.latitude, loc.longitude, SystemClock.elapsedRealtime())
        val prev = lastSavedLocation
        val stepM = if (prev != null && !nextPointIsBreak) {
            GeoUtils.haversineDistanceKm(prev.latitude, prev.longitude, loc.latitude, loc.longitude) * 1000.0
        } else {
            0.0
        }
        if (prev != null && !nextPointIsBreak && stepM < 0.8 && loc.speed < 0.4f) {
            // Still record every few seconds to keep idle/lift timeline intact
        }
        accumulatedDistM += stepM
        val speedKmh = if (loc.hasSpeed()) (loc.speed * 3.6).coerceIn(0.0, 180.0) else 0.0
        val ele = if (loc.hasAltitude()) loc.altitude else null
        val isBreak = nextPointIsBreak
        nextPointIsBreak = false
        lastSavedLocation = loc
        pointCount++

        val pt = TrackPointEntity(
            trackId = trackId,
            timestampMs = if (loc.time > 0L) loc.time else System.currentTimeMillis(),
            lat = loc.latitude,
            lon = loc.longitude,
            rawEleM = ele,
            pressureHpa = latestPressureHpa,
            speedMps = if (loc.hasSpeed()) loc.speed.toDouble() else null,
            accuracyM = if (loc.hasAccuracy()) loc.accuracy else null,
            isPauseResumeBreak = isBreak,
        )

        val measuredAt = loc.elapsedRealtimeNanos / 1_000_000L
        val start = if (lastPoint == null) RecordedEdges.start(pt, measuredAt - segmentStartRealtimeMs) else null
        lastPoint = pt to measuredAt
        if (start != null) {
            save(start)
            save(pt.copy(isPauseResumeBreak = false))
        } else {
            save(pt)
        }

        val userLoc = UserLocation(
            lat = loc.latitude,
            lon = loc.longitude,
            ele = ele,
            heading = if (loc.hasBearing()) loc.bearing else null,
            accuracy = if (loc.hasAccuracy()) loc.accuracy else null,
            // By this phone's clock, like every age computed from it. The track keeps the satellites' time.
            timestampMs = System.currentTimeMillis() - (SystemClock.elapsedRealtimeNanos() - loc.elapsedRealtimeNanos) / 1_000_000L,
        )

        RecordingController.update {
            it.copy(
                distanceM = accumulatedDistM,
                currentSpeedKmh = speedKmh,
                currentElevationM = ele ?: it.currentElevationM,
                pointCount = pointCount,
                lastLocation = userLoc,
            )
        }
    }

    @SuppressLint("MissingPermission")
    private fun requestUpdates() {
        val intervalMs = samplingIntervalSec * 1000L
        val req = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, intervalMs)
            .setMinUpdateIntervalMillis(intervalMs)
            .setWaitForAccurateLocation(false)
            .build()
        runCatching {
            fusedClient.requestLocationUpdates(req, locationCallback, Looper.getMainLooper())
        }
    }

    private fun registerBarometer() {
        val baro = sensorManager?.getDefaultSensor(Sensor.TYPE_PRESSURE) ?: return
        sensorManager?.registerListener(this, baro, SensorManager.SENSOR_DELAY_NORMAL)
    }

    /** Turns are only for skiing, and not when the person chose fewer GPS points to save battery. */
    private fun startMotion() {
        val trackId = activeTrackId ?: return
        val sensors = sensorManager ?: return
        if (motion != null || activeActivityType != "ski" || samplingIntervalSec > 1) return
        motion = MotionRecorder(sensors, MotionLog.file(filesDir, trackId)).takeIf { it.start() }
    }

    private fun stopMotion() {
        motion?.stop()
        motion = null
    }

    private fun currentElapsedSec(): Long {
        val segStart = segmentStartRealtimeMs
        if (isPaused || segStart <= 0L) return baseElapsedSec
        val deltaSec = (SystemClock.elapsedRealtime() - segStart).coerceAtLeast(0L) / 1000L
        return baseElapsedSec + deltaSec
    }

    private fun acquireWakeLock() {
        synchronized(wakeLockGuard) {
            runCatching {
                val existing = wakeLock
                val lock = existing ?: run {
                    val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
                    pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, WAKE_LOCK_TAG).apply {
                        setReferenceCounted(false)
                        wakeLock = this
                    }
                }
                lock.acquire(WAKE_LOCK_TIMEOUT_MS)
                lastWakeLockRenewMs = SystemClock.elapsedRealtime()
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
            lastWakeLockRenewMs = 0L
        }
    }

    private fun startElapsedTimer() {
        timerJob?.cancel()
        timerJob = serviceScope.launch(Dispatchers.Default) {
            var lastNotifSec = -1L
            while (true) {
                delay(1000L)
                if (!isStopping && forgotten?.isOver(SystemClock.elapsedRealtime()) == true) {
                    val s = TeamLink.strings
                    TeamLink.notify(this@TrackRecordingService, "forgotten", s.forgottenTitle, s.forgottenBody)
                    withContext(Dispatchers.Main) { stopAndFinalize() }
                    return@launch
                }
                if (!isPaused && !isStopping && activeTrackId != null) {
                    val elapsed = currentElapsedSec()
                    activeElapsedSec = elapsed
                    RecordingController.update { it.copy(elapsedSec = elapsed) }
                    if (elapsed != lastNotifSec && elapsed % NOTIF_INTERVAL_SEC == 0L) {
                        lastNotifSec = elapsed
                        updateNotification()
                    }
                    val renewedAt = lastWakeLockRenewMs
                    if (renewedAt > 0L &&
                        SystemClock.elapsedRealtime() - renewedAt >= WAKE_LOCK_RENEW_INTERVAL_MS
                    ) {
                        acquireWakeLock()
                    }
                }
            }
        }
    }

    override fun onSensorChanged(event: SensorEvent?) {
        if (event?.sensor?.type == Sensor.TYPE_PRESSURE) {
            latestPressureHpa = event.values.firstOrNull()?.toDouble()
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java) ?: return
            val turnedOff = nm.getNotificationChannel(OLD_CHANNEL_ID)?.importance == NotificationManager.IMPORTANCE_NONE
            // Android can hide silent notifications (low importance) from the lock screen. This one belongs there,
            // so it has normal importance and is kept quiet by having no sound or vibration.
            val channel = NotificationChannel(
                CHANNEL_ID,
                "GPS Track Recording",
                if (turnedOff) NotificationManager.IMPORTANCE_NONE else NotificationManager.IMPORTANCE_DEFAULT,
            ).apply {
                description = "Active ski / hike GPS recording notification"
                setSound(null, null)
                enableVibration(false)
                enableLights(false)
            }
            nm.createNotificationChannel(channel)
            // The importance of a channel can't be raised once it exists, hence the new one.
            runCatching { nm.deleteNotificationChannel(OLD_CHANNEL_ID) }
        }
    }

    private fun updateNotification() {
        val nm = getSystemService(NotificationManager::class.java) ?: return
        nm.notify(NOTIF_ID, buildNotification(RecordingController.state.value))
    }

    private fun buildNotification(state: ActiveRecordingState): Notification {
        val paused = state.status == RecordingStatus.PAUSED
        val notice = RecordingNotice.of(state, paused, settings)
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val toggleAction = if (paused) ACTION_RESUME else ACTION_PAUSE
        val togglePending = PendingIntent.getService(
            this,
            1,
            Intent(this, TrackRecordingService::class.java).setAction(toggleAction),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val stopPending = PendingIntent.getService(
            this,
            2,
            Intent(this, TrackRecordingService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(notice.title)
            .setContentText(notice.text)
            // The phone itself keeps the time, so nothing has to wake up for every second.
            .setWhen(System.currentTimeMillis() - state.elapsedSec * 1000L)
            .setUsesChronometer(!paused)
            .setShowWhen(!paused)
            // Nothing in it says where someone is, so the lock screen may show all of it.
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            // A group of its own, so Android does not stack it with the app's other notifications and hide the buttons.
            .setGroup(CHANNEL_ID)
            .setContentIntent(openIntent)
            .addAction(0, notice.toggle, togglePending)
            .addAction(0, notice.stop, stopPending)
            .build()
    }

    override fun onDestroy() {
        isStopping = true
        segmentStartRealtimeMs = 0L
        baseElapsedSec = 0L
        timerJob?.cancel()
        releaseWakeLock()
        runCatching { fusedClient.removeLocationUpdates(locationCallback) }
        sensorManager?.unregisterListener(this)
        stopMotion()
        RecordingController.reset()
        serviceScope.cancel()
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL_ID = "ski3d_track_recording_visible"
        private const val OLD_CHANNEL_ID = "ski3d_track_recording"
        private const val NOTIF_ID = 3001
        private const val NOTIF_INTERVAL_SEC = 15L
        private const val WAKE_LOCK_TAG = "app.skiresort3d:TrackRecordingWakeLock"
        private const val WAKE_LOCK_TIMEOUT_MS = 12L * 60L * 60L * 1000L
        private const val WAKE_LOCK_RENEW_INTERVAL_MS = 6L * 60L * 60L * 1000L

        const val ACTION_START = "app.skiresort3d.action.START_RECORDING"
        const val ACTION_PAUSE = "app.skiresort3d.action.PAUSE_RECORDING"
        const val ACTION_RESUME = "app.skiresort3d.action.RESUME_RECORDING"
        const val ACTION_STOP = "app.skiresort3d.action.STOP_RECORDING"

        const val EXTRA_ACTIVITY_TYPE = "activity_type"
        const val EXTRA_RESORT_ID = "resort_id"
        const val EXTRA_LOCATION_LABEL = "location_label"
        const val EXTRA_INTERVAL_SEC = "interval_sec"
        const val EXTRA_RESUME_TRACK_ID = "resume_track_id"

        fun sendAction(
            context: Context,
            action: String,
            activityType: String = "ski",
            resortId: String? = null,
            locationLabel: String? = null,
            intervalSec: Int = 1,
            resumeTrackId: String? = null,
        ) {
            if (action != ACTION_START && action != ACTION_STOP && RecordingController.state.value.status == RecordingStatus.IDLE) {
                return
            }
            if (action == ACTION_START) {
                val hasFine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
                    PackageManager.PERMISSION_GRANTED
                val hasCoarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) ==
                    PackageManager.PERMISSION_GRANTED
                if (!hasFine && !hasCoarse) {
                    RecordingController.reset()
                    return
                }
            }
            val intent = Intent(context, TrackRecordingService::class.java).apply {
                this.action = action
                putExtra(EXTRA_ACTIVITY_TYPE, activityType)
                putExtra(EXTRA_RESORT_ID, resortId)
                putExtra(EXTRA_LOCATION_LABEL, locationLabel)
                putExtra(EXTRA_INTERVAL_SEC, intervalSec)
                putExtra(EXTRA_RESUME_TRACK_ID, resumeTrackId)
            }
            runCatching {
                if (action == ACTION_START) {
                    context.startForegroundService(intent)
                } else {
                    context.startService(intent)
                }
            }.onFailure {
                if (action == ACTION_STOP) {
                    runCatching { context.stopService(Intent(context, TrackRecordingService::class.java)) }
                    RecordingController.reset()
                }
            }
        }
    }
}
