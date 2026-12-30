import Foundation
import Combine
import SwiftUI

enum MainTab: Hashable {
    case resorts
    case explore
    case records
    case team
}

struct ActiveResortSession: Identifiable, Equatable {
    let id: String
    let resort: ResortItem
    let from: String?
    let replayTrack: ReplayTrackPayload?

    static func == (lhs: ActiveResortSession, rhs: ActiveResortSession) -> Bool {
        lhs.id == rhs.id && lhs.from == rhs.from && lhs.replayTrack == rhs.replayTrack
    }
}

@MainActor
final class MainViewModel: ObservableObject {
    @Published var selectedTab: MainTab = .resorts
    @Published var catalog: IOSResortCatalog
    @Published var remoteManifest: RemotePacksManifest?
    @Published var downloadStatuses: [String: PackDownloadStatus] = [:]
    @Published var updatablePackIds: Set<String> = []
    @Published var pendingPackPrompt: ResortItem?
    @Published var activeResortSession: ActiveResortSession?
    @Published var savedTracks: [TrackRecord] = []
    @Published var showSettings = false
    @Published var availableUpdate: RemoteIOSVersion?
    @Published var showUpdateAlert = false
    @Published var updateStatusMessage: String?

    let settingsStore: SettingsStore
    let packRepository: PackRepository
    let packDownloadManager: PackDownloadManager
    let updateManager: AppUpdateManager
    let database: SkiResortDatabase
    let locationManager: LocationRecordingManager
    let webViewPool: WebViewPool

    private var cancellables = Set<AnyCancellable>()
    private var downloadTasks: [String: Task<Void, Never>] = [:]

    var strings: AppStrings {
        settingsStore.strings
    }

    init(
        settingsStore: SettingsStore? = nil,
        packRepository: PackRepository = .shared,
        database: SkiResortDatabase = .shared
    ) {
        self.settingsStore = settingsStore ?? SettingsStore()
        self.packRepository = packRepository
        self.packDownloadManager = PackDownloadManager(repository: packRepository)
        self.updateManager = AppUpdateManager()
        self.database = database
        self.locationManager = LocationRecordingManager(database: database, packRepository: packRepository)
        self.webViewPool = WebViewPool()
        self.catalog = packRepository.loadCatalog()
        self.remoteManifest = packDownloadManager.getCachedManifest()

        recomputeUpdatablePacks()

        self.settingsStore.objectWillChange
            .sink { [weak self] _ in self?.objectWillChange.send() }
            .store(in: &cancellables)

        locationManager.$userLocation
            .receive(on: DispatchQueue.main)
            .sink { [weak self] loc in
                self?.webViewPool.updateLocation(loc)
            }
            .store(in: &cancellables)

        webViewPool.onPageFinished = { [weak self] slot in
            guard let self else { return }
            self.webViewPool.updateLocation(self.locationManager.userLocation, slot: slot)
        }
    }

    func onAppear() {
        locationManager.requestLocationPermission()
        Task {
            await loadTracks()
            await refreshRemoteManifest(force: false)
            await checkForAppUpdate(auto: true)
        }
    }

    func handleIncomingURL(_ url: URL) {
        guard url.scheme == "skiresort3d" else { return }
        if url.host == "resort", let resortId = url.pathComponents.dropFirst().first {
            openResort(id: resortId, from: "deeplink")
        } else if url.host == "explore" {
            selectedTab = .explore
        }
    }

    func refreshCatalog() {
        catalog = packRepository.loadCatalog(forceRefresh: true)
        recomputeUpdatablePacks()
    }

    func refreshRemoteManifest(force: Bool) async {
        do {
            let manifest = try await packDownloadManager.fetchManifest(forceRefresh: force)
            remoteManifest = manifest
            recomputeUpdatablePacks()
        } catch {
            // Silent offline fallback: keep cached manifest
        }
    }

    func recomputeUpdatablePacks() {
        guard let manifest = remoteManifest else {
            updatablePackIds = []
            return
        }
        var updatable = Set<String>()
        for resort in catalog.resorts {
            if packDownloadManager.hasUpdateAvailable(resortId: resort.id, manifest: manifest) {
                updatable.insert(resort.id)
            }
        }
        updatablePackIds = updatable
    }

    func nearestResort() -> (resort: ResortItem, distanceKm: Double)? {
        guard let loc = locationManager.userLocation else { return nil }
        return GeoUtils.findNearestResort(lat: loc.lat, lon: loc.lon, resorts: catalog.resorts)
    }

    func openResort(id: String, from: String? = nil, replay: ReplayTrackPayload? = nil) {
        guard let resort = catalog.resorts.first(where: { $0.id == id }) else { return }
        if packRepository.isPackAvailableOffline(resortId: resort.id) {
            webViewPool.pushReplay(replay)
            activeResortSession = ActiveResortSession(id: resort.id, resort: resort, from: from, replayTrack: replay)
        } else {
            pendingPackPrompt = resort
        }
    }

    func startPackDownload(resort: ResortItem, openAfter: Bool = true) {
        downloadTasks[resort.id]?.cancel()
        downloadTasks[resort.id] = Task {
            do {
                try await packDownloadManager.downloadPack(resortId: resort.id) { [weak self] status in
                    self?.downloadStatuses[resort.id] = status
                }
                refreshCatalog()
                if pendingPackPrompt?.id == resort.id {
                    pendingPackPrompt = nil
                }
                if openAfter {
                    openResort(id: resort.id, from: "list")
                }
            } catch {
                // Status already updated to .error
            }
        }
    }

    func cancelPackDownload(resortId: String) {
        downloadTasks[resortId]?.cancel()
        downloadTasks[resortId] = nil
        downloadStatuses[resortId] = .idle
    }

    func deletePack(resortId: String) {
        _ = packDownloadManager.deleteDownloadedPack(resortId: resortId)
        refreshCatalog()
    }

    func loadTracks() async {
        savedTracks = await database.fetchTracks()
    }

    func fetchTrackPoints(trackId: String) async -> [TrackPoint] {
        await database.fetchPoints(trackId: trackId)
    }

    func fetchTrackSegments(trackId: String) async -> [TrackSegment] {
        await database.fetchSegments(trackId: trackId)
    }

    func deleteTrack(id: String) async {
        await database.deleteTrack(id: id)
        await loadTracks()
    }

    func startRecording(activityType: RecordingActivityType) {
        let resort = activeResortSession?.resort
        locationManager.startRecording(
            activityType: activityType,
            resortId: resort?.id,
            resortTitle: resort?.localizedName(for: settingsStore.settings.language.resolvedCode),
            powerMode: settingsStore.settings.powerMode
        )
    }

    func stopRecording() async {
        _ = await locationManager.stopRecording()
        await loadTracks()
    }

    func launchReplay(track: TrackRecord) async {
        let points = await database.fetchPoints(trackId: track.id)
        let segments = await database.fetchSegments(trackId: track.id)
        guard !points.isEmpty else { return }
        let payload = ReplayTrackPayload.build(track: track, points: points, segments: segments)

        let targetResortId: String? = track.resortId ?? GeoUtils.findNearestResort(
            lat: points[0].lat,
            lon: points[0].lon,
            resorts: catalog.resorts
        )?.resort.id

        if let rid = targetResortId {
            openResort(id: rid, from: "replay", replay: payload)
        }
    }

    func checkForAppUpdate(auto: Bool) async {
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        if auto && (nowMs - settingsStore.settings.lastUpdateCheckAtMs) < AppUpdateManager.autoCheckIntervalMs {
            return
        }
        settingsStore.settings.lastUpdateCheckAtMs = nowMs
        do {
            let remote = try await updateManager.fetchLatestVersion()
            let currentBuild = AppUpdateManager.currentBuildNumber
            if AppUpdateManager.isUpdateAvailable(remote: remote, currentBuildNumber: currentBuild) {
                if auto && remote.buildNumber == settingsStore.settings.skippedUpdateBuildNumber {
                    return
                }
                availableUpdate = remote
                showUpdateAlert = true
                updateStatusMessage = nil
            } else if !auto {
                updateStatusMessage = strings.upToDate
            }
        } catch {
            if !auto {
                updateStatusMessage = error.localizedDescription
            }
        }
    }

    func skipCurrentUpdate() {
        if let build = availableUpdate?.buildNumber {
            settingsStore.settings.skippedUpdateBuildNumber = build
        }
        showUpdateAlert = false
    }

    func openUpdateReleasePage() {
        guard let update = availableUpdate else { return }
        let candidate = !update.releaseUrl.isEmpty ? update.releaseUrl : update.ipaUrl
        if AppUpdateManager.isTrustedURL(candidate), let url = URL(string: candidate) {
            UIApplication.shared.open(url)
        }
    }

    func estimatedPackSizeText(resortId: String) -> String? {
        guard let entry = remoteManifest?.packs[resortId] else { return nil }
        return UnitFormatter.formatBytes(entry.sizeBytes)
    }

    func totalOfflineStorageText() -> String {
        UnitFormatter.formatBytes(packRepository.totalDownloadedBytes())
    }
}
