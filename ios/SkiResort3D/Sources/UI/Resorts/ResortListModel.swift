import Foundation
import os

/// One download state for list rows, the trip card and the download sheet (DESIGN 5.8).
/// Priority: downloading → extracting → failed → update available → offline → not downloaded.
enum ResortPackState: Equatable {
    case notDownloaded
    case downloading(progress: Double, downloadedBytes: Int64, totalBytes: Int64)
    case extracting
    case failed(message: String)
    case updatable
    case offline

    static func resolve(status: PackDownloadStatus, isUpdatable: Bool, isOffline: Bool) -> ResortPackState {
        switch status {
        case .downloading(let progress, let downloaded, let total):
            return .downloading(progress: progress, downloadedBytes: downloaded, totalBytes: total)
        case .extracting:
            return .extracting
        case .error(let message):
            return .failed(message: message)
        case .idle:
            if isUpdatable { return .updatable }
            if isOffline { return .offline }
            return .notDownloaded
        }
    }

    /// Whole percent for "下載中 42%".
    static func percent(_ progress: Double) -> Int {
        Int((min(max(progress, 0), 1) * 100).rounded(.down))
    }
}

/// Which resorts open offline and which have a user-downloaded pack (deletable).
/// Computed once per catalog change instead of hitting the file system for every row on every progress tick.
struct ResortPackAvailability: Equatable {
    var offline: Set<String> = []
    var downloaded: Set<String> = []

    init() {}

    init(resortIds: [String], isOffline: (String) -> Bool, isDownloaded: (String) -> Bool) {
        for id in resortIds {
            if isOffline(id) { offline.insert(id) }
            if isDownloaded(id) { downloaded.insert(id) }
        }
    }
}

/// Keeps the last availability snapshot and recomputes it only when the catalog changes.
@MainActor
final class ResortPackAvailabilityCache: ObservableObject {
    private var lastCatalog: IOSResortCatalog?
    private var snapshot = ResortPackAvailability()

    /// Forces a recompute on the next read. Call on every catalog assignment: deleting or updating a
    /// downloaded copy of a bundled pack leaves the catalog equal but changes `downloaded`.
    func invalidate() {
        lastCatalog = nil
    }

    func availability(for catalog: IOSResortCatalog, repository: PackRepository) -> ResortPackAvailability {
        if lastCatalog != catalog {
            lastCatalog = catalog
            snapshot = ResortPackAvailability(
                resortIds: catalog.resorts.map(\.id),
                isOffline: { repository.isPackAvailableOffline(resortId: $0) },
                isDownloaded: { repository.isPackDownloaded(resortId: $0) }
            )
        }
        return snapshot
    }
}

struct ResortListSection: Equatable, Identifiable {
    enum Kind: Equatable {
        case region(PrefectureItem)
        case recent
        case others
        case downloaded
        case notDownloaded
        case all
    }

    let kind: Kind
    let resorts: [ResortItem]

    var id: String {
        switch kind {
        case .region(let prefecture): return prefecture.id
        case .recent: return "sort.recent"
        case .others: return "sort.others"
        case .downloaded: return "sort.downloaded"
        case .notDownloaded: return "sort.notDownloaded"
        case .all: return "sort.all"
        }
    }
}

/// What the chosen order needs besides the catalog.
struct ResortSortContext {
    var mode: ResortSortMode = .region
    /// Newest first.
    var recentIds: [String] = []
    var offlineIds: Set<String> = []
    /// Where distances are measured from; nil until the location is known.
    var origin: (lat: Double, lon: Double)?
    var languageCode: String = "en"

    func distanceKm(to resort: ResortItem) -> Double? {
        origin.map { GeoUtils.haversineDistanceKm(lat1: $0.lat, lon1: $0.lon, lat2: resort.lat, lon2: resort.lon) }
    }
}

/// What the resorts list shows, following NATIVE-SCREENS section 1 (rules 1–4 and 6). Pure; no UI.
struct ResortListLayout: Equatable {
    /// The "This Trip" card resort, or nil when the card is hidden.
    let tripResort: ResortItem?
    /// Region sections in catalog order, or the sections of the chosen order, without the trip resort while the card is shown.
    let sections: [ResortListSection]
    /// Whether the separate "Nearest resort" row is shown.
    let showsNearestRow: Bool
    /// Distance to show on the trip card when the nearest resort is the trip resort.
    let tripDistanceKm: Double?
    /// Set when `tripResortId` is configured but not in the catalog (rule 2), for logging.
    let missingTripId: String?

    static func build(
        catalog: IOSResortCatalog,
        searchText: String,
        tripResortId: String?,
        nearest: (id: String, distanceKm: Double)?,
        sort: ResortSortContext = ResortSortContext()
    ) -> ResortListLayout {
        let isSearching = !searchText.isEmpty

        var trip: ResortItem?
        var missing: String?
        if let tripResortId {
            if let found = catalog.resorts.first(where: { $0.id == tripResortId }) {
                trip = isSearching ? nil : found
            } else {
                missing = tripResortId
            }
        }

        let filtered = catalog.resorts.filter { resort in
            resort.id != trip?.id && resort.matchesSearch(searchText)
        }
        let grouped = Dictionary(grouping: filtered, by: { $0.regionName })
        let regionSections = catalog.prefectures.compactMap { pref -> ResortListSection? in
            guard let resorts = grouped[pref.regionName], !resorts.isEmpty else { return nil }
            return ResortListSection(kind: .region(pref), resorts: resorts)
        }

        let sections = sort.mode == .region
            ? regionSections
            : sortedSections(regionSections.flatMap(\.resorts), sort: sort)

        var showsNearest = false
        var tripDistance: Double?
        if !isSearching, let nearest {
            if let trip, trip.id == nearest.id {
                tripDistance = nearest.distanceKm
            } else {
                // The other orders are one list, where an extra row on top would look like the first result.
                showsNearest = sort.mode == .region
            }
        }
        if let trip, sort.mode == .nearest {
            tripDistance = sort.distanceKm(to: trip)
        }

        return ResortListLayout(
            tripResort: trip,
            sections: sections,
            showsNearestRow: showsNearest,
            tripDistanceKm: tripDistance,
            missingTripId: missing
        )
    }

    /// `resorts` is in region order, and ties keep that order. Empty sections are left out.
    private static func sortedSections(_ resorts: [ResortItem], sort: ResortSortContext) -> [ResortListSection] {
        let sections: [ResortListSection]
        switch sort.mode {
        case .region:
            sections = [ResortListSection(kind: .all, resorts: resorts)]
        case .recent:
            let byId = Dictionary(resorts.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
            let recentIds = Set(sort.recentIds)
            sections = [
                ResortListSection(kind: .recent, resorts: sort.recentIds.compactMap { byId[$0] }),
                ResortListSection(kind: .others, resorts: resorts.filter { !recentIds.contains($0.id) }),
            ]
        case .downloaded:
            sections = [
                ResortListSection(kind: .downloaded, resorts: resorts.filter { sort.offlineIds.contains($0.id) }),
                ResortListSection(kind: .notDownloaded, resorts: resorts.filter { !sort.offlineIds.contains($0.id) }),
            ]
        case .nearest:
            let sorted = sort.origin == nil
                ? resorts
                : stableSort(resorts, key: { sort.distanceKm(to: $0) ?? .infinity }, by: <)
            sections = [ResortListSection(kind: .all, resorts: sorted)]
        case .name:
            let locale = Locale(identifier: sort.languageCode)
            let sorted = stableSort(resorts, key: { $0.localizedName(for: sort.languageCode) }) { a, b in
                a.compare(b, options: [.caseInsensitive, .numeric], range: nil, locale: locale) == .orderedAscending
            }
            sections = [ResortListSection(kind: .all, resorts: sorted)]
        case .verticalDrop:
            sections = [ResortListSection(kind: .all, resorts: stableSort(resorts, key: \.verticalDropM, by: >))]
        }
        return sections.filter { !$0.resorts.isEmpty }
    }

    private static func stableSort<Key>(
        _ resorts: [ResortItem],
        key: (ResortItem) -> Key,
        by areInOrder: (Key, Key) -> Bool
    ) -> [ResortItem] {
        resorts.enumerated()
            .map { (offset: $0.offset, key: key($0.element), resort: $0.element) }
            .sorted { a, b in
                if areInOrder(a.key, b.key) { return true }
                if areInOrder(b.key, a.key) { return false }
                return a.offset < b.offset
            }
            .map { $0.resort }
    }

    static func == (lhs: ResortListLayout, rhs: ResortListLayout) -> Bool {
        lhs.tripResort == rhs.tripResort
            && lhs.sections == rhs.sections
            && lhs.showsNearestRow == rhs.showsNearestRow
            && lhs.tripDistanceKm == rhs.tripDistanceKm
            && lhs.missingTripId == rhs.missingTripId
    }
}

enum ResortTripLog {
    private static let logger = Logger(subsystem: "SkiResort3D", category: "TripConfig")
    @MainActor private static var loggedIds = Set<String>()

    /// Logs a configured trip id that is missing from the catalog, once per id per launch.
    @MainActor
    static func reportMissing(_ id: String?) {
        guard let id, !loggedIds.contains(id) else { return }
        loggedIds.insert(id)
        logger.error("TripConfig.currentTripResortId \(id, privacy: .public) is not in the catalog; trip card hidden")
    }
}

/// Download events worth announcing to VoiceOver (DESIGN 7.2): extracting → idle is a finished download,
/// entering an error is a failure. downloading → idle is a cancel and is not announced.
enum ResortDownloadEvent: Equatable {
    case finished(resortId: String)
    case failed(resortId: String)

    static func events(
        old: [String: PackDownloadStatus],
        new: [String: PackDownloadStatus]
    ) -> [ResortDownloadEvent] {
        new.keys.sorted().compactMap { id in
            guard let status = new[id] else { return nil }
            let previous = old[id] ?? .idle
            switch (previous, status) {
            case (.extracting, .idle):
                return .finished(resortId: id)
            case (.error, .error):
                return nil
            case (_, .error):
                return .failed(resortId: id)
            default:
                return nil
            }
        }
    }
}
