package app.skiresort3d.service

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.BluetoothLeAdvertiser
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.ParcelUuid
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import app.skiresort3d.MainActivity
import app.skiresort3d.R
import app.skiresort3d.data.ble.RopeAlertEvent
import app.skiresort3d.data.ble.RopeDistanceBand
import app.skiresort3d.data.ble.RopePeer
import app.skiresort3d.data.ble.SafetyRopePacket
import app.skiresort3d.data.ble.SafetyRopeStateMachine
import app.skiresort3d.data.team.LiveMemberLocation
import app.skiresort3d.data.team.NearbyReport
import app.skiresort3d.ui.safety.readDeviceBatteryPct
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** What to look for. [key] is made by the team service for each team. */
data class RopeConfig(
    val key: String,
    val slot: Int,
    val isCaptain: Boolean,
    val isSos: Boolean,
    val teamName: String,
)

data class SafetyRopeUiState(
    val isActive: Boolean = false,
    val peers: List<RopePeer> = emptyList(),
    val reports: Map<Int, NearbyReport> = emptyMap(),
    val waitForMe: Boolean = false,
    val listenOnly: Boolean = false,
    val bluetoothOff: Boolean = false,
)

object BleSafetyRopeBridge {
    private val _state = MutableStateFlow(SafetyRopeUiState())
    val state: StateFlow<SafetyRopeUiState> = _state.asStateFlow()

    /** null while nothing is shared. */
    @Volatile
    var config: RopeConfig? = null
        internal set

    @Volatile
    var waitForMe = false

    @Volatile
    var positionProvider: (() -> LiveMemberLocation?)? = null

    @Volatile
    var nameOf: ((Int) -> String?)? = null

    fun setState(next: SafetyRopeUiState) {
        _state.value = next
    }

    fun hasBlePermissions(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_ADVERTISE) == PackageManager.PERMISSION_GRANTED &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
        } else {
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        }
    }

    fun requiredPermissions(): Array<String> {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_ADVERTISE,
                Manifest.permission.BLUETOOTH_CONNECT,
            )
        } else {
            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
        }
    }
}

/**
 * Finds teammates over Bluetooth while positions are shared. [TeamLink] starts and stops it.
 * Uses connectionless 24-byte manufacturer data advertising + filtered scanning
 * with multi-hop TTL relay so teammates stay linked in tree runs / whiteouts with zero cell signal.
 */
class BleSafetyRopeService : Service() {
    private val ropeLock = Any()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var stateMachine: SafetyRopeStateMachine? = null
    private var advertiser: BluetoothLeAdvertiser? = null
    private var scanner: BluetoothLeScanner? = null
    private var tickJob: Job? = null
    private var mySeq: Int = 0
    private var isAdvertising: Boolean = false
    private var isScanning: Boolean = false
    private var listenOnly: Boolean = false
    private var running: RopeConfig? = null
    private var goodbyeJob: Job? = null
    private var boostedScan: Boolean = false

    private val advertiseCallback = object : AdvertiseCallback() {
        override fun onStartFailure(errorCode: Int) {
            synchronized(ropeLock) {
                isAdvertising = false
            }
        }
    }

    private val lastIosGattReadMs = ConcurrentHashMap<String, Long>()

    private val scanCallback = object : ScanCallback() {
        override fun onScanResult(callbackType: Int, result: ScanResult) {
            val record = result.scanRecord ?: return
            val payload = record.getManufacturerSpecificData(SafetyRopePacket.MANUFACTURER_ID)
            if (payload != null) {
                ingestRawPayload(payload, result.rssi)
                return
            }
            val serviceUuids = record.serviceUuids ?: return
            if (serviceUuids.any { it.uuid == IOS_SERVICE_UUID }) {
                pollIosPeerGatt(result.device, result.rssi)
            }
        }
    }

    private fun ingestRawPayload(payload: ByteArray, rssi: Int) {
        val pkt = SafetyRopePacket.decode(payload) ?: return
        val nowMs = System.currentTimeMillis()
        val events = synchronized(ropeLock) {
            val sm = stateMachine ?: return@synchronized emptyList()
            sm.onPacketReceived(pkt, rssi, nowMs)
        }
        if (events.isNotEmpty()) {
            handleEvents(events)
        }
        publishState()
    }

    @SuppressLint("MissingPermission")
    private fun pollIosPeerGatt(device: BluetoothDevice, rssi: Int) {
        val address = device.address ?: return
        val nowMs = System.currentTimeMillis()
        val last = lastIosGattReadMs[address] ?: 0L
        if (nowMs - last < IOS_GATT_POLL_COOLDOWN_MS) return
        lastIosGattReadMs[address] = nowMs
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        runCatching {
            device.connectGatt(
                this,
                false,
                object : BluetoothGattCallback() {
                    override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
                        if (newState == BluetoothProfile.STATE_CONNECTED) {
                            runCatching { gatt.discoverServices() }
                        } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                            runCatching { gatt.close() }
                        }
                    }

                    override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
                        if (status != BluetoothGatt.GATT_SUCCESS) {
                            runCatching { gatt.disconnect(); gatt.close() }
                            return
                        }
                        val ch = gatt.getService(IOS_SERVICE_UUID)?.getCharacteristic(IOS_PACKET_CHAR_UUID)
                        if (ch != null) {
                            runCatching { gatt.readCharacteristic(ch) }
                        } else {
                            runCatching { gatt.disconnect(); gatt.close() }
                        }
                    }

                    @Deprecated("Deprecated in API 33")
                    override fun onCharacteristicRead(
                        gatt: BluetoothGatt,
                        characteristic: BluetoothGattCharacteristic,
                        status: Int,
                    ) {
                        if (status == BluetoothGatt.GATT_SUCCESS && characteristic.uuid == IOS_PACKET_CHAR_UUID) {
                            @Suppress("DEPRECATION")
                            val value = characteristic.value
                            if (value != null) ingestRawPayload(value, rssi)
                        }
                        runCatching { gatt.disconnect(); gatt.close() }
                    }

                    override fun onCharacteristicRead(
                        gatt: BluetoothGatt,
                        characteristic: BluetoothGattCharacteristic,
                        value: ByteArray,
                        status: Int,
                    ) {
                        if (status == BluetoothGatt.GATT_SUCCESS && characteristic.uuid == IOS_PACKET_CHAR_UUID) {
                            ingestRawPayload(value, rssi)
                        }
                        runCatching { gatt.disconnect(); gatt.close() }
                    }
                },
            )
        }
    }

    override fun onCreate() {
        super.onCreate()
        createChannels()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val config = BleSafetyRopeBridge.config
        if (config == null) {
            // startForegroundService() may have brought us here, and then the system insists on this call.
            if (!showOngoing(running ?: NO_TEAM)) stopSelf() else leave()
        } else {
            startRope(config)
        }
        return START_NOT_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun startRope(config: RopeConfig) {
        if (!BleSafetyRopeBridge.hasBlePermissions(this) || !showOngoing(config)) {
            stopSelf()
            return
        }
        val old = running.takeIf { goodbyeJob == null }
        goodbyeJob?.cancel()
        goodbyeJob = null
        running = config
        if (old?.key != config.key || old.slot != config.slot) {
            synchronized(ropeLock) {
                stateMachine = SafetyRopeStateMachine(config.key, config.slot)
            }
        }
        if (tickJob?.isActive != true) startLoop() else broadcastOwnPacketNow()
        publishState()
    }

    private fun showOngoing(config: RopeConfig): Boolean {
        val notif = buildOngoingNotification(config)
        val type = when {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q -> ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
            else -> 0
        }
        return runCatching { ServiceCompat.startForeground(this, NOTIF_ONGOING_ID, notif, type) }
            .onFailure { Log.e(TAG, "startForeground failed", it) }
            .isSuccess
    }

    /** Bluetooth can be switched off and on again at any time. */
    @SuppressLint("MissingPermission")
    private fun followAdapter(): Boolean {
        val adapter = (getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
        val isOn = runCatching { adapter?.isEnabled == true }.getOrDefault(false)
        if (!isOn) {
            synchronized(ropeLock) {
                scanner = null
                advertiser = null
                isScanning = false
                isAdvertising = false
            }
            return false
        }
        if (synchronized(ropeLock) { scanner } == null) {
            val adv = runCatching { if (adapter!!.isMultipleAdvertisementSupported) adapter.bluetoothLeAdvertiser else null }.getOrNull()
            val scan = runCatching { adapter!!.bluetoothLeScanner }.getOrNull()
            synchronized(ropeLock) {
                advertiser = adv
                listenOnly = adv == null
                scanner = scan
            }
            startScanning(lowLatency = false)
        }
        return true
    }

    private fun hasAdvertisePermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_ADVERTISE) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    private fun safeStopAdvertising() {
        val adv = synchronized(ropeLock) {
            if (!isAdvertising) return
            isAdvertising = false
            advertiser
        } ?: return
        if (!hasAdvertisePermission()) return
        try {
            adv.stopAdvertising(advertiseCallback)
        } catch (_: SecurityException) {
            // Permission revoked concurrently
        } catch (_: Throwable) {
            // Adapter already turned off
        }
    }

    @SuppressLint("MissingPermission")
    private fun startScanning(lowLatency: Boolean) {
        val sc = synchronized(ropeLock) { scanner } ?: return
        stopScanning()
        val mfgFilter = ScanFilter.Builder()
            .setManufacturerData(
                SafetyRopePacket.MANUFACTURER_ID,
                byteArrayOf(SafetyRopePacket.MAGIC_0, SafetyRopePacket.MAGIC_1),
                byteArrayOf(0xFF.toByte(), 0xFF.toByte()),
            )
            .build()
        val iosFilter = ScanFilter.Builder()
            .setServiceUuid(ParcelUuid(IOS_SERVICE_UUID))
            .build()
        val settings = ScanSettings.Builder()
            .setScanMode(if (lowLatency) ScanSettings.SCAN_MODE_LOW_LATENCY else ScanSettings.SCAN_MODE_BALANCED)
            .setReportDelay(0)
            .build()
        runCatching {
            sc.startScan(listOf(mfgFilter, iosFilter), settings, scanCallback)
            synchronized(ropeLock) {
                isScanning = true
                boostedScan = lowLatency
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun stopScanning() {
        val sc = synchronized(ropeLock) {
            if (!isScanning) return
            isScanning = false
            scanner
        } ?: return
        runCatching { sc.stopScan(scanCallback) }
    }

    @SuppressLint("MissingPermission")
    private fun advertisePayload(payload: ByteArray) {
        val adv = synchronized(ropeLock) {
            if (listenOnly) return
            advertiser
        } ?: return
        if (!hasAdvertisePermission()) return
        try {
            synchronized(ropeLock) {
                if (isAdvertising) {
                    runCatching { adv.stopAdvertising(advertiseCallback) }
                    isAdvertising = false
                }
            }
            val settings = AdvertiseSettings.Builder()
                .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_POWER)
                .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_HIGH)
                .setConnectable(false)
                .setTimeout(0)
                .build()
            val data = AdvertiseData.Builder()
                .setIncludeDeviceName(false)
                .setIncludeTxPowerLevel(false)
                .addManufacturerData(SafetyRopePacket.MANUFACTURER_ID, payload)
                .build()
            adv.startAdvertising(settings, data, advertiseCallback)
            synchronized(ropeLock) {
                isAdvertising = true
            }
        } catch (_: SecurityException) {
            synchronized(ropeLock) { isAdvertising = false }
        } catch (_: Throwable) {
            synchronized(ropeLock) { isAdvertising = false }
        }
    }

    /** After the stop the packet says only that I left, not where I am. */
    private fun buildOwnPacket(isLeaving: Boolean = false): SafetyRopePacket? {
        val config = running ?: return null
        val (teamHash, seq) = synchronized(ropeLock) {
            val sm = stateMachine ?: return null
            mySeq = (mySeq + 1) and 0xFF
            sm.teamHash to mySeq
        }
        val fix = if (isLeaving) null else BleSafetyRopeBridge.positionProvider?.invoke()
        return SafetyRopePacket(
            teamHash = teamHash,
            memberSlot = config.slot,
            seq = seq,
            ttl = SafetyRopePacket.MAX_TTL,
            isCaptain = config.isCaptain,
            sosAlert = config.isSos && !isLeaving,
            waitForMe = BleSafetyRopeBridge.waitForMe && !isLeaving,
            hasGps = fix != null,
            lat = fix?.lat ?: 0.0,
            lon = fix?.lon ?: 0.0,
            eleM = fix?.ele?.toInt() ?: 0,
            ageSec = fix?.let { ((System.currentTimeMillis() - it.updatedAtMs) / 1000L).toInt().coerceIn(0, 65535) } ?: 0,
            batteryPct = readDeviceBatteryPct(applicationContext),
            isLeaving = isLeaving,
        )
    }

    private fun broadcastOwnPacketNow() {
        buildOwnPacket()?.let { advertisePayload(it.encode()) }
    }

    private fun startLoop() {
        tickJob?.cancel()
        tickJob = scope.launch {
            var tick = 0
            while (isActive) {
                if (followAdapter()) {
                    val relay = synchronized(ropeLock) { if (tick % 2 == 1) stateMachine?.drainNextRelayPacket() else null }
                    (relay ?: buildOwnPacket())?.let { advertisePayload(it.encode()) }
                }
                val (events, anyLost) = synchronized(ropeLock) {
                    val sm = stateMachine ?: return@launch
                    sm.evaluateTick(System.currentTimeMillis()) to sm.peers().any { it.band == RopeDistanceBand.LOST }
                }
                handleEvents(events)
                // Looking harder costs battery, so only for those who want to know at once.
                val boost = anyLost && TeamLink.alertsWhenLost.value
                if (boost != synchronized(ropeLock) { boostedScan }) startScanning(lowLatency = boost)

                publishState()
                tick++
                delay(2_000L)
            }
        }
    }

    private fun handleEvents(events: List<RopeAlertEvent>) {
        val s = TeamLink.strings
        for (event in events) {
            val name = BleSafetyRopeBridge.nameOf?.invoke(event.slot) ?: "#${event.slot}"
            when (event) {
                is RopeAlertEvent.Lost -> if (TeamLink.alertsWhenLost.value) {
                    TeamLink.notify(this, "lost-${event.slot}", s.lostTitle(name), s.lostBody)
                }
                is RopeAlertEvent.NoLongerLost -> TeamLink.cancelNotification(this, "lost-${event.slot}")
                is RopeAlertEvent.WaitForMe -> TeamLink.notify(this, "wait-${event.slot}", s.waitTitle(name), s.waitBody)
            }
        }
    }

    private fun publishState() {
        if (goodbyeJob != null) return
        val snapshot = synchronized(ropeLock) {
            val sm = stateMachine ?: return
            SafetyRopeUiState(
                isActive = true,
                peers = sm.peers(),
                reports = sm.reports(),
                waitForMe = BleSafetyRopeBridge.waitForMe,
                listenOnly = listenOnly && scanner != null,
                bluetoothOff = scanner == null,
            )
        }
        BleSafetyRopeBridge.setState(snapshot)
    }

    /** Tells the teammates for a few seconds, so that they get no alert about a lost contact. */
    private fun leave() {
        if (goodbyeJob != null) return
        tickJob?.cancel()
        stopScanning()
        synchronized(ropeLock) { scanner = null }
        BleSafetyRopeBridge.waitForMe = false
        goodbyeJob = scope.launch {
            repeat(3) {
                buildOwnPacket(isLeaving = true)?.let { advertisePayload(it.encode()) }
                delay(1_000L)
            }
            withContext(Dispatchers.Main) {
                // Sharing can have begun again meanwhile.
                if (!this@launch.isActive) return@withContext
                runCatching { stopForeground(STOP_FOREGROUND_REMOVE) }
                stopSelf()
            }
        }
        BleSafetyRopeBridge.setState(SafetyRopeUiState())
    }

    override fun onDestroy() {
        tickJob?.cancel()
        stopScanning()
        safeStopAdvertising()
        synchronized(ropeLock) { stateMachine = null }
        BleSafetyRopeBridge.setState(SafetyRopeUiState())
        scope.cancel()
        super.onDestroy()
    }

    private fun createChannels() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL_ONGOING_ID, TeamLink.strings.channelRunning, NotificationManager.IMPORTANCE_LOW),
        )
    }

    private fun buildOngoingNotification(config: RopeConfig): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        return NotificationCompat.Builder(this, CHANNEL_ONGOING_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(TeamLink.strings.running(config.teamName))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openIntent)
            .build()
    }

    companion object {
        private const val TAG = "BleSafetyRopeService"
        private const val CHANNEL_ONGOING_ID = "ble_safety_rope_ongoing"
        private const val NOTIF_ONGOING_ID = 5004
        private val NO_TEAM = RopeConfig(key = "", slot = 0, isCaptain = false, isSos = false, teamName = "Ski Map")

        val IOS_SERVICE_UUID: UUID = UUID.fromString("53523344-0000-1000-8000-00805F9B34FB")
        val IOS_PACKET_CHAR_UUID: UUID = UUID.fromString("53523344-0001-1000-8000-00805F9B34FB")
        private const val IOS_GATT_POLL_COOLDOWN_MS = 4_000L

        /** Runs with [config], or stops with null. Without the Bluetooth permission it waits for the next call. */
        fun follow(context: Context, config: RopeConfig?) {
            BleSafetyRopeBridge.config = config
            val intent = Intent(context, BleSafetyRopeService::class.java)
            runCatching {
                if (BleSafetyRopeBridge.state.value.isActive) {
                    // Runs already. A new foreground start would be refused with the phone locked, and it would keep an old key.
                    context.startService(intent)
                } else if (config == null) {
                    return
                } else if (BleSafetyRopeBridge.hasBlePermissions(context)) {
                    context.startForegroundService(intent)
                }
            }.onFailure { Log.w(TAG, "could not follow", it) }
        }

        fun setWaitForMe(context: Context, on: Boolean) {
            BleSafetyRopeBridge.waitForMe = on
            follow(context, BleSafetyRopeBridge.config)
        }
    }
}
