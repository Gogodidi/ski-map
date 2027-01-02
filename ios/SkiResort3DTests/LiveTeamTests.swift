import UIKit
import XCTest
@testable import SkiResort3D

private final class FakeTeamApi: TeamApi {
    var calls: [String] = []
    var uploads: [TeamPositionUpload?] = []
    var sent: [TeamUpload?] = []
    var share = 3
    var mySos = false
    var friendSos = false
    var friendSaidAt: Int64?
    var friendSosAt: Int64?
    var error: TeamApiError?
    var profileError: TeamApiError?
    var friendLocation: TeamSnapshot.Member.Location? = .init(lat: 45.57, lon: 6.83, ele: 2100, heading: nil, at: 1_000_000)
    var myLocation: TeamSnapshot.Member.Location?

    private func reply(_ call: String, token: String? = nil) throws -> TeamSnapshot {
        calls.append(call)
        if let error { throw error }
        return TeamSnapshot(
            now: 1_060_000, me: "me", token: token, share: share,
            team: .init(id: "TEAM22", code: "ABC234", name: "Les Arcs", captainId: "me", rope: "key1"),
            members: [
                .init(id: "me", name: "Eric", color: "#0284c7", emoji: "", photo: "", location: myLocation, slot: 4, sos: mySos),
                .init(id: "f", name: "Mei", color: "#7c3aed", emoji: "🦊", photo: "v1", location: friendLocation, slot: 5, sos: friendSos, sosAt: friendSosAt, saidAt: friendSaidAt),
            ]
        )
    }

    func create(teamName: String, profile: TeamProfile) async throws -> TeamSnapshot { try reply("create", token: "t") }
    func join(code: String, profile: TeamProfile) async throws -> TeamSnapshot { try reply("join \(code)", token: "t") }
    func sync(_ m: TeamMembership, sent: TeamUpload?) async throws -> TeamSnapshot {
        self.sent.append(sent)
        uploads.append(sent?.position)
        if let sent, sent.share == share { mySos = sent.sos }
        return try reply("sync")
    }
    func updateProfile(_ m: TeamMembership, profile: TeamProfile) async throws -> TeamSnapshot {
        let snapshot = try reply("profile \(profile.name)")
        if let profileError { throw profileError }
        return snapshot
    }
    func photo(_ m: TeamMembership, memberId: String) async throws -> Data {
        calls.append("photo \(memberId)")
        return Data([1, 2, 3])
    }
    func deleteMyPosition(_ m: TeamMembership) async throws { _ = try reply("delete") }
    func leave(_ m: TeamMembership) async throws { _ = try reply("leave") }
    func makeLeader(_ m: TeamMembership, memberId: String) async throws -> TeamSnapshot { try reply("leader \(memberId)") }
    func remove(_ m: TeamMembership, memberId: String) async throws -> TeamSnapshot { try reply("remove \(memberId)") }
    func saveMeetup(_ m: TeamMembership, _ meetup: Meetup) async throws -> TeamSnapshot { try reply("meet") }
    func cancelMeetup(_ m: TeamMembership, id: String) async throws -> TeamSnapshot { try reply("cancel meet") }
    func answerMeetup(_ m: TeamMembership, id: String, rev: Int, answer: String?) async throws -> TeamSnapshot { try reply("answer") }
    func registerPush(_ m: TeamMembership, _ address: PushAddress) async throws -> Bool { true }
    func removePush(_ m: TeamMembership) async throws {}
}

private final class MemoryTeamStorage: TeamStorage {
    var membership: TeamMembership?
    var inviteCode = ""
    var profile = TeamProfile(name: "Eric")
    var sharingUntil: Date?
    var mustDeletePosition = false
    var sharesWhileRecording = true
    var sosUntil: Date?
    var toldCalls: [String: Int64] = [:]
    var rope: TeamRope?
}

@MainActor
final class LiveTeamTests: XCTestCase {
    private var api: FakeTeamApi!
    private var storage: MemoryTeamStorage!
    private var clock = Date(timeIntervalSince1970: 5_000)
    private let here = BridgeLocationPayload(lat: 45.5, lon: 6.8, ele: 1900, heading: 10, accuracy: 5)

    override func setUp() async throws {
        api = FakeTeamApi()
        storage = MemoryTeamStorage()
    }

    private func makeBackend() -> LiveTeamBackend {
        LiveTeamBackend(api: api, storage: storage, runsLoop: false, now: { self.clock })
    }

    func testRecordingSharesMyPositionAndShowsRealTeammates() async {
        let team = makeBackend()
        await team.createRoom(name: "Les Arcs")
        XCTAssertEqual(team.activeRoom?.inviteCode, "ABC234")
        XCTAssertFalse(team.isSharing, "being in a team shares nothing yet")
        team.updateMyLocation(here, at: clock)
        await team.syncOnce()
        XCTAssertNil(api.uploads.last!)
        team.setRecording(.recording)
        XCTAssertTrue(team.isSharing)
        XCTAssertEqual(storage.membership?.token, "t")
        XCTAssertEqual(storage.membership?.code, "TEAM22", "the address stays when the invite code changes")

        team.updateMyLocation(here, at: clock)
        clock += 3
        await team.syncOnce()
        XCTAssertEqual(api.uploads.last??.lat, 45.5)
        XCTAssertEqual(api.uploads.last??.ageMs, 3000)
        XCTAssertEqual(api.sent.last??.share, 3)

        // The same fix is not sent twice.
        await team.syncOnce()
        XCTAssertNil(api.uploads.last!)

        let pins = team.buildBridgePayloads()
        XCTAssertEqual(pins.map(\.name), ["Mei"])
        XCTAssertEqual(pins[0].avatar, "data:image/jpeg;base64,AQID")
        // 60 s old by the service's clock, whatever this phone's clock says.
        XCTAssertEqual(pins[0].updatedAt, Int64(clock.timeIntervalSince1970 * 1000) - 60_000)
    }

    func testTheMapListsTeammatesWhoShareNothing() async {
        let team = makeBackend()
        XCTAssertNil(team.buildBridgeTeam())
        await team.createRoom(name: "")
        await team.syncOnce()
        let listed = team.buildBridgeTeam()
        XCTAssertNotNil(listed)
        XCTAssertEqual(listed?.members.map(\.id), team.members.filter { $0.id != team.myId }.map(\.id))
        XCTAssertFalse(listed?.members.contains { $0.id == team.myId } ?? true)
    }

    func testStoppingDeletesThePositionEvenWhenOfflineAtFirst() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        team.updateMyLocation(here, at: clock)
        api.error = .offline
        team.setRecording(.recording)
        team.setRecording(.paused)
        await team.syncOnce()
        XCTAssertEqual(team.connection, .offline)
        XCTAssertTrue(storage.mustDeletePosition)
        XCTAssertTrue(team.isRemovingPosition)

        api.error = nil
        api.calls = []
        api.myLocation = .init(lat: 1, lon: 1, ele: nil, heading: nil, at: 1_060_000)
        await team.syncOnce()
        XCTAssertEqual(Array(api.calls.prefix(2)), ["delete", "sync"])
        XCTAssertNil(api.uploads.last!)
        XCTAssertFalse(storage.mustDeletePosition)
        XCTAssertFalse(team.isRemovingPosition)
        XCTAssertNil(team.members.first { $0.id == "me" }?.position)
    }

    func testAnOldOrInvalidFixIsNotSentAsCurrent() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        team.setRecording(.recording)
        team.updateMyLocation(here, at: clock - 3600)
        team.updateMyLocation(BridgeLocationPayload(lat: 1, lon: 1, ele: nil, heading: nil, accuracy: nil), at: clock)
        await team.syncOnce()
        XCTAssertNil(api.uploads.last!)
    }

    func testSharingTurnsItselfOff() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        team.setRecording(.recording)
        clock += TimeInterval(LiveTeamBackend.sharingHours * 3600 + 1)
        team.updateMyLocation(here, at: clock)
        api.calls = []
        await team.syncOnce()
        XCTAssertFalse(team.isSharing)
        XCTAssertEqual(api.calls.first, "delete")
        XCTAssertNil(api.uploads.last!)
    }

    func testSharingThatRanOutWhileClosedIsCleanedUp() async {
        storage.membership = TeamMembership(code: "ABC234", memberId: "me", token: "t")
        storage.sharingUntil = clock - 10
        let team = makeBackend()
        XCTAssertFalse(team.isSharing)
        await team.syncOnce()
        XCTAssertEqual(api.calls.first, "delete")
    }

    func testReopeningKeepsTheTeamButARecordingThatWasCutOffIsOver() async {
        storage.membership = TeamMembership(code: "ABC234", memberId: "me", token: "t")
        storage.sharingUntil = clock + 100
        storage.inviteCode = "ABC234"
        storage.rope = TeamRope(key: "k", slot: 4, people: [.init(id: "f", name: "Mei", color: "#7c3aed", emoji: "", isLeader: false, slot: 5)])
        let team = makeBackend()
        XCTAssertEqual(team.activeRoom?.inviteCode, "ABC234")
        XCTAssertFalse(team.isSharing)
        XCTAssertTrue(storage.mustDeletePosition)
        // Without a signal Bluetooth still knows who is who.
        XCTAssertEqual(team.rope?.key, "k")
        team.setNearby([5: NearbyReport(heardAtMs: ms(clock), position: nearby(at: clock), isSos: false)])
        XCTAssertEqual(team.buildBridgePayloads().map(\.name), ["Mei"])
    }

    private func ms(_ at: Date) -> Int64 { Int64(at.timeIntervalSince1970 * 1000) }

    private func nearby(at: Date) -> TeamMember.Position {
        .init(lat: 45.6, lon: 6.9, ele: 2000, heading: nil, updatedAtMs: ms(at), isNearby: true)
    }

    func testTheNewerOfNetworkAndBluetoothIsShown() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        // The service's position is 60 s old.
        team.setNearby([5: NearbyReport(heardAtMs: ms(clock - 61), position: nearby(at: clock - 61), isSos: false)])
        XCTAssertEqual(team.buildBridgePayloads()[0].lat, 45.57)
        team.setNearby([5: NearbyReport(heardAtMs: ms(clock - 5), position: nearby(at: clock - 5), isSos: false)])
        XCTAssertEqual(team.buildBridgePayloads()[0].lat, 45.6)
        XCTAssertEqual(team.members.first { $0.id == "f" }?.position?.isNearby, true)
        // A call for help over Bluetooth counts until a later position from the service comes without it.
        team.setNearby([5: NearbyReport(heardAtMs: ms(clock), position: nil, isSos: true)])
        XCTAssertEqual(team.members.first { $0.id == "f" }?.isSos, true)
        team.setNearby([5: NearbyReport(heardAtMs: ms(clock - 61), position: nil, isSos: true)])
        XCTAssertEqual(team.members.first { $0.id == "f" }?.isSos, false)
        team.setNearby([5: NearbyReport(heardAtMs: ms(clock - 5), position: nearby(at: clock - 5), isSos: false)])
        clock += 31 * 60
        await team.syncOnce()
        XCTAssertEqual(team.buildBridgePayloads()[0].lat, 45.57)
    }

    func testCallingForHelpSharesWithoutARecordingUntilItEnds() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        team.updateMyLocation(here, at: clock - 600)
        team.setSos(true)
        XCTAssertTrue(team.isSharing)
        await team.syncOnce()
        XCTAssertEqual(api.sent.last??.sos, true)
        XCTAssertEqual(api.uploads.last??.ageMs, 600_000, "an old position with its true age")

        // The app is closed by the system and opened again.
        let again = makeBackend()
        XCTAssertTrue(again.isSos)
        XCTAssertTrue(again.isSharing)
        again.setSos(false)
        XCTAssertFalse(again.isSharing)
        XCTAssertTrue(storage.mustDeletePosition)
    }

    func testATeammatesCallForHelpIsToldOnce() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        var calls: [String] = []
        team.onTeammateSos = { calls.append($0.name) }
        api.friendSos = true
        await team.syncOnce()
        await team.syncOnce()
        XCTAssertEqual(calls, ["Mei"])
        XCTAssertTrue(team.buildBridgePayloads()[0].sos)
    }

    func testEachCallForHelpIsToldOnceAlsoWhenTheAppWasClosedInBetween() async {
        var said: [String] = []
        func start() -> LiveTeamBackend {
            let team = makeBackend()
            team.onTeammateSos = { said.append(SosNotices.call(of: $0, ended: false) ?? "?") }
            team.onTeammateSosEnded = { said.append(SosNotices.call(of: $0, ended: true) ?? "?") }
            return team
        }
        await start().createRoom(name: "")
        api.friendSos = true
        api.friendSosAt = 5
        await start().syncOnce()
        await start().syncOnce()
        XCTAssertEqual(said, ["5"])
        // It ended and began again while this phone was away.
        api.friendSosAt = 9
        await start().syncOnce()
        XCTAssertEqual(said, ["5", "9"])
        // Bluetooth alone never says that it is over, and before the service has answered nothing is known.
        api.friendSos = false
        api.friendSosAt = 0
        let team = start()
        team.setNearby([:])
        api.error = .offline
        await team.syncOnce()
        XCTAssertEqual(said.count, 2)
        api.error = nil
        await team.syncOnce()
        await team.syncOnce()
        await start().syncOnce()
        XCTAssertEqual(said, ["5", "9", "9-end"])
    }

    func testTheNotificationOfACallForHelpMatchesThePushMessage() {
        var mei = TeamMember(id: "f", name: "Mei", color: "", emoji: "", photoVersion: "", isLeader: false)
        mei.isSos = true
        mei.sosAt = 5
        let call = SosNotices.content(mei, ended: false, strings: AppStrings(language: .en))
        XCTAssertEqual(call.title, "SOS from Mei")
        XCTAssertEqual(call.userInfo as? [String: String], ["sos": "f", "call": "5"])
        let end = SosNotices.content(mei, ended: true, strings: AppStrings(language: .en))
        XCTAssertEqual(end.title, "Mei ended the SOS")
        XCTAssertEqual(end.userInfo["call"] as? String, "5-end")
    }

    func testACallForHelpGetsThroughWithoutAPositionAndAfterBeingTurnedAway() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        team.setSos(true)
        api.share = 4 // A stop of this phone arrived late, so the service wants the next number.
        await team.syncOnce()
        XCTAssertFalse(api.mySos)
        XCTAssertEqual(team.sosDelivery, .sending)
        await team.syncOnce()
        XCTAssertTrue(api.mySos)
        XCTAssertEqual(team.sosDelivery, .withoutPosition)
        api.myLocation = api.friendLocation
        await team.syncOnce()
        XCTAssertEqual(team.sosDelivery, .delivered)
        team.setSos(false)
        api.error = .offline
        await team.syncOnce()
        XCTAssertEqual(team.sosDelivery, .ending)
        api.error = nil
        api.mySos = false
        await team.syncOnce()
        XCTAssertEqual(team.sosDelivery, .ended)
    }

    func testTheLastWordCountsWhicheverWayItCame() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        var calls: [String] = []
        team.onTeammateSos = { calls.append($0.name) }
        func mei() -> TeamMember? { team.members.first { $0.id == "f" } }
        func heard(sos: Bool, hasLeft: Bool = false) {
            team.setNearby([5: NearbyReport(heardAtMs: ms(clock), position: nil, isSos: sos, hasLeft: hasLeft)])
        }

        heard(sos: true)
        XCTAssertEqual(mei()?.isSos, true)
        // Mei ends the call and stops out of Bluetooth range. Only the service knows.
        clock += 10
        let location = api.friendLocation
        api.friendLocation = nil
        api.friendSaidAt = 1_060_000
        await team.syncOnce()
        XCTAssertEqual(mei()?.isSos, false)
        XCTAssertNil(mei()?.position)
        // A second call soon after is told again.
        clock += 60
        api.friendSos = true
        await team.syncOnce()
        await team.syncOnce()
        XCTAssertEqual(calls, ["Mei", "Mei"])
        // Then this phone has no signal, and hears that Mei is fine, and later that Mei stopped.
        clock += 10
        heard(sos: false)
        XCTAssertEqual(mei()?.isSos, false)
        api.friendLocation = location
        await team.syncOnce()
        clock += 10
        heard(sos: false, hasLeft: true)
        XCTAssertNil(mei()?.position)
        // Someone this phone has not heard of yet.
        team.setNearby([9: NearbyReport(heardAtMs: ms(clock), position: nil, isSos: true)])
        XCTAssertEqual(calls.last, "#9")
    }

    func testRecordingWithoutSharing() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        team.setSharesWhileRecording(false)
        team.setRecording(.recording)
        XCTAssertFalse(team.isSharing)
        team.setSharesWhileRecording(true)
        XCTAssertTrue(team.isSharing)
    }

    func testAForgottenRecordingEnds() {
        let start = Date(timeIntervalSince1970: 0)
        var day = ForgottenRecording(startedAt: start)
        day.moved(toLat: 45.5, lon: 6.8, at: start)
        // A long lunch, then skiing again.
        XCTAssertFalse(day.isOver(at: start + 110 * 60))
        day.moved(toLat: 45.51, lon: 6.8, at: start + 110 * 60)
        XCTAssertFalse(day.isOver(at: start + 200 * 60))
        // Small jumps in the hotel are not moving.
        day.moved(toLat: 45.511, lon: 6.8, at: start + 220 * 60)
        XCTAssertTrue(day.isOver(at: start + 231 * 60))

        day.paused(true, at: start + 231 * 60)
        XCTAssertFalse(day.isOver(at: start + 11 * 3600))
        XCTAssertTrue(day.isOver(at: start + 12 * 3600))
    }

    func testRemovedFromTheTeam() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        team.setRecording(.recording)
        var background: [Bool] = []
        team.onSharingChanged = { background.append($0) }
        api.error = .notMember
        await team.syncOnce()
        XCTAssertNil(team.activeRoom)
        XCTAssertNil(storage.membership)
        XCTAssertEqual(team.notice, .removed)
        XCTAssertEqual(background, [false])
    }

    func testLeavingWithoutAConnectionStopsSharingButKeepsTheTeam() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        team.setRecording(.recording)
        api.error = .offline
        await team.leaveRoom()
        XCTAssertNotNil(team.activeRoom)
        XCTAssertFalse(team.isSharing)
        XCTAssertEqual(team.notice, .offline)
        team.setRecording(.paused)
        team.setRecording(.recording)
        XCTAssertFalse(team.isSharing, "going on with the recording must not share again")
        api.error = nil
        await team.leaveRoom()
        XCTAssertNil(team.activeRoom)
        XCTAssertNil(storage.membership)
    }

    func testJoinChecksTheCodeFirst() async {
        let team = makeBackend()
        await team.joinRoom(code: "../../x")
        XCTAssertEqual(team.notice, .teamNotFound)
        XCTAssertEqual(api.calls, [])
        await team.joinRoom(code: " abc234 ")
        XCTAssertEqual(api.calls, ["join ABC234"])
    }

    func testProfileChangeReachesTheTeam() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        team.saveProfile(TeamProfile(name: "  Eric L  ", emoji: "🏂", photo: nil))
        await team.syncOnce()
        XCTAssertEqual(storage.profile.name, "Eric L")
        XCTAssertTrue(api.calls.contains("profile Eric L"))
        api.calls = []
        await team.syncOnce()
        XCTAssertFalse(api.calls.contains("profile Eric L"))
    }

    func testRefusedProfileDoesNotHoldUpPositions() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        team.setRecording(.recording)
        team.updateMyLocation(here, at: clock)
        api.profileError = .other("bad_photo")
        team.saveProfile(TeamProfile(name: "Eric L", emoji: "🏂", photo: nil))
        await team.syncOnce()
        XCTAssertNotNil(team.notice)
        XCTAssertEqual(team.connection, .online)
        XCTAssertEqual(api.uploads.last??.lat, 45.5)
        api.calls = []
        await team.syncOnce()
        XCTAssertEqual(api.calls.first, "sync")
    }

    func testPhotoIsSquareSmallJpeg() throws {
        let big = UIGraphicsImageRenderer(size: CGSize(width: 1200, height: 800)).image { c in
            UIColor.red.setFill()
            c.fill(CGRect(x: 0, y: 0, width: 1200, height: 800))
        }
        let out = try XCTUnwrap(TeamPhoto.prepare(try XCTUnwrap(big.pngData())))
        XCTAssertEqual(Array(out.prefix(3)), [0xFF, 0xD8, 0xFF])
        XCTAssertLessThanOrEqual(out.count, TeamPhoto.maxBytes)
        let image = try XCTUnwrap(UIImage(data: out))
        XCTAssertEqual(image.size.width * image.scale, 192)
        XCTAssertEqual(image.size.height * image.scale, 192)
        XCTAssertNil(TeamPhoto.prepare(Data("not a picture".utf8)))
    }

    func testRequestsMatchTheService() async throws {
        StubProtocol.replies = [
            (201, ##"{"now":5,"me":"0123456789abcdef","token":"tok","share":0,"team":{"id":"ABC234","code":"ABC234","name":"L","captainId":"0123456789abcdef"},"members":[{"id":"0123456789abcdef","name":"E","color":"#0284c7","emoji":"","photo":"","location":null}]}"##),
            (401, #"{"error":"not_member"}"#),
            (401, "<html>Sign in to Wi-Fi</html>"),
        ]
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [StubProtocol.self]
        let client = TeamApiClient(baseURL: URL(string: "https://example.test/api")!, session: URLSession(configuration: config))

        let snapshot = try await client.create(teamName: "L", profile: TeamProfile(name: " E ", emoji: "", photo: nil))
        XCTAssertEqual(snapshot.token, "tok")
        XCTAssertEqual(StubProtocol.seen.last?.url?.path, "/api/teams")

        let membership = TeamMembership(code: "ABC234", memberId: "0123456789abcdef", token: "tok")
        do {
            _ = try await client.sync(membership, sent: nil)
            XCTFail("expected an error")
        } catch { XCTAssertEqual(error as? TeamApiError, .notMember) }
        XCTAssertEqual(StubProtocol.seen.last?.url?.path, "/api/teams/ABC234/sync")
        XCTAssertEqual(StubProtocol.seen.last?.value(forHTTPHeaderField: "Authorization"), "Bearer tok")

        // A Wi-Fi sign-in page must not throw the user out of the team.
        do {
            _ = try await client.sync(membership, sent: nil)
            XCTFail("expected an error")
        } catch { XCTAssertEqual(error as? TeamApiError, .offline) }
    }
}

private final class StubProtocol: URLProtocol {
    static var replies: [(Int, String)] = []
    static var seen: [URLRequest] = []

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        Self.seen.append(request)
        let (status, body) = Self.replies.removeFirst()
        let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}
