import XCTest
@testable import SkiResort3D

/// The rules for iPhone to iPhone connections. Bluetooth itself needs two real phones.
final class RopeLinkTests: XCTestCase {
    private let a = UUID(), b = UUID()

    private func linked(_ ids: [(UUID, Int)], at now: Int64 = 0) -> RopeLinkTable {
        var table = RopeLinkTable()
        for (id, slot) in ids {
            XCTAssertTrue(table.discovered(id, rssi: -60, nowMs: now))
            table.connected(id, nowMs: now)
            XCTAssertNil(table.heard(id, slot: slot, nowMs: now))
        }
        return table
    }

    private func packet(slot: Int, seq: Int = 1, ttl: Int = SafetyRopePacket.maxTtl, hash: UInt32 = 7, ageSec: Int = 0) -> SafetyRopePacket {
        SafetyRopePacket(teamHash: hash, memberSlot: slot, seq: seq, ttl: ttl, isCaptain: false, sosAlert: false,
                         waitForMe: false, hasGps: true, lat: 45.6, lon: 6.8, eleM: 2000, ageSec: ageSec, batteryPct: nil)
    }

    func testFoundPhoneIsConnectedOnce() {
        var table = RopeLinkTable()
        XCTAssertTrue(table.discovered(a, rssi: -60, nowMs: 0))
        XCTAssertFalse(table.discovered(a, rssi: -58, nowMs: 100), "a connection is already requested")
        table.connected(a, nowMs: 200)
        XCTAssertFalse(table.discovered(a, rssi: -58, nowMs: 300))
        XCTAssertEqual(table.linkedSlots, [], "connected, but no packet yet")
        _ = table.heard(a, slot: 3, nowMs: 400)
        XCTAssertEqual(table.linkedSlots, [3])
    }

    func testBrokenLinkReconnectsAndReportsTheSlotOnce() {
        var table = linked([(a, 3)])
        var result = table.dropped(a)
        XCTAssertTrue(result.reconnect)
        XCTAssertEqual(result.lostSlot, 3)
        XCTAssertEqual(table.linkedSlots, [])
        result = table.dropped(a)
        XCTAssertTrue(result.reconnect)
        XCTAssertNil(result.lostSlot)
    }

    func testSecondLinkToTheSameTeammateKeepsTheSlot() {
        var table = linked([(a, 3), (b, 3)])
        XCTAssertNil(table.dropped(a).lostSlot)
        XCTAssertEqual(table.dropped(b).lostSlot, 3)
    }

    func testClosingOnPurposeIsNotALoss() {
        var table = linked([(a, 3)])
        table.rest(a, untilMs: 1_000)
        let result = table.dropped(a)
        XCTAssertFalse(result.reconnect)
        XCTAssertNil(result.lostSlot)
        XCTAssertFalse(table.discovered(a, rssi: -60, nowMs: 999))
        XCTAssertEqual(table.due(nowMs: 999), [])
        XCTAssertEqual(table.due(nowMs: 1_000), [a])
        XCTAssertEqual(table.due(nowMs: 1_000), [], "asked for only once")
    }

    func testSilentPhoneIsAskedBeforeItIsGivenUp() {
        var table = linked([(a, 3)])
        XCTAssertEqual(table.check(nowMs: 11_999), .init())
        // The app slept for an hour. The teammate must still get the time to answer.
        XCTAssertEqual(table.check(nowMs: 3_600_000), .init(ask: [a]))
        XCTAssertEqual(table.check(nowMs: 3_609_999), .init())
        XCTAssertEqual(table.check(nowMs: 3_610_000), .init(dead: [a]))

        _ = table.heard(a, slot: 3, nowMs: 3_610_001)
        XCTAssertEqual(table.check(nowMs: 3_610_002), .init())
    }

    func testConnectionWithoutAnyPacketIsGivenUp() {
        var table = RopeLinkTable()
        _ = table.discovered(a, rssi: -60, nowMs: 0)
        table.connected(a, nowMs: 0)
        XCTAssertEqual(table.check(nowMs: 19_999), .init())
        XCTAssertEqual(table.check(nowMs: 20_000), .init(dead: [a]))
    }

    func testOnlySixConnectionsStayOpen() {
        var table = linked((1...6).map { (UUID(), $0) })
        XCTAssertFalse(table.isOverLimit())
        _ = table.discovered(a, rssi: -60, nowMs: 0)
        table.connected(a, nowMs: 0)
        _ = table.heard(a, slot: 7, nowMs: 0)
        XCTAssertTrue(table.isOverLimit())
        table.rest(a, untilMs: RopeLinkTable.visitPauseMs)
        XCTAssertFalse(table.isOverLimit())
        XCTAssertLessThan(RopeLinkTable.visitPauseMs, 45_000, "read again before the teammate counts as lost")
    }

    func testTeammateWithANewSlotLeavesNoGhost() {
        var table = linked([(a, 3)])
        XCTAssertEqual(table.heard(a, slot: 9, nowMs: 1), 3)
        table = linked([(a, 3), (b, 3)])
        XCTAssertNil(table.heard(a, slot: 9, nowMs: 1), "the other phone still uses slot 3")
    }

    func testOldEntriesAreForgottenButNotOpenConnections() {
        var table = linked([(a, 3), (b, 4)])
        _ = table.dropped(a)
        XCTAssertEqual(table.forgetOld(nowMs: RopeLinkTable.forgetAfterMs - 1), [])
        XCTAssertEqual(table.forgetOld(nowMs: RopeLinkTable.forgetAfterMs), [a])
        XCTAssertEqual(table.linkedSlots, [4])
    }

    func testConnectedTeammateIsNotLostAfterSleepButALostOneIs() {
        let rope = SafetyRopeStateMachine(expectedTeamHash: 7, mySlot: 1)
        rope.ingest(packet: packet(slot: 3), rssi: -60, nowMs: 0, myLocation: nil)
        rope.pruneStale(nowMs: 600_000, linkedSlots: [3])
        XCTAssertEqual(rope.peers[3]?.proximity, .near)

        rope.contactEnded(slot: 3, nowMs: 600_000)
        rope.pruneStale(nowMs: 645_000)
        XCTAssertEqual(rope.peers[3]?.proximity, .near)
        rope.pruneStale(nowMs: 645_001)
        XCTAssertEqual(rope.peers[3]?.proximity, .lost)
        XCTAssertEqual(rope.peers[3]?.report.heardAtMs, 0, "the end of a connection says nothing new")
    }

    func testWhatAnotherPhonePassesOnDoesNotBringBackSomeoneWhoLeft() {
        let rope = SafetyRopeStateMachine(expectedTeamHash: 7, mySlot: 1)
        rope.ingest(packet: packet(slot: 3, seq: 1, ttl: 3), rssi: -60, nowMs: 0, myLocation: nil)
        XCTAssertTrue(rope.left(packet(slot: 3, seq: 2, ttl: 3), nowMs: 10_000))
        XCTAssertEqual(rope.reports[3]?.hasLeft, true)
        XCTAssertFalse(rope.ingest(packet: packet(slot: 3, seq: 1, ttl: 2), rssi: -60, nowMs: 30_000, myLocation: nil))
        XCTAssertTrue(rope.peers.isEmpty)
        XCTAssertTrue(rope.ingest(packet: packet(slot: 3, seq: 3, ttl: 3), rssi: -60, nowMs: 31_000, myLocation: nil))
        XCTAssertEqual(rope.reports[3]?.hasLeft, false)
    }

    func testOwnEchoIsIgnoredAndNumbersGoUpTo31() {
        let rope = SafetyRopeStateMachine(expectedTeamHash: 7, mySlot: 1)
        XCTAssertFalse(rope.ingest(packet: packet(slot: 1, ttl: 2), rssi: -60, nowMs: 0, myLocation: nil))
        XCTAssertEqual(SafetyRopePacket.decode(packet(slot: 31).encode())?.memberSlot, 31)
        var bytes = [UInt8](packet(slot: 31).encode())
        bytes[6] = 32
        bytes[23] = SafetyRopePacket.crc8(bytes, count: 23)
        XCTAssertNil(SafetyRopePacket.decode(Data(bytes)))
    }

    func testOldPositionGivesNoDistance() {
        let rope = SafetyRopeStateMachine(expectedTeamHash: 7, mySlot: 1)
        let me = BridgeLocationPayload(lat: 45.6, lon: 6.8, ele: nil, heading: nil, accuracy: nil)
        rope.ingest(packet: packet(slot: 3, seq: 1, ageSec: 120), rssi: -90, nowMs: 0, myLocation: me)
        XCTAssertEqual(rope.peers[3]?.distanceM ?? -1, 0, accuracy: 0.1)
        rope.ingest(packet: packet(slot: 3, seq: 2, ageSec: 121), rssi: -90, nowMs: 1, myLocation: me)
        XCTAssertNil(rope.peers[3]?.distanceM)
        XCTAssertEqual(rope.peers[3]?.proximity, .far, "falls back to the signal strength")
    }

    func testGoodbyeIsOneExtraFlag() {
        var leaving = packet(slot: 4)
        let usual = [UInt8](leaving.encode())
        leaving.isLeaving = true
        let bytes = [UInt8](leaving.encode())
        XCTAssertEqual(bytes[9], usual[9] | 0x10)
        XCTAssertEqual(bytes[..<9], usual[..<9], "older versions read everything else as before")
        XCTAssertEqual(SafetyRopePacket.decode(leaving.encode()), leaving)
    }

    func testPacketFromAndroidAdvertisement() {
        let sent = packet(slot: 4)
        XCTAssertEqual(SafetyRopePacket.decode(manufacturerData: Data([0x52, 0x53]) + sent.encode()), sent)
        XCTAssertNil(SafetyRopePacket.decode(manufacturerData: Data([0x4C, 0x00]) + sent.encode()))
        XCTAssertNil(SafetyRopePacket.decode(manufacturerData: Data([0x52, 0x53])))
    }
}
