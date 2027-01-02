import Foundation

/// Runs and lifts that someone filled in for a day because the phone did not record them.
/// The map works out the numbers; they never join the recorded ones.
struct AddedDay: Codable, Equatable {
    let date: String
    var stops: [TripRouteStop] = []
    var runs = 0
    var lifts = 0
    var distanceM = 0.0
    var dropM = 0.0

    init?(json: String) {
        guard let day = try? JSONDecoder().decode(AddedDay.self, from: Data(json.utf8)), CalendarDay(day.date) != nil else { return nil }
        self = day
    }

    static func key(_ resortId: String, _ date: CalendarDay) -> String { "\(resortId)|\(date.text)" }
}

/// What the map shows of one day, to look at and fill in, or with no date of a whole trip.
struct SkiedView: Encodable {
    let title: String
    let date: String?
    /// `[lat, lon]`, one list for each stretch without a pause.
    let tracks: [[[Double]]]
    let added: [TripRouteStop]

    init(title: String, date: CalendarDay?, tracks: [[TrackPoint]], added: [AddedDay]) {
        self.title = title
        self.date = date?.text
        let apart = date == nil ? 30.0 : 12.0
        self.tracks = tracks.flatMap(Self.atPauses).map { Self.thinned($0, apart: apart) }
        self.added = added.flatMap(\.stops)
    }

    var json: String {
        (try? JSONEncoder().encode(self)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
    }

    /// Where someone paused, the way in between is not known.
    private static func atPauses(_ points: [TrackPoint]) -> [[TrackPoint]] {
        var parts: [[TrackPoint]] = []
        for point in points {
            if parts.isEmpty || point.isPauseResumeBreak { parts.append([]) }
            parts[parts.count - 1].append(point)
        }
        return parts
    }

    private static func thinned(_ points: [TrackPoint], apart: Double) -> [[Double]] {
        var kept: [[Double]] = []
        for point in points {
            if let last = kept.last {
                let north = (point.lat - last[0]) * 110_950
                let east = (point.lon - last[1]) * 111_320 * cos(point.lat * .pi / 180)
                if (north * north + east * east).squareRoot() < apart { continue }
            }
            // Five decimals are about a metre.
            kept.append([(point.lat * 1e5).rounded() / 1e5, (point.lon * 1e5).rounded() / 1e5])
        }
        return kept
    }
}
