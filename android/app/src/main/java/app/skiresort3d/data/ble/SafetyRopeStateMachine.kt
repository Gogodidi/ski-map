package app.skiresort3d.data.ble

import app.skiresort3d.data.team.NearbyReport
import java.util.ArrayDeque

enum class RopeDistanceBand {
    NEAR, // RSSI >= -65 dBm (approx. < 10m)
    MID,  // RSSI >= -80 dBm (approx. 10-25m)
    FAR,  // RSSI < -80 dBm  (approx. > 25m)
    LOST, // No packet within timeoutSec
}

data class RopePeer(
    val slot: Int,
    val lastSeenMs: Long,
    val rssi: Int,
    val band: RopeDistanceBand,
    val isWaitForMe: Boolean = false,
    val isSos: Boolean = false,
    val position: NearbyReport.Position? = null,
    /** When the teammate's phone said this. Earlier than [lastSeenMs] when others passed it on. */
    val saidMs: Long = lastSeenMs,
) {
    val report get() = NearbyReport(heardAtMs = saidMs, isSos = isSos, position = position)
}

sealed interface RopeAlertEvent {
    val slot: Int

    data class Lost(override val slot: Int) : RopeAlertEvent

    /** Heard again after [Lost], or the teammate stopped on purpose. */
    data class NoLongerLost(override val slot: Int) : RopeAlertEvent
    data class WaitForMe(override val slot: Int) : RopeAlertEvent
}

/**
 * Who of the team is near, from their packets. Passes packets on for teammates farther away. A call for
 * help is only part of [RopePeer]: the team backend tells it, whichever way it came.
 */
class SafetyRopeStateMachine(
    ropeKey: String,
    val mySlot: Int,
    private val timeoutSec: Int = 45,
    private val maxRelayQueueSize: Int = 8,
) {
    val teamHash: Int = SafetyRopePacket.computeTeamHash(ropeKey)

    private val peers = sortedMapOf<Int, RopePeer>()
    private val lastSeqBySlot = mutableMapOf<Int, Int>()
    private val leftAtMs = mutableMapOf<Int, Long>()
    private val relayQueue = ArrayDeque<SafetyRopePacket>()

    fun peers(): List<RopePeer> = peers.values.toList()

    /** What each teammate last said, by number, also that they stopped. */
    fun reports(): Map<Int, NearbyReport> =
        leftAtMs.mapValues { NearbyReport(it.value, isSos = false, position = null, hasLeft = true) } + peers.mapValues { it.value.report }

    fun drainNextRelayPacket(): SafetyRopePacket? = relayQueue.pollFirst()

    fun onPacketReceived(packet: SafetyRopePacket, rssi: Int, nowMs: Long): List<RopeAlertEvent> {
        val slot = packet.memberSlot
        if (packet.teamHash != teamHash || slot == mySlot) return emptyList()
        if (lastSeqBySlot.put(slot, packet.seq) == packet.seq) return emptyList()
        // Each phone that passed it on may have kept it for a while. So it never counts over what was heard since.
        val saidMs = nowMs - (SafetyRopePacket.MAX_TTL - packet.ttl).coerceAtLeast(0) * RELAY_MS
        val before = peers[slot]
        if (saidMs < maxOf(before?.saidMs ?: Long.MIN_VALUE, leftAtMs[slot] ?: Long.MIN_VALUE)) return emptyList()

        if (packet.ttl > 0) {
            relayQueue.removeAll { it.memberSlot == slot }
            if (relayQueue.size >= maxRelayQueueSize) relayQueue.pollFirst()
            relayQueue.addLast(packet.copy(ttl = packet.ttl - 1))
        }

        val events = mutableListOf<RopeAlertEvent>()
        if (before?.band == RopeDistanceBand.LOST) events += RopeAlertEvent.NoLongerLost(slot)
        if (packet.isLeaving) {
            leftAtMs[slot] = saidMs
            peers.remove(slot)
            return events
        }
        leftAtMs.remove(slot)
        if (packet.waitForMe && before?.isWaitForMe != true) events += RopeAlertEvent.WaitForMe(slot)
        peers[slot] = RopePeer(
            slot = slot,
            lastSeenMs = nowMs,
            rssi = rssi,
            band = bandForRssi(rssi),
            isWaitForMe = packet.waitForMe,
            isSos = packet.sosAlert,
            position = if (packet.hasGps) {
                NearbyReport.Position(packet.lat, packet.lon, packet.eleM.toDouble(), saidMs - packet.ageSec * 1000L)
            } else {
                before?.position
            },
            saidMs = saidMs,
        )
        return events
    }

    fun evaluateTick(nowMs: Long): List<RopeAlertEvent> {
        val lost = peers.values.filter { it.band != RopeDistanceBand.LOST && nowMs - it.lastSeenMs >= timeoutSec * 1000L }
        for (peer in lost) peers[peer.slot] = peer.copy(band = RopeDistanceBand.LOST)
        return lost.map { RopeAlertEvent.Lost(it.slot) }
    }

    companion object {
        /** The queue holds up to 8 packets and sends one every 4 s. */
        private const val RELAY_MS = 32_000L

        fun bandForRssi(rssi: Int): RopeDistanceBand = when {
            rssi >= -65 -> RopeDistanceBand.NEAR
            rssi >= -80 -> RopeDistanceBand.MID
            else -> RopeDistanceBand.FAR
        }
    }
}
