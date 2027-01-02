import Combine
import Foundation
import UIKit

/// Keeps one team in step with the service: sends this phone's position while it records a day, or
/// while the person calls for help, and reads everyone's. Everything that talks to the service about the current team runs in `loop`,
/// one call at a time. The service turns away a position that is still on its way in when sharing stops.
@MainActor
final class LiveTeamBackend: ObservableObject {
    enum Connection: Equatable {
        case connecting
        case online
        case offline
    }

    enum Notice: Equatable {
        case offline
        case teamNotFound
        case teamFull
        case slowDown
        case removed
        case alreadyInTeam
        case failed
    }

    static let syncInterval: TimeInterval = 10
    /// Sharing never goes on longer than this, whatever was forgotten.
    static let sharingHours = 12
    /// What Bluetooth last said about a teammate is shown this long.
    private static let nearbyAge: TimeInterval = 30 * 60
    /// A fix older than this is not sent as the current position.
    private static let maxFixAge: TimeInterval = 120

    @Published private(set) var activeRoom: TeamRoom?
    @Published private(set) var members: [TeamMember] = []
    @Published private(set) var myId: String?
    @Published private(set) var connection: Connection = .connecting
    @Published private(set) var isSharing = false
    @Published private(set) var recording: RecordingState = .idle
    @Published private(set) var sharesWhileRecording: Bool
    /// I call my team for help: my position goes out also without a recording.
    @Published private(set) var isSos = false
    @Published private(set) var sosDelivery = SosDelivery.sending
    /// nil without a team, or while an older service does not send it.
    @Published private(set) var rope: TeamRope?
    /// Sharing is off, but the service has not confirmed yet that my last position is gone.
    @Published private(set) var isRemovingPosition = false
    @Published private(set) var isBusy = false
    @Published private(set) var profile: TeamProfile
    @Published private(set) var photos: [String: Data] = [:]
    @Published var notice: Notice?

    /// Called when background location must start or stop.
    var onSharingChanged: ((Bool) -> Void)?
    /// A teammate started to call for help.
    var onTeammateSos: (@MainActor (TeamMember) -> Void)?
    /// The service says that a teammate's call for help has ended.
    var onTeammateSosEnded: (@MainActor (TeamMember) -> Void)?

    let meetups: MeetupCenter
    private let api: TeamApi
    private let storage: TeamStorage
    private let now: () -> Date
    private let runsLoop: Bool
    private var membership: TeamMembership?
    /// Members without what Bluetooth adds to them.
    private var reported: [TeamMember] = []
    private var nearby: [Int: NearbyReport] = [:]
    /// When each member last shared, called or stopped, as far as the service knows. On this phone's clock.
    private var saidAtMs: [String: Int64] = [:]
    /// Who calls for help, and when each call began. 0 while only Bluetooth has said so.
    private var callingForHelp: [String: Int64]
    private var lastFix: (location: BridgeLocationPayload, at: Date)?
    private var lastSentFixAt: Date?
    /// nil until the service has answered once since the app started.
    private var shareNumber: Int?
    private var awaitingFirstFix = false
    private var loop: Task<Void, Never>?
    private var wake: CheckedContinuation<Void, Never>?
    private var wakeTimer: Task<Void, Never>?
    private var wakeRequested = false
    private var isForeground = false
    private var profileChanged = false
    private var photoFailures: [String: Date] = [:]
    private var removalTask = UIBackgroundTaskIdentifier.invalid

    /// - Parameter runsLoop: false in tests, which step through `syncOnce` themselves.
    init(
        api: TeamApi = TeamApiClient(),
        storage: TeamStorage = DeviceTeamStorage(),
        meetups: MeetupCenter? = nil,
        runsLoop: Bool = true,
        now: @escaping () -> Date = Date.init
    ) {
        self.runsLoop = runsLoop
        self.meetups = meetups ?? MeetupCenter()
        self.api = api
        self.storage = storage
        self.now = now
        self.profile = storage.profile
        self.membership = storage.membership
        self.callingForHelp = storage.toldCalls
        self.sharesWhileRecording = storage.sharesWhileRecording
        if let membership {
            activeRoom = TeamRoom(inviteCode: storage.inviteCode, name: "")
            myId = membership.memberId
            if let until = storage.sosUntil, until > now() {
                isSos = true
                isSharing = true
                storage.sharingUntil = until
            } else if storage.sharingUntil != nil {
                // The app was closed while it recorded, so the recording is over.
                storage.sosUntil = nil
                storage.sharingUntil = nil
                storage.mustDeletePosition = true
            }
            isRemovingPosition = storage.mustDeletePosition
            if let saved = storage.rope {
                rope = saved
                reported = saved.people.map {
                    TeamMember(id: $0.id, name: $0.name, color: $0.color, emoji: $0.emoji, photoVersion: "",
                               isLeader: $0.isLeader, position: nil, slot: $0.slot)
                }
                members = reported
            }
        }
        self.meetups.onWaiting = { [weak self] in
            self?.startLoop()
            self?.poke()
        }
    }

    /// The id of the current team. A ski trip with the same id shares positions through it.
    var teamId: String? { membership?.code }

    var isLeader: Bool {
        members.contains { $0.id == myId && $0.isLeader }
    }

    // MARK: App state

    func setForeground(_ foreground: Bool) {
        isForeground = foreground
        if foreground {
            if isSharing { onSharingChanged?(true) }
            startLoop()
            poke()
        }
    }

    /// - Parameter at: when the phone was there. iOS often starts with a fix it remembers from earlier.
    func updateMyLocation(_ location: BridgeLocationPayload, at: Date) {
        guard location.accuracy != nil, now().timeIntervalSince(at) < TimeInterval(Self.sharingHours) * 3600 else { return }
        lastFix = (location, at)
        // The first position should show up at once.
        if isSharing && awaitingFirstFix && canSend(at) {
            awaitingFirstFix = false
            poke()
        }
    }

    // MARK: Actions

    func saveProfile(_ new: TeamProfile) {
        var clean = new
        clean.name = new.trimmedName
        profile = clean
        storage.profile = clean
        if membership != nil {
            profileChanged = true
            startLoop()
            poke()
        }
    }

    func createRoom(name: String) async {
        await enter { try await self.api.create(teamName: name, profile: self.profile) }
    }

    func joinRoom(code: String) async {
        let normalized = code.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        guard normalized.range(of: "^[A-HJ-NP-Z2-9]{6}$", options: .regularExpression) != nil else {
            notice = .teamNotFound
            return
        }
        if activeRoom?.inviteCode == normalized { return }
        await enter { try await self.api.join(code: normalized, profile: self.profile) }
    }

    private func enter(_ request: () async throws -> TeamSnapshot) async {
        guard !isBusy else { return }
        guard membership == nil else {
            notice = .alreadyInTeam
            return
        }
        isBusy = true
        defer { isBusy = false }
        do {
            let snapshot = try await request()
            guard let token = snapshot.token else { throw TeamApiError.other("no_token") }
            let new = TeamMembership(code: snapshot.team.id, memberId: snapshot.me, token: token)
            membership = new
            storage.membership = new
            entered()
            apply(snapshot)
            updateSharing()
            startLoop()
        } catch {
            notice = Self.notice(for: error)
        }
    }

    private func entered() {
        setRemoving(false)
        profileChanged = false
        sharesWhileRecording = true
        storage.sharesWhileRecording = true
    }

    /// Uses the people of a ski trip as the team.
    func enterTrip(_ trip: TeamMembership, inviteCode: String, name: String) -> Bool {
        guard !isBusy else { return false }
        if let membership {
            if membership.code != trip.code { notice = .alreadyInTeam }
            return membership.code == trip.code
        }
        membership = trip
        storage.membership = trip
        storage.inviteCode = inviteCode
        entered()
        myId = trip.memberId
        activeRoom = TeamRoom(inviteCode: inviteCode, name: name)
        updateSharing()
        startLoop()
        poke()
        return true
    }

    /// Stops sharing with the people of a ski trip and stays in the trip.
    /// - Returns: false without a connection: sharing has stopped, but my last position may still be there.
    @discardableResult
    func exitTrip() async -> Bool {
        await end {
            try await self.api.deleteMyPosition($0)
            // This phone stops listening to the trip, so nothing should wake it for that. The position counts more.
            try? await self.api.removePush($0)
        }
    }

    /// Positions go out while a day is recorded, and stop with a pause or the end.
    func setRecording(_ state: RecordingState) {
        guard state != recording else { return }
        recording = state
        updateSharing()
        startLoop()
    }

    func setSharesWhileRecording(_ on: Bool) {
        sharesWhileRecording = on
        storage.sharesWhileRecording = on
        updateSharing()
    }

    /// Calls the team for help, or takes that back.
    func setSos(_ on: Bool) {
        guard membership != nil, on != isSos else { return }
        isSos = on
        sosDelivery = on ? .sending : .ending
        storage.sosUntil = on ? now().addingTimeInterval(TimeInterval(Self.sharingHours) * 3600) : nil
        if on, isSharing { storage.sharingUntil = storage.sosUntil }
        updateSharing()
        poke()
    }

    private func updateSharing() {
        setSharing(isSos || (recording == .recording && sharesWhileRecording))
    }

    private func setSharing(_ on: Bool) {
        guard membership != nil, on != isSharing else { return }
        isSharing = on
        awaitingFirstFix = on
        lastSentFixAt = nil
        storage.sharingUntil = on ? now().addingTimeInterval(TimeInterval(Self.sharingHours) * 3600) : nil
        setRemoving(!on)
        if !on, let i = reported.firstIndex(where: { $0.id == myId }) {
            reported[i].position = nil
            publishMembers()
        }
        onSharingChanged?(on)
        startLoop()
        poke()
    }

    /// Keeps the app awake for the moment it takes to delete the position, also when the phone is locked
    /// right away. Without a connection it is tried again when the app is opened.
    private func setRemoving(_ on: Bool) {
        storage.mustDeletePosition = on
        isRemovingPosition = on
        if removalTask != .invalid {
            UIApplication.shared.endBackgroundTask(removalTask)
            removalTask = .invalid
        }
        guard on, runsLoop else { return }
        removalTask = UIApplication.shared.beginBackgroundTask(withName: "team position") { [weak self] in
            guard let self, self.removalTask != .invalid else { return }
            UIApplication.shared.endBackgroundTask(self.removalTask)
            self.removalTask = .invalid
        }
    }

    /// Leaves only once the service has confirmed it. Without a connection sharing still stops at once.
    func leaveRoom() async {
        await end { try await self.api.leave($0) }
    }

    @discardableResult
    private func end(_ request: (TeamMembership) async throws -> Void) async -> Bool {
        guard let membership, !isBusy else { return false }
        isBusy = true
        defer { isBusy = false }
        setSos(false)
        setSharing(false)
        await stopLoop()
        do {
            try await request(membership)
            clear()
            return true
        } catch TeamApiError.notMember {
            clear()
            return true
        } catch {
            notice = .offline
            // Still in the team, but a recording that goes on must not share again.
            setSharesWhileRecording(false)
            startLoop()
            return false
        }
    }

    func makeLeader(_ id: String) async {
        await change { try await self.api.makeLeader($0, memberId: id) }
    }

    func remove(_ id: String) async {
        await change { try await self.api.remove($0, memberId: id) }
    }

    private func change(_ request: (TeamMembership) async throws -> TeamSnapshot) async {
        guard let membership, !isBusy else { return }
        isBusy = true
        defer { isBusy = false }
        do {
            apply(try await request(membership))
        } catch TeamApiError.notMember {
            wasRemoved()
        } catch {
            notice = Self.notice(for: error)
        }
    }

    private static func notice(for error: Error) -> Notice {
        switch error as? TeamApiError {
        case .offline: return .offline
        case .teamNotFound: return .teamNotFound
        case .teamFull: return .teamFull
        case .slowDown: return .slowDown
        default: return .failed
        }
    }

    // MARK: Map

    func buildBridgePayloads() -> [BridgeTeammatePayload] {
        members.compactMap { m in
            guard m.id != myId, let p = m.position else { return nil }
            return BridgeTeammatePayload(
                id: m.id, name: m.name, color: m.color, avatar: mapAvatar(m),
                lat: p.lat, lon: p.lon, ele: p.ele, heading: p.heading, updatedAt: p.updatedAtMs, sos: m.isSos
            )
        }
    }

    /// Nil without a team.
    func buildBridgeTeam() -> BridgeTeamPayload? {
        guard let activeRoom else { return nil }
        return BridgeTeamPayload(name: activeRoom.name, members: members.filter { $0.id != myId }.map {
            .init(id: $0.id, name: $0.name, color: $0.color, avatar: mapAvatar($0), sos: $0.isSos)
        })
    }

    private func mapAvatar(_ member: TeamMember) -> String? {
        let photo = member.photoVersion.isEmpty ? nil : photos[member.photoVersion]
        return photo.map { "data:image/jpeg;base64,\($0.base64EncodedString())" }
            ?? (member.emoji.isEmpty ? nil : member.emoji)
    }

    // MARK: Bluetooth

    /// What teammates' phones said, by their number. Shown where it is newer than what the service has.
    func setNearby(_ reports: [Int: NearbyReport]) {
        nearby = reports
        publishMembers()
    }

    private func publishMembers() {
        let oldest = Int64((now().timeIntervalSince1970 - Self.nearbyAge) * 1000)
        let merged = reported.map { member -> TeamMember in
            guard member.id != myId, let slot = member.slot, let report = nearby[slot], report.heardAtMs > oldest else { return member }
            var member = member
            // Whoever heard from them last is right, also about the end of a call.
            guard report.heardAtMs > saidAtMs[member.id] ?? 0 else { return member }
            member.sosAt = report.isSos && member.isSos ? member.sosAt : nil
            member.isSos = report.isSos
            if report.hasLeft { member.position = nil }
            if let heard = report.position, heard.updatedAtMs > oldest, heard.updatedAtMs > member.position?.updatedAtMs ?? 0 {
                member.position = heard
            }
            return member
        }
        if merged != members { members = merged }
        var calling = merged.filter { $0.isSos && $0.id != myId }
        // Someone who joined while this phone had no signal has only a number yet.
        let known = Set(reported.compactMap(\.slot))
        for (slot, report) in nearby where report.isSos && report.heardAtMs > oldest && !known.contains(slot) {
            calling.append(TeamMember(id: "slot-\(slot)", name: "#\(slot)", color: "", emoji: "", photoVersion: "",
                                      isLeader: false, position: nil, slot: slot, isSos: true))
        }
        let before = callingForHelp
        // What was known when the app was closed counts until the service has answered.
        let hasAnswer = shareNumber != nil
        callingForHelp = hasAnswer ? [:] : before
        for member in calling { callingForHelp[member.id] = member.sosAt ?? 0 }
        let told = callingForHelp.filter { $0.value > 0 }
        if told != storage.toldCalls { storage.toldCalls = told }
        for member in calling {
            let at = member.sosAt ?? 0
            if let known = before[member.id], known == 0 || at == 0 || known == at { continue }
            onTeammateSos?(member)
        }
        guard hasAnswer else { return }
        // Only on the service's word. That Bluetooth hears nothing any more does not mean that they are fine.
        for member in reported where !member.isSos && callingForHelp[member.id] == nil {
            guard let at = before[member.id], at > 0 else { continue }
            var member = member
            member.sosAt = at
            onTeammateSosEnded?(member)
        }
    }

    // MARK: Sync loop

    private var shouldRun: Bool {
        membership != nil && (isForeground || isSharing || recording != .idle || storage.mustDeletePosition || meetups.hasWaiting)
    }

    private func startLoop() {
        guard runsLoop, loop == nil, shouldRun else { return }
        loop = Task { [weak self] in
            while let self, !Task.isCancelled, self.shouldRun {
                await self.syncOnce()
                if Task.isCancelled { break }
                await self.pause()
            }
            // stopLoop() clears this itself when it cancels.
            if !Task.isCancelled { self?.loop = nil }
        }
    }

    /// For a push message or an answer given in a notification: one round, also without any screen.
    func fetch() async {
        let id = UIApplication.shared.beginBackgroundTask(withName: "team sync")
        defer { if id != .invalid { UIApplication.shared.endBackgroundTask(id) } }
        if loop == nil {
            loop = Task { [weak self] in
                await self?.syncOnce()
                guard !Task.isCancelled else { return }
                self?.loop = nil
                self?.startLoop()
            }
            await loop?.value
        } else {
            // It may have asked the service just before the news.
            poke()
            try? await Task.sleep(nanoseconds: 4_000_000_000)
        }
    }

    private func stopLoop() async {
        let running = loop
        loop = nil
        running?.cancel()
        poke()
        await running?.value
        wakeRequested = false
    }

    private func pause() async {
        if wakeRequested {
            wakeRequested = false
            return
        }
        await withCheckedContinuation { continuation in
            wake = continuation
            wakeTimer = Task { [weak self] in
                try? await Task.sleep(nanoseconds: UInt64(Self.syncInterval * 1_000_000_000))
                if !Task.isCancelled { self?.poke() }
            }
        }
        wakeRequested = false
    }

    /// Syncs now instead of at the end of the interval.
    private func poke() {
        wakeTimer?.cancel()
        wakeTimer = nil
        if let wake {
            self.wake = nil
            wake.resume()
        } else {
            wakeRequested = true
        }
    }

    /// One round with the service. Not private so tests can step through it.
    func syncOnce() async {
        guard let membership else { return }
        if isSharing, let until = storage.sharingUntil, until <= now() {
            setSos(false)
            setSharing(false)
        }
        do {
            if storage.mustDeletePosition {
                try await api.deleteMyPosition(membership)
                if !isSharing { setRemoving(false) }
            }
            if profileChanged {
                let sent = profile
                do {
                    let snapshot = try await api.updateProfile(membership, profile: sent)
                    if sent == profile { profileChanged = false }
                    guard self.membership == membership else { return }
                    apply(snapshot)
                } catch let error as TeamApiError {
                    guard case .other = error else { throw error }
                    guard self.membership == membership else { return }
                    // Refused, so asking again won't help, and it must not hold up the positions.
                    if sent == profile { profileChanged = false }
                    notice = Self.notice(for: error)
                }
            }
            var upload: TeamUpload?
            if isSharing, let shareNumber {
                let fix = lastFix.flatMap { canSend($0.at) && $0.at != lastSentFixAt ? $0 : nil }
                upload = TeamUpload(share: shareNumber, sos: isSos, position: fix.map { position(of: $0) })
                if let fix { lastSentFixAt = fix.at }
            }
            let isCurrent = { self.membership == membership }
            try await meetups.send(api, membership, isCurrent: isCurrent)
            guard isCurrent() else { return }
            let snapshot = try await api.sync(membership, sent: upload)
            guard isCurrent() else { return }
            apply(snapshot)
            if let upload, snapshot.share != upload.share {
                // Turned away, because it was based on a number from before the last stop. Now there is a new one.
                lastSentFixAt = nil
                poke()
            }
            // Says at once that an invitation has arrived.
            try await meetups.send(api, membership, isCurrent: isCurrent)
            guard isCurrent() else { return }
            await loadPhotos(membership)
        } catch TeamApiError.notMember {
            if self.membership == membership { wasRemoved() }
        } catch {
            if !Task.isCancelled { connection = .offline }
            lastSentFixAt = nil
        }
    }

    private func position(of fix: (location: BridgeLocationPayload, at: Date)) -> TeamPositionUpload {
        TeamPositionUpload(
            lat: fix.location.lat,
            lon: fix.location.lon,
            ele: fix.location.ele,
            heading: fix.location.heading.flatMap { (0...360).contains($0) ? $0 : nil },
            accuracy: fix.location.accuracy,
            ageMs: Int64(max(0, now().timeIntervalSince(fix.at)) * 1000)
        )
    }

    /// Where I was a while ago is not where I am, but when I call for help it is better than nothing. Everyone sees its age.
    private func canSend(_ at: Date) -> Bool {
        isSos || now().timeIntervalSince(at) < Self.maxFixAge
    }

    private func apply(_ snapshot: TeamSnapshot) {
        let nowMs = Int64(now().timeIntervalSince1970 * 1000)
        connection = .online
        shareNumber = snapshot.share
        if storage.inviteCode != snapshot.team.code { storage.inviteCode = snapshot.team.code }
        activeRoom = TeamRoom(inviteCode: snapshot.team.code, name: snapshot.team.name)
        myId = snapshot.me
        meetups.received(snapshot)
        reported = snapshot.members.map { m in
            let isMine = m.id == snapshot.me
            return TeamMember(
                id: m.id,
                name: m.name,
                color: m.color,
                emoji: m.emoji,
                photoVersion: m.photo,
                isLeader: m.id == snapshot.team.captainId,
                position: m.location.flatMap { l in
                    // A reply that was under way when sharing stopped must not bring the position back.
                    if isMine && !isSharing { return nil }
                    return TeamMember.Position(
                        lat: l.lat, lon: l.lon, ele: l.ele, heading: l.heading,
                        updatedAtMs: nowMs - max(0, snapshot.now - l.at)
                    )
                },
                slot: m.slot,
                isSos: isMine ? isSos : m.sos ?? false,
                sosAt: m.sosAt.flatMap { $0 > 0 ? $0 : nil }
            )
        }
        saidAtMs = [:]
        for m in snapshot.members {
            // An older service does not say it. Then the position is the last thing known.
            let at = max(m.saidAt ?? 0, m.location?.at ?? 0)
            if at > 0 { saidAtMs[m.id] = nowMs - max(0, snapshot.now - at) }
        }
        if let mine = snapshot.members.first(where: { $0.id == snapshot.me }) {
            if isSos, mine.sos == true {
                sosDelivery = mine.location == nil ? .withoutPosition : .delivered
            } else if !isSos, mine.sos != true, sosDelivery == .ending {
                sosDelivery = .ended
            }
        }
        publishMembers()
        saveRope(snapshot)
    }

    private func saveRope(_ snapshot: TeamSnapshot) {
        guard let key = snapshot.team.rope, !key.isEmpty,
              let slot = snapshot.members.first(where: { $0.id == snapshot.me })?.slot else { return }
        let new = TeamRope(key: key, slot: slot, people: snapshot.members.map {
            .init(id: $0.id, name: $0.name, color: $0.color, emoji: $0.emoji,
                  isLeader: $0.id == snapshot.team.captainId, slot: $0.slot)
        })
        guard new != rope else { return }
        // Numbers can have moved on with a new key.
        if new.key != rope?.key { nearby = [:] }
        rope = new
        storage.rope = new
    }

    private func loadPhotos(_ membership: TeamMembership) async {
        for member in members where !member.photoVersion.isEmpty && photos[member.photoVersion] == nil {
            if let failed = photoFailures[member.photoVersion], now().timeIntervalSince(failed) < 60 { continue }
            do {
                let data = try await api.photo(membership, memberId: member.id)
                guard self.membership == membership else { return }
                photos[member.photoVersion] = data
            } catch {
                photoFailures[member.photoVersion] = now()
            }
        }
        let current = Set(members.map(\.photoVersion))
        if photos.keys.contains(where: { !current.contains($0) }) {
            photos = photos.filter { current.contains($0.key) }
        }
    }

    private func wasRemoved() {
        clear()
        notice = .removed
    }

    private func clear() {
        let wasSharing = isSharing
        membership = nil
        storage.membership = nil
        storage.inviteCode = ""
        shareNumber = nil
        storage.sharingUntil = nil
        storage.sosUntil = nil
        storage.rope = nil
        setRemoving(false)
        profileChanged = false
        isSharing = false
        isSos = false
        rope = nil
        nearby = [:]
        saidAtMs = [:]
        callingForHelp = [:]
        storage.toldCalls = [:]
        reported = []
        lastSentFixAt = nil
        activeRoom = nil
        myId = nil
        members = []
        photos = [:]
        meetups.clear()
        connection = .connecting
        if wasSharing { onSharingChanged?(false) }
    }
}
