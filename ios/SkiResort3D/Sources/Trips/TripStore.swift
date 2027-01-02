import Combine
import CryptoKit
import Foundation

protocol TripStorage: AnyObject {
    /// Everything but the tokens.
    var trips: Data? { get set }
    /// By trip. Whoever has the token is that member.
    var tokens: [String: String] { get set }
    /// The stay saved on this phone for each resort, as the map last told.
    var ownStays: Data? { get set }
    /// What the map knew before this app kept a copy has been taken over.
    var mapStaysRead: Bool { get set }
    /// Runs filled in by hand. They stay on this phone, like the recordings.
    var added: Data? { get set }
    var shareScores: Bool { get set }
    var scoresExplained: Bool { get set }
}

/// Whoever is in a trip shares totals with the others in it, once they have been told, unless they turn it off.
struct ScoreSharing: Equatable {
    var isOn: Bool
    var isExplained: Bool
}

/// The tokens in the Keychain (this device only), the rest in UserDefaults.
final class DeviceTripStorage: TripStorage {
    private let defaults: UserDefaults
    private let keychain = KeychainItem(service: "com.ericlin.skimap.team", account: "trips")

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        // The Keychain survives deleting the app.
        if defaults.data(forKey: "trips.v1") == nil { keychain.data = nil }
    }

    var trips: Data? {
        get { defaults.data(forKey: "trips.v1") }
        set { defaults.set(newValue, forKey: "trips.v1") }
    }

    var tokens: [String: String] {
        get { keychain.data.flatMap { try? JSONDecoder().decode([String: String].self, from: $0) } ?? [:] }
        set { keychain.data = newValue.isEmpty ? nil : try? JSONEncoder().encode(newValue) }
    }

    var ownStays: Data? {
        get { defaults.data(forKey: "trips.v1.ownStays") }
        set { defaults.set(newValue, forKey: "trips.v1.ownStays") }
    }

    var mapStaysRead: Bool {
        get { defaults.bool(forKey: "trips.v1.mapStaysRead") }
        set { defaults.set(newValue, forKey: "trips.v1.mapStaysRead") }
    }

    var added: Data? {
        get { defaults.data(forKey: "trips.v1.added") }
        set { defaults.set(newValue, forKey: "trips.v1.added") }
    }

    var shareScores: Bool {
        get { defaults.object(forKey: "trips.v1.shareScores") as? Bool ?? true }
        set { defaults.set(newValue, forKey: "trips.v1.shareScores") }
    }

    var scoresExplained: Bool {
        get { defaults.bool(forKey: "trips.v1.scoresExplained") }
        set { defaults.set(newValue, forKey: "trips.v1.scoresExplained") }
    }
}

/// The ski trips this phone is in. Every change goes to the service first, so what is shown is what the
/// group sees; without a signal the last known plan stays readable. Calls throw `TeamApiError`.
@MainActor
final class TripStore: ObservableObject {
    @Published private(set) var trips: [SavedTrip]
    @Published private(set) var sharing: ScoreSharing

    private let api: TripApi
    private let storage: TripStorage
    private let profile: () -> TeamProfile
    private var lastCall: Task<Void, Never>?

    init(api: TripApi, storage: TripStorage, profile: @escaping () -> TeamProfile) {
        self.api = api
        self.storage = storage
        self.profile = profile
        sharing = ScoreSharing(isOn: storage.shareScores, isExplained: storage.scoresExplained)
        let tokens = storage.tokens
        let saved = storage.trips.flatMap { try? JSONDecoder().decode([SavedTrip].self, from: $0) } ?? []
        // A restored backup has no tokens, and without one the trip can't be opened any more.
        trips = saved.compactMap { trip in
            guard let token = tokens[trip.id] else { return nil }
            var trip = trip
            trip.token = token
            return trip
        }
    }

    func trip(_ id: String?) -> SavedTrip? { trips.first { $0.id == id } }

    func invite(code: String) async throws -> TripInvite { try await api.invite(code: code) }

    /// - Returns: the trip's id
    func create(name: String, dates: TripDates) async throws -> String {
        try await oneAtATime {
            let profile = self.profile()
            return try await self.entered(try await self.api.create(name: name, dates: dates, profile: profile), as: profile)
        }
    }

    func join(code: String) async throws -> String {
        try await oneAtATime {
            if let mine = self.trips.first(where: { $0.code == code }) { return mine.id }
            let profile = self.profile()
            return try await self.entered(try await self.api.join(code: code, profile: profile), as: profile)
        }
    }

    private func entered(_ snapshot: TripSnapshot, as profile: TeamProfile) async throws -> String {
        guard let token = snapshot.token, let trip = SavedTrip(snapshot: snapshot, token: token, profileKey: Self.key(profile)) else {
            throw TeamApiError.other("no_trip")
        }
        save(trips + [trip])
        // The answer to joining has no days yet. This also tells the service that its answer arrived.
        if let full = try? await api.get(trip) { put(full, for: trip.id) }
        return trip.id
    }

    /// - Returns: ids of trips that are gone, or that this phone was removed from.
    func refresh() async throws -> [String] {
        try await oneAtATime {
            var gone: [String] = []
            var problem: Error?
            for trip in self.trips {
                do {
                    let profile = self.profile()
                    let key = Self.key(profile)
                    if !profile.trimmedName.isEmpty, key != trip.profileKey {
                        try await self.api.updateProfile(trip, profile: profile)
                        self.save(self.trips.map { var t = $0; if t.id == trip.id { t.profileKey = key }; return t })
                    }
                    self.put(try await self.api.get(trip), for: trip.id)
                } catch TeamApiError.notMember {
                    self.drop(trip.id)
                    gone.append(trip.id)
                } catch {
                    problem = error
                }
            }
            if let problem, gone.isEmpty { throw problem }
            return gone
        }
    }

    func change(_ id: String, name: String, dates: TripDates) async throws {
        try await update(id) { try await self.api.change($0, name: name, dates: dates) }
    }

    func saveDay(_ id: String, date: CalendarDay, day: TripDay) async throws {
        try await update(id) { trip in
            do {
                return try await self.api.saveDay(trip, date: date, day: day)
            } catch TeamApiError.other("changed") {
                // Show what the other person wrote before anyone replaces it.
                if let newer = try? await self.api.get(trip) { self.put(newer, for: id) }
                throw TeamApiError.dayChanged
            }
        }
    }

    /// - Parameter date: nil for the whole trip, otherwise only that night.
    func saveLodging(_ id: String, place: TripPlace?, date: CalendarDay? = nil) async throws {
        try await update(id) { trip in
            guard let me = trip.me else { throw TeamApiError.notMember }
            guard let date else { return try await self.api.saveLodging(trip, stay: place, days: me.stays) }
            var days = me.stays
            days[date.text] = place
            return try await self.api.saveLodging(trip, stay: me.stay, days: days)
        }
    }

    /// - Parameter on: nil leaves it as it is: the person has only read what is shared.
    func scoresExplained(on: Bool? = nil) {
        if let on { storage.shareScores = on }
        storage.scoresExplained = true
        sharing = ScoreSharing(isOn: storage.shareScores, isExplained: true)
    }

    /// Brings what the service has in line with this phone: the totals where they changed, or nothing when
    /// sharing is off. What fails is done the next time.
    /// - Returns: false when something failed
    @discardableResult
    func syncScores(_ scoresOf: @escaping @MainActor (SavedTrip) -> TripScores) async -> Bool {
        let done = try? await oneAtATime { () async throws -> Bool in
            var done = true
            for trip in self.trips {
                let sharing = self.sharing
                let sent = trip.me.flatMap { me in me.scores.map { TripScores(days: $0, seasons: me.seasons) } }
                let scores = sharing.isOn && sharing.isExplained ? scoresOf(trip) : nil
                if scores == sent || (scores == nil && sharing.isOn) { continue }
                do {
                    if let scores {
                        self.put(try await self.api.saveScores(trip, scores, join: sent == nil), for: trip.id)
                    } else {
                        self.put(try await self.api.deleteScores(trip), for: trip.id)
                    }
                } catch {
                    // A trip that is gone is dropped by the next refresh, which also tells the person.
                    done = false
                }
            }
            return done
        }
        return done ?? false
    }

    func removeMember(_ id: String, memberId: String) async throws {
        try await update(id) { trip in
            try await self.api.removeMember(trip, memberId: memberId)
            return try await self.api.get(trip)
        }
    }

    func leave(_ id: String) async throws { try await end(id) { try await self.api.leave($0) } }

    func delete(_ id: String) async throws { try await end(id) { try await self.api.delete($0) } }

    private func end(_ id: String, _ request: @escaping @MainActor (SavedTrip) async throws -> Void) async throws {
        try await oneAtATime {
            guard let trip = self.trip(id) else { return }
            do {
                try await request(trip)
            } catch TeamApiError.notMember {
                // Gone already, which is what was asked for.
            }
            self.drop(id)
        }
    }

    private func update(_ id: String, _ request: @escaping @MainActor (SavedTrip) async throws -> TripSnapshot) async throws {
        try await oneAtATime {
            guard let trip = self.trip(id) else { throw TeamApiError.notMember }
            do {
                self.put(try await request(trip), for: id)
            } catch TeamApiError.notMember {
                self.drop(id)
                throw TeamApiError.notMember
            }
        }
    }

    /// So that an answer that was under way does not undo a change made in the meantime.
    private func oneAtATime<T>(_ work: @escaping @MainActor () async throws -> T) async throws -> T {
        let before = lastCall
        let task = Task { @MainActor () async throws -> T in
            await before?.value
            return try await work()
        }
        lastCall = Task { _ = try? await task.value }
        return try await task.value
    }

    private func put(_ snapshot: TripSnapshot, for id: String) {
        save(trips.map { $0.id == id ? SavedTrip(snapshot: snapshot, token: $0.token, profileKey: $0.profileKey) ?? $0 : $0 })
    }

    private func drop(_ id: String) { save(trips.filter { $0.id != id }) }

    private func save(_ new: [SavedTrip]) {
        guard new != trips else { return }
        let tokens = Dictionary(new.map { ($0.id, $0.token) }, uniquingKeysWith: { a, _ in a })
        if tokens != storage.tokens { storage.tokens = tokens }
        storage.trips = try? JSONEncoder().encode(new)
        trips = new
    }

    /// Only to tell one profile from another.
    static func key(_ profile: TeamProfile) -> String {
        var data = Data((profile.trimmedName + "\u{0}" + profile.emoji + "\u{0}").utf8)
        data.append(profile.photo ?? Data())
        return SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }
}
