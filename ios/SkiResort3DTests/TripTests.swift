import XCTest
@testable import SkiResort3D

final class MemoryTripStorage: TripStorage {
    var trips: Data?
    var tokens: [String: String] = [:]
    var ownStays: Data?
    var added: Data?
}

final class FakeTripApi: TripApi {
    var calls: [String] = []
    var error: TeamApiError?
    var days: [String: TripDay] = [:]
    var stay: TripPlace?
    var stays: [String: TripPlace] = [:]
    var dates = TripDates(resort: "paradiski", start: "2027-02-13", end: "2027-02-20")
    var isPlainTeam = false

    private func call(_ name: String) throws {
        calls.append(name)
        if let error { throw error }
    }

    private func snapshot(token: String? = nil, withDays: Bool = true) -> TripSnapshot {
        TripSnapshot(
            me: "ann", token: token,
            team: .init(id: "TRIP22", code: "ABC234", name: "Les Arcs", captainId: "bo"),
            trip: .init(resort: dates.resort, start: dates.start, end: dates.end, days: withDays ? days : [:]),
            members: [
                .init(id: "ann", name: "Ann", color: "#0284c7", stay: stay, stays: stays),
                .init(id: "bo", name: "Bo", color: "#7c3aed", stay: TripPlace(name: "Bo's hotel", lat: 45.6, lon: 6.8)),
            ]
        )
    }

    func invite(code: String) async throws -> TripInvite {
        try call("invite \(code)")
        return TripInvite(trip: isPlainTeam ? nil : dates, name: "Les Arcs", members: 2)
    }
    func create(name: String, dates: TripDates, profile: TeamProfile) async throws -> TripSnapshot {
        try call("create \(name)")
        self.dates = dates
        return snapshot(token: "token", withDays: false)
    }
    func join(code: String, profile: TeamProfile) async throws -> TripSnapshot {
        try call("join \(code) \(profile.name)")
        return snapshot(token: "token", withDays: false)
    }
    func get(_ t: SavedTrip) async throws -> TripSnapshot {
        try call("get \(t.token)")
        return snapshot()
    }
    func change(_ t: SavedTrip, name: String, dates: TripDates) async throws -> TripSnapshot {
        try call("change")
        self.dates = dates
        return snapshot()
    }
    func saveDay(_ t: SavedTrip, date: CalendarDay, day: TripDay) async throws -> TripSnapshot {
        try call("day \(date.text)")
        guard (days[date.text]?.rev ?? 0) == day.rev else { throw TeamApiError.dayChanged }
        var saved = day
        saved.rev += 1
        days[date.text] = saved
        return snapshot()
    }
    func saveLodging(_ t: SavedTrip, stay: TripPlace?, days: [String: TripPlace]) async throws -> TripSnapshot {
        try call("lodging")
        self.stay = stay
        stays = days
        return snapshot()
    }
    func updateProfile(_ t: SavedTrip, profile: TeamProfile) async throws { try call("profile \(profile.name)") }
    func leave(_ t: SavedTrip) async throws { try call("leave") }
    func delete(_ t: SavedTrip) async throws { try call("delete") }
    func removeMember(_ t: SavedTrip, memberId: String) async throws { try call("remove \(memberId)") }
}

@MainActor
final class TripStoreTests: XCTestCase {
    private var api: FakeTripApi!
    private var storage: MemoryTripStorage!
    private var profile = TeamProfile(name: "Ann")
    private let hotel = TripPlace(id: "1", name: "Hotel A", lat: 45.57, lon: 6.81)
    private let chalet = TripPlace(id: "2", name: "Chalet B", lat: 45.55, lon: 6.77)
    private let second = CalendarDay("2027-02-14")!

    override func setUp() async throws {
        api = FakeTripApi()
        storage = MemoryTripStorage()
        profile = TeamProfile(name: "Ann")
    }

    private func store() -> TripStore { TripStore(api: api, storage: storage) { self.profile } }

    func testJoiningLoadsThePlanAndOutlivesARestart() async throws {
        api.days["2027-02-14"] = TripDay(note: "Meet at 9", rev: 1)
        let id = try await store().join(code: "ABC234")
        XCTAssertEqual(api.calls, ["join ABC234 Ann", "get token"])
        let again = try XCTUnwrap(store().trip(id))
        XCTAssertEqual(again.day(second).note, "Meet at 9")
        XCTAssertEqual(again.token, "token")
        XCTAssertEqual(again.dates.count, 8)
        XCTAssertFalse(again.isCaptain)
    }

    func testTheTokenIsNotStoredWithThePlan() async throws {
        _ = try await store().join(code: "ABC234")
        let plan = String(decoding: try XCTUnwrap(storage.trips), as: UTF8.self)
        XCTAssertFalse(plan.contains("token"), plan)
        // A restored backup brings the plan but not the way in.
        storage.tokens = [:]
        XCTAssertTrue(store().trips.isEmpty)
    }

    func testTheSameCodeDoesNotJoinTwice() async throws {
        let store = store()
        let first = try await store.join(code: "ABC234")
        let again = try await store.join(code: "ABC234")
        XCTAssertEqual(first, again)
        XCTAssertEqual(api.calls.filter { $0.hasPrefix("join") }.count, 1)
        XCTAssertEqual(store.trips.count, 1)
    }

    func testWithoutASignalThePlanStaysAndATripThatIsGoneDisappears() async throws {
        let store = store()
        let id = try await store.join(code: "ABC234")
        api.error = .offline
        do {
            _ = try await store.refresh()
            XCTFail("offline")
        } catch {
            XCTAssertEqual(error as? TeamApiError, .offline)
        }
        XCTAssertEqual(store.trips.count, 1)
        api.error = .notMember
        let gone = try await store.refresh()
        XCTAssertEqual(gone, [id])
        XCTAssertTrue(self.store().trips.isEmpty)
    }

    func testADaySomeoneElseChangedIsShownInsteadOfReplaced() async throws {
        let store = store()
        let id = try await store.join(code: "ABC234")
        api.days["2027-02-14"] = TripDay(note: "Bo was first", rev: 1)
        do {
            try await store.saveDay(id, date: second, day: TripDay(note: "Mine"))
            XCTFail("changed")
        } catch {
            XCTAssertEqual(error as? TeamApiError, .dayChanged)
        }
        var day = try XCTUnwrap(store.trip(id)).day(second)
        XCTAssertEqual(day.note, "Bo was first")
        day.note = "Both"
        try await store.saveDay(id, date: second, day: day)
        XCTAssertEqual(store.trip(id)?.day(second).note, "Both")
    }

    func testOneNightElsewhereKeepsTheUsualLodging() async throws {
        let store = store()
        let id = try await store.join(code: "ABC234")
        let third = second.adding(1)
        func stay(_ day: CalendarDay) -> TripPlace? { store.trip(id)?.me?.stay(on: day) }
        try await store.saveLodging(id, place: hotel)
        try await store.saveLodging(id, place: chalet, date: third)
        XCTAssertEqual(stay(second), hotel)
        XCTAssertEqual(stay(third), chalet)
        try await store.saveLodging(id, place: nil, date: third)
        XCTAssertEqual(stay(third), hotel)
        try await store.saveLodging(id, place: nil)
        XCTAssertNil(stay(second))
    }

    func testANewNameIsSentOnce() async throws {
        let store = store()
        _ = try await store.join(code: "ABC234")
        profile.name = "Annie"
        _ = try await store.refresh()
        _ = try await store.refresh()
        XCTAssertEqual(api.calls.filter { $0 == "profile Annie" }.count, 1)
    }

    func testTheMapShowsWhereEveryoneStaysAndOnlyMarksMineAsMine() async throws {
        let store = store()
        _ = try await store.join(code: "ABC234")
        let own = ["paradiski": hotel]
        let day = CalendarDay("2027-01-10")!
        XCTAssertEqual(store.trips.staysForMap(resortId: "paradiski", ownStays: own, today: day), [
            BridgeStayPayload(id: "1", name: "Hotel A", lat: 45.57, lon: 6.81, who: "Ann", mine: true),
            BridgeStayPayload(id: nil, name: "Bo's hotel", lat: 45.6, lon: 6.8, who: "Bo", mine: false),
        ])
        XCTAssertEqual(store.trips.staysForMap(resortId: "niseko", ownStays: own, today: day), [])
        XCTAssertEqual(store.trips.staysForMap(resortId: "paradiski", ownStays: own, today: CalendarDay("2027-03-01")!), [])
    }

    func testRecordsGoToTheDayTheyStartedAndHikesAreLeftOut() async throws {
        let store = store()
        let id = try await store.join(code: "ABC234")
        let trip = try XCTUnwrap(store.trip(id))
        func track(_ id: String, _ time: String, type: String = "ski", runs: Int = 3) -> TrackRecord {
            let start = ISO8601DateFormatter().date(from: time + "+01:00")!
            return TrackRecord(
                id: id, title: id, activityType: type, resortId: nil, startTimeMs: Int64(start.timeIntervalSince1970 * 1000), endTimeMs: nil,
                isRecording: false, pointCount: 0, totalDistanceM: 0, skiDescentDistanceM: 0, skiVerticalDropM: 900, skiRunCount: runs,
                liftAscentM: 0, walkAscentM: 0, hikeAscentM: 0, hikeDescentM: 0, durationSec: 0, movingSec: 0, maxSpeedKmh: 50,
                avgSpeedKmh: 0, minEleM: nil, maxEleM: nil, demCorrected: false
            )
        }
        let days = TripDayRecord.byDay([
            track("late", "2027-02-14T23:30:00"), track("early", "2027-02-14T09:00:00", runs: 4),
            track("hike", "2027-02-14T12:00:00", type: "hike"), track("before", "2027-02-12T10:00:00"),
        ], trip: trip, timeZone: TimeZone(identifier: "Europe/Paris")!)
        XCTAssertEqual(Array(days.keys), [second])
        XCTAssertEqual(days[second]?.tracks.map(\.id), ["early", "late"])
        XCTAssertEqual(days[second]?.runs, 7)
    }

    func testOnlyTheServiceKnowsWhetherACodeIsForATrip() async throws {
        let team = LiveTeamBackend(api: TeamApiClient(), storage: NoTeamStorage(), runsLoop: false)
        let model = TripsModel(team: team, api: api, storage: storage)
        var opened: [String] = []
        func look() async {
            model.lookUp(code: "ABC234", onTrip: { opened.append("trip") }, onTeam: { opened.append("team \($0)") })
            while model.isBusy { await Task.yield() }
        }
        await look()
        XCTAssertEqual(opened, ["trip"])
        XCTAssertEqual(model.invitation?.invite.members, 2)
        api.isPlainTeam = true
        await look()
        XCTAssertEqual(opened, ["trip", "team ABC234"])
        XCTAssertTrue(model.trips.isEmpty, "looking does not join")
    }

    func testADayBeingEditedOutlivesTheMap() throws {
        let team = LiveTeamBackend(api: TeamApiClient(), storage: NoTeamStorage(), runsLoop: false)
        let model = TripsModel(team: team, api: api, storage: storage)
        let day = try XCTUnwrap(CalendarDay("2027-02-14")), other = try XCTUnwrap(CalendarDay("2027-02-15"))
        model.mapClosed()
        XCTAssertFalse(model.returnsToDay, "nothing was being edited")
        model.dayDraft = TripDayDraft(tripId: "t", date: day, before: TripDay(rev: 3), note: "Meet 9am", route: nil)
        model.mapClosed()
        XCTAssertTrue(model.returnsToDay)
        XCTAssertEqual(model.draft("t", day)?.note, "Meet 9am")
        XCTAssertEqual(model.draft("t", day)?.before.rev, 3)
        XCTAssertNil(model.draft("t", other))
        XCTAssertNil(model.draft("u", day))
    }

    func testATripBecomesTheTeamWithoutSharingAnything() async throws {
        let id = try await store().join(code: "ABC234")
        let trip = try XCTUnwrap(store().trip(id))
        let teamStorage = NoTeamStorage()
        let team = LiveTeamBackend(api: TeamApiClient(), storage: teamStorage, runsLoop: false)
        XCTAssertTrue(team.enterTrip(trip.membership, inviteCode: trip.code, name: trip.name))
        XCTAssertEqual(team.teamId, id)
        XCTAssertFalse(team.isSharing)
        XCTAssertNil(teamStorage.sharingUntil)
        // Another team has to be left first.
        XCTAssertFalse(team.enterTrip(TeamMembership(code: "OTHER2", memberId: "x", token: "y"), inviteCode: "ZZZ222", name: ""))
        XCTAssertEqual(team.notice, .alreadyInTeam)
    }
}

private final class NoTeamStorage: TeamStorage {
    var membership: TeamMembership?
    var inviteCode = ""
    var profile = TeamProfile(name: "Ann")
    var sharingUntil: Date?
    var mustDeletePosition = false
    var sharesWhileRecording = true
    var sosUntil: Date?
    var toldCalls: [String: Int64] = [:]
    var rope: TeamRope?
}

final class TripModelTests: XCTestCase {
    func testCalendarDays() {
        let day = CalendarDay("2027-03-27")!
        // Across the change to summer time.
        XCTAssertEqual(day.adding(2).text, "2027-03-29")
        XCTAssertEqual(day.days(to: CalendarDay("2027-04-03")!), 7)
        XCTAssertNil(CalendarDay("2027-02-30"))
        XCTAssertNil(CalendarDay("soon"))
        XCTAssertEqual(CalendarDay(day.noon()), day)
        XCTAssertEqual(day.formatted("MMMd", languageCode: "en"), "Mar 27")
    }

    func testReadsWhatTheServiceSends() throws {
        // The answer to joining: no days, and members without lodging.
        let json = #"{"now":1,"me":"a","token":"t","share":1,"team":{"id":"TRIP22","code":"ABC234","name":"Alps","captainId":"a"},"trip":{"resort":"paradiski","start":"2027-02-13","end":"2027-02-20"},"members":[{"id":"a","name":"Ann","color":"blue","emoji":"","photo":"","stay":null,"location":null}]}"#
        let snapshot = try JSONDecoder().decode(TripSnapshot.self, from: Data(json.utf8))
        let trip = try XCTUnwrap(SavedTrip(snapshot: snapshot, token: "t", profileKey: ""))
        XCTAssertEqual(trip.day(trip.start), TripDay())
        XCTAssertTrue(trip.isCaptain)
        XCTAssertNil(try JSONDecoder().decode(TripInvite.self, from: Data(#"{"name":"Team","members":1}"#.utf8)).trip)
    }

    func testNothingIsWrittenOutAsNull() throws {
        func json<T: Encodable>(_ value: T) throws -> String { String(decoding: try JSONEncoder().encode(value), as: UTF8.self) }
        XCTAssertTrue(try json(TripApiClient.DayBody(day: TripDay(note: "x"))).contains(#""route":null"#))
        XCTAssertTrue(try json(TripApiClient.LodgingBody(stay: nil, days: [:])).contains(#""stay":null"#))
    }

    func testSavedRoutesComeNewestFirstAndLoseTheLodgingInATrip() throws {
        let json = #"{"v":1,"savedAt":5,"live":null,"routes":[{"id":"a","name":"","resortId":"paradiski","stops":[{"kind":"lift","name":"Transarc","ids":["l1"]},{"kind":"piste","name":"Arpette","level":1.5,"ids":["r1"],"at":"r1"}],"start":{"name":"Home","lat":1,"lon":2},"end":null,"createdAt":1,"updatedAt":1},{"id":"b","name":"Long day","resortId":"paradiski","stops":[],"createdAt":1,"updatedAt":9}]}"#
        let routes = TripRoute.saved(in: json)
        XCTAssertEqual(routes.map(\.title), ["Long day", "Transarc → Arpette"])
        XCTAssertNil(routes[1].from(nil).start)
        XCTAssertFalse(try XCTUnwrap(routes[1].from(nil).json).contains("Home"))
        XCTAssertEqual(TripRoute.saved(in: "nonsense"), [])
    }

    func testALunchStopKeepsItsPlace() throws {
        let json = #"{"routes":[{"id":"a","resortId":"paradiski","stops":[{"kind":"place","name":"Le Forperet","level":0,"ids":["way/1"],"place":{"lat":45.526,"lon":6.633}}]}]}"#
        let route = try XCTUnwrap(TripRoute.saved(in: json).first)
        XCTAssertEqual(route.stops.first?.place, TripRouteStop.Point(lat: 45.526, lon: 6.633))
        let again = try JSONDecoder().decode(TripRoute.self, from: Data(XCTUnwrap(route.json).utf8))
        XCTAssertEqual(again, route)
    }

    func testTheInviteLinkGivesItsCode() {
        let link = TeamQrHelper.inviteURL(for: "ABC234").absoluteString
        XCTAssertEqual(link, "https://func-skimap-team.azurewebsites.net/api/join#ABC234")
        XCTAssertEqual(TeamQrHelper.parseJoinCode(from: "Join \"Joint trip\" (Feb 13)\n\(link)"), "ABC234")
        XCTAssertEqual(TeamQrHelper.parseJoinCode(from: "skiresort3d://join/abc234"), "ABC234")
    }

    func testWhatWasFilledInCanBeShownAgain() throws {
        XCTAssertNil(AddedDay(json: "nonsense"))
        XCTAssertNil(AddedDay(json: #"{"date":"soon","stops":[],"runs":0,"lifts":0,"distanceM":0,"dropM":0}"#))
        let day = try XCTUnwrap(AddedDay(json: #"{"date":"2027-02-14","stops":[{"kind":"piste","name":"Aigle","level":1.5,"ids":["a"],"at":"a"}],"runs":1,"lifts":0,"distanceM":1200,"dropM":300}"#))
        let json = SkiedView(title: "Day 2", date: CalendarDay("2027-02-14"), tracks: [], added: [day]).json
        XCTAssertTrue(json.contains(#""date":"2027-02-14""#))
        XCTAssertTrue(json.contains(#""level":1.5"#))
        XCTAssertFalse(SkiedView(title: "Trip", date: nil, tracks: [], added: []).json.contains("date"))
    }

    func testTheWaySkiedBreaksAtAPauseAndLeavesOutPositionsCloseTogether() {
        func at(_ lat: Double, pause: Bool = false) -> TrackPoint {
            TrackPoint(id: 0, trackId: "t", seq: 0, timestampMs: 0, lat: lat, lon: 6.8, rawGpsEleM: nil, baroRelEleM: nil,
                       speedMps: nil, accuracyM: nil, isPauseResumeBreak: pause)
        }
        let track = [at(45.5), at(45.50001), at(45.5002), at(45.5102, pause: true), at(45.511)]
        let view = SkiedView(title: "Day", date: CalendarDay("2027-02-10"), tracks: [track], added: [])
        XCTAssertEqual(view.tracks, [[[45.5, 6.8], [45.5002, 6.8]], [[45.5102, 6.8], [45.511, 6.8]]])
    }

    func testARouteTravelsAsOneText() {
        XCTAssertTrue(MapRequest.route(json: #"{"name":"a\"b"}"#).script.contains(#"showDayRoute("{\"name\":\"a\\\"b\"}")"#))
        XCTAssertTrue(MapRequest.pickStay(save: true).script.contains("pickStay(true)"))
    }
}
