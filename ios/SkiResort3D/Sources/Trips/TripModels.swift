import Foundation

private extension KeyedDecodingContainer {
    func value<T: Decodable>(_ key: Key, or fallback: T) throws -> T {
        try decodeIfPresent(T.self, forKey: key) ?? fallback
    }
}

/// Somewhere to stay. The same shape as the map uses.
struct TripPlace: Codable, Equatable {
    var id: String?
    let name: String
    let lat: Double
    let lon: Double

    init(id: String? = nil, name: String, lat: Double, lon: Double) {
        self.id = id
        self.name = name
        self.lat = lat
        self.lon = lon
    }

    /// From what the map sends: empty text means none.
    init?(json: String?) {
        guard let json, let place = try? JSONDecoder().decode(TripPlace.self, from: Data(json.utf8)) else { return nil }
        self = place
    }
}

struct TripRouteStop: Codable, Equatable {
    var kind: String
    var name = ""
    /// As the map counts it: blue is 1.5.
    var level = 0.0
    var ids: [String] = []
    var at: String?
    /// Where a restaurant is. Runs and lifts are found by their ids instead.
    var place: Point?

    struct Point: Codable, Equatable {
        var lat: Double
        var lon: Double
    }
}

extension TripRouteStop {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        kind = try c.decode(String.self, forKey: .kind)
        name = try c.value(.name, or: "")
        level = try c.value(.level, or: 0)
        ids = try c.value(.ids, or: [])
        at = try c.decodeIfPresent(String.self, forKey: .at)
        place = try c.decodeIfPresent(Point.self, forKey: .place)
    }
}

/// A route planned on the map. Inside a trip it has no start and end: those are where its author stays.
struct TripRoute: Codable, Equatable, Identifiable {
    var id: String
    var name = ""
    var resortId: String
    var stops: [TripRouteStop] = []
    var start: TripPlace?
    var end: TripPlace?
    var createdAt: Int64 = 0
    var updatedAt: Int64 = 0
}

extension TripRoute {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.value(.name, or: "")
        resortId = try c.decode(String.self, forKey: .resortId)
        stops = try c.value(.stops, or: [])
        start = try c.decodeIfPresent(TripPlace.self, forKey: .start)
        end = try c.decodeIfPresent(TripPlace.self, forKey: .end)
        createdAt = try c.value(.createdAt, or: 0)
        updatedAt = try c.value(.updatedAt, or: 0)
    }

    private struct Saved: Decodable { let routes: [TripRoute]? }

    /// The routes that the map page saved on this phone, the latest first.
    static func saved(in json: String?) -> [TripRoute] {
        guard let json, let saved = try? JSONDecoder().decode(Saved.self, from: Data(json.utf8)) else { return [] }
        return (saved.routes ?? []).sorted { $0.updatedAt > $1.updatedAt }
    }

    var json: String? {
        (try? JSONEncoder().encode(self)).flatMap { String(data: $0, encoding: .utf8) }
    }

    /// "Transarc → Arpette"
    var stopNames: String { stops.map(\.name).filter { !$0.isEmpty }.joined(separator: " → ") }
    /// The name that the person gave it, or its stops.
    var title: String { name.trimmingCharacters(in: .whitespaces).isEmpty ? stopNames : name }

    func from(_ stay: TripPlace?) -> TripRoute {
        var copy = self
        copy.start = stay
        copy.end = stay
        return copy
    }
}

/// What the group plans for one day.
struct TripDay: Codable, Equatable {
    var note = ""
    var route: TripRoute?
    var by = ""
    /// Goes back with a change, so that nobody replaces a plan they have not seen.
    var rev = 0
}

extension TripDay {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        note = try c.value(.note, or: "")
        route = try c.decodeIfPresent(TripRoute.self, forKey: .route)
        by = try c.value(.by, or: "")
        rev = try c.value(.rev, or: 0)
    }
}

/// Where and when. The days are calendar days at the resort.
struct TripDates: Codable, Equatable {
    var resort: String
    var start: String
    var end: String
}

/// What the service in `/server` knows about a trip.
struct TripSnapshot: Codable, Equatable {
    struct Trip: Codable, Equatable {
        var resort: String
        var start: String
        var end: String
        var days: [String: TripDay] = [:]
    }

    struct Member: Codable, Equatable, Identifiable {
        let id: String
        var name: String
        var color: String
        var emoji = ""
        var photo = ""
        var stay: TripPlace?
        var stays: [String: TripPlace] = [:]
        /// By date. nil: does not share any.
        var scores: [String: DayScore]?
        /// By the year the season starts in.
        var seasons: [String: DayScore] = [:]

        func stay(on day: CalendarDay) -> TripPlace? { stays[day.text] ?? stay }
    }

    var me: String
    var token: String?
    var team: TeamSnapshot.Team
    var trip: Trip?
    var members: [Member]
}

extension TripSnapshot.Trip {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        resort = try c.decode(String.self, forKey: .resort)
        start = try c.decode(String.self, forKey: .start)
        end = try c.decode(String.self, forKey: .end)
        days = try c.value(.days, or: [:])
    }
}

extension TripSnapshot.Member {
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        color = try c.decode(String.self, forKey: .color)
        emoji = try c.value(.emoji, or: "")
        photo = try c.value(.photo, or: "")
        stay = try c.decodeIfPresent(TripPlace.self, forKey: .stay)
        stays = try c.value(.stays, or: [:])
        scores = try c.decodeIfPresent([String: DayScore].self, forKey: .scores)
        seasons = try c.value(.seasons, or: [:])
    }
}

/// A trip on this phone: the way in, and what the service last said, which also serves without a signal.
struct SavedTrip: Codable, Equatable, Identifiable {
    let id: String
    let memberId: String
    let snapshot: TripSnapshot
    let trip: TripSnapshot.Trip
    let start: CalendarDay
    let end: CalendarDay
    /// The name and avatar that the group has, to tell when they have to be sent again.
    var profileKey: String
    /// Kept in the Keychain, apart from the rest.
    var token: String

    /// nil when the answer is not about a trip.
    init?(snapshot: TripSnapshot, token: String, profileKey: String) {
        guard let trip = snapshot.trip, let start = CalendarDay(trip.start), let end = CalendarDay(trip.end), start <= end else { return nil }
        self.id = snapshot.team.id
        self.memberId = snapshot.me
        self.trip = trip
        self.start = start
        self.end = end
        self.token = token
        self.profileKey = profileKey
        var kept = snapshot
        kept.token = nil
        self.snapshot = kept
    }

    private enum CodingKeys: String, CodingKey { case snapshot, profileKey }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let snapshot = try c.decode(TripSnapshot.self, forKey: .snapshot)
        guard let trip = SavedTrip(snapshot: snapshot, token: "", profileKey: try c.decode(String.self, forKey: .profileKey)) else {
            throw DecodingError.dataCorruptedError(forKey: .snapshot, in: c, debugDescription: "not a trip")
        }
        self = trip
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(snapshot, forKey: .snapshot)
        try c.encode(profileKey, forKey: .profileKey)
    }

    var membership: TeamMembership { TeamMembership(code: id, memberId: memberId, token: token) }
    var name: String { snapshot.team.name }
    var code: String { snapshot.team.code }
    var resortId: String { trip.resort }
    var members: [TripSnapshot.Member] { snapshot.members }
    var me: TripSnapshot.Member? { members.first { $0.id == memberId } }
    var isCaptain: Bool { snapshot.team.captainId == memberId }
    var dates: [CalendarDay] { (0...start.days(to: end)).map { start.adding($0) } }
    func day(_ date: CalendarDay) -> TripDay { trip.days[date.text] ?? TripDay() }
    func isOver(_ today: CalendarDay) -> Bool { end < today }
}

extension Array where Element == SavedTrip {
    /// Trips that are on or still to come, the next one first; then the ones that are over, the latest first.
    func inOrder(_ today: CalendarDay) -> [SavedTrip] {
        filter { !$0.isOver(today) }.sorted { $0.start < $1.start } + filter { $0.isOver(today) }.sorted { $0.start > $1.start }
    }

    func next(_ today: CalendarDay) -> SavedTrip? { inOrder(today).first { !$0.isOver(today) } }

    /// What the map marks as lodging in this resort. Empty leaves it to the stay saved on this phone.
    func staysForMap(resortId: String?, ownStays: [String: TripPlace], today: CalendarDay) -> [BridgeStayPayload] {
        guard let trip = inOrder(today).first(where: { $0.resortId == resortId && !$0.isOver(today) }) else { return [] }
        let day = Swift.max(today, trip.start)
        let stays = trip.members.compactMap { member -> BridgeStayPayload? in
            let mine = member.id == trip.memberId
            guard let place = member.stay(on: day) ?? (mine ? ownStays[trip.resortId] : nil) else { return nil }
            return BridgeStayPayload(id: place.id, name: place.name, lat: place.lat, lon: place.lon, who: member.name, mine: mine)
        }
        // Only my own stay from this phone: the map knows that one.
        return stays.contains { !$0.mine } || trip.me?.stay(on: day) != nil ? stays : []
    }
}

/// Shown before joining: no names of people.
struct TripInvite: Decodable, Equatable {
    var trip: TripDates?
    var name: String
    var members: Int
}

/// What this phone recorded on one day. Hikes are not part of a ski day.
struct TripDayRecord: Equatable {
    let tracks: [TrackRecord]
    var runs: Int { tracks.reduce(0) { $0 + $1.skiRunCount } }
    var dropM: Double { tracks.reduce(0) { $0 + $1.skiVerticalDropM } }
    var distanceM: Double { tracks.reduce(0) { $0 + $1.skiDescentDistanceM } }
    /// Only from recordings with a run: the others may have been on a bus.
    var skied: [TrackRecord] { tracks.filter { $0.skiRunCount > 0 } }
    var maxSpeedKmh: Double { skied.map(\.maxSpeedKmh).max() ?? 0 }

    static func byDay(_ tracks: [TrackRecord], trip: SavedTrip, timeZone: TimeZone = .current) -> [CalendarDay: TripDayRecord] {
        byDay(tracks, timeZone: timeZone).filter { $0.key >= trip.start && $0.key <= trip.end }
    }

    static func byDay(_ tracks: [TrackRecord], timeZone: TimeZone = .current) -> [CalendarDay: TripDayRecord] {
        let skied = tracks.filter { $0.activityType == "ski" && !$0.isRecording }
        return Dictionary(grouping: skied) { CalendarDay(Date(timeIntervalSince1970: Double($0.startTimeMs) / 1000), in: timeZone) }
            .mapValues { TripDayRecord(tracks: $0.sorted { $0.startTimeMs < $1.startTimeMs }) }
    }
}
