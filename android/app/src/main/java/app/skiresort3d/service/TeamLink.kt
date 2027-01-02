package app.skiresort3d.service

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import app.skiresort3d.MainActivity
import app.skiresort3d.R
import app.skiresort3d.data.model.AppLocale
import app.skiresort3d.data.repository.SettingsRepository
import app.skiresort3d.data.team.AzureTeamBackend
import app.skiresort3d.data.team.LiveMemberLocation
import app.skiresort3d.data.team.TeamBackend
import app.skiresort3d.data.team.TeamPositionRemovalWorker
import app.skiresort3d.data.team.TeamRules
import app.skiresort3d.ui.team.RopeStrings
import app.skiresort3d.ui.team.ropeStringsFor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/**
 * Connects the services of this app to the team, for as long as the process lives: what the recording
 * measures goes to the team, and Bluetooth runs exactly while positions are shared. Nothing here needs a
 * screen, because all of it goes on with the phone locked.
 */
object TeamLink {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var refresh: (() -> Unit)? = null

    @Volatile private var localeCode = AppLocale.SYSTEM.resolveLocaleCode()
    val strings: RopeStrings get() = ropeStringsFor(localeCode)

    private val _alertsWhenLost = MutableStateFlow(false)

    /** Friends often ski apart on purpose, so an alert about each lost contact is only for those who ask for it. */
    val alertsWhenLost: StateFlow<Boolean> = _alertsWhenLost.asStateFlow()

    fun connect(context: Context, backend: AzureTeamBackend) {
        _alertsWhenLost.value = prefs(context).getBoolean(KEY_ALERTS, false)
        TeamLocationBridge.onPublish = publisherFor(backend)
        TeamLocationBridge.onClear = clearerFor(backend)
        TeamLocationBridge.identityProvider = identityFor(backend)
        BleSafetyRopeBridge.positionProvider = backend::myLastFix
        BleSafetyRopeBridge.nameOf = { slot -> backend.currentTeam.value?.members?.firstOrNull { it.slot == slot }?.displayName }
        backend.onTeammateSos = { member ->
            scope.launch {
                val s = strings
                notify(context, "sos-${member.uid}", s.sosTitle(member.displayName.ifBlank { s.teammate }), s.sosBody, opensTeam = true)
            }
        }
        backend.onTeammateSosEnded = { member ->
            scope.launch {
                val s = strings
                notify(context, "sos-${member.uid}", s.sosEndedTitle(member.displayName.ifBlank { s.teammate }), s.sosEndedBody, opensTeam = true)
            }
        }

        scope.launch {
            SettingsRepository(context).settingsFlow.collect { localeCode = it.resolvedLocaleCode() }
        }
        scope.launch {
            RecordingController.state.map { it.status }.distinctUntilChanged().collect(backend::setRecording)
        }
        scope.launch {
            RecordingController.state.map { it.lastLocation }.distinctUntilChanged().collect { fix ->
                val me = backend.currentUser.value
                if (fix == null || me == null) return@collect
                backend.publishLiveLocation(
                    LiveMemberLocation(
                        uid = me.uid,
                        displayName = me.displayName,
                        colorHex = "",
                        lat = fix.lat,
                        lon = fix.lon,
                        ele = fix.ele,
                        headingDeg = fix.heading,
                        updatedAtMs = fix.timestampMs,
                    ),
                )
            }
        }
        // WorkManager keeps the phone awake for it, and tries again when there is no connection now.
        scope.launch {
            backend.removingPosition.collect { if (it) TeamPositionRemovalWorker.schedule(context) }
        }
        scope.launch {
            backend.sos.collect { calling ->
                if (calling) startSos(context, backend) else TeamLocationService.teamSharingStopped(context)
            }
        }
        scope.launch {
            combine(backend.sharingWithTeam, backend.rope, backend.sos, backend.currentTeam) { sharing, rope, sos, team ->
                if (!sharing || rope == null) return@combine null
                RopeConfig(
                    key = rope.key,
                    slot = rope.slot,
                    isCaptain = rope.people.any { it.slot == rope.slot && it.isLeader },
                    isSos = sos,
                    teamName = team?.name.orEmpty().ifEmpty { team?.inviteCode.orEmpty() },
                )
            }.distinctUntilChanged().collect { BleSafetyRopeService.follow(context, it) }
        }
        scope.launch {
            // When it stops there are no peers any more, but what they last said stays true.
            BleSafetyRopeBridge.state.collect { state ->
                if (state.isActive) backend.setNearby(state.reports)
            }
        }
        refresh = {
            if (backend.sos.value && !TeamLocationBridge.state.value.isSharing) startSos(context, backend)
            BleSafetyRopeService.follow(context, BleSafetyRopeBridge.config)
        }
    }

    /** The app is on the screen, or a permission was given: what could not start before may work now. */
    fun refresh() {
        refresh?.invoke()
    }

    fun setAlertsWhenLost(context: Context, on: Boolean) {
        prefs(context).edit().putBoolean(KEY_ALERTS, on).apply()
        _alertsWhenLost.value = on
    }

    private fun startSos(context: Context, backend: AzureTeamBackend) {
        TeamLocationService.start(
            context = context,
            teamName = backend.currentTeam.value?.name.orEmpty(),
            intervalSec = SOS_INTERVAL_SEC,
            autoStopMinutes = SOS_MINUTES,
            notice = sosNotice(),
        )
    }

    fun sosNotice(): SharingNotice =
        strings.let { SharingNotice(title = it.sosOn, text = it.sosNotificationText, stop = it.sosEnd, channel = it.sosOn) }

    /** My call for help goes on, but this phone may not measure where I am until the app is opened. */
    fun sosStalled(context: Context) = strings.let { notify(context, "sos-mine", it.sosOn, it.sosStalled) }

    /** @param tag one notification each, so that a later one replaces only its own. */
    fun notify(context: Context, tag: String, title: String, body: String, opensTeam: Boolean = false) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(
            NotificationChannel(ALERT_CHANNEL_ID, strings.channelAlerts, NotificationManager.IMPORTANCE_HIGH),
        )
        val open = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).apply { if (opensTeam) action = OPEN_TEAM },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(context, ALERT_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
        runCatching { manager.notify(tag, ALERT_ID, notification) }
    }

    fun cancelNotification(context: Context, tag: String) {
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(tag, ALERT_ID)
    }

    private fun prefs(context: Context) = context.getSharedPreferences("rope_v1", Context.MODE_PRIVATE)

    // Twice per sync, so what is sent is never much older than the sync itself.
    const val SOS_INTERVAL_SEC = (AzureTeamBackend.SYNC_INTERVAL_MS / 2000).toInt()
    const val SOS_MINUTES = AzureTeamBackend.SHARING_HOURS * 60

    /** Opens the app at the team. */
    const val OPEN_TEAM = "app.skiresort3d.TEAM_OPEN"

    private const val KEY_ALERTS = "alertsWhenLost"

    // The channel of the earlier versions, so that what someone set for it still holds.
    private const val ALERT_CHANNEL_ID = "ble_safety_rope_alert"
    private const val ALERT_ID = 5003
}

// Made outside any screen so that they hold only the backend.
internal fun publisherFor(backend: TeamBackend): suspend (LiveMemberLocation) -> Unit = { backend.publishLiveLocation(it) }
internal fun clearerFor(backend: TeamBackend): suspend () -> Unit = { backend.clearMyLiveLocation() }
internal fun identityFor(backend: TeamBackend): () -> Triple<String, String, String>? = {
    val user = backend.currentUser.value
    val member = backend.currentTeam.value?.members?.firstOrNull { it.uid == user?.uid }
    if (user != null) Triple(user.uid, user.displayName, member?.colorHex ?: TeamRules.pickMemberColor(0)) else null
}
