import XCTest
import UserNotifications
@testable import SkiResort3D

@MainActor
final class RopeAlertTests: XCTestCase {
    private final class Center: ReminderCenter {
        var pending: [String: UNNotificationRequest] = [:]
        func askToNotify() async -> Bool { true }
        func notificationsDenied() async -> Bool { false }
        func pendingRequest(_ identifier: String) async -> UNNotificationRequest? { pending[identifier] }
        func add(_ request: UNNotificationRequest) async throws {
            await Task.yield()
            pending[request.identifier] = request
        }
        func removePendingNotificationRequests(withIdentifiers identifiers: [String]) {
            for id in identifiers { pending[id] = nil }
        }
    }

    func testLostAlertIsPlannedAndCanceledWhenTheTeammateIsBack() async {
        let center = Center()
        let alerts = RopeAlerts(center: center)
        alerts.strings = AppStrings(language: .en)
        alerts.planLost(slot: 3, who: "Mei", afterSec: 45)
        alerts.planLost(slot: 4, who: "Jo", afterSec: 45)
        alerts.cancelLost(slot: 3)
        await alerts.settle()
        XCTAssertEqual(Array(center.pending.keys), [RopeAlerts.lostId(4)])
        let trigger = center.pending[RopeAlerts.lostId(4)]?.trigger as? UNTimeIntervalNotificationTrigger
        XCTAssertEqual(trigger?.timeInterval, 45)

        XCTAssertEqual(center.pending[RopeAlerts.lostId(4)]?.content.title, "Lost contact with Jo")

        alerts.teammateAsks(slot: 3, who: "Mei", sos: true)
        alerts.cancelAllLost()
        await alerts.settle()
        XCTAssertEqual(center.pending.values.map(\.content.title), ["SOS from Mei"])

        alerts.cancelAll()
        await alerts.settle()
        XCTAssertTrue(center.pending.isEmpty)
    }

    /// Without these modes iOS stops the whole rope when the phone is locked.
    func testAppMayUseBluetoothInTheBackground() {
        let modes = Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []
        XCTAssertTrue(modes.contains("bluetooth-central"))
        XCTAssertTrue(modes.contains("bluetooth-peripheral"))
    }
}
