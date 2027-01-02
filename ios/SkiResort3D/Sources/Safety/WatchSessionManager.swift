import Foundation
import UserNotifications
import Combine

struct WatchSession: Codable, Equatable {
    let id: String
    let label: String
    let startedAt: Date
    let deadline: Date
}

/// iOS keeps notifications silent while the app is on screen, unless the app asks for them.
final class ForegroundNotifications: NSObject, UNUserNotificationCenterDelegate, ObservableObject {
    static let shared = ForegroundNotifications()

    /// The service says that something about the team has changed.
    var onTeamPush: () async -> Void = {}
    /// A button on an invitation: the meeting point and whether it was a yes.
    var onMeetupAnswer: (String, Bool) async -> Void = { _, _ in }
    /// A notification about a meeting point was tapped. Kept until a screen can show it.
    @Published var openedMeetup: String?
    /// A teammate's call for help was tapped. Kept until a screen can show the team.
    @Published var openedTeam = false

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        let info = notification.request.content.userInfo
        // A call for help is shown in any case: the service may not answer when the app asks.
        if info[SosNotices.whoKey] != nil, info["type"] as? String == "team_sync" {
            Task { @MainActor in
                completionHandler(await SosNotices.shouldShow(info) ? [.banner, .list, .sound] : [])
                await onTeamPush()
            }
            return
        }
        // The open app fetches the news and shows them itself.
        if notification.request.content.userInfo["type"] as? String == "team_sync" {
            completionHandler([])
            Task { await onTeamPush() }
            return
        }
        completionHandler([.banner, .list, .sound])
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let action = response.actionIdentifier
        let info = response.notification.request.content.userInfo
        if info[SosNotices.whoKey] != nil {
            Task { @MainActor in
                openedTeam = action == UNNotificationDefaultActionIdentifier
                await onTeamPush()
                completionHandler()
            }
            return
        }
        guard let id = info[MeetupNotices.idKey] as? String else {
            completionHandler()
            return
        }
        Task { @MainActor in
            if action == MeetupNotices.acceptAction || action == MeetupNotices.declineAction {
                await onMeetupAnswer(id, action == MeetupNotices.acceptAction)
            } else if action == UNNotificationDefaultActionIdentifier {
                openedMeetup = id
                await onTeamPush()
            }
            completionHandler()
        }
    }
}

/// The parts of the notification center that the reminder needs, so tests can stand in for iOS.
protocol ReminderCenter {
    func askToNotify() async -> Bool
    func notificationsDenied() async -> Bool
    func pendingRequest(_ identifier: String) async -> UNNotificationRequest?
    func add(_ request: UNNotificationRequest) async throws
    func removePendingNotificationRequests(withIdentifiers identifiers: [String])
}

extension UNUserNotificationCenter: ReminderCenter {
    func askToNotify() async -> Bool {
        (try? await requestAuthorization(options: [.alert, .sound, .badge])) ?? false
    }

    func notificationsDenied() async -> Bool {
        await notificationSettings().authorizationStatus == .denied
    }

    func pendingRequest(_ identifier: String) async -> UNNotificationRequest? {
        await pendingNotificationRequests().first { $0.identifier == identifier }
    }
}

/// Manages safety check-in ("Watch") session deadlines and overdue local notifications.
@MainActor
final class WatchSessionManager: ObservableObject {
    @Published private(set) var activeSession: WatchSession?
    @Published private(set) var remainingSec: Int64 = 0
    /// The reminder cannot appear: notifications are not allowed, or iOS refused the request.
    @Published private(set) var remindersOff = false

    private let notificationId = "skiresort3d.watch.overdue"
    private let deadlineKey = "deadline"
    private let storageKey = "skiresort3d.ios.watch_session.v1"
    private var countdownTimer: Timer?
    private var scheduleTask: Task<Void, Never>?

    var isActive: Bool { activeSession != nil }

    private let center: ReminderCenter
    private let defaults: UserDefaults
    private let retryDelayNs: UInt64

    init(
        center: ReminderCenter = UNUserNotificationCenter.current(),
        defaults: UserDefaults = .standard,
        retryDelayNs: UInt64 = 1_000_000_000
    ) {
        self.center = center
        self.defaults = defaults
        self.retryDelayNs = retryDelayNs
        UNUserNotificationCenter.current().delegate = ForegroundNotifications.shared
        if let data = defaults.data(forKey: storageKey),
           let decoded = try? JSONDecoder().decode(WatchSession.self, from: data) {
            activeSession = decoded
            startTimer()
        }
    }

    func startSession(label: String, durationMinutes: Int, strings: AppStrings) {
        let now = Date()
        let deadline = now.addingTimeInterval(TimeInterval(max(5, durationMinutes) * 60))
        let session = WatchSession(id: UUID().uuidString, label: label, startedAt: now, deadline: deadline)
        activeSession = session
        save(session)
        scheduleNotification(for: session, strings: strings)
        startTimer()
    }

    func extendSession(minutes: Int, strings: AppStrings) {
        guard let current = activeSession else { return }
        let updated = WatchSession(
            id: current.id,
            label: current.label,
            startedAt: current.startedAt,
            // From now when it is overdue, or the watch would still be overdue afterwards. At most a day ahead.
            deadline: min(
                max(current.deadline, Date()).addingTimeInterval(TimeInterval(minutes * 60)),
                Date().addingTimeInterval(24 * 3600 - 60)
            )
        )
        activeSession = updated
        save(updated)
        scheduleNotification(for: updated, strings: strings)
    }

    func stopSession() {
        activeSession = nil
        scheduleTask?.cancel()
        remainingSec = 0
        countdownTimer?.invalidate()
        countdownTimer = nil
        defaults.removeObject(forKey: storageKey)
        center.removePendingNotificationRequests(withIdentifiers: [notificationId])
    }

    /// Makes sure iOS holds the reminder of the running watch for the right time, also after a restart or a
    /// change in Settings, and sets it again if not. While notifications are off, iOS ignores removals and
    /// brings the old reminder back once they are allowed.
    func checkReminder(strings: AppStrings) async {
        let denied = await center.notificationsDenied()
        guard let session = activeSession, session.deadline > Date() else {
            remindersOff = denied
            if activeSession == nil {
                center.removePendingNotificationRequests(withIdentifiers: [notificationId])
            }
            return
        }
        if denied {
            remindersOff = true
        } else if let request = await center.pendingRequest(notificationId),
                  request.content.userInfo[deadlineKey] as? Double == session.deadline.timeIntervalSince1970 {
            remindersOff = false
        } else if activeSession == session {
            scheduleNotification(for: session, strings: strings)
            await scheduleTask?.value
        }
    }

    private func startTimer() {
        countdownTimer?.invalidate()
        updateRemaining()
        countdownTimer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.updateRemaining() }
        }
    }

    private func updateRemaining() {
        guard let deadline = activeSession?.deadline else {
            remainingSec = 0
            return
        }
        remainingSec = Int64(deadline.timeIntervalSinceNow)
    }

    private func save(_ session: WatchSession) {
        if let data = try? JSONEncoder().encode(session) {
            defaults.set(data, forKey: storageKey)
        }
    }

    private func scheduleNotification(for session: WatchSession, strings: AppStrings) {
        scheduleTask?.cancel()
        scheduleTask = Task { [weak self, center, notificationId, deadlineKey, retryDelayNs] in
            let granted = await center.askToNotify()
            guard !Task.isCancelled else { return }
            guard granted else {
                self?.remindersOff = true
                return
            }
            let content = UNMutableNotificationContent()
            content.title = strings.watchReminderTitle
            content.body = strings.watchReminderBody(session.label)
            content.sound = .default
            content.userInfo = [deadlineKey: session.deadline.timeIntervalSince1970]
            // Right after the user first allows notifications, iOS can still refuse the request
            for attempt in 0..<4 {
                if attempt > 0 { try? await Task.sleep(nanoseconds: retryDelayNs) }
                guard !Task.isCancelled else { return }
                let interval = max(5, session.deadline.timeIntervalSinceNow)
                let trigger = UNTimeIntervalNotificationTrigger(timeInterval: interval, repeats: false)
                // The same identifier replaces the earlier reminder
                let request = UNNotificationRequest(identifier: notificationId, content: content, trigger: trigger)
                guard (try? await center.add(request)) != nil else { continue }
                if let self, self.activeSession == nil {
                    center.removePendingNotificationRequests(withIdentifiers: [notificationId])
                }
                self?.remindersOff = false
                return
            }
            self?.remindersOff = true
        }
    }
}
