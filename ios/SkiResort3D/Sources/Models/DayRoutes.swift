import Foundation

/// The route being skied today, as the map page saved it. The app reads only what its shortcut shows.
struct LiveDayRoute: Decodable, Equatable {
    let title: String
    let resortId: String
    /// Milliseconds since 1970. After this the day is over.
    let until: Double
    let now: String
    let next: String

    func isActive(at date: Date) -> Bool {
        date.timeIntervalSince1970 * 1000 < until
    }
}

/// Keeps a copy of the routes planned on the map page. A web view can lose its own storage, and a route
/// planned at home has to be there on the mountain. The page owns the format, so the text is kept as it is.
@MainActor
final class DayRouteStore: ObservableObject {
    @Published private(set) var live: LiveDayRoute?
    private(set) var json: String?

    private static let key = "skiresort3d.ios.dayRoutes.v1"
    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        json = defaults.string(forKey: Self.key)
        live = json.flatMap(Self.readLive)
    }

    func save(_ newJSON: String) {
        guard Self.isStore(newJSON) else { return }
        json = newJSON
        defaults.set(newJSON, forKey: Self.key)
        let newLive = Self.readLive(newJSON)
        if newLive != live { live = newLive }
    }

    private struct Envelope: Decodable {
        let savedAt: Double
    }

    private struct LiveEnvelope: Decodable {
        let live: LiveDayRoute?
    }

    nonisolated static func isStore(_ json: String) -> Bool {
        (try? JSONDecoder().decode(Envelope.self, from: Data(json.utf8))) != nil
    }

    nonisolated static func readLive(_ json: String) -> LiveDayRoute? {
        (try? JSONDecoder().decode(LiveEnvelope.self, from: Data(json.utf8)))?.live
    }
}
