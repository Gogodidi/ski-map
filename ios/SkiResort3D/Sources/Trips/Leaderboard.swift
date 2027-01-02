import Foundation

/// Totals for the leaderboard, of one day or added up: metres, seconds and km/h. What was filled in by hand
/// stays apart. Speed and altitude are the highest, not a sum.
struct DayScore: Codable, Equatable {
    var runs = 0
    var drop = 0
    var distance = 0
    var time = 0
    var speed = 0.0
    var altitude = 0
    var addedRuns = 0
    var addedDrop = 0
    /// Days with a recording, where more than one is added up.
    var days = 0

    /// The service takes no more than this for a day.
    static let maxRuns = 500
    static let maxDropM = 50_000.0
    static let maxDistanceM = 500_000.0
    static let maxTimeSec: Int64 = 86_400
    static let maxAltitudeM = 9_000.0

    var isRecorded: Bool { runs > 0 || drop > 0 || distance > 0 || time > 0 }

    static func + (a: DayScore, b: DayScore) -> DayScore {
        DayScore(
            runs: a.runs + b.runs,
            drop: a.drop + b.drop,
            distance: a.distance + b.distance,
            time: a.time + b.time,
            speed: max(a.speed, b.speed),
            altitude: max(a.altitude, b.altitude),
            addedRuns: a.addedRuns + b.addedRuns,
            addedDrop: a.addedDrop + b.addedDrop,
            days: a.days + b.days
        )
    }

    static func total(_ scores: [DayScore]) -> DayScore {
        scores.map { score in
            var score = score
            score.days = score.isRecorded ? 1 : 0
            return score
        }.reduce(DayScore(), +)
    }
}

extension DayScore {
    /// A day has no count of days, and a season nothing that was filled in.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func number(_ key: CodingKeys) throws -> Int { try c.decodeIfPresent(Int.self, forKey: key) ?? 0 }
        runs = try number(.runs)
        drop = try number(.drop)
        distance = try number(.distance)
        time = try number(.time)
        speed = try c.decodeIfPresent(Double.self, forKey: .speed) ?? 0
        altitude = try number(.altitude)
        addedRuns = try number(.addedRuns)
        addedDrop = try number(.addedDrop)
        days = try number(.days)
    }

    init(_ record: TripDayRecord) {
        runs = Self.count(record.runs)
        drop = Self.whole(record.dropM, Self.maxDropM)
        distance = Self.whole(record.distanceM, Self.maxDistanceM)
        time = Int(min(max(record.tracks.reduce(0) { $0 + $1.durationSec }, 0), Self.maxTimeSec))
        // A top speed this high is a GPS error: older recordings cut those off at 180 km/h.
        let fastest = record.tracks.map(\.maxSpeedKmh).filter { $0.isFinite && $0 > 0 && $0 < 179 }.max()
        speed = ((fastest ?? 0) * 10).rounded() / 10
        altitude = Self.whole(record.tracks.compactMap(\.maxEleM).max(), Self.maxAltitudeM)
    }

    static func whole(_ value: Double?, _ most: Double) -> Int {
        guard let value, value.isFinite else { return 0 }
        return Int(min(max(value, 0), most).rounded())
    }

    static func count(_ value: Int?) -> Int { min(max(value ?? 0, 0), maxRuns) }
}

/// What one phone shares: by date for the trip, and by the year a season starts in.
struct TripScores: Equatable {
    var days: [String: DayScore] = [:]
    var seasons: [String: DayScore] = [:]
}

/// The seven that Slopes is known to rank its friends by.
enum RankBy: CaseIterable, Hashable {
    case days, drop, runs, distance, time, speed, altitude

    func value(_ score: DayScore) -> Double {
        switch self {
        case .days: return Double(score.days)
        case .drop: return Double(score.drop)
        case .runs: return Double(score.runs)
        case .distance: return Double(score.distance)
        case .time: return Double(score.time)
        case .speed: return score.speed
        case .altitude: return Double(score.altitude)
        }
    }
}

enum RankOver: Equatable {
    case day(CalendarDay)
    case trip
    /// From July to June, by the year it starts in.
    case season(Int)
}

struct Standing: Equatable, Identifiable {
    let member: TripSnapshot.Member
    /// nil for someone without a result yet. The same result gets the same place.
    let place: Int?
    let total: DayScore
    /// How much the latest day added, while it is recent.
    var gain = 0.0
    /// The latest day brought a better place.
    var isUp = false
    var id: String { member.id }
}

extension CalendarDay {
    var season: Int {
        let parts = text.split(separator: "-").compactMap { Int($0) }
        return parts[1] >= 7 ? parts[0] : parts[0] - 1
    }
}

extension SavedTrip {
    private static let maxSeasons = 20
    /// Slopes shows what has moved for two weeks.
    private static let movesShownDays = 14

    /// Alone there is nobody to compare with.
    var hasLeaderboard: Bool { members.count > 1 }
    var sharesScores: Bool { me?.scores != nil }

    /// What this phone tells the others. Days without anything are left out.
    func scores(tracks: [TrackRecord], added: [String: AddedDay], today: CalendarDay, timeZone: TimeZone = .current) -> TripScores {
        let records = TripDayRecord.byDay(tracks, timeZone: timeZone)
        var out = TripScores()
        for date in dates {
            let filled = added[AddedDay.key(resortId, date)]
            var score = records[date].map { DayScore($0) } ?? DayScore()
            score.addedRuns = DayScore.count(filled?.runs)
            score.addedDrop = DayScore.whole(filled?.dropM, DayScore.maxDropM)
            if score != DayScore() { out.days[date.text] = score }
        }
        // Those of a trip that is over have no business with what comes after it.
        let counted = records.filter { !isOver(today) || $0.key <= end }.mapValues { DayScore($0) }.filter(\.value.isRecorded)
        let seasons = Dictionary(grouping: counted) { $0.key.season }
        for year in seasons.keys.sorted(by: >).prefix(Self.maxSeasons) {
            out.seasons[String(year)] = DayScore.total(seasons[year, default: []].map(\.value))
        }
        return out
    }

    /// Those who share, the best first. Only what the phones recorded counts for the place.
    func standings(_ over: RankOver, by: RankBy, today: CalendarDay) -> [Standing] {
        let sharing = members.compactMap { member in member.scores.map { (member: member, days: $0) } }
        switch over {
        case .day(let date):
            return ranked(sharing.map { ($0.member, DayScore.total([$0.days[date.text]].compactMap { $0 })) }, by: by)
        case .season(let year):
            return ranked(sharing.map { ($0.member, $0.member.seasons[String(year)] ?? DayScore()) }, by: by)
        case .trip:
            func totals(until: String? = nil) -> [Standing] {
                ranked(sharing.map { one in
                    (one.member, DayScore.total(one.days.filter { day in until.map { day.key < $0 } ?? true }.map(\.value)))
                }, by: by)
            }
            let now = totals()
            let latest = sharing.flatMap(\.days).filter(\.value.isRecorded).map(\.key).max()
            guard let latest, let date = CalendarDay(latest), date >= today.adding(-Self.movesShownDays) else { return now }
            let before = Dictionary(uniqueKeysWithValues: totals(until: latest).map { ($0.id, $0) })
            return now.map { standing in
                // The first day is not a gain on anything.
                guard let old = before[standing.id], let was = old.place, let place = standing.place else { return standing }
                var standing = standing
                standing.gain = by.value(standing.total) - by.value(old.total)
                standing.isUp = place < was
                return standing
            }
        }
    }

    private func ranked(_ totals: [(member: TripSnapshot.Member, total: DayScore)], by: RankBy) -> [Standing] {
        // Sorting in Swift may swap equals, so the order in the trip decides between them.
        let sorted = totals.enumerated().sorted { a, b in
            let (x, y) = (by.value(a.element.total), by.value(b.element.total))
            return x == y ? a.offset < b.offset : x > y
        }.map(\.element)
        return sorted.map { entry in
            let value = by.value(entry.total)
            let better = totals.filter { by.value($0.total) > value }.count
            return Standing(member: entry.member, place: value > 0 ? better + 1 : nil, total: entry.total)
        }
    }

    /// The day to open with: today during the trip, otherwise the last one with a result.
    func firstRankedDay(_ today: CalendarDay) -> CalendarDay {
        if today >= start, today <= end { return today }
        return dates.last { date in members.contains { $0.scores?[date.text] != nil } } ?? start
    }

    /// Seasons that anyone has something in, and this one.
    func seasons(_ today: CalendarDay) -> [Int] {
        Set(members.flatMap(\.seasons.keys).compactMap { Int($0) } + [today.season]).sorted()
    }
}
