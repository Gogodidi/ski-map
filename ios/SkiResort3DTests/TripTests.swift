import SwiftUI
import WebKit
import XCTest
@testable import SkiResort3D

final class MemoryTripStorage: TripStorage {
    var trips: Data?
    var tokens: [String: String] = [:]
    var ownStays: Data?
    var mapStaysRead = false
    var added: Data?
    var shareScores = true
    var scoresExplained = false
}

final class FakeTripApi: TripApi {
    var calls: [String] = []
    var error: TeamApiError?
    var days: [String: TripDay] = [:]
    var stay: TripPlace?
    var stays: [String: TripPlace] = [:]
    var dates = TripDates(resort: "paradiski", start: "2027-02-13", end: "2027-02-20")
    var isPlainTeam = false
    var scores: TripScores?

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
                .init(id: "ann", name: "Ann", color: "#0284c7", stay: stay, stays: stays, scores: scores?.days, seasons: scores?.seasons ?? [:]),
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
    func saveScores(_ t: SavedTrip, _ scores: TripScores, join: Bool) async throws -> TripSnapshot {
        try call("scores")
        if join || self.scores != nil { self.scores = scores }
        return snapshot()
    }
    func deleteScores(_ t: SavedTrip) async throws -> TripSnapshot {
        try call("no scores")
        scores = nil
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
        // The bus to the resort: no run, no top speed
        let bus = track("bus", "2027-02-14T08:00:00", runs: 0)
        XCTAssertEqual(TripDayRecord(tracks: [bus]).maxSpeedKmh, 0)
        XCTAssertEqual(DayScore(TripDayRecord(tracks: [bus])).speed, 0)
        XCTAssertEqual(TripDayRecord(tracks: [bus, track("run", "2027-02-14T09:00:00")]).maxSpeedKmh, 50)
    }

    func testTotalsAreSharedOnceExplainedUntilTurnedOffAndOnlySentWhenTheyChange() async throws {
        let store = store()
        let id = try await store.join(code: "ABC234")
        let day = TripScores(days: ["2027-02-14": DayScore(runs: 5, drop: 2100)], seasons: ["2026": DayScore(runs: 5, drop: 2100, days: 1)])
        func shared() -> TripScores? {
            guard let me = store.trip(id)?.me, let days = me.scores else { return nil }
            return TripScores(days: days, seasons: me.seasons)
        }
        // Someone who was in the trip before has not been told yet.
        var done = await store.syncScores { _ in day }
        XCTAssertTrue(done)
        XCTAssertFalse(api.calls.contains("scores"))
        store.scoresExplained()
        await store.syncScores { _ in day }
        await store.syncScores { _ in day }
        XCTAssertEqual(api.calls.filter { $0 == "scores" }.count, 1)
        XCTAssertEqual(shared(), day)
        var more = day
        more.days["2027-02-15"] = DayScore(runs: 3, drop: 900)
        let newer = more
        api.error = .offline
        done = await store.syncScores { _ in newer }
        XCTAssertFalse(done)
        XCTAssertEqual(shared(), day)
        api.error = nil
        await store.syncScores { _ in newer }
        XCTAssertEqual(shared(), newer)
        XCTAssertEqual(self.store().trip(id)?.me?.scores, newer.days, "also after a restart")
        // Turned off without a signal: it is taken down with the next one.
        store.scoresExplained(on: false)
        api.error = .offline
        done = await store.syncScores { _ in newer }
        XCTAssertFalse(done)
        api.error = nil
        await store.syncScores { _ in newer }
        XCTAssertNil(shared())
        XCTAssertNil(api.scores)
        let before = api.calls.count
        await store.syncScores { _ in newer }
        XCTAssertEqual(api.calls.count, before)
        XCTAssertEqual(self.store().sharing, ScoreSharing(isOn: false, isExplained: true))
    }

    func testThePlaceCountsWhatWasRecordedAndTiesShareIt() async throws {
        let store = store()
        let id = try await store.join(code: "ABC234")
        let base = try XCTUnwrap(store.trip(id))
        func member(_ id: String, _ days: [String: DayScore]?) -> TripSnapshot.Member { .init(id: id, name: id, color: "", scores: days) }
        var snapshot = base.snapshot
        snapshot.members = [
            member("ann", ["2027-02-14": DayScore(runs: 5, drop: 2000, speed: 40), "2027-02-15": DayScore(runs: 1, drop: 300, speed: 60)]),
            member("bo", ["2027-02-14": DayScore(runs: 8, drop: 2000, speed: 55.5, addedRuns: 9, addedDrop: 9000)]),
            member("cy", ["2027-02-14": DayScore(runs: 2, drop: 400)]),
            member("di", ["2027-02-14": DayScore(addedRuns: 3, addedDrop: 700)]),
            member("ed", nil),
        ]
        snapshot.members[2].seasons = ["2026": DayScore(runs: 90, drop: 40_000, days: 12)]
        let trip = try XCTUnwrap(SavedTrip(snapshot: snapshot, token: "t", profileKey: ""))
        let today = CalendarDay("2027-02-15")!
        func list(_ over: RankOver, _ by: RankBy) -> [Standing] { trip.standings(over, by: by, today: today) }
        let day = list(.day(second), .drop)
        XCTAssertEqual(day.map(\.member.id), ["ann", "bo", "cy", "di"])
        XCTAssertEqual(day.map(\.place), [1, 1, 3, nil])
        XCTAssertEqual(list(.trip, .drop).map(\.place), [1, 2, 3, nil])
        XCTAssertEqual(list(.trip, .runs).map(\.member.id), ["bo", "ann", "cy", "di"])
        XCTAssertEqual(list(.trip, .days).map(\.place), [1, 2, 2, nil])
        XCTAssertEqual(list(.trip, .bestDrop).map(\.place), [1, 1, 3, nil])
        XCTAssertEqual(list(.season(2026), .days).first?.member.id, "cy")
        // The fastest counts, not the sum, and the last day moved Ann up.
        let ann = try XCTUnwrap(list(.trip, .speed).first)
        XCTAssertEqual([ann.total.speed, ann.gain], [60, 20])
        XCTAssertTrue(ann.isUp)
        XCTAssertEqual(trip.standings(.trip, by: .speed, today: today.adding(20)).first?.gain, 0)
    }

    func testASeasonRunsFromJulyToJuneAndStopsWithATripThatIsOver() async throws {
        let store = store()
        let id = try await store.join(code: "ABC234")
        let trip = try XCTUnwrap(store.trip(id))
        func track(_ date: String, speed: Double = 62.83, distance: Double = 9000.4) -> TrackRecord {
            TrackRecord(
                id: date, title: date, activityType: "ski", resortId: nil,
                startTimeMs: Int64(CalendarDay(date)!.noon().timeIntervalSince1970 * 1000), endTimeMs: nil, isRecording: false, pointCount: 0,
                totalDistanceM: 0, skiDescentDistanceM: distance, skiVerticalDropM: 1499.6, skiRunCount: 4, liftAscentM: 0, walkAscentM: 0,
                hikeAscentM: 0, hikeDescentM: 0, durationSec: 18_000, movingSec: 0, maxSpeedKmh: speed, avgSpeedKmh: distance / 1200 * 3.6, minEleM: nil, maxEleM: nil,
                demCorrected: false
            )
        }
        // What this phone filled in stays apart.
        let filled = try XCTUnwrap(AddedDay(json: #"{"date":"2027-02-16","stops":[],"runs":2,"lifts":0,"distanceM":0,"dropM":500.4}"#))
        let added = [AddedDay.key("paradiski", CalendarDay("2027-02-16")!): filled]
        // The second is an old recording in which a GPS jump was cut off at 180 km/h.
        let tracks = [track("2026-06-30"), track("2026-12-20", speed: 180, distance: 12_000), track("2027-02-14", speed: 50), track("2027-03-20")]
        let during = trip.scores(tracks: tracks, added: added, today: trip.start)
        XCTAssertEqual(during.days, [
            "2027-02-14": DayScore(runs: 4, drop: 1500, distance: 9000, time: 1200, speed: 50),
            "2027-02-16": DayScore(addedRuns: 2, addedDrop: 500),
        ])
        XCTAssertEqual(during.seasons.mapValues(\.days), ["2025": 1, "2026": 3])
        let after = trip.scores(tracks: tracks, added: [:], today: trip.end.adding(40)).seasons["2026"]
        XCTAssertEqual(after, DayScore(runs: 8, drop: 3000, distance: 21_000, time: 2400, speed: 50, days: 2, bestDrop: 1500, bestDistance: 12_000))
        // The service leaves out what does not apply.
        let sent = Data(#"{"days":2,"runs":8,"drop":3000,"distance":21000,"time":2400,"speed":50,"bestDrop":1500,"bestDistance":12000}"#.utf8)
        XCTAssertEqual(try JSONDecoder().decode(DayScore.self, from: sent), after)
    }

    func testOnlyTheServiceKnowsWhetherACodeIsForATrip() async throws {
        let team = LiveTeamBackend(api: TeamApiClient(), storage: NoTeamStorage(), runsLoop: false)
        let model = TripsModel(team: team, api: api, storage: storage)
        var opened: [String] = []
        func look() async {
            model.lookUp(code: "ABC234", onTrip: { _ in opened.append("trip") }, onTeam: { opened.append("team \($0)") })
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

    func testAnInvitationToMyTripWaitsUntilTheMapHasClosed() async throws {
        let id = try await store().join(code: "ABC234")
        let teamStorage = NoTeamStorage()
        teamStorage.profile = TeamProfile(name: "Ann", emoji: "🦊")
        let team = LiveTeamBackend(api: TeamApiClient(), storage: teamStorage, runsLoop: false)
        let app = MainViewModel(teamBackend: team, trips: TripsModel(team: team, api: api, storage: storage))
        let link = try XCTUnwrap(URL(string: "skiresort3d://join/ABC234"))
        let resort = try XCTUnwrap(app.catalog.resorts.first)
        var paths: [[TripPage]] = []
        let watching = app.trips.$path.dropFirst().sink { paths.append($0) }
        defer { watching.cancel() }

        app.activeResortSession = ActiveResortSession(id: resort.id, resort: resort)
        app.handleIncomingURL(link)
        XCTAssertNil(app.activeResortSession)
        try await Task.sleep(nanoseconds: 1_000_000_000)
        XCTAssertEqual(paths, [], "the map is still closing")
        app.mapClosed()
        try await Task.sleep(nanoseconds: 200_000_000)
        XCTAssertEqual(app.selectedTab, .trips)
        XCTAssertEqual(paths, [[.trip(id)]])

        // The page is already open, also when the map was opened from it: it must not close and open again.
        app.activeResortSession = ActiveResortSession(id: resort.id, resort: resort)
        app.handleIncomingURL(link)
        app.mapClosed()
        try await Task.sleep(nanoseconds: 200_000_000)
        XCTAssertEqual(paths, [[.trip(id)]])

        // Nothing told that the map has closed.
        app.trips.path = []
        app.activeResortSession = ActiveResortSession(id: resort.id, resort: resort)
        app.handleIncomingURL(link)
        try await Task.sleep(nanoseconds: 4_000_000_000)
        XCTAssertEqual(app.trips.path, [.trip(id)])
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

    func testANightChosenWhileEditingADayIsSavedWithTheDay() async throws {
        let id = try await store().join(code: "ABC234")
        let team = LiveTeamBackend(api: TeamApiClient(), storage: NoTeamStorage(), runsLoop: false)
        let model = TripsModel(team: team, api: api, storage: storage)
        let pick = LodgingPick(tripId: id, resortId: "paradiski", date: second)
        let json = #"{"id":"2","name":"Chalet B","lat":45.55,"lon":6.77}"#
        let before = api.calls.count

        model.dayDraft = TripDayDraft(tripId: id, date: second, before: TripDay(), note: "", route: nil)
        model.lodgingPicked(pick, json: json)
        XCTAssertEqual(model.draft(id, second)?.night?.name, "Chalet B")
        XCTAssertFalse(model.isBusy)
        XCTAssertEqual(api.calls.count, before, "cancelling must leave nothing behind")

        model.saveDay(try XCTUnwrap(model.dayDraft)) {}
        while model.isBusy { await Task.yield() }
        XCTAssertEqual(api.stays["2027-02-14"]?.name, "Chalet B")
        XCTAssertTrue(api.days.isEmpty, "the day itself was not changed")

        // Back to the usual place, together with a note.
        model.saveDay(TripDayDraft(tripId: id, date: second, before: TripDay(), note: "Meet 9am ", route: nil)) {}
        while model.isBusy { await Task.yield() }
        XCTAssertTrue(api.stays.isEmpty)
        XCTAssertEqual(api.days["2027-02-14"]?.note, "Meet 9am")
    }

    func testStaysOnlyTheMapKnewAreTakenOverOnce() async {
        let team = LiveTeamBackend(api: TeamApiClient(), storage: NoTeamStorage(), runsLoop: false)
        let model = TripsModel(team: team, api: api, storage: storage)
        let yama = #"{"id":"9","name":"Yama","lat":45.57,"lon":6.82}"#
        await model.takeOverMapStays { nil }
        XCTAssertFalse(storage.mapStaysRead, "tried again the next time")
        model.ownStayChanged(resortId: "niseko-united", json: #"{"id":"3","name":"Newer","lat":42.8,"lon":140.7}"#)
        await model.takeOverMapStays { ["paradiski": yama, "niseko-united": yama] }
        XCTAssertEqual(model.ownStays["paradiski"]?.name, "Yama")
        XCTAssertEqual(model.ownStays["niseko-united"]?.name, "Newer")
        model.ownStayChanged(resortId: "paradiski", json: "")
        await model.takeOverMapStays { ["paradiski": yama] }
        XCTAssertNil(model.ownStays["paradiski"], "a stay that was removed does not come back")
    }

    func testTheMapsStorageCanBeReadWithoutTheMap() async throws {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(AssetSchemeHandler(), forURLScheme: PackRepository.assetScheme)
        let map = WKWebView(frame: .zero, configuration: config)
        map.load(URLRequest(url: PackRepository.buildWebAssetURL(view: .resort, resortId: "test-resort")))
        // On a busy GitHub Mac, WebKit alone has taken 87 s to start.
        for _ in 0..<1800 {
            let state = try? await map.evaluateJavaScript("location.host + document.readyState") as? String
            if state == "appcomplete" { break }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        let key = "ski3d.stay.v1.test-resort"
        _ = try await map.evaluateJavaScript("localStorage.setItem('\(key)', 'here'); true")
        var found: String?
        // Another page sees a change a moment later.
        for _ in 0..<20 where found == nil {
            found = await MapStayReader.read()?["test-resort"]
            try await Task.sleep(nanoseconds: 200_000_000)
        }
        _ = try await map.evaluateJavaScript("localStorage.removeItem('\(key)'); true")
        XCTAssertEqual(found, "here")
    }

    /// 343 points are what the page leaves on an iPhone SE, and 311 what a form row does.
    func testTheLargestTextStaysInsideASmallPhone() async throws {
        let store = store()
        let id = try await store.join(code: "ABC234")
        let trip = try XCTUnwrap(store.trip(id))
        func width(_ view: some View, in width: CGFloat) -> CGFloat {
            UIHostingController(rootView: view.environment(\.dynamicTypeSize, .accessibility5))
                .sizeThatFits(in: CGSize(width: width, height: 4_000)).width
        }
        for code in ["zh-TW", "ja", "en", "fr"] {
            let strings = AppStrings(code: code)
            let header = TripHeader(trip: trip, resort: nil, today: second, strings: strings, onMap: {}, onInvite: {})
            XCTAssertLessThanOrEqual(width(header, in: 343), 343, code)
            let row = TripDateRow(label: strings.tripStarts, date: .constant(second.noon()), range: second.noon()...Date.distantFuture)
                .environment(\.locale, CalendarDay.locale(code))
            XCTAssertLessThanOrEqual(width(row, in: 311), 311, code)
        }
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
