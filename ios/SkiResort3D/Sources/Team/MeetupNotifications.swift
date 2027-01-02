import UIKit
import UserNotifications

/// Reminders of meeting points. iOS holds them, so they come without a connection and with the app closed.
@MainActor
final class MeetupReminders {
    struct Reminder: Equatable {
        let id: String
        let atTime: Bool
        let date: Date
        let place: String

        var identifier: String { "\(MeetupReminders.prefix)\(id).\(atTime ? "now" : "soon")" }
    }

    nonisolated static let prefix = "meetup.reminder."
    private nonisolated static let timeKey = "at"

    private nonisolated static func seconds(_ date: Date) -> Int { Int(date.timeIntervalSince1970.rounded()) }

    nonisolated static func due(_ state: MeetupState, now: Date) -> [Reminder] {
        state.shown.filter { $0.concerns(state.me) }.flatMap { m in
            [
                Reminder(id: m.id, atTime: false, date: m.date.addingTimeInterval(-MeetupCenter.remindBefore), place: m.place.name),
                Reminder(id: m.id, atTime: true, date: m.date, place: m.place.name),
            ]
        }.filter { $0.date > now }
    }

    private let center: UNUserNotificationCenter
    private var last: [Reminder]?
    private var work: Task<Void, Never>?

    init(center: UNUserNotificationCenter = .current()) {
        self.center = center
    }

    /// - Parameter again: also when nothing seems to have changed.
    func set(_ state: MeetupState, strings: AppStrings, again: Bool = false) {
        let wanted = Self.due(state, now: Date())
        if !again, wanted == last { return }
        last = wanted
        let current = state.shown.filter { $0.concerns(state.me) }
        let earlier = work
        // One after the other, or an older list could win.
        work = Task { [center] in
            await earlier?.value
            let identifiers = Set(wanted.map(\.identifier))
            let old = await center.pendingNotificationRequests().map(\.identifier)
            center.removePendingNotificationRequests(withIdentifiers: old.filter { $0.hasPrefix(Self.prefix) && !identifiers.contains($0) })
            let times = Dictionary(current.map { ($0.id, Self.seconds($0.date)) }, uniquingKeysWith: { $1 })
            // One that already rang must not stay when its meeting point is cancelled or moved.
            let rang = await center.deliveredNotifications().map(\.request).filter { $0.identifier.hasPrefix(Self.prefix) }
            center.removeDeliveredNotifications(withIdentifiers: rang.filter {
                let info = $0.content.userInfo
                return times[info[MeetupNotices.idKey] as? String ?? ""] != info[Self.timeKey] as? Int
            }.map(\.identifier))
            for reminder in wanted {
                let content = UNMutableNotificationContent()
                content.title = reminder.atTime ? strings.meetRemindNow : strings.meetRemindSoon(Int(MeetupCenter.remindBefore / 60))
                let time = reminder.atTime ? reminder.date : reminder.date.addingTimeInterval(MeetupCenter.remindBefore)
                content.body = "\(MeetupTime.clock(time))　\(reminder.place)"
                content.sound = .default
                content.userInfo = [MeetupNotices.idKey: reminder.id, Self.timeKey: Self.seconds(time)]
                let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1, reminder.date.timeIntervalSinceNow), repeats: false)
                try? await center.add(UNNotificationRequest(identifier: reminder.identifier, content: content, trigger: trigger))
            }
        }
    }
}

/// News about meeting points, written by the app itself. With push messages the service's own notice
/// is already there while the app is in the background.
enum MeetupNotices {
    static let idKey = "meetup"
    static let inviteCategory = "meetup_invite"
    static let acceptAction = "meetup_yes"
    static let declineAction = "meetup_no"

    /// The service's notice carries the same category, so that its buttons are these.
    static func registerButtons(_ strings: AppStrings) {
        let category = UNNotificationCategory(
            identifier: inviteCategory,
            actions: [
                UNNotificationAction(identifier: acceptAction, title: strings.meetAccept),
                UNNotificationAction(identifier: declineAction, title: strings.meetDecline),
            ],
            intentIdentifiers: []
        )
        UNUserNotificationCenter.current().setNotificationCategories([category])
    }

    @MainActor
    static func tell(_ news: MeetupNews, _ state: MeetupState, strings s: AppStrings) {
        let isOpen = UIApplication.shared.applicationState == .active
        // The open app asks for the answer itself.
        if case .invited = news, isOpen { return }
        if state.pushWorks && !isOpen { return }

        let m = news.meetup
        let content = UNMutableNotificationContent()
        var identifier = m.id
        switch news {
        case .invited:
            content.title = s.meetNewsInvited(state.name(m.by, s))
            content.categoryIdentifier = inviteCategory
        case .changed: content.title = s.meetNewsChanged(state.name(m.by, s))
        case .cancelled: content.title = s.meetNewsCancelled(state.name(m.by, s))
        case .answered(_, let who, let yes):
            content.title = yes ? s.meetNewsYes(state.name(who, s)) : s.meetNewsNo(state.name(who, s))
            identifier += ".\(who)"
        }
        content.body = "\(s.meetMoment(m.date))　\(m.place.name)"
        content.sound = .default
        content.userInfo = [idKey: m.id]
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: identifier, content: content, trigger: nil))
    }

    static func dismiss(_ id: String) {
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [id])
    }
}

/// This phone's address for push messages. A build without the push permission has none.
enum TeamPush {
    private static let key = "team.v1.pushToken"

    static func setToken(_ data: Data) {
        UserDefaults.standard.set(data.map { String(format: "%02x", $0) }.joined(), forKey: key)
    }

    static func address(language: String) -> PushAddress? {
        guard let token = UserDefaults.standard.string(forKey: key) else { return nil }
        return PushAddress(token: token, lang: language == "zh-TW" ? "zh" : language, tz: TimeZone.current.identifier)
    }
}

extension LiveTeamBackend {
    /// The one that the app uses. Push messages can start the app without any screen, so it does not
    /// belong to one.
    static let shared: LiveTeamBackend = {
        let meetups = MeetupCenter(storage: DeviceMeetupStorage())
        let reminders = MeetupReminders()
        // Read each time: the language can change while the app runs.
        @MainActor func strings() -> AppStrings { SettingsStore().strings }
        meetups.onReminders = { reminders.set($0, strings: strings()) }
        meetups.onNews = { MeetupNotices.tell($0, $1, strings: strings()) }
        meetups.pushAddress = { TeamPush.address(language: strings().languageCode) }
        reminders.set(meetups.state, strings: strings(), again: true)
        MeetupNotices.registerButtons(strings())
        let backend = LiveTeamBackend(meetups: meetups)
        backend.onTeammateSos = { SosNotices.tell($0, ended: false, strings: strings()) }
        backend.onTeammateSosEnded = { SosNotices.tell($0, ended: true, strings: strings()) }
        return backend
    }()
}

final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        // Before the launch ends, or iOS does not pass on the notification that was tapped to start the app.
        UNUserNotificationCenter.current().delegate = ForegroundNotifications.shared
        ForegroundNotifications.shared.onTeamPush = { await LiveTeamBackend.shared.fetch() }
        ForegroundNotifications.shared.onMeetupAnswer = { id, yes in
            LiveTeamBackend.shared.meetups.answer(id, yes: yes)
            await LiveTeamBackend.shared.fetch()
        }
        application.registerForRemoteNotifications()
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        TeamPush.setToken(deviceToken)
    }

    func application(
        _ application: UIApplication,
        didReceiveRemoteNotification userInfo: [AnyHashable: Any]
    ) async -> UIBackgroundFetchResult {
        guard userInfo["type"] as? String == "team_sync" else { return .noData }
        await LiveTeamBackend.shared.fetch()
        return .newData
    }
}
