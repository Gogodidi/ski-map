import Foundation

/// Notices a recording that someone forgot to end: two hours in one place, or twelve hours in all.
/// A long lunch stays well below that, and an evening in the hotel does not.
struct ForgottenRecording {
    static let stillLimit: TimeInterval = 2 * 3600
    static let longest: TimeInterval = 12 * 3600
    /// Positions of a phone that lies still can be this far apart indoors.
    static let samePlaceM = 250.0

    private let startedAt: Date
    private var place: (lat: Double, lon: Double)?
    private var arrivedAt: Date
    private var isPaused = false

    init(startedAt: Date) {
        self.startedAt = startedAt
        arrivedAt = startedAt
    }

    mutating func moved(toLat lat: Double, lon: Double, at: Date) {
        if let place, GeoUtils.haversineDistanceMeters(lat1: place.lat, lon1: place.lon, lat2: lat, lon2: lon) < Self.samePlaceM { return }
        place = (lat, lon)
        arrivedAt = at
    }

    /// During a pause nobody is being recorded or shared, so only the twelve hours count.
    mutating func paused(_ on: Bool, at: Date) {
        isPaused = on
        place = nil
        arrivedAt = at
    }

    func isOver(at now: Date) -> Bool {
        now.timeIntervalSince(startedAt) >= Self.longest
            || (!isPaused && now.timeIntervalSince(arrivedAt) >= Self.stillLimit)
    }
}
