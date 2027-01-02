import XCTest
@testable import SkiResort3D

/// The service as my phone meets it. `meetups` is what it knows.
private final class FakeService: TeamApi {
    var meetups: [Meetup] = []
    var error: TeamApiError?
    var pushKnown = true
    var calls: [String] = []
    let now = Int64(Date().timeIntervalSince1970 * 1000)

    private func call(_ name: String) throws {
        if let error { throw error }
        calls.append(name)
    }

    private func snapshot() -> TeamSnapshot {
        TeamSnapshot(
            now: now, me: "me", token: nil, share: 1,
            team: .init(id: "TEAM22", code: "ABC234", name: "Crew", captainId: "bo"),
            members: [
                .init(id: "me", name: "Ann", color: "#0284c7", emoji: "", photo: "", location: nil),
                .init(id: "bo", name: "Bo", color: "#7c3aed", emoji: "", photo: "", location: nil),
            ],
            meetups: meetups
        )
    }

    private func edit(_ id: String, _ change: (inout Meetup) -> Void) throws -> TeamSnapshot {
        guard let i = meetups.firstIndex(where: { $0.id == id }) else { throw TeamApiError.other("no_meetup") }
        change(&meetups[i])
        return snapshot()
    }

    func saveMeetup(_ m: TeamMembership, _ meetup: Meetup) async throws -> TeamSnapshot {
        try call("save")
        var saved = meetup
        saved.rev += 1
        meetups.removeAll { $0.id == meetup.id }
        meetups.append(saved)
        return snapshot()
    }
    func cancelMeetup(_ m: TeamMembership, id: String) async throws -> TeamSnapshot {
        try call("cancel")
        return try edit(id) { $0.cancelled = true; $0.rev += 1 }
    }
    func answerMeetup(_ m: TeamMembership, id: String, rev: Int, answer: String?) async throws -> TeamSnapshot {
        try call("answer \(answer ?? "-") \(rev)")
        return try edit(id) { meetup in
            guard let i = meetup.people.firstIndex(where: { $0.id == "me" }) else { return }
            meetup.people[i].seen = rev
            if let answer { meetup.people[i].answer = answer }
        }
    }
    func registerPush(_ m: TeamMembership, _ address: PushAddress) async throws -> Bool {
        try call("push \(address.token)")
        if !pushKnown { throw TeamApiError.other("not_found") }
        return true
    }
    func removePush(_ m: TeamMembership) async throws { try call("no push") }
    func sync(_ m: TeamMembership, sent: TeamUpload?) async throws -> TeamSnapshot {
        try call("sync")
        return snapshot()
    }
    func create(teamName: String, profile: TeamProfile) async throws -> TeamSnapshot { snapshot() }
    func join(code: String, profile: TeamProfile) async throws -> TeamSnapshot { snapshot() }
    func updateProfile(_ m: TeamMembership, profile: TeamProfile) async throws -> TeamSnapshot { snapshot() }
    func photo(_ m: TeamMembership, memberId: String) async throws -> Data { Data() }
    func deleteMyPosition(_ m: TeamMembership) async throws { try call("delete") }
    func leave(_ m: TeamMembership) async throws {}
    func makeLeader(_ m: TeamMembership, memberId: String) async throws -> TeamSnapshot { snapshot() }
    func remove(_ m: TeamMembership, memberId: String) async throws -> TeamSnapshot { snapshot() }
}

private final class TeamMemory: TeamStorage {
    var membership: TeamMembership? = TeamMembership(code: "TEAM22", memberId: "me", token: "t")
    var inviteCode = "ABC234"
    var profile = TeamProfile(name: "Ann")
    var sharingUntil: Date?
    var mustDeletePosition = false
    var sharesWhileRecording = true
    var sosUntil: Date?
    var toldCalls: [String: Int64] = [:]
    var rope: TeamRope?
}

@MainActor
final class MeetupTests: XCTestCase {
    private var service: FakeService!
    private var memory: MemoryMeetupStorage!
    private var news: [MeetupNews] = []
    private let place = MeetPlace(name: "Arc 1950", lat: 45.57, lon: 6.8)
    private let start = Date(timeIntervalSince1970: (Date().timeIntervalSince1970 / 60).rounded() * 60)

    override func setUp() async throws {
        service = FakeService()
        memory = MemoryMeetupStorage()
        news = []
    }

    private func makeCenter() -> MeetupCenter {
        let center = MeetupCenter(storage: memory)
        center.onNews = { [weak self] item, _ in self?.news.append(item) }
        return center
    }

    private func makeTeam(_ center: MeetupCenter) -> LiveTeamBackend {
        LiveTeamBackend(api: service, storage: TeamMemory(), meetups: center, runsLoop: false)
    }

    private func fromBo(_ answer: String = "", rev: Int = 1, seen: Int = 0, minutes: Double = 60, cancelled: Bool = false) -> Meetup {
        Meetup(
            id: "b0b0", by: "bo", at: Int64(start.addingTimeInterval(minutes * 60).timeIntervalSince1970 * 1000),
            resort: "paradiski", place: place, rev: rev, cancelled: cancelled,
            people: [.init(id: "me", answer: answer, seen: seen)]
        )
    }

    private func rings(_ center: MeetupCenter) -> [Double] {
        MeetupReminders.due(center.state, now: start).map { $0.date.timeIntervalSince(start) / 60 }
    }

    func testWhatIsPlannedWithoutASignalIsKeptAndSentLater() async {
        service.error = .offline
        let first = makeCenter()
        let id = first.plan(at: start.addingTimeInterval(3600), resort: "paradiski", place: place, invite: ["bo"])
        await makeTeam(first).syncOnce()
        XCTAssertTrue(first.state.isWaiting(id))

        // The app was closed in between.
        let later = makeCenter()
        XCTAssertEqual(later.state.shown.map(\.place.name), ["Arc 1950"])
        service.error = nil
        let team = makeTeam(later)
        await team.syncOnce()
        XCTAssertEqual(service.calls, ["save", "sync"])
        XCTAssertFalse(later.state.isWaiting(id))
        XCTAssertEqual(later.state.shown.first?.people.map(\.id), ["bo"])

        later.cancel(id)
        await team.syncOnce()
        XCTAssertEqual(service.meetups.first?.cancelled, true)
        XCTAssertFalse(later.refused)
    }

    func testAnInvitationIsToldOnceAndCountsOnlyAfterAYes() async {
        let center = makeCenter()
        let team = makeTeam(center)
        service.meetups = [fromBo()]
        await team.syncOnce()
        await team.syncOnce()
        XCTAssertEqual(news.count, 1)
        guard case .invited? = news.first else { return XCTFail("not an invitation") }
        XCTAssertEqual(service.calls, ["sync", "answer - 1", "sync"])
        XCTAssertEqual(rings(center), [])
        XCTAssertEqual(center.state.flags(resort: "paradiski"), [])

        center.answer("b0b0", yes: true)
        XCTAssertEqual(rings(center), [45, 60])
        XCTAssertEqual(center.state.flags(resort: "paradiski").map(\.id), ["b0b0"])
        XCTAssertEqual(center.state.flags(resort: "other"), [])
        await team.syncOnce()
        XCTAssertEqual(service.meetups[0].people[0].answer, "yes")
    }

    func testANewTimeMovesTheRemindersAndACancelRemovesThem() async {
        let center = makeCenter()
        let team = makeTeam(center)
        service.meetups = [fromBo("yes", seen: 1)]
        await team.syncOnce()
        XCTAssertEqual(news, [])
        service.meetups = [fromBo("yes", rev: 2, seen: 1, minutes: 30)]
        await team.syncOnce()
        guard case .changed? = news.last else { return XCTFail("not a change") }
        XCTAssertEqual(rings(center), [15, 30])
        service.meetups = [fromBo("yes", rev: 3, seen: 2, minutes: 30, cancelled: true)]
        await team.syncOnce()
        guard case .cancelled? = news.last else { return XCTFail("not cancelled") }
        XCTAssertEqual(rings(center), [])
    }

    func testTheOrganiserHearsEachAnswerOnce() async {
        let center = makeCenter()
        let team = makeTeam(center)
        await team.syncOnce()
        center.plan(at: start.addingTimeInterval(3600), resort: "paradiski", place: place, invite: ["bo"])
        await team.syncOnce()
        let s = AppStrings(language: .zhTW)
        func status() -> String { s.meetStatus(center.state.shown[0].people[0], of: center.state.shown[0]) }
        XCTAssertEqual(status(), "還沒收到邀請")
        service.meetups[0].people = [.init(id: "bo", answer: "", seen: 1)]
        await team.syncOnce()
        XCTAssertEqual(status(), "已收到，還沒回覆")
        service.meetups[0].people = [.init(id: "bo", answer: "yes", seen: 1)]
        await team.syncOnce()
        await team.syncOnce()
        XCTAssertEqual(status(), "會來")
        XCTAssertEqual(news, [.answered(service.meetups[0], who: "bo", yes: true)])
    }

    func testARefusedAnswerIsSaidAndDoesNotHoldUpTheRest() async {
        let center = makeCenter()
        let team = makeTeam(center)
        service.meetups = [fromBo(seen: 1)]
        await team.syncOnce()
        service.meetups = []
        center.answer("b0b0", yes: true)
        await team.syncOnce()
        XCTAssertTrue(center.refused)
        XCTAssertFalse(center.hasWaiting)
        XCTAssertEqual(service.calls.last, "sync")
    }

    func testThePushAddressIsSentOnceAndAnOldServiceIsNoProblem() async {
        let center = makeCenter()
        center.pushAddress = { PushAddress(token: "t1", lang: "zh", tz: "Europe/Paris") }
        let team = makeTeam(center)
        await team.syncOnce()
        await team.syncOnce()
        XCTAssertEqual(service.calls, ["push t1", "sync", "sync"])
        XCTAssertTrue(center.state.pushWorks)
        service.pushKnown = false
        center.pushAddress = { PushAddress(token: "t2", lang: "zh", tz: "Europe/Paris") }
        await team.syncOnce()
        await team.syncOnce()
        XCTAssertEqual(service.calls.filter { $0 == "push t2" }.count, 1)
        XCTAssertFalse(center.state.pushWorks)
        await team.exitTrip()
        XCTAssertEqual(service.calls.suffix(2), ["delete", "no push"])
        XCTAssertEqual(center.state, MeetupState())
    }

    func testAnAnswerFromAServiceWithoutMeetingPointsStillWorks() throws {
        let json = #"{"now":1,"me":"a","share":0,"team":{"id":"T","code":"ABC234","name":"","captainId":"a"},"members":[]}"#
        XCTAssertEqual(try JSONDecoder().decode(TeamSnapshot.self, from: Data(json.utf8)).meetups, [])
        let meetup = #"{"id":"x","by":"b","at":5,"resort":"r","place":{"name":"P","lat":1,"lon":2},"rev":1,"cancelled":false,"people":[{"id":"a","answer":"","seen":0}]}"#
        let full = json.replacingOccurrences(of: #""members":[]"#, with: #""members":[],"meetups":[\#(meetup)]"#)
        XCTAssertEqual(try JSONDecoder().decode(TeamSnapshot.self, from: Data(full.utf8)).meetups.map(\.place.name), ["P"])
    }

    func testTheStateIsKeptOnTheDevice() {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let storage = DeviceMeetupStorage(folder: folder)
        XCTAssertEqual(storage.state, MeetupState())
        let center = MeetupCenter(storage: storage)
        center.plan(at: start, resort: "paradiski", place: place, invite: ["bo"])
        XCTAssertEqual(DeviceMeetupStorage(folder: folder).state, center.state)
        try? FileManager.default.removeItem(at: folder)
    }

    func testThePlaceFromTheMapStartsANewOneOrMovesTheOpenOne() {
        let flow = MeetupFlow()
        let arc = #"{"name":"Arc 1950","lat":45.57,"lon":6.8}"#
        flow.placePicked(json: arc, resort: "paradiski")
        XCTAssertNil(flow.draft, "nobody asked")
        flow.choosingPlace = true
        XCTAssertNil(flow.window(MeetupState()))
        flow.placePicked(json: arc, resort: "paradiski", now: start)
        XCTAssertEqual(flow.draft?.at, MeetupTime.rounded(minutes: 60, from: start))
        XCTAssertEqual(flow.window(MeetupState()), .form)
        flow.draft?.invite = ["bo"]
        flow.choosingPlace = true
        flow.placePicked(json: "", resort: "paradiski")
        XCTAssertEqual(flow.draft?.place.name, "Arc 1950")
        flow.choosingPlace = true
        flow.placePicked(json: #"{"name":"Vallandry","lat":45.55,"lon":6.76}"#, resort: "paradiski")
        XCTAssertEqual(flow.draft?.place.name, "Vallandry")
        XCTAssertEqual(flow.draft?.invite, ["bo"])
    }
}
