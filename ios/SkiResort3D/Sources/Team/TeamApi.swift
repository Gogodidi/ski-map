import Foundation
import UIKit

enum TeamConfig {
    /// The team location service (see /server).
    static let apiBaseURL = URL(string: "https://func-skimap-team.azurewebsites.net/api")!
}

enum TeamApiError: Error, Equatable {
    /// No connection, or the service did not answer.
    case offline
    /// The team is gone or this phone was removed from it.
    case notMember
    case teamNotFound
    case teamFull
    case slowDown
    case other(String)
}

/// This phone's place in a team. The token is the only proof of membership, so it lives in the Keychain.
struct TeamMembership: Codable, Equatable {
    /// The team's address on the service. The invite code can change later, this does not.
    let code: String
    let memberId: String
    let token: String
}

/// What goes to the team while this phone shares.
struct TeamUpload: Equatable {
    /// `TeamSnapshot.share` of the last answer.
    let share: Int
    /// I call for help. Sent each time, so that it gets through without a new position.
    let sos: Bool
    /// nil when there is nothing new.
    let position: TeamPositionUpload?
}

struct TeamPositionUpload: Encodable, Equatable {
    let lat: Double
    let lon: Double
    let ele: Double?
    let heading: Double?
    let accuracy: Double?
    /// Age of the fix instead of a clock time, so a wrong phone clock does no harm.
    let ageMs: Int64
}

struct TeamSnapshot: Decodable, Equatable {
    struct Team: Codable, Equatable {
        let id: String
        let code: String
        let name: String
        let captainId: String
        /// What teammates recognise each other by over Bluetooth. It changes when someone is removed.
        var rope: String?
    }

    struct Member: Decodable, Equatable {
        struct Location: Decodable, Equatable {
            let lat: Double
            let lon: Double
            let ele: Double?
            let heading: Double?
            let at: Int64
        }

        let id: String
        let name: String
        let color: String
        let emoji: String
        let photo: String
        var location: Location?
        /// The member's number in Bluetooth packets, 0 to 31.
        var slot: Int?
        /// The member calls the team for help, maybe without a position.
        var sos: Bool?
        /// When this call began, on the service's clock. 0 without one, nil from an older service.
        var sosAt: Int64?
        /// When the member last shared, called or stopped, on the service's clock.
        var saidAt: Int64?
    }

    let now: Int64
    let me: String
    let token: String?
    /// Goes back with each position, so that one arriving after sharing stopped is turned away.
    let share: Int
    let team: Team
    let members: [Member]
    var meetups: [Meetup] = []
}

extension TeamSnapshot {
    private enum CodingKeys: String, CodingKey { case now, me, token, share, team, members, meetups }

    /// A service from before meeting points does not send any.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.init(
            now: try c.decode(Int64.self, forKey: .now),
            me: try c.decode(String.self, forKey: .me),
            token: try c.decodeIfPresent(String.self, forKey: .token),
            share: try c.decode(Int.self, forKey: .share),
            team: try c.decode(Team.self, forKey: .team),
            members: try c.decode([Member].self, forKey: .members),
            meetups: try c.decodeIfPresent([Meetup].self, forKey: .meetups) ?? []
        )
    }
}

protocol TeamApi: AnyObject {
    func create(teamName: String, profile: TeamProfile) async throws -> TeamSnapshot
    func join(code: String, profile: TeamProfile) async throws -> TeamSnapshot
    func sync(_ membership: TeamMembership, sent: TeamUpload?) async throws -> TeamSnapshot
    func updateProfile(_ membership: TeamMembership, profile: TeamProfile) async throws -> TeamSnapshot
    func photo(_ membership: TeamMembership, memberId: String) async throws -> Data
    func deleteMyPosition(_ membership: TeamMembership) async throws
    func leave(_ membership: TeamMembership) async throws
    func makeLeader(_ membership: TeamMembership, memberId: String) async throws -> TeamSnapshot
    func remove(_ membership: TeamMembership, memberId: String) async throws -> TeamSnapshot
    func saveMeetup(_ membership: TeamMembership, _ meetup: Meetup) async throws -> TeamSnapshot
    func cancelMeetup(_ membership: TeamMembership, id: String) async throws -> TeamSnapshot
    /// Without an `answer` it only says that this version has arrived.
    func answerMeetup(_ membership: TeamMembership, id: String, rev: Int, answer: String?) async throws -> TeamSnapshot
    /// - Returns: whether the service can really send push messages to this phone.
    func registerPush(_ membership: TeamMembership, _ address: PushAddress) async throws -> Bool
    func removePush(_ membership: TeamMembership) async throws
}

final class TeamApiClient: TeamApi {
    private let baseURL: URL
    private let session: URLSession

    init(baseURL: URL = TeamConfig.apiBaseURL, session: URLSession? = nil) {
        self.baseURL = baseURL
        self.session = session ?? ServiceCall.privateSession()
    }

    struct ProfileBody: Encodable {
        let name: String
        let emoji: String
        let photo: String?

        init(_ profile: TeamProfile) {
            name = profile.trimmedName
            emoji = profile.emoji
            photo = profile.photo?.base64EncodedString()
        }

        enum CodingKeys: String, CodingKey { case name, emoji, photo }

        /// Sends `"photo": null` when there is none: the service then removes an earlier photo.
        func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(name, forKey: .name)
            try c.encode(emoji, forKey: .emoji)
            try c.encode(photo, forKey: .photo)
        }
    }

    private struct CreateBody: Encodable { let name: String; let profile: ProfileBody }
    private struct JoinBody: Encodable { let profile: ProfileBody }
    private struct SyncBody: Encodable { let location: TeamPositionUpload?; let share: Int?; let sos: Bool? }
    private struct MemberBody: Encodable { let memberId: String }
    private struct MeetupBody: Encodable { let at: Int64; let resort: String; let place: MeetPlace; let invite: [String] }
    private struct AnswerBody: Encodable { let rev: Int; let answer: String? }
    private struct PushReply: Decodable { let push: Bool }

    func create(teamName: String, profile: TeamProfile) async throws -> TeamSnapshot {
        try await snapshot("POST", "teams", body: CreateBody(name: teamName, profile: ProfileBody(profile)))
    }

    func join(code: String, profile: TeamProfile) async throws -> TeamSnapshot {
        try await snapshot("POST", "teams/\(code)/members", body: JoinBody(profile: ProfileBody(profile)))
    }

    func sync(_ m: TeamMembership, sent: TeamUpload?) async throws -> TeamSnapshot {
        try await snapshot("POST", "teams/\(m.code)/sync", token: m.token, body: SyncBody(location: sent?.position, share: sent?.share, sos: sent?.sos))
    }

    func updateProfile(_ m: TeamMembership, profile: TeamProfile) async throws -> TeamSnapshot {
        try await snapshot("PUT", "teams/\(m.code)/me", token: m.token, body: JoinBody(profile: ProfileBody(profile)))
    }

    func photo(_ m: TeamMembership, memberId: String) async throws -> Data {
        let data = try await send("GET", "teams/\(m.code)/members/\(memberId)/photo", token: m.token, body: nil)
        // The service only takes small pictures. A huge one would crash the screen that draws it.
        guard let image = UIImage(data: data), max(image.size.width, image.size.height) * image.scale <= 512 else {
            throw TeamApiError.other("bad_photo")
        }
        return data
    }

    func deleteMyPosition(_ m: TeamMembership) async throws {
        _ = try await send("DELETE", "teams/\(m.code)/me/location", token: m.token, body: nil)
    }

    func leave(_ m: TeamMembership) async throws {
        _ = try await send("DELETE", "teams/\(m.code)/me", token: m.token, body: nil)
    }

    func makeLeader(_ m: TeamMembership, memberId: String) async throws -> TeamSnapshot {
        try await snapshot("POST", "teams/\(m.code)/captain", token: m.token, body: MemberBody(memberId: memberId))
    }

    func remove(_ m: TeamMembership, memberId: String) async throws -> TeamSnapshot {
        let data = try await send("DELETE", "teams/\(m.code)/members/\(memberId)", token: m.token, body: nil)
        return try Self.decode(data)
    }

    func saveMeetup(_ m: TeamMembership, _ meetup: Meetup) async throws -> TeamSnapshot {
        let body = MeetupBody(at: meetup.at, resort: meetup.resort, place: meetup.place, invite: meetup.people.map(\.id))
        return try await snapshot("PUT", "teams/\(m.code)/meetups/\(meetup.id)", token: m.token, body: body)
    }

    func cancelMeetup(_ m: TeamMembership, id: String) async throws -> TeamSnapshot {
        try Self.decode(try await send("DELETE", "teams/\(m.code)/meetups/\(id)", token: m.token, body: nil))
    }

    func answerMeetup(_ m: TeamMembership, id: String, rev: Int, answer: String?) async throws -> TeamSnapshot {
        try await snapshot("POST", "teams/\(m.code)/meetups/\(id)/answer", token: m.token, body: AnswerBody(rev: rev, answer: answer))
    }

    func registerPush(_ m: TeamMembership, _ address: PushAddress) async throws -> Bool {
        let data = try await send("PUT", "teams/\(m.code)/me/push", token: m.token, body: try JSONEncoder().encode(address))
        return (try? JSONDecoder().decode(PushReply.self, from: data))?.push ?? false
    }

    func removePush(_ m: TeamMembership) async throws {
        _ = try await send("DELETE", "teams/\(m.code)/me/push", token: m.token, body: nil)
    }

    private func snapshot<Body: Encodable>(
        _ method: String,
        _ path: String,
        token: String? = nil,
        body: Body
    ) async throws -> TeamSnapshot {
        let data = try await send(method, path, token: token, body: try JSONEncoder().encode(body))
        return try Self.decode(data)
    }

    private static func decode(_ data: Data) throws -> TeamSnapshot {
        do {
            return try JSONDecoder().decode(TeamSnapshot.self, from: data)
        } catch {
            // For example a hotel or lift Wi-Fi sign-in page answering instead of the service.
            throw TeamApiError.offline
        }
    }

    private func send(_ method: String, _ path: String, token: String?, body: Data?) async throws -> Data {
        do {
            return try await ServiceCall.send(method, baseURL.appendingPathComponent(path), token: token, body: body, session: session)
        } catch let refusal as ServiceCall.Failure {
            throw TeamApiError(refusal)
        }
    }
}

extension TeamApiError {
    init(_ refusal: ServiceCall.Failure) {
        switch refusal.code {
        case nil, "server_error", "try_again": self = .offline
        case "not_member": self = .notMember
        case "team_not_found": self = .teamNotFound
        case "team_full": self = .teamFull
        case "slow_down": self = .slowDown
        case let code?: self = .other(code)
        }
    }
}

/// One call to the service in /server.
enum ServiceCall {
    /// `code` is the service's own error. It is nil without a connection, or when something else
    /// answered, such as a captive portal: only refusals from the service itself are trusted.
    struct Failure: Error, Equatable { let code: String? }

    private struct ErrorBody: Decodable { let error: String }

    /// Nothing about people's positions is written to the disk cache.
    static func privateSession() -> URLSession {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 30
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }

    static func send(_ method: String, _ url: URL, token: String?, body: Data?, session: URLSession) async throws -> Data {
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.httpBody = body
        if body != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }

        guard let (data, response) = try? await session.data(for: request), let http = response as? HTTPURLResponse else {
            throw Failure(code: nil)
        }
        if (200...299).contains(http.statusCode) { return data }
        throw Failure(code: (try? JSONDecoder().decode(ErrorBody.self, from: data))?.error)
    }
}
