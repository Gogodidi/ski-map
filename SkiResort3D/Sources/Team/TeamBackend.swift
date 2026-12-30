import Foundation
import Combine

protocol TeamBackend: AnyObject {
    var activeRoom: TeamRoom? { get }
    var members: [TeamMember] { get }
    func createRoom(name: String, myName: String, location: BridgeLocationPayload?) -> TeamRoom
    func joinRoom(code: String, myName: String, location: BridgeLocationPayload?) -> TeamRoom
    func leaveRoom()
    func updateMyLocation(_ location: BridgeLocationPayload)
    func publishRoute(_ route: RouteRecord)
}

/// Offline-ready demo backend allowing full Team UI, QR sharing, and 3D WebView teammate overlay testing without Firebase setup.
@MainActor
final class LocalDemoTeamBackend: ObservableObject, TeamBackend {
    @Published private(set) var activeRoom: TeamRoom?
    @Published private(set) var members: [TeamMember] = []

    private let palette = ["#00B4D8", "#FF6B6B", "#52B788", "#FFB703"]
    private var simTimer: Timer?
    private let myId = "ios-me"

    func createRoom(name: String, myName: String, location: BridgeLocationPayload?) -> TeamRoom {
        let code = Self.generateInviteCode()
        let room = TeamRoom(inviteCode: code, name: name.isEmpty ? "Ski Squad" : name, leaderId: myId, publishedRoute: nil)
        setupDemoRoom(room, myName: myName, location: location)
        return room
    }

    func joinRoom(code: String, myName: String, location: BridgeLocationPayload?) -> TeamRoom {
        let normalized = code.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let room = TeamRoom(inviteCode: normalized, name: "Team \(normalized)", leaderId: "demo-1", publishedRoute: nil)
        setupDemoRoom(room, myName: myName, location: location)
        return room
    }

    func leaveRoom() {
        simTimer?.invalidate()
        simTimer = nil
        activeRoom = nil
        members = []
    }

    func updateMyLocation(_ location: BridgeLocationPayload) {
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        if let idx = members.firstIndex(where: { $0.id == myId }) {
            members[idx].lat = location.lat
            members[idx].lon = location.lon
            members[idx].ele = location.ele
            members[idx].heading = location.heading
            members[idx].updatedAtMs = now
        }
    }

    func publishRoute(_ route: RouteRecord) {
        activeRoom?.publishedRoute = route
    }

    func buildBridgePayloads() -> [BridgeTeammatePayload] {
        members.filter { $0.id != myId }.map { m in
            BridgeTeammatePayload(
                id: m.id,
                name: m.name,
                color: m.color,
                lat: m.lat,
                lon: m.lon,
                ele: m.ele,
                heading: m.heading,
                updatedAt: m.updatedAtMs
            )
        }
    }

    func buildDemoMultiReplay() -> BridgeMultiReplayPayload? {
        guard !members.isEmpty else { return nil }
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        let tracks: [(memberId: String, name: String, color: String, points: [TrackPoint])] = members.enumerated().map { idx, m in
            let pts: [TrackPoint] = (0...20).map { step in
                let offset = Double(step) * 0.00018
                return TrackPoint(
                    id: Int64(step),
                    trackId: "demo-\(m.id)",
                    seq: step,
                    timestampMs: nowMs + Int64(step * 2000),
                    lat: m.lat - offset + Double(idx) * 0.00005,
                    lon: m.lon + offset * 0.6,
                    rawGpsEleM: (m.ele ?? 1000) - Double(step * 8),
                    baroRelEleM: nil,
                    speedMps: 9.0,
                    accuracyM: 5.0,
                    isPauseResumeBreak: false
                )
            }
            return (m.id, m.name, m.color, pts)
        }
        return TeamTrackMerger.merge(title: activeRoom?.name ?? "Team Replay", tracks: tracks)
    }

    private func setupDemoRoom(_ room: TeamRoom, myName: String, location: BridgeLocationPayload?) {
        activeRoom = room
        let baseLat = location?.lat ?? 42.862
        let baseLon = location?.lon ?? 140.699
        let baseEle = location?.ele ?? 950.0
        let now = Int64(Date().timeIntervalSince1970 * 1000)

        members = [
            TeamMember(id: myId, name: myName.isEmpty ? "Me" : myName, color: palette[0], lat: baseLat, lon: baseLon, ele: baseEle, heading: location?.heading, updatedAtMs: now, isLeader: room.leaderId == myId),
            TeamMember(id: "demo-1", name: "Kenji", color: palette[1], lat: baseLat + 0.0014, lon: baseLon - 0.0011, ele: baseEle + 42, heading: 140, updatedAtMs: now, isLeader: room.leaderId == "demo-1"),
            TeamMember(id: "demo-2", name: "Yuki", color: palette[2], lat: baseLat - 0.0009, lon: baseLon + 0.0016, ele: baseEle - 35, heading: 215, updatedAtMs: now, isLeader: false),
        ]

        simTimer?.invalidate()
        simTimer = Timer.scheduledTimer(withTimeInterval: 5.0, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.stepSimulatedPeers()
            }
        }
    }

    private func stepSimulatedPeers() {
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        for i in members.indices where members[i].id != myId {
            members[i].lat += Double.random(in: -0.00025...0.00025)
            members[i].lon += Double.random(in: -0.00025...0.00025)
            members[i].updatedAtMs = now
        }
    }

    static func generateInviteCode() -> String {
        let chars = Array("ABCDEFGHJKLMNPQRSTUVWXYZ23456789")
        return String((0..<6).map { _ in chars.randomElement()! })
    }
}
