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
    let multiReplay: BridgeMultiReplayPayload?

    init(
        id: String,
        resort: ResortItem,
        from: String? = nil,
        replayTrack: ReplayTrackPayload? = nil,
        multiReplay: BridgeMultiReplayPayload? = nil
    ) {
        self.id = id
        self.resort = resort
        self.from = from
        self.replayTrack = replayTrack
        self.multiReplay = multiReplay
    }

    static func == (lhs: ActiveResortSession, rhs: ActiveResortSession) -> Bool {
        lhs.id == rhs.id && lhs.from == rhs.from && lhs.replayTrack == rhs.replayTrack && lhs.multiReplay == rhs.multiReplay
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
    /// Runs and lifts of the ski day that is open in Records.
    @Published private(set) var dayAnalysis: TrackDayAnalysis?
    @Published var savedTracks: [TrackRecord] = []
    @Published var savedRoutes: [RouteRecord] = []
    @Published var showSettings = false
    @Published var showSosSheet = false
    @Published var showWatchSheet = false
    @Published var showArPeakFinder = false
    @Published var showSkiPlanPanel = false
    @Published var planInteractionMode: PlanInteractionMode = .browse
    @Published var skiPlanWaypoints: [RouteWaypoint] = []
    @Published var navigationState = NavigationState()
    @Published var availableUpdate: RemoteIOSVersion?
    @Published var showUpdateAlert = false
    @Published var updateStatusMessage: String?
    @Published var importErrorMessage: String?
    @Published var showReliveMediaPicker = false
    @Published var shareExportItems: [URL]?

    /// Notes of this version, while their sheet is shown.
    @Published var whatsNew: WhatsNewRelease?
    private var wasUpdated: Bool

    let settingsStore: SettingsStore
    let resortSortStore: ResortSortStore
    let packRepository: PackRepository
    let packDownloadManager: PackDownloadManager
    let updateManager: AppUpdateManager
    let database: SkiResortDatabase
    let locationManager: LocationRecordingManager
    let webViewPool: WebViewPool
    let watchSessionManager: WatchSessionManager
    let bleSafetyRope: BleSafetyRopeManager
    let teamBackend: LocalDemoTeamBackend
    let firebaseTeamClient = FirebaseRestTeamClient()
    let reliveExportBridge = ReliveExportBridge()

    private var cancellables = Set<AnyCancellable>()
    private var downloadTasks: [String: Task<Void, Never>] = [:]
    private var firebaseSyncTask: Task<Void, Never>?
    private let myFirebaseUid = "ios-\(UUID().uuidString.prefix(8))"

    var strings: AppStrings {
        settingsStore.strings
    }

    init(
        settingsStore: SettingsStore? = nil,
        resortSortStore: ResortSortStore? = nil,
        packRepository: PackRepository = .shared,
        database: SkiResortDatabase = .shared
    ) {
        // First, before this launch writes anything: an existing manifest means the app ran before.
        self.wasUpdated = WhatsNewHistory.recordLaunch(
            version: AppUpdateManager.currentVersionName,
            hasEarlierData: FileManager.default.fileExists(
                atPath: packRepository.appSupportURL.appendingPathComponent("packs_manifest.json").path
            )
        )
        self.settingsStore = settingsStore ?? SettingsStore()
        self.resortSortStore = resortSortStore ?? ResortSortStore()
        self.packRepository = packRepository
        self.packDownloadManager = PackDownloadManager(repository: packRepository)
        self.updateManager = AppUpdateManager()
        self.database = database
        self.locationManager = LocationRecordingManager(database: database, packRepository: packRepository)
        self.webViewPool = WebViewPool()
        self.watchSessionManager = WatchSessionManager()
        self.bleSafetyRope = BleSafetyRopeManager()
        self.teamBackend = LocalDemoTeamBackend()
        self.catalog = packRepository.loadCatalog()
        self.remoteManifest = packDownloadManager.getCachedManifest()

        recomputeUpdatablePacks()

        self.settingsStore.objectWillChange
            .sink { [weak self] _ in self?.objectWillChange.send() }
            .store(in: &cancellables)

        self.resortSortStore.objectWillChange
            .sink { [weak self] _ in self?.objectWillChange.send() }
            .store(in: &cancellables)

        self.watchSessionManager.$activeSession
            .receive(on: DispatchQueue.main)
            .sink { [weak self] session in
                self?.webViewPool.pushWatchActive(session != nil)
                self?.objectWillChange.send()
            }
            .store(in: &cancellables)

        self.teamBackend.$members
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in
                guard let self else { return }
                self.webViewPool.pushTeammates(self.teamBackend.buildBridgePayloads())
                self.objectWillChange.send()
            }
            .store(in: &cancellables)

        self.locationManager.$userLocation
            .receive(on: DispatchQueue.main)
            .sink { [weak self] loc in
                guard let self else { return }
                self.webViewPool.updateLocation(loc)
                self.bleSafetyRope.updateLocation(loc)
                if let loc {
                    self.teamBackend.updateMyLocation(loc)
                    if self.navigationState.isActive {
                        let next = NavigationEngine.update(state: self.navigationState, location: loc)
                        self.navigationState = next
                        self.syncNavOverlayToWeb()
                    }
                }
            }
            .store(in: &cancellables)

        self.webViewPool.onPageFinished = { [weak self] slot in
            guard let self else { return }
            self.webViewPool.updateLocation(self.locationManager.userLocation, slot: slot)
        }
    }

    func onAppear() {
        locationManager.requestLocationPermission()
        showWhatsNewAfterUpdate()
        Task {
            await loadTracks()
            await loadRoutes()
            // Packs can be published again at any time; the stored copy only serves when offline.
            await refreshRemoteManifest(force: true)
            if AppUpdateManager.isEnabled { await checkForAppUpdate(auto: true) }
        }
    }

    private func showWhatsNewAfterUpdate() {
        guard wasUpdated else { return }
        wasUpdated = false
        Task {
            // A link that launched the app opens its screen first, and then the notes stay away.
            try? await Task.sleep(nanoseconds: 600_000_000)
            guard activeResortSession == nil, pendingPackPrompt == nil,
                  !showSosSheet, !showWatchSheet, !showArPeakFinder, !showSettings, !showUpdateAlert else { return }
            whatsNew = WhatsNewRelease.current
        }
    }

    func handleIncomingURL(_ url: URL) {
        guard url.scheme == "skiresort3d" else { return }
        if whatsNew != nil {
            // The map can't be presented while the notes are still closing.
            whatsNew = nil
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { self.handleIncomingURL(url) }
            return
        }
        if url.host == "resort", let resortId = url.pathComponents.dropFirst().first {
            openResort(id: resortId, from: "deeplink")
        } else if url.host == "explore" {
            selectedTab = .explore
        } else if url.host == "join", let code = url.pathComponents.dropFirst().first {
            joinTeam(code: code)
            selectedTab = .team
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
            // Silent offline fallback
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

    func openResort(
        id: String,
        from: String? = nil,
        replay: ReplayTrackPayload? = nil,
        multiReplay: BridgeMultiReplayPayload? = nil
    ) {
        guard let resort = catalog.resorts.first(where: { $0.id == id }) else { return }
        if packRepository.isPackAvailableOffline(resortId: resort.id) {
            // A plan belongs to the map page it was drawn on. A new page starts without one, so an old
            // panel must not cover the map or replay, or be saved under another resort.
            if activeResortSession?.id != resort.id || replay != nil || multiReplay != nil {
                showSkiPlanPanel = false
                skiPlanWaypoints = []
            }
            webViewPool.pushReplay(replay)
            webViewPool.pushMultiReplay(multiReplay)
            resortSortStore.markViewed(resort.id)
            activeResortSession = ActiveResortSession(
                id: resort.id,
                resort: resort,
                from: from,
                replayTrack: replay,
                multiReplay: multiReplay
            )
        } else {
            pendingPackPrompt = resort
        }
    }

    /// SOS must open on every tap, even if an earlier request was left set without a sheet on screen.
    func presentSos() {
        guard showSosSheet else {
            showSosSheet = true
            return
        }
        showSosSheet = false
        DispatchQueue.main.async { self.showSosSheet = true }
    }

    func startPackDownload(resort: ResortItem, openAfter: Bool = true) {
        downloadTasks[resort.id]?.cancel()
        downloadTasks[resort.id] = Task {
            do {
                try await packDownloadManager.downloadPack(resortId: resort.id) { [weak self] status in
                    self?.downloadStatuses[resort.id] = status
                }
                remoteManifest = packDownloadManager.getCachedManifest() ?? remoteManifest
                refreshCatalog()
                if pendingPackPrompt?.id == resort.id {
                    pendingPackPrompt = nil
                }
                // Do not pull the map up over SOS, the safety watch, AR or settings.
                if openAfter, !showSosSheet, !showWatchSheet, !showArPeakFinder, !showSettings {
                    openResort(id: resort.id, from: "list")
                }
            } catch is CancellationError {
                // Status is already .idle
            } catch {
                downloadStatuses[resort.id] = .error(strings.packDownloadError(error))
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

    // MARK: - Tracks & File Import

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
        MotionLog.delete(trackId: id)
        await loadTracks()
    }

    func importTrackFile(url: URL) {
        Task {
            do {
                let imported = try TrackFileImporter.importFile(at: url, activityType: settingsStore.settings.defaultActivityType.rawValue)
                await database.upsertTrack(imported.track)
                for pt in imported.points {
                    await database.insertPoint(pt)
                }
                await database.replaceSegments(trackId: imported.track.id, segments: imported.segments)
                await loadTracks()
            } catch {
                importErrorMessage = error.localizedDescription
            }
        }
    }

    // MARK: - Routes & Ski Plan

    func loadRoutes() async {
        savedRoutes = await database.fetchRoutes()
    }

    func deleteRoute(id: String) async {
        await database.deleteRoute(id: id)
        await loadRoutes()
    }

    func updateSkiPlanFromWeb(json: String) {
        guard let data = json.data(using: .utf8),
              let parsed = try? JSONDecoder().decode([RouteWaypoint].self, from: data) else { return }
        skiPlanWaypoints = parsed
    }

    func importSkiPlanFromWeb(title: String, json: String) {
        updateSkiPlanFromWeb(json: json)
        saveCurrentSkiPlan(title: title)
    }

    func setPlanMode(_ mode: PlanInteractionMode) {
        planInteractionMode = mode
        webViewPool.setPlanInteractionMode(mode)
    }

    func sendSkiPlanAction(_ action: String) {
        webViewPool.sendSkiPlanAction(action)
    }

    func saveCurrentSkiPlan(title: String? = nil) {
        guard skiPlanWaypoints.count >= 2 else { return }
        let metrics = NavigationEngine.estimateRouteMetrics(waypoints: skiPlanWaypoints, activityType: "ski")
        let routeTitle = (title?.isEmpty == false ? title! : nil)
            ?? activeResortSession.map { "\($0.resort.localizedName(for: settingsStore.settings.language.resolvedCode)) Plan" }
            ?? "Ski Plan"
        let route = RouteRecord(
            id: UUID().uuidString,
            title: routeTitle,
            activityType: "ski",
            resortId: activeResortSession?.resort.id,
            waypointsJson: RouteRecord.encodeWaypoints(skiPlanWaypoints),
            totalDistance3dM: metrics.totalDistance3dM,
            ascentM: metrics.ascentM,
            descentM: metrics.descentM,
            verticalDropM: metrics.verticalDropM,
            estimatedDurationSec: metrics.estimatedDurationSec,
            createdAtMs: Int64(Date().timeIntervalSince1970 * 1000)
        )
        Task {
            await database.upsertRoute(route)
            await loadRoutes()
        }
    }

    func startNavigation(route: RouteRecord) {
        let wps = route.waypoints
        guard !wps.isEmpty else { return }
        navigationState = NavigationEngine.start(route: route, waypoints: wps)
        if let loc = locationManager.userLocation {
            navigationState = NavigationEngine.update(state: navigationState, location: loc)
        }
        syncNavOverlayToWeb()
        if let rid = route.resortId {
            openResort(id: rid, from: "nav")
        } else {
            selectedTab = .explore
        }
    }

    func advanceNavigationWaypoint() {
        navigationState = NavigationEngine.advanceWaypoint(state: navigationState)
        syncNavOverlayToWeb()
    }

    func stopNavigation() {
        navigationState = NavigationEngine.stop()
        webViewPool.pushNavigationRoute(nil)
    }

    private func syncNavOverlayToWeb() {
        guard navigationState.isActive, let route = navigationState.route else {
            webViewPool.pushNavigationRoute(nil)
            return
        }
        webViewPool.pushNavigationRoute(
            BridgeNavOverlayPayload(
                routeId: route.id,
                title: route.title,
                activityType: route.activityType,
                waypoints: navigationState.waypoints,
                activeWaypointIndex: navigationState.targetIndex
            )
        )
    }

    // MARK: - Relive Projects

    func saveReliveProjectFromWeb(json: String) {
        let obj = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: Any]
        let id = (obj?["id"] as? String) ?? UUID().uuidString
        let title = (obj?["title"] as? String) ?? "3D Replay Project"
        let record = ReliveProjectRecord(
            id: id,
            title: title,
            payloadJson: json,
            updatedAtMs: Int64(Date().timeIntervalSince1970 * 1000)
        )
        Task { await database.upsertReliveProject(record) }
    }

    func deleteReliveProjectFromWeb(id: String) {
        guard !id.isEmpty else { return }
        Task { await database.deleteReliveProject(id: id) }
    }

    func handleReliveExportStart(_ metaJson: String) {
        reliveExportBridge.start(metaJson: metaJson)
    }

    func handleReliveExportChunk(_ base64Chunk: String) {
        reliveExportBridge.appendBase64Chunk(base64Chunk)
    }

    func handleReliveExportFinish() {
        if let result = reliveExportBridge.finish(), !result.files.isEmpty {
            shareExportItems = result.files
        }
    }

    func handlePickedReliveMedia(data: Data, filename: String, kind: String) {
        let safeName = ReliveExportBridge.sanitizeFileName(filename, fallback: "media.bin")
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        let dir = caches.appendingPathComponent("relive-media", isDirectory: true)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let fileURL = dir.appendingPathComponent(safeName)
            try data.write(to: fileURL, options: .atomic)
            let localURL = "skiresort://app/relive-media/\(safeName)"
            webViewPool.pushPickedReliveMedia(url: localURL, kind: kind, filename: safeName)
        } catch {
            importErrorMessage = error.localizedDescription
        }
    }

    // MARK: - Team

    func createTeam(name: String) {
        let room = teamBackend.createRoom(name: name, myName: "Me", location: locationManager.userLocation)
        webViewPool.pushTeammates(teamBackend.buildBridgePayloads())
        startFirebaseSyncIfConfigured(teamId: room.inviteCode)
    }

    func joinTeam(code: String) {
        guard !code.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        let room = teamBackend.joinRoom(code: code, myName: "Me", location: locationManager.userLocation)
        webViewPool.pushTeammates(teamBackend.buildBridgePayloads())
        startFirebaseSyncIfConfigured(teamId: room.inviteCode)
    }

    func leaveTeam() {
        let oldCode = teamBackend.activeRoom?.inviteCode
        firebaseSyncTask?.cancel()
        firebaseSyncTask = nil
        if let code = oldCode {
            let dbURL = settingsStore.settings.firebaseDatabaseURL
            let token = settingsStore.settings.firebaseAuthToken
            if !dbURL.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                let uid = myFirebaseUid
                Task {
                    try? await firebaseTeamClient.deleteMyLocation(baseURL: dbURL, teamId: code, uid: uid, authToken: token)
                }
            }
        }
        teamBackend.leaveRoom()
        webViewPool.pushTeammates([])
    }

    private func startFirebaseSyncIfConfigured(teamId: String) {
        firebaseSyncTask?.cancel()
        let dbURL = settingsStore.settings.firebaseDatabaseURL.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !dbURL.isEmpty else { return }
        let authToken = settingsStore.settings.firebaseAuthToken
        let uid = myFirebaseUid
        firebaseSyncTask = Task { [weak self] in
            while !Task.isCancelled {
                guard let self else { break }
                if let loc = self.locationManager.userLocation {
                    let payload = FirebaseLiveLocation(
                        uid: uid,
                        displayName: "iOS",
                        colorHex: "#00B4D8",
                        lat: loc.lat,
                        lon: loc.lon,
                        ele: loc.ele,
                        headingDeg: loc.heading,
                        speedMps: nil,
                        updatedAtMs: Int64(Date().timeIntervalSince1970 * 1000)
                    )
                    try? await self.firebaseTeamClient.putMyLocation(baseURL: dbURL, teamId: teamId, location: payload, authToken: authToken)
                }
                if let remote = try? await self.firebaseTeamClient.fetchLocations(baseURL: dbURL, teamId: teamId, authToken: authToken) {
                    let peers = remote.filter { $0.uid != uid }.map { m in
                        BridgeTeammatePayload(
                            id: m.uid,
                            name: m.displayName,
                            color: m.colorHex,
                            lat: m.lat,
                            lon: m.lon,
                            ele: m.ele,
                            heading: m.headingDeg,
                            updatedAt: m.updatedAtMs
                        )
                    }
                    if !peers.isEmpty {
                        self.webViewPool.pushTeammates(peers)
                    }
                }
                try? await Task.sleep(nanoseconds: 5_000_000_000)
            }
        }
    }

    func launchTeamMultiReplay() {
        guard let payload = teamBackend.buildDemoMultiReplay() else { return }
        let targetResort = activeResortSession?.resort.id ?? nearestResort()?.resort.id ?? catalog.resorts.first?.id
        if let rid = targetResort {
            openResort(id: rid, from: "multi-replay", multiReplay: payload)
        }
    }

    // MARK: - Recording & Replay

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

    /// Splits a ski day into runs and lifts, and saves the corrected totals when they changed.
    func analyzeDay(track: TrackRecord, points: [TrackPoint]) async {
        if dayAnalysis?.trackId == track.id { return }
        let repository = packRepository
        let (computed, turns) = await Task.detached(priority: .userInitiated) {
            let computed = TrackAnalysisService.compute(track: track, points: points, repository: repository)
            return (computed, TrackAnalysisService.turns(track: track, points: points, analysis: computed.analysis))
        }.value
        guard let analysis = computed.analysis else { return }
        dayAnalysis = TrackDayAnalysis(
            trackId: track.id, points: points, elevations: computed.filteredElevations, analysis: analysis,
            turns: turns
        )
        // Deleted while this ran: saving would bring the track back.
        guard computed.updatedTrack != track, savedTracks.contains(where: { $0.id == track.id }) else { return }
        await database.upsertTrack(computed.updatedTrack)
        await database.replaceSegments(trackId: track.id, segments: computed.segments)
        await loadTracks()
    }

    /// The whole recording, or only one run of it.
    func launchReplay(trackId: String, run: RideLeg? = nil) async {
        guard let track = savedTracks.first(where: { $0.id == trackId }) else { return }
        var points = await database.fetchPoints(trackId: trackId)
        var segments = await database.fetchSegments(trackId: trackId)
        if let run {
            points = points.filter { $0.timestampMs >= run.startTimeMs && $0.timestampMs <= run.endTimeMs }
            segments = []
        }
        // One run is drawn with its turns; a whole day would have too many points for the map.
        let path = run.flatMap { dayAnalysis?.trackId == trackId ? dayAnalysis?.turns[$0.runNumber]?.path : nil }
        guard !points.isEmpty else { return }
        let payload = ReplayTrackPayload.build(
            track: track, points: points, segments: segments, path: path,
            summary: .of(track: track, analysis: dayAnalysis?.trackId == trackId ? dayAnalysis?.analysis : nil, run: run)
        )

        let targetResortId: String? = track.resortId ?? GeoUtils.findNearestResort(
            lat: points[0].lat,
            lon: points[0].lon,
            resorts: catalog.resorts
        )?.resort.id

        if let rid = targetResortId {
            openResort(id: rid, from: "replay", replay: payload)
        }
    }

    // MARK: - Updates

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
