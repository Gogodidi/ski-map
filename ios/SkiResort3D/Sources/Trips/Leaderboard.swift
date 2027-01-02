import Foundation

/// The totals of one day on the leaderboard, vertical in metres. What was filled in by hand stays apart.
struct DayScore: Codable, Equatable {
    var runs = 0
    var drop = 0
    var addedRuns = 0
    var addedDrop = 0

    /// The service takes no more than this for a day.
    static let maxRuns = 500
    static let maxDropM = 50_000.0

    static func + (a: DayScore, b: DayScore) -> DayScore {
        DayScore(runs: a.runs + b.runs, drop: a.drop + b.drop, addedRuns: a.addedRuns + b.addedRuns, addedDrop: a.addedDrop + b.addedDrop)
    }
}

/// Never the speed: nobody should go faster for a place in a list.
enum RankBy: Hashable {
    case drop, runs

    func value(_ score: DayScore) -> Int { self == .drop ? score.drop : score.runs }
}

struct Standing: Equatable, Identifiable {
    let member: TripSnapshot.Member
    /// nil for someone without a result yet. The same result gets the same place.
    let place: Int?
    let total: DayScore
    var id: String { member.id }
}

extension SavedTrip {
    /// Alone there is nobody to compare with, but whoever takes part must be able to stop.
    var hasLeaderboard: Bool { members.count > 1 || takesPart }
    var takesPart: Bool { me?.scores != nil }

    /// What this phone tells the others about the days of the trip. Days without anything are left out.
    func scores(tracks: [TrackRecord], added: [String: AddedDay], timeZone: TimeZone = .current) -> [String: DayScore] {
        func metres(_ value: Double?) -> Int {
            guard let value, value.isFinite else { return 0 }
            return Int(min(max(value, 0), DayScore.maxDropM).rounded())
        }
        func count(_ value: Int?) -> Int { min(max(value ?? 0, 0), DayScore.maxRuns) }
        let records = TripDayRecord.byDay(tracks, trip: self, timeZone: timeZone)
        var out: [String: DayScore] = [:]
        for date in dates {
            let record = records[date]
            let filled = added[AddedDay.key(resortId, date)]
            let score = DayScore(runs: count(record?.runs), drop: metres(record?.dropM), addedRuns: count(filled?.runs), addedDrop: metres(filled?.dropM))
            if score != DayScore() { out[date.text] = score }
        }
        return out
    }

    /// Those who take part, the best first. Only what the phones recorded counts for the place.
    /// - Parameter date: nil for the whole trip
    func standings(on date: CalendarDay?, by: RankBy) -> [Standing] {
        let totals = members.compactMap { member -> (member: TripSnapshot.Member, total: DayScore)? in
            guard let scores = member.scores else { return nil }
            if let date { return (member, scores[date.text] ?? DayScore()) }
            return (member, scores.values.reduce(DayScore(), +))
        }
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
}
