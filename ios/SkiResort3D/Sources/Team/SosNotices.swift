import Foundation
import UserNotifications

/// A teammate's call for help, as a notification. The service sends the same one as a push message, which iOS
/// shows by itself while the app is closed, so each call is told by whichever comes first.
enum SosNotices {
    /// Names as in the push message: who calls, and which call it is.
    static let whoKey = "sos"
    static let callKey = "call"

    static func call(of member: TeamMember, ended: Bool) -> String? {
        guard let at = member.sosAt, at > 0 else { return nil }
        return ended ? "\(at)-end" : "\(at)"
    }

    static func content(_ member: TeamMember, ended: Bool, strings s: AppStrings) -> UNMutableNotificationContent {
        let content = UNMutableNotificationContent()
        content.title = ended ? s.teamSosEndedTitle(member.name) : s.bleSosReceivedTitle(member.name)
        content.body = ended ? s.teamSosEndedBody : s.bleSosReceivedBody
        content.sound = .default
        var info = [whoKey: member.id]
        info[callKey] = call(of: member, ended: ended)
        content.userInfo = info
        return content
    }

    @MainActor static func tell(_ member: TeamMember, ended: Bool, strings: AppStrings) {
        let content = content(member, ended: ended, strings: strings)
        // The push message has the same identifier, so the newest one about a teammate replaces the earlier.
        let request = UNNotificationRequest(identifier: "sos-\(member.id)", content: content, trigger: nil)
        Task {
            guard await shouldShow(content.userInfo) else { return }
            try? await UNUserNotificationCenter.current().add(request)
        }
    }

    /// The newest call shown for each teammate since the app started. The notification list is a moment behind.
    @MainActor private static var shown: [String: String] = [:]

    /// False when this very call has been shown already, here or by iOS. Counts it as shown from now on.
    @MainActor static func shouldShow(_ info: [AnyHashable: Any]) async -> Bool {
        guard let call = info[callKey] as? String, let who = info[whoKey] as? String else { return true }
        if shown[who] == call { return false }
        shown[who] = call
        return await !UNUserNotificationCenter.current().deliveredNotifications().contains {
            let shown = $0.request.content.userInfo
            return shown[whoKey] as? String == who && shown[callKey] as? String == call
        }
    }
}
