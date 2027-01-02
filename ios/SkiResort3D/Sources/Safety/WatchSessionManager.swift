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
final class ForegroundNotifications: NSObject, UNUserNotificationCenterDelegate {
    static let shared = ForegroundNotifications()

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .list, .sound])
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
    private let storageKey = "skiresort3d.ios.watch_session.v1"
    private var countdownTimer: Timer?
    private var scheduleTask: Task<Void, Never>?

    var isActive: Bool { activeSession != nil }

    init() {
        UNUserNotificationCenter.current().delegate = ForegroundNotifications.shared
        if let data = UserDefaults.standard.data(forKey: storageKey),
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
        UserDefaults.standard.removeObject(forKey: storageKey)
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [notificationId])
    }

    /// The user may have changed the notification setting outside the app.
    func refreshRemindersOff(strings: AppStrings) {
        UNUserNotificationCenter.current().getNotificationSettings { [weak self] settings in
            let denied = settings.authorizationStatus == .denied
            Task { @MainActor in
                guard let self else { return }
                let allowedNow = self.remindersOff && !denied
                self.remindersOff = denied
                // The reminder was not scheduled before
                if allowedNow, let session = self.activeSession, session.deadline > Date() {
                    self.scheduleNotification(for: session, strings: strings)
                }
            }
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
            UserDefaults.standard.set(data, forKey: storageKey)
        }
    }

    private func scheduleNotification(for session: WatchSession, strings: AppStrings) {
        scheduleTask?.cancel()
        scheduleTask = Task { [weak self, notificationId] in
            let center = UNUserNotificationCenter.current()
            let granted = (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
            guard !Task.isCancelled else { return }
            guard granted else {
                self?.remindersOff = true
                return
            }
            let content = UNMutableNotificationContent()
            content.title = strings.watchReminderTitle
            content.body = strings.watchReminderBody(session.label)
            content.sound = .default
            // Right after the user first allows notifications, iOS can still refuse the request
            for attempt in 0..<4 {
                if attempt > 0 { try? await Task.sleep(nanoseconds: 1_000_000_000) }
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
