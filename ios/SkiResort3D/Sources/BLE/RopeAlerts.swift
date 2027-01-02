import Foundation
import UserNotifications

/// Notifications of the safety rope. The phone is usually locked in a pocket while skiing.
@MainActor
final class RopeAlerts {
    private let center: ReminderCenter
    private var asked: Set<String> = []
    private var lastChange: Task<Void, Never>?
    var strings: AppStrings?

    init(center: ReminderCenter) {
        self.center = center
    }

    func askToNotify() async -> Bool { await center.askToNotify() }

    private static let lostPrefix = "skiresort3d.rope.lost."
    static func lostId(_ slot: Int) -> String { lostPrefix + "\(slot)" }

    /// Planned ahead, because iOS may put the app back to sleep before the time is up.
    func planLost(slot: Int, who: String, afterSec: TimeInterval) {
        guard let s = strings else { return }
        add(Self.lostId(slot), title: s.bleLostAlertTitle(who), body: s.bleLostAlertBody, afterSec: afterSec)
    }

    func cancelLost(slot: Int) {
        let id = Self.lostId(slot)
        guard asked.remove(id) != nil else { return }
        remove([id])
    }

    func teammateAsks(slot: Int, who: String, sos: Bool) {
        guard let s = strings else { return }
        add("skiresort3d.rope.call.\(slot)", title: sos ? s.bleSosReceivedTitle(who) : s.bleWaitReceivedTitle(who),
            body: sos ? s.bleSosReceivedBody : s.bleCallReceivedBody, afterSec: nil)
    }

    func cancelAllLost() {
        let ids = asked.filter { $0.hasPrefix(Self.lostPrefix) }
        asked.subtract(ids)
        if !ids.isEmpty { remove(Array(ids)) }
    }

    func cancelAll() {
        let ids = Array(asked)
        asked = []
        if !ids.isEmpty { remove(ids) }
    }

    /// Changes run one after the other, so a cancel can never overtake the alert it cancels.
    func settle() async { await lastChange?.value }

    private func remove(_ ids: [String]) {
        enqueue { $0.removePendingNotificationRequests(withIdentifiers: ids) }
    }

    private func add(_ id: String, title: String, body: String, afterSec: TimeInterval?) {
        asked.insert(id)
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        let trigger = afterSec.map { UNTimeIntervalNotificationTrigger(timeInterval: $0, repeats: false) }
        let request = UNNotificationRequest(identifier: id, content: content, trigger: trigger)
        enqueue { try? await $0.add(request) }
    }

    private func enqueue(_ change: @escaping (ReminderCenter) async -> Void) {
        let before = lastChange
        let center = center
        lastChange = Task {
            await before?.value
            await change(center)
        }
    }
}
