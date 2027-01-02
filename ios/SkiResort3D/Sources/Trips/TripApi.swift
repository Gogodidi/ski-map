import Foundation

extension TeamApiError {
    /// Someone else changed the day in the meantime.
    static let dayChanged = TeamApiError.other("changed")
}

protocol TripApi: AnyObject {
    func invite(code: String) async throws -> TripInvite
    func create(name: String, dates: TripDates, profile: TeamProfile) async throws -> TripSnapshot
    func join(code: String, profile: TeamProfile) async throws -> TripSnapshot
    func get(_ trip: SavedTrip) async throws -> TripSnapshot
    func change(_ trip: SavedTrip, name: String, dates: TripDates) async throws -> TripSnapshot
    func saveDay(_ trip: SavedTrip, date: CalendarDay, day: TripDay) async throws -> TripSnapshot
    func saveLodging(_ trip: SavedTrip, stay: TripPlace?, days: [String: TripPlace]) async throws -> TripSnapshot
    /// - Parameter join: starts sharing; otherwise only someone who shares is updated.
    func saveScores(_ trip: SavedTrip, _ scores: TripScores, join: Bool) async throws -> TripSnapshot
    func deleteScores(_ trip: SavedTrip) async throws -> TripSnapshot
    func updateProfile(_ trip: SavedTrip, profile: TeamProfile) async throws
    func leave(_ trip: SavedTrip) async throws
    func delete(_ trip: SavedTrip) async throws
    func removeMember(_ trip: SavedTrip, memberId: String) async throws
}

final class TripApiClient: TripApi {
    private let baseURL: URL
    private let session: URLSession

    init(baseURL: URL = TeamConfig.apiBaseURL, session: URLSession? = nil) {
        self.baseURL = baseURL
        self.session = session ?? ServiceCall.privateSession()
    }

    private struct CreateBody: Encodable { let name: String; let profile: TeamApiClient.ProfileBody; let trip: TripDates }
    private struct ProfileOnly: Encodable { let profile: TeamApiClient.ProfileBody }
    /// `trip` says that this app knows trips. The service turns older ones away.
    private struct JoinBody: Encodable { let profile: TeamApiClient.ProfileBody; var trip = true }

    private struct ScoresBody: Encodable { let days: [String: DayScore]; let seasons: [String: DayScore]; let join: Bool }

    private struct ChangeBody: Encodable {
        let name: String
        let resort: String
        let start: String
        let end: String
    }

    // The service tells "none" from "not sent", so `null` is written out.
    struct DayBody: Encodable {
        let day: TripDay
        enum CodingKeys: String, CodingKey { case note, route, rev }

        func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(day.note, forKey: .note)
            try c.encode(day.route, forKey: .route)
            try c.encode(day.rev, forKey: .rev)
        }
    }

    struct LodgingBody: Encodable {
        let stay: TripPlace?
        let days: [String: TripPlace]
        enum CodingKeys: String, CodingKey { case stay, days }

        func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(stay, forKey: .stay)
            try c.encode(days, forKey: .days)
        }
    }

    func invite(code: String) async throws -> TripInvite { try await call("GET", "invite/\(code)") }

    func create(name: String, dates: TripDates, profile: TeamProfile) async throws -> TripSnapshot {
        try await call("POST", "teams", body: CreateBody(name: name, profile: .init(profile), trip: dates))
    }

    func join(code: String, profile: TeamProfile) async throws -> TripSnapshot {
        try await call("POST", "teams/\(code)/members", body: JoinBody(profile: .init(profile)))
    }

    func get(_ t: SavedTrip) async throws -> TripSnapshot { try await call("GET", "teams/\(t.id)/trip", token: t.token) }

    func change(_ t: SavedTrip, name: String, dates: TripDates) async throws -> TripSnapshot {
        try await call("PUT", "teams/\(t.id)/trip", token: t.token,
                       body: ChangeBody(name: name, resort: dates.resort, start: dates.start, end: dates.end))
    }

    func saveDay(_ t: SavedTrip, date: CalendarDay, day: TripDay) async throws -> TripSnapshot {
        try await call("PUT", "teams/\(t.id)/trip/days/\(date.text)", token: t.token, body: DayBody(day: day))
    }

    func saveLodging(_ t: SavedTrip, stay: TripPlace?, days: [String: TripPlace]) async throws -> TripSnapshot {
        try await call("PUT", "teams/\(t.id)/me/lodging", token: t.token, body: LodgingBody(stay: stay, days: days))
    }

    func saveScores(_ t: SavedTrip, _ scores: TripScores, join: Bool) async throws -> TripSnapshot {
        try await call("PUT", "teams/\(t.id)/me/scores", token: t.token, body: ScoresBody(days: scores.days, seasons: scores.seasons, join: join))
    }

    func deleteScores(_ t: SavedTrip) async throws -> TripSnapshot {
        try await call("DELETE", "teams/\(t.id)/me/scores", token: t.token)
    }

    func updateProfile(_ t: SavedTrip, profile: TeamProfile) async throws {
        _ = try await send("PUT", "teams/\(t.id)/me", token: t.token, body: JSONEncoder().encode(ProfileOnly(profile: .init(profile))))
    }

    func leave(_ t: SavedTrip) async throws { _ = try await send("DELETE", "teams/\(t.id)/me", token: t.token) }

    func delete(_ t: SavedTrip) async throws { _ = try await send("DELETE", "teams/\(t.id)", token: t.token) }

    func removeMember(_ t: SavedTrip, memberId: String) async throws {
        _ = try await send("DELETE", "teams/\(t.id)/members/\(memberId)", token: t.token)
    }

    private func call<T: Decodable, Body: Encodable>(_ method: String, _ path: String, token: String? = nil, body: Body) async throws -> T {
        try Self.decode(await send(method, path, token: token, body: JSONEncoder().encode(body)))
    }

    private func call<T: Decodable>(_ method: String, _ path: String, token: String? = nil) async throws -> T {
        try Self.decode(await send(method, path, token: token))
    }

    private static func decode<T: Decodable>(_ data: Data) throws -> T {
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            // For example a hotel or lift Wi-Fi sign-in page answering instead of the service.
            throw TeamApiError.offline
        }
    }

    private func send(_ method: String, _ path: String, token: String?, body: Data? = nil) async throws -> Data {
        do {
            return try await ServiceCall.send(method, baseURL.appendingPathComponent(path), token: token, body: body, session: session)
        } catch let refusal as ServiceCall.Failure {
            throw TeamApiError(refusal)
        }
    }
}
