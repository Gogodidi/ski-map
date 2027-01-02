import UIKit
import XCTest
@testable import SkiResort3D

private final class FakeTeamApi: TeamApi {
    var calls: [String] = []
    var uploads: [TeamPositionUpload?] = []
    var error: TeamApiError?
    var profileError: TeamApiError?
    var friendLocation: TeamSnapshot.Member.Location? = .init(lat: 45.57, lon: 6.83, ele: 2100, heading: nil, at: 1_000_000)
    var myLocation: TeamSnapshot.Member.Location?

    private func reply(_ call: String, token: String? = nil) throws -> TeamSnapshot {
        calls.append(call)
        if let error { throw error }
        return TeamSnapshot(
            now: 1_060_000, me: "me", token: token, share: 3,
            team: .init(id: "TEAM22", code: "ABC234", name: "Les Arcs", captainId: "me"),
            members: [
                .init(id: "me", name: "Eric", color: "#0284c7", emoji: "", photo: "", location: myLocation),
                .init(id: "f", name: "Mei", color: "#7c3aed", emoji: "🦊", photo: "v1", location: friendLocation),
            ]
        )
    }

    func create(teamName: String, profile: TeamProfile) async throws -> TeamSnapshot { try reply("create", token: "t") }
    func join(code: String, profile: TeamProfile) async throws -> TeamSnapshot { try reply("join \(code)", token: "t") }
    func sync(_ m: TeamMembership, position: TeamPositionUpload?) async throws -> TeamSnapshot {
        uploads.append(position)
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

    func testCreatingSharesMyPositionAndShowsRealTeammates() async {
        let team = makeBackend()
        await team.createRoom(name: "Les Arcs")
        XCTAssertEqual(team.activeRoom?.inviteCode, "ABC234")
        XCTAssertTrue(team.isSharing)
        XCTAssertEqual(storage.membership?.token, "t")
        XCTAssertEqual(storage.membership?.code, "TEAM22", "the address stays when the invite code changes")

        team.updateMyLocation(here, at: clock)
        clock += 3
        await team.syncOnce()
        XCTAssertEqual(api.uploads.last??.lat, 45.5)
        XCTAssertEqual(api.uploads.last??.ageMs, 3000)
        XCTAssertEqual(api.uploads.last??.share, 3)

        // The same fix is not sent twice.
        await team.syncOnce()
        XCTAssertNil(api.uploads.last!)

        let pins = team.buildBridgePayloads()
        XCTAssertEqual(pins.map(\.name), ["Mei"])
        XCTAssertEqual(pins[0].avatar, "data:image/jpeg;base64,AQID")
        // 60 s old by the service's clock, whatever this phone's clock says.
        XCTAssertEqual(pins[0].updatedAt, Int64(clock.timeIntervalSince1970 * 1000) - 60_000)
    }

    func testStoppingDeletesThePositionEvenWhenOfflineAtFirst() async {
        let team = makeBackend()
        await team.createRoom(name: "")
        team.updateMyLocation(here, at: clock)
        api.error = .offline
        team.setSharing(false)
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
        team.updateMyLocation(here, at: clock - 3600)
        team.updateMyLocation(BridgeLocationPayload(lat: 1, lon: 1, ele: nil, heading: nil, accuracy: nil), at: clock)
        await team.syncOnce()
        XCTAssertNil(api.uploads.last!)
    }

    func testSharingTurnsItselfOff() async {
        let team = makeBackend()
        await team.createRoom(name: "")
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

    func testReopeningKeepsTheTeam() async {
        storage.membership = TeamMembership(code: "ABC234", memberId: "me", token: "t")
        storage.sharingUntil = clock + 100
        storage.inviteCode = "ABC234"
        let team = makeBackend()
        XCTAssertEqual(team.activeRoom?.inviteCode, "ABC234")
        XCTAssertTrue(team.isSharing)
    }

    func testRemovedFromTheTeam() async {
        let team = makeBackend()
        await team.createRoom(name: "")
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
        api.error = .offline
        await team.leaveRoom()
        XCTAssertNotNil(team.activeRoom)
        XCTAssertFalse(team.isSharing)
        XCTAssertEqual(team.notice, .offline)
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
            _ = try await client.sync(membership, position: nil)
            XCTFail("expected an error")
        } catch { XCTAssertEqual(error as? TeamApiError, .notMember) }
        XCTAssertEqual(StubProtocol.seen.last?.url?.path, "/api/teams/ABC234/sync")
        XCTAssertEqual(StubProtocol.seen.last?.value(forHTTPHeaderField: "Authorization"), "Bearer tok")

        // A Wi-Fi sign-in page must not throw the user out of the team.
        do {
            _ = try await client.sync(membership, position: nil)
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
