import Foundation

enum RopeProximity: String, Equatable {
    case near
    case caution
    case far
    case lost
}

struct SafetyRopePeer: Identifiable, Equatable {
    var id: Int { memberSlot }
    let memberSlot: Int
    var lastSeq: Int
    var lastSeenMs: Int64
    var rssi: Int
    var distanceM: Double?
    var packet: SafetyRopePacket
    var proximity: RopeProximity
}

final class SafetyRopeStateMachine {
    private(set) var peers: [Int: SafetyRopePeer] = [:]
    let expectedTeamHash: UInt32
    let cautionDistanceM: Double
    let farDistanceM: Double
    let lostTimeoutMs: Int64
    /// Our own slot. Android phones pass packets on, so our own packets can come back to us.
    var mySlot: Int?

    /// A position older than this says too little about where a skier is now.
    static let maxPositionAgeSec = 120

    init(
        expectedTeamHash: UInt32,
        cautionDistanceM: Double = 80.0,
        farDistanceM: Double = 200.0,
        lostTimeoutMs: Int64 = 45_000,
        mySlot: Int? = nil
    ) {
        self.expectedTeamHash = expectedTeamHash
        self.cautionDistanceM = cautionDistanceM
        self.farDistanceM = farDistanceM
        self.lostTimeoutMs = lostTimeoutMs
        self.mySlot = mySlot
    }

    /// Slots are picked at random, so two phones can hold the same one and hide each other.
    /// A packet that was passed on has a lower TTL and is only our own echo.
    func slotIsTaken(by packet: SafetyRopePacket) -> Bool {
        packet.teamHash == expectedTeamHash && packet.memberSlot == mySlot && packet.ttl == SafetyRopePacket.maxTtl
    }

    /// Slot 0 belongs to the captain.
    func pickFreeSlot() -> Int {
        let free = (1...15).filter { $0 != mySlot && peers[$0] == nil }
        return free.randomElement() ?? Int.random(in: 1...15)
    }

    /// The connection was there until now, so the time without contact starts here.
    func contactEnded(slot: Int, nowMs: Int64) {
        peers[slot]?.lastSeenMs = nowMs
    }

    func removePeer(slot: Int) {
        peers[slot] = nil
    }

    @discardableResult
    func ingest(
        packet: SafetyRopePacket,
        rssi: Int,
        nowMs: Int64,
        myLocation: BridgeLocationPayload?
    ) -> Bool {
        guard packet.teamHash == expectedTeamHash, packet.memberSlot != mySlot else { return false }
        if let existing = peers[packet.memberSlot], existing.lastSeq == packet.seq && (nowMs - existing.lastSeenMs) < 10_000 {
            return false
        }

        let distanceM: Double?
        if packet.hasGps, packet.ageSec <= Self.maxPositionAgeSec, let myLoc = myLocation {
            distanceM = GeoUtils.haversineDistanceMeters(lat1: myLoc.lat, lon1: myLoc.lon, lat2: packet.lat, lon2: packet.lon)
        } else {
            distanceM = nil
        }

        let proximity = classify(distanceM: distanceM, rssi: rssi)
        peers[packet.memberSlot] = SafetyRopePeer(
            memberSlot: packet.memberSlot,
            lastSeq: packet.seq,
            lastSeenMs: nowMs,
            rssi: rssi,
            distanceM: distanceM,
            packet: packet,
            proximity: proximity
        )
        return true
    }

    /// A teammate with a working connection is in range even if the app slept and heard nothing.
    func pruneStale(nowMs: Int64, linkedSlots: Set<Int> = []) {
        for (slot, var peer) in peers where !linkedSlots.contains(slot) {
            if (nowMs - peer.lastSeenMs) > lostTimeoutMs {
                peer.proximity = .lost
                peers[slot] = peer
            }
        }
    }

    func sortedPeers() -> [SafetyRopePeer] {
        peers.values.sorted { lhs, rhs in
            if lhs.packet.sosAlert != rhs.packet.sosAlert { return lhs.packet.sosAlert }
            return lhs.memberSlot < rhs.memberSlot
        }
    }

    private func classify(distanceM: Double?, rssi: Int) -> RopeProximity {
        if let d = distanceM {
            if d <= cautionDistanceM { return .near }
            if d <= farDistanceM { return .caution }
            return .far
        }
        if rssi >= -75 { return .near }
        if rssi >= -88 { return .caution }
        return .far
    }
}
