import UserNotifications
import XCTest
@testable import SkiResort3D

/// The "time is up" reminder must be set, or the watch must say that it isn't.
@MainActor
final class WatchReminderTests: XCTestCase {
    /// Called from the main thread and from others at the same time, like the real one, so it is locked.
    private final class FakeCenter: ReminderCenter {
        private let lock = NSLock()
        private var isDenied = false
        private var refusalsLeft = 0
        private var requests: [String: UNNotificationRequest] = [:]

        var denied: Bool {
            get { lock.withLock { isDenied } }
            set { lock.withLock { isDenied = newValue } }
        }
        /// How many requests iOS refuses before it accepts one.
        var refusals: Int {
            get { lock.withLock { refusalsLeft } }
            set { lock.withLock { refusalsLeft = newValue } }
        }
        var pending: [String: UNNotificationRequest] { lock.withLock { requests } }

        func askToNotify() async -> Bool { !denied }
        func notificationsDenied() async -> Bool { denied }
        func pendingRequest(_ identifier: String) async -> UNNotificationRequest? { pending[identifier] }
        func add(_ request: UNNotificationRequest) async throws {
            try lock.withLock {
                if refusalsLeft > 0 {
                    refusalsLeft -= 1
                    throw NSError(domain: UNErrorDomain, code: UNError.Code.notificationsNotAllowed.rawValue)
                }
                requests[request.identifier] = request
            }
        }
        func removePendingNotificationRequests(withIdentifiers identifiers: [String]) {
            lock.withLock {
                // While notifications are off, iOS keeps the request and brings it back later
                if !isDenied { identifiers.forEach { requests[$0] = nil } }
            }
        }
    }

    private let strings = AppStrings(code: "zh-TW")
    private var defaults: UserDefaults!

    override func setUp() async throws {
        defaults = UserDefaults(suiteName: "WatchReminderTests")
        defaults.removePersistentDomain(forName: "WatchReminderTests")
    }

    private func manager(_ center: FakeCenter) -> WatchSessionManager {
        WatchSessionManager(center: center, defaults: defaults, retryDelayNs: 1_000)
    }

    func testReminderIsSetAndRemoved() async {
        let center = FakeCenter()
        let watch = manager(center)
        watch.startSession(label: "Trip", durationMinutes: 15, strings: strings)
        await watch.checkReminder(strings: strings)
        XCTAssertEqual(center.pending.count, 1)
        XCTAssertFalse(watch.remindersOff)
        watch.stopSession()
        XCTAssertTrue(center.pending.isEmpty)
    }

    func testRefusedRequestIsTriedAgain() async {
        let center = FakeCenter()
        center.refusals = 2
        let watch = manager(center)
        watch.startSession(label: "Trip", durationMinutes: 15, strings: strings)
        await watch.checkReminder(strings: strings)
        XCTAssertEqual(center.pending.count, 1)
        XCTAssertFalse(watch.remindersOff)
    }

    func testReminderOfAnEarlierWatchIsReplaced() async {
        let center = FakeCenter()
        let watch = manager(center)
        watch.startSession(label: "Old", durationMinutes: 15, strings: strings)
        await watch.checkReminder(strings: strings)
        center.denied = true
        watch.stopSession()
        watch.startSession(label: "New", durationMinutes: 60, strings: strings)
        await watch.checkReminder(strings: strings)
        XCTAssertTrue(watch.remindersOff)

        center.denied = false
        let restarted = manager(center)
        await restarted.checkReminder(strings: strings)
        XCTAssertFalse(restarted.remindersOff)
        XCTAssertEqual(center.pending.count, 1)
        let body = center.pending.values.first?.content.body ?? ""
        XCTAssertTrue(body.contains("New"), body)
    }

    func testReminderOfAnEndedWatchIsRemoved() async {
        let center = FakeCenter()
        let watch = manager(center)
        watch.startSession(label: "Trip", durationMinutes: 15, strings: strings)
        await watch.checkReminder(strings: strings)
        center.denied = true
        watch.stopSession()
        XCTAssertEqual(center.pending.count, 1)
        center.denied = false
        await watch.checkReminder(strings: strings)
        XCTAssertTrue(center.pending.isEmpty)
    }

    func testRestartStillWarnsAndThenSetsTheReminder() async {
        let center = FakeCenter()
        center.denied = true
        let first = manager(center)
        first.startSession(label: "Trip", durationMinutes: 15, strings: strings)
        await first.checkReminder(strings: strings)
        XCTAssertTrue(first.remindersOff)

        let restarted = manager(center)
        XCTAssertTrue(restarted.isActive)
        await restarted.checkReminder(strings: strings)
        XCTAssertTrue(restarted.remindersOff)
        XCTAssertTrue(center.pending.isEmpty)

        center.denied = false
        await restarted.checkReminder(strings: strings)
        XCTAssertFalse(restarted.remindersOff)
        XCTAssertEqual(center.pending.count, 1)
    }
}
