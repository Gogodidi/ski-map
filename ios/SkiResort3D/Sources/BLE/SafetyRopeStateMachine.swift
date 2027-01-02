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
    /// When the teammate's phone said this. A connection can end later, and an Android phone can pass it on later.
    var saidMs: Int64
    var rssi: Int
    var distanceM: Double?
    var packet: SafetyRopePacket
    var proximity: RopeProximity

    var report: NearbyReport {
        let position = TeamMember.Position(
            lat: packet.lat, lon: packet.lon, ele: Double(packet.eleM), heading: nil,
            updatedAtMs: saidMs - Int64(packet.ageSec) * 1000, isNearby: true
        )
        return NearbyReport(heardAtMs: saidMs, position: packet.hasGps ? position : nil, isSos: packet.sosAlert)
    }
}

final class SafetyRopeStateMachine {
    private(set) var peers: [Int: SafetyRopePeer] = [:]
    private var leftAtMs: [Int: Int64] = [:]
    /// An Android phone's queue holds up to 8 packets of others and sends one every 4 s.
    private static let relayMs: Int64 = 32_000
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

    /// The connection was there until now, so the time without contact starts here.
    func contactEnded(slot: Int, nowMs: Int64) {
        peers[slot]?.lastSeenMs = nowMs
    }

    func removePeer(slot: Int) {
        peers[slot] = nil
    }

    /// What each teammate last said, by number, also that they stopped.
    var reports: [Int: NearbyReport] {
        leftAtMs.mapValues { NearbyReport(heardAtMs: $0, position: nil, isSos: false, hasLeft: true) }
            .merging(peers.mapValues(\.report)) { _, heard in heard }
    }

    /// - Returns: false when something later was already heard.
    func left(_ packet: SafetyRopePacket, nowMs: Int64) -> Bool {
        let saidMs = Self.saidMs(packet, nowMs: nowMs)
        guard packet.memberSlot != mySlot, isLatest(packet.memberSlot, saidMs: saidMs) else { return false }
        leftAtMs[packet.memberSlot] = saidMs
        peers[packet.memberSlot] = nil
        return true
    }

    /// Each phone that passed it on may have kept it for a while. So it never counts over what was heard since.
    private static func saidMs(_ packet: SafetyRopePacket, nowMs: Int64) -> Int64 {
        nowMs - Int64(SafetyRopePacket.maxTtl - packet.ttl) * relayMs
    }

    private func isLatest(_ slot: Int, saidMs: Int64) -> Bool {
        saidMs >= max(peers[slot]?.saidMs ?? .min, leftAtMs[slot] ?? .min)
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
        let saidMs = Self.saidMs(packet, nowMs: nowMs)
        guard isLatest(packet.memberSlot, saidMs: saidMs) else { return false }
        leftAtMs[packet.memberSlot] = nil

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
            saidMs: saidMs,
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
