import Foundation

/// Decides which iPhones to connect to, which connections to keep, and which ones are dead.
/// It holds no Bluetooth objects, so the rules can be tested without a phone.
///
/// Two iPhones may not find each other once both are locked, but a connection that already
/// exists survives the lock, and iOS wakes the app when it breaks. So links are kept open.
struct RopeLinkTable {
    enum Phase: Equatable {
        /// A connection is requested. iOS keeps trying until the phone is in range.
        case connecting
        case linked
        /// Disconnected on purpose until `retryAtMs`.
        case resting
    }

    struct Link: Equatable {
        var phase: Phase
        var slot: Int?
        /// A packet arrived since this connection was made.
        var confirmed = false
        var rssi: Int
        /// Last packet, or the moment the phone was found or connected.
        var heardMs: Int64
        var askedMs: Int64?
        var retryAtMs: Int64 = 0
    }

    struct Check: Equatable {
        var ask: [UUID] = []
        var dead: [UUID] = []
    }

    /// Connections kept open. Phones beyond this are read in turn while the app is awake.
    static let maxHeld = 6
    static let visitPauseMs: Int64 = 15_000
    static let missingServicePauseMs: Int64 = 60_000
    static let otherTeamPauseMs: Int64 = 600_000
    static let askAfterMs: Int64 = 12_000
    static let answerWithinMs: Int64 = 10_000
    static let setupWithinMs: Int64 = 20_000
    static let forgetAfterMs: Int64 = 1_200_000
    /// Core Bluetooth reports 127 when it has no signal strength.
    static let noRssi = 127

    private(set) var links: [UUID: Link] = [:]

    /// Slots with a working connection right now.
    var linkedSlots: Set<Int> {
        Set(links.values.compactMap { $0.phase == .linked && $0.confirmed ? $0.slot : nil })
    }

    /// Returns true when the caller should connect.
    mutating func discovered(_ id: UUID, rssi: Int, nowMs: Int64) -> Bool {
        guard var link = links[id] else {
            links[id] = Link(phase: .connecting, rssi: rssi == Self.noRssi ? -100 : rssi, heardMs: nowMs)
            return true
        }
        if rssi != Self.noRssi { link.rssi = rssi }
        let connect = link.phase == .resting && nowMs >= link.retryAtMs
        if connect { link.phase = .connecting }
        links[id] = link
        return connect
    }

    mutating func connected(_ id: UUID, nowMs: Int64) {
        links[id]?.phase = .linked
        links[id]?.confirmed = false
        links[id]?.heardMs = nowMs
        links[id]?.askedMs = nil
    }

    mutating func measured(_ id: UUID, rssi: Int) {
        if rssi != Self.noRssi { links[id]?.rssi = rssi }
    }

    /// Returns the slot that this phone gave up when it took a new one, so it is not reported lost.
    mutating func heard(_ id: UUID, slot: Int, nowMs: Int64) -> Int? {
        guard let old = links[id] else { return nil }
        links[id]?.slot = slot
        links[id]?.confirmed = true
        links[id]?.heardMs = nowMs
        links[id]?.askedMs = nil
        guard let oldSlot = old.slot, oldSlot != slot, !linkedSlots.contains(oldSlot) else { return nil }
        return oldSlot
    }

    /// True when there are more connections than we keep open, so this one should be let go.
    func isOverLimit() -> Bool {
        links.values.filter { $0.phase == .linked && $0.confirmed }.count > Self.maxHeld
    }

    /// Call before closing a connection on purpose.
    mutating func rest(_ id: UUID, untilMs: Int64) {
        links[id]?.phase = .resting
        links[id]?.confirmed = false
        links[id]?.retryAtMs = untilMs
    }

    /// The connection broke. Returns whether to reconnect, and the slot that no longer has a link.
    mutating func dropped(_ id: UUID) -> (reconnect: Bool, lostSlot: Int?) {
        guard let old = links[id], old.phase != .resting else { return (false, nil) }
        links[id]?.phase = .connecting
        links[id]?.confirmed = false
        guard old.confirmed, let slot = old.slot, !linkedSlots.contains(slot) else { return (true, nil) }
        return (true, slot)
    }

    /// Phones whose pause is over. They count as connecting from here on.
    mutating func due(nowMs: Int64) -> [UUID] {
        let ids = links.filter { $0.value.phase == .resting && nowMs >= $0.value.retryAtMs }.map(\.key)
        for id in ids { links[id]?.phase = .connecting }
        return ids
    }

    /// An open connection does not prove that the other app still runs, so silent phones are asked.
    /// The wait for an answer starts at the question: after a long sleep nobody is dead yet.
    mutating func check(nowMs: Int64) -> Check {
        var result = Check()
        for (id, link) in links where link.phase == .linked {
            if let asked = link.askedMs {
                if nowMs - asked >= Self.answerWithinMs { result.dead.append(id) }
            } else if !link.confirmed {
                if nowMs - link.heardMs >= Self.setupWithinMs { result.dead.append(id) }
            } else if nowMs - link.heardMs >= Self.askAfterMs {
                links[id]?.askedMs = nowMs
                result.ask.append(id)
            }
        }
        return result
    }

    /// iPhones change their Bluetooth address, so an old entry may never answer again.
    mutating func forgetOld(nowMs: Int64) -> [UUID] {
        let ids = links.filter { $0.value.phase != .linked && nowMs - $0.value.heardMs >= Self.forgetAfterMs }.map(\.key)
        for id in ids { links[id] = nil }
        return ids
    }

    mutating func removeAll() {
        links = [:]
    }
}
