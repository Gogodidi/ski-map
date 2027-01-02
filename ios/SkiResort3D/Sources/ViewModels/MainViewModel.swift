import Foundation
import UserNotifications
import Combine
import SwiftUI

enum MainTab: Hashable {
    case resorts
    case trips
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
    @Published var activeResortSession: ActiveResortSession? {
        didSet {
            guard activeResortSession == nil else { return }
            lodgingPick = nil
            webViewPool.mapRequest = nil
        }
    }
    private var lodgingPick: LodgingPick?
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
    /// Title of the record that already holds the file someone imported again.
    @Published var alreadyImportedTitle: String?
    /// Whether that record got the parts it lacked.
    private(set) var alreadyImportedGotMore = false
    @Published var showReliveMediaPicker = false
    @Published var showTeamProfile = false
    /// Name and avatar are asked for before anything else, once. The rest of the app opens after it.
    @Published private(set) var profileSetupOpen: Bool
    private var urlAfterSetup: URL?
    /// An invitation that arrived while the map was open.
    private var urlAfterMap: URL?
    /// A recording was not started, because it would stay empty.
    @Published var showRecordingLocationDenied = false
    /// Starts once the user has answered the location prompt.
    private var pendingRecording: RecordingActivityType?
    /// An invite code from a link, waiting for the user to agree: joining shares their position.
    @Published var invitedTeamCode: String?
    private var pendingTeamEntry: PendingTeamEntry?
    @Published var shareExportItems: [URL]?

    /// Notes of this version, while their sheet is shown.
    @Published var whatsNew: WhatsNewRelease?
    private var wasUpdated: Bool

    let settingsStore: SettingsStore
    let resortSortStore: ResortSortStore
    let dayRouteStore: DayRouteStore
    let packRepository: PackRepository
    let packDownloadManager: PackDownloadManager
    let updateManager: AppUpdateManager
    let database: SkiResortDatabase
    let garmin: GarminConnect
    let locationManager: LocationRecordingManager
    let liveActivity: RecordingLiveActivity
    let webViewPool: WebViewPool
    let watchSessionManager: WatchSessionManager
    let familyWatch: FamilyWatchSharing
    let bleSafetyRope: BleSafetyRopeManager
    let teamBackend: LiveTeamBackend
    let trips: TripsModel
    let meetupFlow = MeetupFlow()
    let reliveExportBridge = ReliveExportBridge()

    private var cancellables = Set<AnyCancellable>()
    private var downloadTasks: [String: Task<Void, Never>] = [:]

    var strings: AppStrings {
        settingsStore.strings
    }

    init(
        settingsStore: SettingsStore? = nil,
        resortSortStore: ResortSortStore? = nil,
        dayRouteStore: DayRouteStore? = nil,
        packRepository: PackRepository = .shared,
        database: SkiResortDatabase = .shared,
        teamBackend: LiveTeamBackend? = nil,
        familyWatch: FamilyWatchSharing? = nil,
        trips: TripsModel? = nil
    ) {
        // First, before this launch writes anything: an existing manifest means the app ran before.
        self.wasUpdated = WhatsNewHistory.recordLaunch(
            release: AppUpdateManager.currentRelease,
            hasEarlierData: FileManager.default.fileExists(
                atPath: packRepository.appSupportURL.appendingPathComponent("packs_manifest.json").path
            )
        )
        self.settingsStore = settingsStore ?? SettingsStore()
        self.resortSortStore = resortSortStore ?? ResortSortStore()
        self.dayRouteStore = dayRouteStore ?? DayRouteStore()
        self.packRepository = packRepository
        self.packDownloadManager = PackDownloadManager(repository: packRepository)
        self.updateManager = AppUpdateManager()
        self.database = database
        let locationManager = LocationRecordingManager(database: database, packRepository: packRepository)
        self.locationManager = locationManager
        self.garmin = GarminConnect(importer: GarminImporter(
            database: database, repository: packRepository,
            recordingSince: { [weak locationManager] in locationManager?.activeTrack?.startTimeMs }
        ))
        self.liveActivity = RecordingLiveActivity(location: self.locationManager, settings: self.settingsStore)
        self.webViewPool = WebViewPool()
        self.watchSessionManager = WatchSessionManager()
        self.familyWatch = familyWatch ?? FamilyWatchSharing()
        self.bleSafetyRope = BleSafetyRopeManager()
        let team = teamBackend ?? LiveTeamBackend()
        self.teamBackend = team
        self.trips = trips ?? TripsModel(team: team)
        self.profileSetupOpen = team.profile.trimmedName.isEmpty || !team.profile.hasAvatar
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
                self?.familyWatch.follow(session)
                self?.objectWillChange.send()
            }
            .store(in: &cancellables)

        self.garmin.onAdded = { [weak self] in await self?.loadTracks() }

        // Also while a link still has to be turned off: otherwise iOS stops the app before there is a connection.
        self.familyWatch.$needsBackground
            .removeDuplicates()
            .receive(on: DispatchQueue.main)
            .sink { [weak self] sharing in self?.locationManager.setFamilySharing(sharing) }
            .store(in: &cancellables)

        // Family must not wait for positions that iOS will never give.
        Publishers.CombineLatest(self.locationManager.$authorizationStatus, self.familyWatch.$link)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] status, link in
                guard link != nil else { return }
                if status == .notDetermined { self?.locationManager.requestLocationPermission() }
                if status == .denied || status == .restricted { self?.familyWatch.stopWithoutLocation() }
            }
            .store(in: &cancellables)

        self.teamBackend.onSharingChanged = { [weak self] on in
            self?.locationManager.setTeamSharing(on)
        }

        self.locationManager.$authorizationStatus
            .receive(on: DispatchQueue.main)
            .sink { [weak self] status in
                guard let self, status != .notDetermined, let activity = self.pendingRecording else { return }
                self.pendingRecording = nil
                self.startRecording(activityType: activity)
            }
            .store(in: &cancellables)

        // The team sees where I am while I record, and only then.
        self.locationManager.$recordingState
            .removeDuplicates()
            .receive(on: DispatchQueue.main)
            .sink { [weak self] state in self?.teamBackend.setRecording(state) }
            .store(in: &cancellables)
        self.locationManager.onForgotten = { [weak self] in self?.endForgottenRecording() }

        // Bluetooth goes with it, for where there is no signal. The system asks for permission with the first start.
        Publishers.CombineLatest3(self.teamBackend.$isSharing, self.teamBackend.$rope, self.teamBackend.$isSos)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] sharing, rope, sos in self?.keepRopeInStep(sharing: sharing, rope: rope, sos: sos) }
            .store(in: &cancellables)
        self.bleSafetyRope.nameOf = { [weak self] slot in
            self?.teamBackend.members.first { $0.slot == slot }?.name
        }
        self.bleSafetyRope.$peers
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in
                // When it stops there are no peers any more, but what they last said stays true.
                guard let self, self.bleSafetyRope.isActive else { return }
                self.teamBackend.setNearby(self.bleSafetyRope.reports)
            }
            .store(in: &cancellables)
        Publishers.CombineLatest(self.teamBackend.$members, self.teamBackend.$photos)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in
                guard let self else { return }
                self.webViewPool.pushTeammates(self.teamBackend.buildBridgePayloads())
                self.objectWillChange.send()
            }
            .store(in: &cancellables)

        // On the map of a trip's resort: where everyone stays. Elsewhere the map shows this phone's own stay.
        Publishers.CombineLatest3($activeResortSession, self.trips.$trips, self.trips.$ownStays)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] session, trips, own in
                self?.webViewPool.pushStays(trips.staysForMap(resortId: session?.resort.id, ownStays: own, today: .today))
            }
            .store(in: &cancellables)

        Publishers.CombineLatest($activeResortSession, self.teamBackend.meetups.$state)
            .receive(on: DispatchQueue.main)
            .sink { [weak self] session, meetups in
                self?.webViewPool.pushMeetups(meetups.flags(resort: session?.resort.id))
            }
            .store(in: &cancellables)

        // A map that closed without an answer chose nothing.
        $activeResortSession
            .filter { $0 == nil }
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in
                guard let self, self.activeResortSession == nil else { return }
                self.meetupFlow.choosingPlace = false
            }
            .store(in: &cancellables)

        ForegroundNotifications.shared.$openedMeetup
            .compactMap { $0 }
            .receive(on: DispatchQueue.main)
            .sink { [weak self] id in
                self?.meetupFlow.openId = id
                ForegroundNotifications.shared.openedMeetup = nil
            }
            .store(in: &cancellables)

        ForegroundNotifications.shared.$openedTeam
            .filter { $0 }
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in
                self?.activeResortSession = nil
                self?.selectedTab = .team
                ForegroundNotifications.shared.openedTeam = false
            }
            .store(in: &cancellables)

        // "This trip" in the resort list follows the next trip.
        self.trips.$trips
            .map { $0.next(.today)?.resortId }
            .removeDuplicates()
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in self?.objectWillChange.send() }
            .store(in: &cancellables)

        self.locationManager.$userLocation
            .receive(on: DispatchQueue.main)
            .sink { [weak self] loc in
                guard let self else { return }
                self.webViewPool.updateLocation(loc)
                self.bleSafetyRope.updateLocation(loc, at: self.locationManager.userLocationAt)
                if let loc {
                    self.teamBackend.updateMyLocation(loc, at: self.locationManager.userLocationAt)
                    self.familyWatch.updateLocation(loc, at: self.locationManager.userLocationAt)
                    if self.navigationState.isActive {
                        let next = NavigationEngine.update(state: self.navigationState, location: loc)
                        self.navigationState = next
                        self.syncNavOverlayToWeb()
                    }
                }
            }
            .store(in: &cancellables)

        self.webViewPool.savedDayRoutes = { [weak self] in self?.dayRouteStore.json }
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
            garmin.syncIfDue()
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
            guard activeResortSession == nil, pendingPackPrompt == nil, invitedTeamCode == nil, !showTeamProfile,
                  !trips.isBusy, trips.invitation == nil,
                  !showSosSheet, !showWatchSheet, !showArPeakFinder, !showSettings, !showUpdateAlert else { return }
            whatsNew = WhatsNewRelease.current
        }
    }

    func handleIncomingURL(_ url: URL) {
        guard url.scheme == "skiresort3d" else { return }
        if profileSetupOpen {
            urlAfterSetup = url
            return
        }
        let isInvite = url.host == "join"
        if isInvite && (activeResortSession != nil || urlAfterMap != nil) {
            // A page opened while the map is still closing can stay blank, and how long closing takes varies.
            urlAfterMap = url
            whatsNew = nil
            showSettings = false
            guard activeResortSession != nil else { return }
            activeResortSession = nil
            // In case the map was never on screen, so that nothing tells that it has closed.
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { self.openUrlAfterMap() }
            return
        }
        if whatsNew != nil || (isInvite && showSettings) {
            // Nothing can be presented while the notes, or what covers the tabs, are still closing.
            whatsNew = nil
            if isInvite { showSettings = false }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { self.handleIncomingURL(url) }
            return
        }
        if url.host == "resort", let resortId = url.pathComponents.dropFirst().first {
            openResort(id: resortId, from: "deeplink")
        } else if url.host == "explore" {
            openPlanner()
        } else if isInvite, let code = TeamQrHelper.parseJoinCode(from: url.absoluteString) {
            selectedTab = .trips
            useInviteCode(code, agreed: false)
        }
    }

    /// The map is off the screen.
    func mapClosed() {
        trips.mapClosed()
        openUrlAfterMap()
    }

    private func openUrlAfterMap() {
        guard let url = urlAfterMap else { return }
        urlAfterMap = nil
        DispatchQueue.main.async { self.handleIncomingURL(url) }
    }

    // MARK: - Trips

    func openPlanner() {
        trips.path = [.planner]
        selectedTab = .trips
    }

    /// Goes to the page in one step: emptying the path first would close and open the same page at once.
    func openTrips(_ path: [TripPage] = []) {
        selectedTab = .trips
        if trips.path != path { trips.path = path }
    }

    /// A code can be for a trip or for a plain team.
    /// - Parameter agreed: the person typed or scanned it to join. A link asks first, because joining a team shares their position.
    func useInviteCode(_ text: String, agreed: Bool) {
        guard let code = TeamQrHelper.parseJoinCode(from: text) else {
            trips.problem = .teamNotFound
            return
        }
        trips.lookUp(code: code, onTrip: { [weak self] in self?.openTrips($0) }, onTeam: { [weak self] code in
            guard let self else { return }
            self.selectedTab = .team
            if agreed { self.joinTeam(code: code) } else { self.invitedTeamCode = code }
        })
    }

    /// The resort of the next trip, or the one this app was made for.
    var tripResortId: String? { trips.trips.next(.today)?.resortId ?? TripConfig.currentTripResortId }

    func pickLodging(_ pick: LodgingPick) {
        openMap(pick.resortId, for: .pickStay(save: pick.tripId == nil))
        // Without the offline map the download question comes first, and nothing opens.
        if activeResortSession != nil { lodgingPick = pick }
    }

    /// Opens the map and lets it do this first.
    func openMap(_ resortId: String, for request: MapRequest) {
        webViewPool.mapRequest = request
        openResort(id: resortId, from: "list")
        // The map did not open, so a later one must not start with this.
        if activeResortSession == nil { webViewPool.mapRequest = nil }
    }

    func resort(_ id: String?) -> ResortItem? { catalog.resorts.first { $0.id == id } }

    // MARK: - Meeting points

    /// Opens the map to choose where to meet, or asks on the map that is open.
    func pickMeetupPlace(resort: String? = nil) {
        let nearest = nearestResort().flatMap { $0.distanceKm < 15 ? $0.resort.id : nil }
        guard let id = activeResortSession?.resort.id ?? resort ?? nearest ?? tripResortId else { return }
        if activeResortSession != nil {
            webViewPool.sendAgain(.pickMeetup)
        } else {
            openMap(id, for: .pickMeetup)
        }
        // Without the offline map the download question comes first, and nothing opens.
        meetupFlow.choosingPlace = activeResortSession != nil
    }

    func newMeetupFromMap(resortId: String) {
        if teamBackend.activeRoom == nil {
            meetupFlow.problem = strings.meetNeedTeam
        } else if !teamBackend.members.contains(where: { $0.id != teamBackend.myId }) {
            meetupFlow.problem = strings.meetNeedPeople
        } else {
            meetupFlow.draft = nil
            pickMeetupPlace(resort: resortId)
        }
    }

    func sendMeetup(_ draft: MeetupDraft) {
        let center = teamBackend.meetups
        let invite = Array(draft.invite)
        if let id = draft.id {
            center.change(id, at: draft.at, resort: draft.resort, place: draft.place, invite: invite)
            meetupFlow.openId = id
        } else {
            meetupFlow.openId = center.plan(at: draft.at, resort: draft.resort, place: draft.place, invite: invite)
        }
        meetupFlow.draft = nil
        askToRemind()
    }

    func answerMeetup(_ id: String, yes: Bool) {
        teamBackend.meetups.answer(id, yes: yes)
        MeetupNotices.dismiss(id)
        if yes { askToRemind() }
    }

    func showMeetup(_ meetup: Meetup) {
        let request = MapRequest.showPlace(lat: meetup.place.lat, lon: meetup.place.lon)
        if activeResortSession?.resort.id == meetup.resort {
            webViewPool.sendAgain(request)
        } else {
            openMap(meetup.resort, for: request)
        }
    }

    /// iOS turns reminders away until notifications are allowed.
    func askToRemind() {
        Task {
            _ = await UNUserNotificationCenter.current().askToNotify()
            teamBackend.meetups.remindAgain()
        }
    }

    func showRoute(_ route: TripRoute) {
        guard let json = route.json else { return }
        openMap(route.resortId, for: .route(json: json))
    }

    /// A trip's route starts and ends where each of us stays.
    func showRoute(_ route: TripRoute, of trip: SavedTrip, on date: CalendarDay) {
        showRoute(route.from(trip.me?.stay(on: date) ?? trips.ownStays[trip.resortId]))
    }

    /// - Parameter date: nil for the whole trip, which can only be looked at.
    func showSkied(_ trip: SavedTrip, on date: CalendarDay?, tracks: [TrackRecord]) {
        let title = date.map { "\(strings.tripDay(trip.start.days(to: $0) + 1)) · \(strings.tripDayLabel($0))" } ?? trip.name
        let added = trips.filledIn(trip, on: date.map { [$0] } ?? trip.dates)
        Task {
            var points: [[TrackPoint]] = []
            for track in tracks { points.append(await fetchTrackPoints(trackId: track.id)) }
            openMap(trip.resortId, for: .skied(json: SkiedView(title: title, date: date, tracks: points, added: added).json))
        }
    }

    func skied(json: String?) {
        if let json, let session = activeResortSession {
            trips.skiedChanged(resortId: session.resort.id, json: json)
        } else if json == nil {
            activeResortSession = nil
        }
    }

    func lodgingPicked(json: String) {
        guard let pick = lodgingPick else { return }
        trips.lodgingPicked(pick, json: json)
        activeResortSession = nil
    }

    func ownStayChanged(resortId: String, json: String) {
        trips.ownStayChanged(resortId: resortId, json: json)
        // The map has just opened: a request made while the page was loading may not have arrived.
        guard let pick = lodgingPick, !pick.mapOpened else { return }
        lodgingPick?.mapOpened = true
        webViewPool.sendAgain(.pickStay(save: pick.tripId == nil))
    }

    func shareLocation(with trip: SavedTrip) {
        if teamBackend.enterTrip(trip.membership, inviteCode: trip.code, name: trip.name) || teamBackend.notice != nil {
            // The Team tab also shows what went wrong.
            selectedTab = .team
        }
    }

    /// The current team is a ski trip: stopping then does not leave the trip.
    var teamIsTrip: Bool { trips.trips.contains { $0.id == teamBackend.teamId } }

    func stopUsingTripAsTeam() {
        Task { await teamBackend.exitTrip() }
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

    /// Opens the map on the route being skied, with the rider's position.
    func openDayRoute(_ live: LiveDayRoute) {
        openMap(live.resortId, for: .dayRoute)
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
        trips.tracksChanged(savedTracks)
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

    @discardableResult
    func importTrackFile(url: URL) -> Task<Void, Never> {
        Task {
            do {
                let imported = try TrackFileImporter.importFile(at: url, activityType: settingsStore.settings.defaultActivityType.rawValue)
                // Importing a file again must not count the day twice.
                for track in await database.fetchTracks()
                where !track.isRecording && track.pointCount == imported.points.count {
                    let saved = await database.fetchPoints(trackId: track.id)
                    if TrackFileImporter.isSameRoute(saved, imported.points) {
                        alreadyImportedGotMore = false
                        alreadyImportedTitle = track.title
                        return
                    }
                }
                // The same skiing from another app or a watch.
                let sameTime = imported.hasTimes
                    ? await GarminImporter.fillIn(imported.points, database: database, repository: packRepository) : []
                if let record = sameTime.first(where: \.gotMore) ?? sameTime.first {
                    alreadyImportedGotMore = record.gotMore
                    alreadyImportedTitle = record.track.title
                    await loadTracks()
                    return
                }
                await database.insertTrack(imported.track, points: imported.points, segments: imported.segments)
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
            openPlanner()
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

    /// A team to create or join once the user has a name, or has agreed to join from a link.
    enum PendingTeamEntry: Equatable {
        case create(name: String)
        case join(code: String)
    }

    func createTeam(name: String) {
        enterTeam(.create(name: name.trimmingCharacters(in: .whitespacesAndNewlines)))
    }

    func joinTeam(code: String) {
        guard !code.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        enterTeam(.join(code: code))
    }

    private func enterTeam(_ entry: PendingTeamEntry) {
        guard teamBackend.activeRoom == nil else {
            teamBackend.notice = .alreadyInTeam
            return
        }
        // Teammates need to know who is who.
        guard !teamBackend.profile.trimmedName.isEmpty else {
            pendingTeamEntry = entry
            showTeamProfile = true
            return
        }
        pendingTeamEntry = nil
        Task {
            switch entry {
            case .create(let name):
                let fallback = strings.teamDefaultName(teamBackend.profile.trimmedName)
                await teamBackend.createRoom(name: name.isEmpty ? fallback : name)
            case .join(let code):
                await teamBackend.joinRoom(code: code)
            }
        }
    }

    func finishProfileSetup(_ profile: TeamProfile) {
        teamBackend.saveProfile(profile)
        profileSetupOpen = false
        guard let url = urlAfterSetup else { return }
        urlAfterSetup = nil
        // The tabs must be on screen before they can show an invitation or a map.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.handleIncomingURL(url) }
    }

    func saveTeamProfile(_ profile: TeamProfile) {
        teamBackend.saveProfile(profile)
    }

    /// Runs after the profile sheet has closed: carries on with what the user was doing, if they gave a name.
    func teamProfileClosed() {
        let entry = pendingTeamEntry
        pendingTeamEntry = nil
        if let entry, !teamBackend.profile.trimmedName.isEmpty { enterTeam(entry) }
    }

    func leaveTeam() {
        Task { await teamBackend.leaveRoom() }
    }

    private func keepRopeInStep(sharing: Bool, rope: TeamRope?, sos: Bool) {
        guard sharing, let rope else {
            bleSafetyRope.stop()
            return
        }
        let isCaptain = rope.people.contains { $0.slot == rope.slot && $0.isLeader }
        bleSafetyRope.start(ropeCode: rope.key, slot: rope.slot, isCaptain: isCaptain, strings: strings)
        bleSafetyRope.sosAlert = sos
    }

    /// Calls the team for help with my position, also when I record nothing.
    func setTeamSos(_ on: Bool) {
        teamBackend.setSos(on)
    }

    // MARK: - Recording & Replay

    func startRecording(activityType: RecordingActivityType) {
        switch locationManager.canRecord {
        case nil:
            pendingRecording = activityType
            locationManager.requestLocationPermission()
            return
        case false?:
            showRecordingLocationDenied = true
            return
        default:
            break
        }
        let resort = activeResortSession?.resort
        locationManager.startRecording(
            activityType: activityType,
            resortId: resort?.id,
            resortTitle: resort?.localizedName(for: settingsStore.settings.language.resolvedCode),
            powerMode: settingsStore.settings.powerMode
        )
    }

    private func endForgottenRecording() {
        Task {
            await stopRecording()
            let content = UNMutableNotificationContent()
            content.title = strings.recordingForgottenTitle
            content.body = strings.recordingForgottenBody
            content.sound = .default
            try? await UNUserNotificationCenter.current().add(
                UNNotificationRequest(identifier: "skiresort3d.recording.forgotten", content: content, trigger: nil)
            )
        }
    }

    func stopRecording() async {
        _ = await locationManager.stopRecording()
        await GarminImporter.joinWatchDays(database: database, repository: packRepository)
        await loadTracks()
        garmin.recordingEnded()
    }

    /// Splits a ski day into runs and lifts, and saves the corrected totals when they changed.
    func analyzeDay(track: TrackRecord, points: [TrackPoint]) async {
        // The watch can have filled in what was missing since.
        if let known = dayAnalysis, known.trackId == track.id, known.points.count == points.count { return }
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
