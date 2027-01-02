import Combine
import CryptoKit
import Foundation
import Security
import UIKit

/// What makes the link for family work. The phone makes both secrets itself, so the link exists at once,
/// also without a connection.
struct FamilyLink: Codable, Equatable {
    /// In the link. Whoever has it can look, nothing more.
    let viewKey: String
    /// Stays on this phone: the only thing that can send positions or turn the link off.
    let ownerToken: String

    static func create() -> FamilyLink {
        FamilyLink(viewKey: secret(bytes: 16), ownerToken: secret(bytes: 32))
    }

    private static func secret(bytes count: Int) -> String {
        // SymmetricKey draws from the system's secure random numbers and cannot fail.
        SymmetricKey(size: SymmetricKeySize(bitCount: count * 8)).withUnsafeBytes { Data($0) }
            .base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    /// The watch's address on the service. It says nothing about either secret.
    var id: String {
        SHA256.hash(data: Data(viewKey.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    /// The key comes after #, which browsers never send to any server.
    func url(base: URL = TeamConfig.apiBaseURL) -> URL {
        URL(string: base.appendingPathComponent("family").absoluteString + "#" + viewKey)!
    }
}

/// The whole state of a watch. Sent in full each time, so that it can simply be sent again.
struct FamilyWatchUpdate: Encodable, Equatable {
    struct Location: Encodable, Equatable {
        let lat: Double
        let lon: Double
        let ele: Double?
        let accuracy: Double?
        let ageMs: Int64
    }

    let name: String
    let note: String
    let tz: String
    /// Time left and age instead of clock times, so a wrong phone clock does no harm.
    let dueInMs: Int64
    let graceMin: Int
    let sos: Bool
    let battery: Int?
    let location: Location?
}

enum FamilyWatchError: Error, Equatable {
    /// No connection, or the service did not answer.
    case offline
    /// The link no longer works, so there is nothing left to send to.
    case ended
    case failed
}

protocol FamilyWatchApi: AnyObject {
    func send(_ link: FamilyLink, _ update: FamilyWatchUpdate) async throws
    /// Deletes the position. `safe` tells family that `name` is back; otherwise the link just stops.
    func end(_ link: FamilyLink, safe: Bool, name: String) async throws
}

/// Client of the family page's service in /server.
final class FamilyWatchClient: FamilyWatchApi {
    private let baseURL: URL
    private let session: URLSession

    init(baseURL: URL = TeamConfig.apiBaseURL, session: URLSession? = nil) {
        self.baseURL = baseURL
        self.session = session ?? ServiceCall.privateSession()
    }

    func send(_ link: FamilyLink, _ update: FamilyWatchUpdate) async throws {
        try await call("PUT", "watch/\(link.id)", link, try JSONEncoder().encode(update))
    }

    private struct EndBody: Encodable {
        let safe: Bool
        let name: String?
    }

    func end(_ link: FamilyLink, safe: Bool, name: String) async throws {
        let body = try JSONEncoder().encode(EndBody(safe: safe, name: safe ? name : nil))
        try await call("POST", "watch/\(link.id)/end", link, body)
    }

    private func call(_ method: String, _ path: String, _ link: FamilyLink, _ body: Data) async throws {
        do {
            _ = try await ServiceCall.send(
                method, baseURL.appendingPathComponent(path), token: link.ownerToken, body: body, session: session
            )
        } catch let refusal as ServiceCall.Failure {
            switch refusal.code {
            case nil, "server_error", "try_again", "slow_down": throw FamilyWatchError.offline
            case "watch_ended", "not_owner": throw FamilyWatchError.ended
            default: throw FamilyWatchError.failed
            }
        }
    }
}

/// What has to survive a restart of the app.
struct FamilyWatchState: Codable, Equatable {
    /// A link that must be turned off on the service. Kept until the service has confirmed it.
    struct Ending: Codable, Equatable {
        let link: FamilyLink
        let safe: Bool
        let since: Date
        let name: String
    }

    var link: FamilyLink?
    var name = ""
    var sos = false
    /// When the phone was at the position family sees.
    var positionAt: Date?
    var endings: [Ending] = []
}

protocol FamilyWatchStorage: AnyObject {
    var state: FamilyWatchState { get set }
}

/// In the Keychain, on this device only, so a restored backup never acts as this phone.
final class DeviceFamilyWatchStorage: FamilyWatchStorage {
    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "com.ericlin.skimap.family",
        kSecAttrAccount as String: "watch",
    ]

    var state: FamilyWatchState {
        get {
            var query = Self.query
            query[kSecReturnData as String] = true
            var out: CFTypeRef?
            guard SecItemCopyMatching(query as CFDictionary, &out) == errSecSuccess, let data = out as? Data else {
                return FamilyWatchState()
            }
            return (try? JSONDecoder().decode(FamilyWatchState.self, from: data)) ?? FamilyWatchState()
        }
        set {
            SecItemDelete(Self.query as CFDictionary)
            guard newValue != FamilyWatchState(), let data = try? JSONEncoder().encode(newValue) else { return }
            var item = Self.query
            item[kSecValueData as String] = data
            // Readable while the phone is locked in a pocket, once it has been unlocked after a restart.
            item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(item as CFDictionary, nil)
        }
    }
}

/// Lets family follow the running safety watch on a web page. Only the last position is sent, never a
/// route. Without a link nothing leaves the phone.
@MainActor
final class FamilyWatchSharing: ObservableObject {
    static let sendEvery: TimeInterval = 60
    static let retryAfter: TimeInterval = 15
    static let graceMinutes = 30
    /// As on the service: how long after the planned return the link keeps working.
    static let keep: TimeInterval = 24 * 3600
    /// How long the app stays awake in the background to turn a link off. After that, the next time it is opened.
    static let awakeForEndings: TimeInterval = 6 * 3600
    /// Positions from before sharing began, such as at the hotel, are not sent.
    private static let maxFirstFixAge: TimeInterval = 120

    @Published private(set) var link: FamilyLink?
    /// When the service last confirmed anything; nil until then.
    @Published private(set) var sentAt: Date?
    /// When the phone was at the position family sees; nil while they see none.
    @Published private(set) var positionAt: Date?
    @Published private(set) var isFailing = false
    /// A link was turned off here, but the service has not confirmed it yet.
    @Published private(set) var isRemoving = false
    /// One of those links still has to tell family that the skier is back safely.
    @Published private(set) var isSafeUntold = false
    /// The planned return or SOS changed, and family does not see that yet.
    @Published private(set) var isPlanUnsent = false
    /// Something has to reach the service, so the app must keep running with the screen off.
    @Published private(set) var needsBackground = false
    /// The service says the link no longer works, though it was not turned off here.
    @Published private(set) var hasEnded = false
    @Published private(set) var lacksLocation = false
    @Published private(set) var isSos = false

    private(set) var name = ""

    var url: URL? { link?.url() }

    private struct Plan: Equatable {
        let note: String
        let deadline: Date
        let name: String
        let sos: Bool
    }

    private let api: FamilyWatchApi
    private let storage: FamilyWatchStorage
    private let now: () -> Date
    /// Never jumps, unlike `now`: a corrected clock must not make an old position look new.
    private let uptime: () -> TimeInterval
    private let runsLoop: Bool
    private var session: WatchSession?
    private var lastFix: (location: BridgeLocationPayload, at: Date, uptime: TimeInterval)?
    private var hasSentFix = false
    private var triedAt: Date?
    /// The plan at the last answer: anything else is news and goes out at once.
    private var sentPlan: Plan?
    private var isSending = false
    private var isFinishing = false
    private var loop: Task<Void, Never>?
    private var removalTask = UIBackgroundTaskIdentifier.invalid

    /// - Parameter runsLoop: false in tests, which step through `syncOnce` themselves.
    init(
        api: FamilyWatchApi = FamilyWatchClient(),
        storage: FamilyWatchStorage = DeviceFamilyWatchStorage(),
        runsLoop: Bool = true,
        now: @escaping () -> Date = Date.init,
        // Goes on while the phone sleeps.
        uptime: @escaping () -> TimeInterval = { TimeInterval(clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)) / 1_000_000_000 }
    ) {
        self.api = api
        self.storage = storage
        self.runsLoop = runsLoop
        self.now = now
        self.uptime = uptime
        let state = storage.state
        link = state.link
        name = state.name
        isSos = state.sos
        positionAt = state.link == nil ? nil : state.positionAt
        showEndings()
    }

    private func showEndings() {
        let endings = storage.state.endings
        isRemoving = !endings.isEmpty
        isSafeUntold = endings.contains { $0.safe }
        needsBackground = link != nil || endings.contains { now().timeIntervalSince($0.since) < Self.awakeForEndings }
    }

    // MARK: Actions

    /// Keeps in step with the timer. Without one, for instance after the app was installed again, an old
    /// link is turned off.
    func follow(_ session: WatchSession?) {
        self.session = session
        if session == nil, link != nil { end(safe: false) }
        run()
    }

    /// Every link is new: one that was turned off never works again.
    func start(name: String) {
        guard session != nil, link == nil else { return }
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        self.name = trimmed.isEmpty ? "Skier" : trimmed
        sentAt = nil
        positionAt = nil
        sentPlan = nil
        triedAt = nil
        lastFix = nil
        hasSentFix = false
        isFailing = false
        isPlanUnsent = false
        hasEnded = false
        lacksLocation = false
        isSos = false
        link = FamilyLink.create()
        save()
        showEndings()
        run()
    }

    /// Turns the link off at once on this phone; the service is told as soon as there is a connection.
    func end(safe: Bool) {
        guard let link else { return }
        // Written down together with forgetting the link, so the position is deleted whatever happens next.
        var state = storage.state
        state.endings.append(.init(link: link, safe: safe, since: now(), name: name))
        state.link = nil
        state.sos = false
        state.positionAt = nil
        storage.state = state
        self.link = nil
        isSos = false
        lastFix = nil
        positionAt = nil
        isPlanUnsent = false
        showEndings()
        stayAwakeForRemoval()
        run()
    }

    func stopWithoutLocation() {
        end(safe: false)
        lacksLocation = true
    }

    func setSos(_ on: Bool) {
        guard link != nil else { return }
        isSos = on
        save()
        run()
    }

    private func save() {
        var state = storage.state
        state.link = link
        state.name = name
        state.sos = isSos
        state.positionAt = positionAt
        storage.state = state
    }

    /// - Parameter at: when the phone was there. iOS often starts with a fix it remembers from earlier.
    func updateLocation(_ location: BridgeLocationPayload, at: Date) {
        guard link != nil, location.accuracy != nil, now().timeIntervalSince(at) < Self.maxFirstFixAge else { return }
        let measured = uptime() - max(0, now().timeIntervalSince(at))
        if let lastFix, lastFix.at == at || lastFix.uptime >= measured { return }
        let isFirst = lastFix == nil
        lastFix = (location, at, measured)
        if isFirst { run() }
    }

    // MARK: Sending

    /// Starts over, so that news goes out now and not at the next round.
    private func run() {
        guard runsLoop else { return }
        loop?.cancel()
        loop = nil
        guard link != nil || isRemoving else { return }
        loop = Task { [weak self] in
            while !Task.isCancelled {
                // Strong only for the round itself.
                guard let self, self.link != nil || self.isRemoving else { return }
                // On its own, so that starting over never cuts off a call that is under way.
                await Task { await self.syncOnce() }.value
                try? await Task.sleep(nanoseconds: UInt64(Self.retryAfter * 1_000_000_000))
            }
        }
    }

    /// Sends what family should see, if it is time: every minute, and sooner when the plan changed or the
    /// first position is in.
    func syncOnce() async {
        await finishEndings()
        guard let link, let session, !isSending else { return }
        // Not while asking for help: the service keeps that visible for as long as this phone gets through.
        if !isSos, now().timeIntervalSince(session.deadline) >= Self.keep {
            end(safe: false)
            await finishEndings()
            return
        }
        let plan = Plan(note: session.label, deadline: session.deadline, name: name, sos: isSos)
        let fix = lastFix
        let isNews = plan != sentPlan || (fix != nil && !hasSentFix)
        if let triedAt {
            let waited = now().timeIntervalSince(triedAt)
            // A little less than a full round, or every second round would come just too early.
            let needed = (isNews || isFailing ? Self.retryAfter : Self.sendEvery) - 1
            if waited >= 0, waited < needed { return }
        }
        triedAt = now()
        isSending = true
        defer { isSending = false }
        do {
            try await api.send(link, FamilyWatchUpdate(
                name: plan.name,
                note: plan.note,
                tz: TimeZone.current.identifier,
                dueInMs: Int64(Self.midMinute(plan.deadline).timeIntervalSince(now()) * 1000),
                graceMin: Self.graceMinutes,
                sos: plan.sos,
                battery: Self.batteryPercent,
                location: fix.map {
                    .init(
                        lat: $0.location.lat, lon: $0.location.lon, ele: $0.location.ele, accuracy: $0.location.accuracy,
                        ageMs: Int64(min(max(0, uptime() - $0.uptime), Self.keep) * 1000)
                    )
                }
            ))
            guard self.link == link else { return }
            sentPlan = plan
            sentAt = now()
            isFailing = false
            isPlanUnsent = false
            // Without a new position family still sees the one before.
            if let fix {
                hasSentFix = true
                positionAt = fix.at
                save()
            }
        } catch {
            guard self.link == link else { return }
            isFailing = true
            isPlanUnsent = sentPlan != nil && plan != sentPlan
            if error as? FamilyWatchError == .ended {
                hasEnded = true
                self.link = nil
                isSos = false
                positionAt = nil
                isPlanUnsent = false
                save()
                showEndings()
            }
        }
    }

    /// Family must read the same minute as the person skiing. The time a call takes and a slightly wrong phone
    /// clock move the return by some seconds, which the middle of the minute has room for.
    private static func midMinute(_ date: Date) -> Date {
        Date(timeIntervalSince1970: (date.timeIntervalSince1970 / 60).rounded(.down) * 60 + 30)
    }

    private func finishEndings() async {
        guard isRemoving, !isFinishing else { return }
        isFinishing = true
        defer { isFinishing = false }
        for ending in storage.state.endings {
            do {
                // After two days the service has deleted it on its own.
                if now().timeIntervalSince(ending.since) < 2 * Self.keep { try await api.end(ending.link, safe: ending.safe, name: ending.name) }
            } catch {
                guard error as? FamilyWatchError == .ended else { continue }
            }
            var state = storage.state
            state.endings.removeAll { $0.link == ending.link }
            storage.state = state
        }
        showEndings()
        if !isRemoving { endRemovalTask() }
    }

    /// Keeps the app awake for the moment it takes, also when the phone is locked right away.
    private func stayAwakeForRemoval() {
        endRemovalTask()
        guard runsLoop else { return }
        removalTask = UIApplication.shared.beginBackgroundTask(withName: "family position") { [weak self] in
            self?.endRemovalTask()
        }
    }

    private func endRemovalTask() {
        guard removalTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(removalTask)
        removalTask = .invalid
    }

    private static var batteryPercent: Int? {
        UIDevice.current.isBatteryMonitoringEnabled = true
        let level = UIDevice.current.batteryLevel
        return level >= 0 ? Int(level * 100) : nil
    }
}
