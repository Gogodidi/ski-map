import XCTest
@testable import SkiResort3D

private final class FakeFamilyApi: FamilyWatchApi {
    var sent: [FamilyWatchUpdate] = []
    var ended: [(link: FamilyLink, safe: Bool)] = []
    var error: FamilyWatchError?

    func send(_ link: FamilyLink, _ update: FamilyWatchUpdate) async throws {
        if let error { throw error }
        sent.append(update)
    }

    func end(_ link: FamilyLink, safe: Bool, name: String) async throws {
        if let error { throw error }
        ended.append((link, safe))
    }
}

private final class MemoryFamilyStorage: FamilyWatchStorage {
    var state = FamilyWatchState()
}

@MainActor
final class FamilyWatchTests: XCTestCase {
    private var api: FakeFamilyApi!
    private var storage: MemoryFamilyStorage!
    private var clock = Date(timeIntervalSince1970: 1_800_000_000)
    private var clockOff: TimeInterval = 0

    override func setUp() async throws {
        api = FakeFamilyApi()
        storage = MemoryFamilyStorage()
    }

    private func sharing() -> FamilyWatchSharing {
        FamilyWatchSharing(api: api, storage: storage, runsLoop: false, now: { self.clock + self.clockOff }, uptime: { self.clock.timeIntervalSince1970 })
    }

    private func session(hours: Double = 4, label: String = "Arc 2000") -> WatchSession {
        WatchSession(id: "w", label: label, startedAt: clock, deadline: clock.addingTimeInterval(hours * 3600))
    }

    private func started() -> FamilyWatchSharing {
        let family = sharing()
        family.follow(session())
        family.start(name: " Mei ")
        return family
    }

    private func spot(_ lat: Double) -> BridgeLocationPayload {
        BridgeLocationPayload(lat: lat, lon: 6.8, ele: 2100, heading: nil, accuracy: 8)
    }

    func testLinkCannotBeGuessedAndKeepsItsSecretsApart() {
        let link = FamilyLink.create()
        XCTAssertNotNil(link.viewKey.range(of: "^[A-Za-z0-9_-]{22}$", options: .regularExpression))
        XCTAssertNotNil(link.ownerToken.range(of: "^[A-Za-z0-9_-]{43}$", options: .regularExpression))
        XCTAssertNotEqual(link, FamilyLink.create())
        XCTAssertEqual(link.url(base: URL(string: "https://x.test/api")!).absoluteString, "https://x.test/api/family#\(link.viewKey)")
        // The same address as the service works out: sha256 in hex.
        XCTAssertEqual(
            FamilyLink(viewKey: "abc", ownerToken: "").id,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        )
    }

    func testATimerAloneSendsNothing() async {
        let family = sharing()
        family.follow(session())
        family.updateLocation(spot(45.57), at: clock)
        await family.syncOnce()
        family.follow(nil)
        await family.syncOnce()
        XCTAssertNil(family.url)
        XCTAssertTrue(api.sent.isEmpty && api.ended.isEmpty)
    }

    func testSendsTheLastPositionWithItsAgeOnceAMinute() async throws {
        let family = started()
        await family.syncOnce()
        XCTAssertNil(try XCTUnwrap(api.sent.last).location)

        // The first position does not wait for the minute to pass.
        clock += 20
        family.updateLocation(spot(45.57), at: clock - 2)
        await family.syncOnce()
        let first = try XCTUnwrap(api.sent.last)
        XCTAssertEqual(first.location, .init(lat: 45.57, lon: 6.8, ele: 2100, accuracy: 8, ageMs: 2000))
        XCTAssertEqual([first.name, first.note], ["Mei", "Arc 2000"])
        XCTAssertEqual(first.dueInMs, (4 * 3600 - 20 + 30) * 1000)
        XCTAssertEqual(family.positionAt, clock - 2)

        clock += 30
        family.updateLocation(spot(45.58), at: clock)
        await family.syncOnce()
        XCTAssertEqual(api.sent.count, 2)
        clock += 31
        family.updateLocation(spot(45.1), at: clock - 100)
        await family.syncOnce()
        XCTAssertEqual(api.sent.last?.location?.lat, 45.58)
        XCTAssertEqual(api.sent.last?.location?.ageMs, 31_000)
    }

    func testAnOldPositionDoesNotLookNewWhenTheClockIsSetBack() async {
        let family = started()
        family.updateLocation(spot(45.57), at: clock)
        await family.syncOnce()
        clock += 60
        clockOff = -3600
        await family.syncOnce()
        XCTAssertEqual(api.sent.last?.location?.ageMs, 60_000)
        clock += 60
        family.updateLocation(spot(45.6), at: clock + clockOff)
        await family.syncOnce()
        XCTAssertEqual(api.sent.last?.location?.lat, 45.6)
    }

    func testAPlanFamilyCannotSeeYetIsReported() async {
        let family = started()
        await family.syncOnce()
        api.error = .offline
        clock += 60
        await family.syncOnce()
        XCTAssertFalse(family.isPlanUnsent)
        family.follow(session(hours: 6))
        clock += 60
        await family.syncOnce()
        XCTAssertTrue(family.isPlanUnsent)
    }

    func testFamilyReadsTheSameMinuteAsTheApp() async throws {
        clock += 59
        let family = started()
        let shown = (session().deadline.timeIntervalSince1970 / 60).rounded(.down)
        await family.syncOnce()
        let dueIn = Double(try XCTUnwrap(api.sent.last).dueInMs) / 1000
        for off in [-25.0, 0, 25] {
            XCTAssertEqual(((clock.timeIntervalSince1970 + off + dueIn) / 60).rounded(.down), shown)
        }
    }

    func testAnOldPositionFromBeforeSharingIsNotSent() async {
        let family = started()
        family.updateLocation(spot(45.57), at: clock - 600)
        await family.syncOnce()
        XCTAssertNil(api.sent.last?.location)
    }

    func testWithoutAConnectionItSaysWhatFamilyStillSeesAndTriesAgainSooner() async {
        let family = started()
        family.updateLocation(spot(45.57), at: clock)
        await family.syncOnce()
        let seen = family.positionAt
        api.error = .offline
        clock += 60
        family.updateLocation(spot(45.6), at: clock)
        await family.syncOnce()
        XCTAssertTrue(family.isFailing)
        XCTAssertEqual(family.positionAt, seen)
        api.error = nil
        clock += 15
        await family.syncOnce()
        XCTAssertEqual(api.sent.last?.location?.lat, 45.6)
        XCTAssertFalse(family.isFailing)
    }

    func testMovingTheReturnAndSosDoNotWaitAMinute() async {
        let family = started()
        await family.syncOnce()
        clock += 15
        family.follow(session(hours: 6))
        await family.syncOnce()
        // The return is at second 15 of its minute, and goes out as the middle of that minute.
        XCTAssertEqual(api.sent.last?.dueInMs, (6 * 3600 + 15) * 1000)
        clock += 15
        family.setSos(true)
        await family.syncOnce()
        XCTAssertEqual(api.sent.last?.sos, true)
    }

    func testEndingWithoutAConnectionIsRememberedUntilTheServiceConfirmsIt() async {
        let family = started()
        let link = family.link
        await family.syncOnce()
        api.error = .offline
        family.end(safe: true)
        family.follow(nil)
        await family.syncOnce()
        XCTAssertTrue(family.isRemoving && family.isSafeUntold)
        // Kept awake until it is through, but not for ever.
        XCTAssertTrue(family.needsBackground)
        XCTAssertNil(family.link)

        // The app was closed in between.
        api.error = nil
        let later = sharing()
        XCTAssertTrue(later.isRemoving)
        await later.syncOnce()
        XCTAssertEqual(api.ended.count, 1)
        XCTAssertEqual(api.ended.first?.link, link)
        XCTAssertEqual(api.ended.first?.safe, true)
        XCTAssertFalse(later.isRemoving || later.needsBackground)
    }

    func testSharingGoesOnAfterARestartButNotWithoutAWatch() async {
        let link = started().link
        storage.state.positionAt = clock
        let restarted = sharing()
        restarted.follow(session())
        XCTAssertEqual(restarted.link, link)
        // Family still sees the position from before.
        XCTAssertEqual(restarted.positionAt, clock)
        await restarted.syncOnce()
        XCTAssertEqual(api.sent.last?.name, "Mei")

        let reinstalled = sharing()
        reinstalled.follow(nil)
        await reinstalled.syncOnce()
        XCTAssertNil(reinstalled.link)
        XCTAssertEqual(api.ended.first?.safe, false)
    }

    func testTheNextLinkIsNewAndADeadOneIsNotShownAsWorking() async {
        let family = started()
        let first = family.link
        family.end(safe: false)
        family.start(name: "Mei")
        XCTAssertNotEqual(family.link, first)
        await family.syncOnce()
        api.error = .ended
        clock += 60
        await family.syncOnce()
        XCTAssertNil(family.link)
        XCTAssertTrue(family.hasEnded)
        XCTAssertNil(storage.state.link)
    }

    func testSharingEndsByItselfADayAfterThePlannedReturn() async {
        let family = started()
        clock += 28 * 3600
        await family.syncOnce()
        XCTAssertNil(family.link)
        XCTAssertEqual(api.ended.count, 1)
        XCTAssertTrue(api.sent.isEmpty)
    }

    func testRequestsMatchTheService() async throws {
        FamilyStubProtocol.replies = [
            (200, #"{"ok":true}"#), (204, ""), (410, #"{"error":"watch_ended"}"#), (403, "<html>Sign in to Wi-Fi</html>"),
        ]
        FamilyStubProtocol.seen = []
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [FamilyStubProtocol.self]
        let client = FamilyWatchClient(baseURL: URL(string: "https://example.test/api")!, session: URLSession(configuration: config))
        let link = FamilyLink(viewKey: "abc", ownerToken: "owner")
        let update = FamilyWatchUpdate(name: "Mei", note: "", tz: "Europe/Paris", dueInMs: 1, graceMin: 30, sos: false, battery: nil, location: nil)

        try await client.send(link, update)
        try await client.end(link, safe: true, name: "Mei")
        XCTAssertEqual(FamilyStubProtocol.seen.map { "\($0.httpMethod!) \($0.url!.path)" }, [
            "PUT /api/watch/\(link.id)", "POST /api/watch/\(link.id)/end",
        ])
        XCTAssertEqual(FamilyStubProtocol.seen.first?.value(forHTTPHeaderField: "Authorization"), "Bearer owner")
        // A lift's Wi-Fi sign-in page is no answer from the service.
        for expected in [FamilyWatchError.ended, .offline] {
            do {
                try await client.send(link, update)
                XCTFail("expected an error")
            } catch { XCTAssertEqual(error as? FamilyWatchError, expected) }
        }
    }
}

private final class FamilyStubProtocol: URLProtocol {
    static var replies: [(Int, String)] = []
    static var seen: [URLRequest] = []

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        Self.seen.append(request)
        let (status, body) = Self.replies.removeFirst()
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}
