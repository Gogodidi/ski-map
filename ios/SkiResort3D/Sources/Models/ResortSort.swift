import Foundation

/// How the resorts list is ordered. Raw values are shared with Android.
enum ResortSortMode: String, CaseIterable, Identifiable {
    case region
    case recent
    case nearest
    case downloaded
    case name
    case verticalDrop

    var id: String { rawValue }
}

/// The chosen order and the resorts whose map was opened, newest first.
///
/// Kept outside `AppSettings`: its decoder rejects data saved before a field existed, so a new field
/// there would reset everyone's settings on update.
@MainActor
final class ResortSortStore: ObservableObject {
    @Published var mode: ResortSortMode {
        didSet { defaults.set(mode.rawValue, forKey: Self.modeKey) }
    }
    @Published private(set) var recentIds: [String]

    nonisolated static let recentLimit = 20
    private static let modeKey = "skiresort3d.ios.resortSort.v1"
    private static let recentKey = "skiresort3d.ios.recentResorts.v1"
    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        mode = defaults.string(forKey: Self.modeKey).flatMap(ResortSortMode.init(rawValue:)) ?? .region
        recentIds = defaults.stringArray(forKey: Self.recentKey) ?? []
    }

    func markViewed(_ id: String) {
        guard recentIds.first != id else { return }
        recentIds = Self.adding(id, to: recentIds)
        defaults.set(recentIds, forKey: Self.recentKey)
    }

    nonisolated static func adding(_ id: String, to ids: [String], limit: Int = recentLimit) -> [String] {
        Array(([id] + ids.filter { $0 != id }).prefix(limit))
    }
}

extension ResortItem {
    var verticalDropM: Double { topEle - botEle }
}
