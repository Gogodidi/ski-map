import Combine
import Foundation

enum TripPage: Hashable {
    case trip(String)
    /// The mountain planner, a page behind the trips.
    case planner
    case track(String)
    case run(String, Int)
}

/// Choosing on the map where I stay: during a trip, with a date only for that night, or without a trip.
struct LodgingPick: Equatable {
    var tripId: String?
    let resortId: String
    var date: CalendarDay?
    /// The map has told that it is open, so the request has surely arrived.
    var mapOpened = false
}

/// A day as it was being edited when the person went to the map to choose where to stay.
struct TripDayDraft: Equatable {
    let tripId: String
    let date: CalendarDay
    /// What was there when the person began.
    let before: TripDay
    let note: String
    let route: TripRoute?
    /// Where I stay only that night. nil is the usual place.
    var night: TripPlace?
}

struct TripInvitation: Identifiable, Equatable {
    let code: String
    let invite: TripInvite
    var id: String { code }
}

/// What the Trips tab shows and does.
@MainActor
final class TripsModel: ObservableObject {
    @Published var path: [TripPage] = []
    @Published private(set) var trips: [SavedTrip] = []
    @Published private(set) var sharing = ScoreSharing(isOn: true, isExplained: false)
    @Published private(set) var isBusy = false
    @Published private(set) var isOffline = false
    @Published var problem: TeamApiError?
    @Published var invitation: TripInvitation?
    /// By photo version, which changes with the picture.
    @Published private(set) var photos: [String: Data] = [:]
    @Published private(set) var ownStays: [String: TripPlace] = [:]
    /// Runs filled in by hand, by `AddedDay.key`.
    @Published private(set) var added: [String: AddedDay] = [:]

    /// Recordings on this phone. nil until they are read, so that nothing is taken for a day without skiing.
    private var tracks: [TrackRecord]?

    /// Kept until the day is saved or closed.
    var dayDraft: TripDayDraft?
    /// The map has closed, and the day can be edited further.
    @Published var returnsToDay = false

    private let team: LiveTeamBackend
    private let photoApi: TeamApi
    private let storage: TripStorage
    private let store: TripStore

    init(
        team: LiveTeamBackend,
        api: TripApi = TripApiClient(),
        photoApi: TeamApi = TeamApiClient(),
        storage: TripStorage = DeviceTripStorage()
    ) {
        self.team = team
        self.photoApi = photoApi
        self.storage = storage
        store = TripStore(api: api, storage: storage) { [weak team] in team?.profile ?? TeamProfile() }
        ownStays = storage.ownStays.flatMap { try? JSONDecoder().decode([String: TripPlace].self, from: $0) } ?? [:]
        added = storage.added.flatMap { try? JSONDecoder().decode([String: AddedDay].self, from: $0) } ?? [:]
        store.$trips.assign(to: &$trips)
        store.$sharing.assign(to: &$sharing)
    }

    func trip(_ id: String?) -> SavedTrip? { trips.first { $0.id == id } }

    /// Positions are shared with these people now, or can be with the switch in Team.
    func isTeam(_ trip: SavedTrip) -> Bool { team.teamId == trip.id }

    func refresh() async {
        guard !store.trips.isEmpty else { return }
        do {
            if try await !store.refresh().isEmpty { gone() }
            isOffline = false
            await sendScores()
            await loadPhotos()
        } catch {
            if !Task.isCancelled { isOffline = true }
        }
    }

    /// A code can be for a trip or for a plain team, and only the service knows which.
    func lookUp(code: String, onTrip: @escaping () -> Void, onTeam: @escaping (String) -> Void) {
        if let mine = trips.first(where: { $0.code == code }) {
            onTrip()
            path = [.trip(mine.id)]
            return
        }
        run {
            let invite = try await self.store.invite(code: code)
            guard invite.trip != nil else { return onTeam(code) }
            onTrip()
            self.invitation = TripInvitation(code: code, invite: invite)
        }
    }

    func create(name: String, dates: TripDates, onDone: @escaping (String) -> Void) {
        run {
            let id = try await self.store.create(name: name, dates: dates)
            self.path = [.trip(id)]
            onDone(id)
            await self.entered()
        }
    }

    func join(code: String) {
        run {
            self.path = [.trip(try await self.store.join(code: code))]
            await self.entered()
        }
    }

    private func entered() async {
        // The page before this one said what the others get to see.
        store.scoresExplained()
        await sendScores()
        await loadPhotos()
    }

    func change(_ id: String, name: String, dates: TripDates) {
        run { try await self.store.change(id, name: name, dates: dates) }
    }

    func saveDay(_ draft: TripDayDraft, onDone: @escaping () -> Void) {
        run {
            // The night first: it can be sent twice, while the day would then count as changed by someone else.
            if draft.night != self.store.trip(draft.tripId)?.me?.stays[draft.date.text] {
                try await self.store.saveLodging(draft.tripId, place: draft.night, date: draft.date)
            }
            var day = draft.before
            day.note = draft.note.trimmingCharacters(in: .whitespacesAndNewlines)
            day.route = draft.route
            if day != draft.before { try await self.store.saveDay(draft.tripId, date: draft.date, day: day) }
            onDone()
        }
    }

    func saveLodging(_ id: String, place: TripPlace?, date: CalendarDay?) {
        run { try await self.store.saveLodging(id, place: place, date: date) }
    }

    /// The choice holds for every trip. Without a signal, what was shared is taken down as soon as there is one.
    func shareScores(_ on: Bool) {
        store.scoresExplained(on: on)
        Task { if await !sendScores() { problem = .offline } }
    }

    func tracksChanged(_ tracks: [TrackRecord]) {
        self.tracks = tracks
        Task { await sendScores() }
    }

    /// Also when the app comes to the front: what was recorded without a signal goes out then.
    @discardableResult
    func sendScores() async -> Bool {
        guard !store.trips.isEmpty else { return true }
        // Turning it off must not wait for the recordings.
        guard tracks != nil || !store.sharing.isOn else { return true }
        return await store.syncScores { $0.scores(tracks: self.tracks ?? [], added: self.added, today: .today) }
    }

    func removeMember(_ id: String, memberId: String) {
        run { try await self.store.removeMember(id, memberId: memberId) }
    }

    func leave(_ id: String, delete: Bool) {
        run {
            // First stop sharing with them, so that the Team tab does not keep a team that is gone.
            if self.team.teamId == id { await self.team.exitTrip() }
            if delete { try await self.store.delete(id) } else { try await self.store.leave(id) }
            self.closeMissing()
        }
    }

    func ownStayChanged(resortId: String, json: String) {
        let place = TripPlace(json: json)
        guard ownStays[resortId] != place else { return }
        ownStays[resortId] = place
        storage.ownStays = try? JSONEncoder().encode(ownStays)
    }

    /// The map tells its stays only once it is open. After an update, the ones from before are read here instead.
    func takeOverMapStays(_ read: @MainActor () async -> [String: String]? = MapStayReader.read) async {
        guard !storage.mapStaysRead, let stays = await read() else { return }
        storage.mapStaysRead = true
        for (resortId, json) in stays where ownStays[resortId] == nil { ownStayChanged(resortId: resortId, json: json) }
    }

    func skiedChanged(resortId: String, json: String) {
        guard let day = AddedDay(json: json), let date = CalendarDay(day.date) else { return }
        added[AddedDay.key(resortId, date)] = day.stops.isEmpty ? nil : day
        storage.added = try? JSONEncoder().encode(added)
        Task { await sendScores() }
    }

    /// What was filled in on these days of a trip.
    func filledIn(_ trip: SavedTrip, on dates: [CalendarDay]) -> [AddedDay] {
        dates.compactMap { added[AddedDay.key(trip.resortId, $0)] }
    }

    func draft(_ tripId: String, _ date: CalendarDay) -> TripDayDraft? {
        dayDraft.flatMap { $0.tripId == tripId && $0.date == date ? $0 : nil }
    }

    func mapClosed() {
        if dayDraft != nil { returnsToDay = true }
    }

    func lodgingPicked(_ pick: LodgingPick, json: String) {
        // Without a trip the map has already saved it as this phone's own stay.
        guard let id = pick.tripId, let place = TripPlace(json: json) else { return }
        if let date = pick.date, draft(id, date) != nil {
            // Saved or dropped with the rest of that day.
            dayDraft?.night = place
        } else {
            saveLodging(id, place: place, date: pick.date)
        }
    }

    private func gone() {
        closeMissing()
        problem = .notMember
    }

    private func closeMissing() {
        let open = path.contains { if case .trip(let id) = $0 { return store.trip(id) == nil } else { return false } }
        if open { path = [] }
    }

    private func run(_ work: @escaping @MainActor () async throws -> Void) {
        guard !isBusy else { return }
        isBusy = true
        Task {
            defer { isBusy = false }
            do {
                try await work()
            } catch TeamApiError.notMember {
                gone()
            } catch {
                problem = error as? TeamApiError ?? .other("failed")
            }
        }
    }

    private func loadPhotos() async {
        for trip in store.trips {
            for member in trip.members where !member.photo.isEmpty && photos[member.photo] == nil {
                guard let photo = try? await photoApi.photo(trip.membership, memberId: member.id) else { continue }
                photos[member.photo] = photo
            }
        }
    }
}
