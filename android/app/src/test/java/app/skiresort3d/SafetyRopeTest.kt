package app.skiresort3d

import app.skiresort3d.data.ble.RopeAlertEvent
import app.skiresort3d.data.ble.RopeDistanceBand
import app.skiresort3d.data.ble.SafetyRopePacket
import app.skiresort3d.data.ble.SafetyRopeStateMachine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SafetyRopeTest {

    @Test
    fun packetEncodesExactly24BytesAndRoundTrips() {
        val hash = SafetyRopePacket.computeTeamHash("ROPE26")
        val pkt = SafetyRopePacket(
            teamHash = hash,
            memberSlot = 3,
            seq = 42,
            ttl = 2,
            isCaptain = false,
            sosAlert = true,
            waitForMe = true,
            hasGps = true,
            lat = 42.862123,
            lon = 140.687456,
            eleM = 1125,
            ageSec = 17,
            batteryPct = 68,
        )
        val encoded = pkt.encode()
        assertEquals(24, encoded.size)

        val decoded = SafetyRopePacket.decode(encoded)
        assertNotNull(decoded)
        assertEquals(hash, decoded!!.teamHash)
        assertEquals(3, decoded.memberSlot)
        assertEquals(42, decoded.seq)
        assertEquals(2, decoded.ttl)
        assertEquals(false, decoded.isCaptain)
        assertEquals(true, decoded.sosAlert)
        assertEquals(true, decoded.waitForMe)
        assertEquals(true, decoded.hasGps)
        assertEquals(42.862123, decoded.lat, 1e-6)
        assertEquals(140.687456, decoded.lon, 1e-6)
        assertEquals(1125, decoded.eleM)
        assertEquals(17, decoded.ageSec)
        assertEquals(68, decoded.batteryPct)

        // Corrupt a byte -> CRC8 must reject
        val corrupted = encoded.copyOf()
        corrupted[10] = (corrupted[10].toInt() xor 0xFF).toByte()
        assertNull(SafetyRopePacket.decode(corrupted))
        assertNull(SafetyRopePacket.decode(byteArrayOf(1, 2, 3)))
    }

    @Test
    fun packetCarriesEveryMemberNumberAndTheGoodbye() {
        for (slot in listOf(0, 16, 31)) {
            val packet = packet(slot, seq = 1, isLeaving = true)
            assertEquals(packet, SafetyRopePacket.decode(packet.encode()))
        }
    }

    private val hash = SafetyRopePacket.computeTeamHash("KEY")
    private fun packet(
        slot: Int,
        seq: Int,
        ttl: Int = 3,
        sos: Boolean = false,
        wait: Boolean = false,
        hasGps: Boolean = false,
        isLeaving: Boolean = false,
        team: Int = hash,
    ) = SafetyRopePacket(
        team, slot, seq, ttl, isCaptain = false, sosAlert = sos, waitForMe = wait, hasGps = hasGps,
        lat = if (hasGps) 42.862 else 0.0, lon = if (hasGps) 140.687 else 0.0, ageSec = 5, isLeaving = isLeaving,
    )

    @Test
    fun aLostTeammateIsToldOnceAndAGoodbyeIsNoLoss() {
        val sm = SafetyRopeStateMachine("KEY", mySlot = 20, timeoutSec = 45)
        sm.onPacketReceived(packet(0, seq = 1), rssi = -60, nowMs = 0L)
        sm.onPacketReceived(packet(31, seq = 1), rssi = -75, nowMs = 0L)
        assertEquals(listOf(RopeDistanceBand.NEAR, RopeDistanceBand.MID), sm.peers().map { it.band })
        assertTrue(sm.evaluateTick(44_000L).isEmpty())

        sm.onPacketReceived(packet(31, seq = 2, isLeaving = true), rssi = -75, nowMs = 44_000L)
        assertEquals(listOf(RopeAlertEvent.Lost(0)), sm.evaluateTick(45_000L))
        assertTrue(sm.evaluateTick(60_000L).isEmpty())
        // Another phone still passes on an older packet of the one who left.
        sm.onPacketReceived(packet(31, seq = 1, ttl = 2), rssi = -75, nowMs = 46_000L)
        assertEquals(listOf(0), sm.peers().map { it.slot })
        assertTrue(sm.reports().getValue(31).hasLeft)
        // Back again, heard directly.
        sm.onPacketReceived(packet(31, seq = 3), rssi = -75, nowMs = 47_000L)
        assertEquals(listOf(0, 31), sm.peers().map { it.slot })

        assertEquals(listOf(RopeAlertEvent.NoLongerLost(0)), sm.onPacketReceived(packet(0, seq = 2), rssi = -62, nowMs = 61_000L))
    }

    @Test
    fun packetsArePassedOnOnceAndReportWhatTheySaid() {
        val sm = SafetyRopeStateMachine("KEY", mySlot = 2)
        sm.onPacketReceived(packet(0, 1, team = SafetyRopePacket.computeTeamHash("OTHER")), -55, 1_000L)
        sm.onPacketReceived(packet(2, 1), -55, 1_000L) // My own, passed on by someone.
        assertNull(sm.drainNextRelayPacket())

        val call = packet(0, seq = 7, sos = true, wait = true, hasGps = true)
        assertEquals(listOf(RopeAlertEvent.WaitForMe(0)), sm.onPacketReceived(call, -70, 10_000L))
        assertEquals(call.copy(ttl = 2), sm.drainNextRelayPacket())
        assertTrue(sm.onPacketReceived(call, -65, 11_000L).isEmpty())
        assertNull(sm.drainNextRelayPacket())

        val report = sm.peers().single().report
        assertTrue(report.isSos)
        assertEquals(10_000L, report.heardAtMs)
        assertEquals(5_000L, report.position?.atMs)
        assertEquals(42.862, report.position!!.lat, 1e-6)

        // What others pass on may be half a minute old, so it does not count over what was heard since.
        sm.onPacketReceived(packet(0, seq = 8), -70, 20_000L)
        sm.onPacketReceived(packet(0, seq = 6, ttl = 2, sos = true), -70, 30_000L)
        assertFalse(sm.peers().single().isSos)
        assertEquals(8, sm.drainNextRelayPacket()?.seq)
        sm.onPacketReceived(packet(0, seq = 30, ttl = 2, sos = true), -70, 100_000L)
        assertEquals(68_000L, sm.peers().single().report.heardAtMs)
    }
}
