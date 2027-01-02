import Foundation

/// What the user shows to teammates. Stays on this phone until they create or join a team.
struct TeamProfile: Codable, Equatable {
    var name: String = ""
    /// One emoji, used when there is no photo.
    var emoji: String = ""
    /// Square JPEG made by `TeamPhoto.prepare`.
    var photo: Data?
    /// The library picture that `photo` was drawn from, to show it as chosen. Optional, so older data still loads.
    var picture: String?
    var pictureBackground: String?

    static let maxNameLength = 24

    var trimmedName: String {
        String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(Self.maxNameLength))
    }
}

struct TeamMember: Identifiable, Equatable {
    struct Position: Equatable {
        var lat: Double
        var lon: Double
        var ele: Double?
        var heading: Double?
        /// When the phone measured it, on this phone's clock.
        var updatedAtMs: Int64
        /// Heard over Bluetooth, not through the service.
        var isNearby = false
    }

    let id: String
    var name: String
    var color: String
    var emoji: String
    /// Changes whenever the photo does; empty without one.
    var photoVersion: String
    var isLeader: Bool
    /// nil while the member is not sharing.
    var position: Position?
    /// The member's number in Bluetooth packets.
    var slot: Int?
    /// The member calls the team for help.
    var isSos = false
    /// When that call began, as the service numbers it. nil when only Bluetooth has said so.
    var sosAt: Int64?
}

struct TeamRoom: Equatable {
    let inviteCode: String
    var name: String
}

struct BridgeTeammatePayload: Codable, Equatable {
    let id: String
    let name: String
    let color: String
    let avatar: String?
    let lat: Double
    let lon: Double
    let ele: Double?
    let heading: Double?
    let updatedAt: Int64
    let sos: Bool
}

/// The team for the list on the 3D map. Positions are not in it: they come as `BridgeTeammatePayload`.
struct BridgeTeamPayload: Codable, Equatable {
    struct Member: Codable, Equatable {
        let id: String
        let name: String
        let color: String
        let avatar: String?
        let sos: Bool
    }

    let name: String
    /// Everyone but the person with this phone.
    let members: [Member]
}

/// What this phone needs to find its team over Bluetooth. Kept on the phone, because there may be no
/// signal when the app starts on the mountain.
struct TeamRope: Codable, Equatable {
    struct Person: Codable, Equatable {
        let id: String
        let name: String
        let color: String
        let emoji: String
        let isLeader: Bool
        let slot: Int?
    }

    let key: String
    let slot: Int
    let people: [Person]
}

/// What a teammate's phone last said over Bluetooth.
struct NearbyReport: Equatable {
    var heardAtMs: Int64
    var position: TeamMember.Position?
    var isSos: Bool
    /// The teammate stopped sharing.
    var hasLeft = false
}

/// How far my call for help got.
enum SosDelivery: Equatable {
    /// The service does not have it yet, for example without a connection. Bluetooth may still reach someone near.
    case sending
    case withoutPosition
    case delivered
    /// Taken back here, but the service may not know it yet.
    case ending
    case ended
}

/// A place where a member of a ski trip stays. `mine` marks the one of the person with this phone.
struct BridgeStayPayload: Codable, Equatable {
    let id: String?
    let name: String
    let lat: Double
    let lon: Double
    let who: String?
    let mine: Bool
}

struct BridgeMultiReplayParticipant: Codable, Equatable {
    let id: String
    let name: String
    let color: String
    let points: [[Double]] // [epochMs, lat, lon]
}

/// Matches `multi-replay-v1` in 3d_ski_resort_map_web/src/core/androidBridge.ts.
struct BridgeMultiReplayPayload: Codable, Equatable {
    let contract: String
    let title: String
    let startMs: Int64
    let endMs: Int64
    let participants: [BridgeMultiReplayParticipant]
}
