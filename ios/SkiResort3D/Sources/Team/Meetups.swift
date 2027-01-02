import Foundation

struct MeetPlace: Codable, Equatable {
    let name: String
    let lat: Double
    let lon: Double
}

/// A place and a time to meet, as the service describes it in every team answer.
struct Meetup: Codable, Equatable, Identifiable {
    enum Answer: String { case yes, no }

    struct Person: Codable, Equatable {
        let id: String
        /// "", "yes" or "no".
        var answer = ""
        /// The newest `rev` that reached their phone.
        var seen = 0

        var said: Answer? { Answer(rawValue: answer) }
    }

    let id: String
    /// Member id of the person who asked.
    var by: String
    /// Milliseconds since 1970.
    var at: Int64
    var resort: String
    var place: MeetPlace
    /// Goes up with each new time or place, and when it is cancelled.
    var rev = 0
    var cancelled = false
    var people: [Person] = []

    var date: Date { Date(timeIntervalSince1970: Double(at) / 1000) }

    func person(_ id: String) -> Person? { people.first { $0.id == id } }

    /// I asked for it, or said yes: then it is on my map and I am reminded.
    func concerns(_ me: String) -> Bool { !cancelled && (by == me || person(me)?.said == .yes) }
    func awaitsAnswer(of me: String) -> Bool { !cancelled && person(me)?.answer == "" }
}

/// What a teammate should hear about right away.
enum MeetupNews: Equatable {
    case invited(Meetup)
    case changed(Meetup)
    case cancelled(Meetup)
    case answered(Meetup, who: String, yes: Bool)

    var meetup: Meetup {
        switch self {
        case .invited(let m), .changed(let m), .cancelled(let m), .answered(let m, _, _): return m
        }
    }
}

/// Something done on this phone that the service has not confirmed yet.
struct MeetupOp: Codable, Equatable {
    enum Kind: String, Codable { case save, cancel, answer }

    let kind: Kind
    let id: String
    var meetup: Meetup?
    var rev = 0
    var answer: String?
}

struct MeetupState: Codable, Equatable {
    var me = ""
    /// As last heard from the service.
    var known: [Meetup] = []
    var waiting: [MeetupOp] = []
    var names: [String: String] = [:]
    /// Push was set up with the service, for this address.
    var pushKey = ""
    var pushAt = Date.distantPast
    var pushWorks = false

    /// What the person sees: what the service knows, with what they did since then on top.
    var shown: [Meetup] {
        var list = known
        for op in waiting {
            switch op.kind {
            case .save:
                guard var meetup = op.meetup else { continue }
                meetup.by = me
                list.removeAll { $0.id == op.id }
                list.append(meetup)
            case .cancel:
                if let i = list.firstIndex(where: { $0.id == op.id }) { list[i].cancelled = true }
            case .answer:
                guard let answer = op.answer, let i = list.firstIndex(where: { $0.id == op.id }),
                      let p = list[i].people.firstIndex(where: { $0.id == me }) else { continue }
                list[i].people[p].answer = answer
            }
        }
        return list.sorted { $0.at < $1.at }
    }

    /// Without those that are long over.
    func current(_ now: Date = Date()) -> [Meetup] { shown.filter { $0.date.addingTimeInterval(3 * 3600) > now } }

    func isWaiting(_ id: String) -> Bool {
        waiting.contains { $0.id == id && !($0.kind == .answer && $0.answer == nil) }
    }

    /// Flags of the meeting points that concern me, for the map of one resort.
    func flags(resort: String?, now: Date = Date()) -> [BridgeMeetupPayload] {
        current(now).filter { $0.resort == resort && $0.concerns(me) }.map {
            BridgeMeetupPayload(id: $0.id, lat: $0.place.lat, lon: $0.place.lon, label: "\(MeetupTime.clock($0.date)) \($0.place.name)")
        }
    }
}

struct BridgeMeetupPayload: Codable, Equatable {
    let id: String
    let lat: Double
    let lon: Double
    let label: String
}

enum MeetupTime {
    static func clock(_ date: Date, zone: TimeZone = .current) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = zone
        formatter.dateFormat = "HH:mm"
        return formatter.string(from: date)
    }

    /// That long from now, on the next five minutes: "10:35" is easier to keep in mind than "10:32".
    static func rounded(minutes: Int, from now: Date) -> Date {
        Date(timeIntervalSince1970: ((now.timeIntervalSince1970 + Double(minutes) * 60) / 300).rounded(.up) * 300)
    }
}

protocol MeetupStorage: AnyObject {
    var state: MeetupState { get set }
}

final class MemoryMeetupStorage: MeetupStorage {
    var state = MeetupState()
}

/// Left out of backups, like the membership it belongs to.
final class DeviceMeetupStorage: MeetupStorage {
    private let url: URL

    init(folder: URL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]) {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        url = folder.appendingPathComponent("team-meetups-v1.json")
    }

    var state: MeetupState {
        get { (try? Data(contentsOf: url)).flatMap { try? JSONDecoder().decode(MeetupState.self, from: $0) } ?? MeetupState() }
        set {
            guard let data = try? JSONEncoder().encode(newValue) else { return }
            // Also readable while the phone is locked in a pocket.
            try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            var file = url
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try? file.setResourceValues(values)
        }
    }
}

/// Where push messages for this phone go.
struct PushAddress: Encodable, Equatable {
    var kind = "apns"
    let token: String
    let lang: String
    let tz: String
}

/// The meeting points of the team. Everything done here counts at once on this phone and goes to the
/// service when there is a connection. Reminders are notifications that iOS holds, so they need none.
///
/// `LiveTeamBackend` calls `send` and `received`, and nobody else does.
@MainActor
final class MeetupCenter: ObservableObject {
    /// How long before the time the first reminder comes.
    nonisolated static let remindBefore: TimeInterval = 15 * 60
    /// The service forgets addresses that never come back.
    private static let pushAgain: TimeInterval = 7 * 24 * 3600

    @Published private(set) var state: MeetupState
    /// The service did not accept something, such as a change to a meeting point that is gone.
    @Published var refused = false

    /// Sets the reminders again.
    var onReminders: @MainActor (MeetupState) -> Void = { _ in }
    var onNews: @MainActor (MeetupNews, MeetupState) -> Void = { _, _ in }
    /// Set by the backend: there is something to send.
    var onWaiting: @MainActor () -> Void = {}
    var pushAddress: @MainActor () -> PushAddress? = { nil }

    private let storage: MeetupStorage
    private let now: () -> Date

    init(storage: MeetupStorage = MemoryMeetupStorage(), now: @escaping () -> Date = Date.init) {
        self.storage = storage
        self.now = now
        state = storage.state
    }

    var hasWaiting: Bool { !state.waiting.isEmpty }

    private func update(_ change: (inout MeetupState) -> Void) {
        var next = state
        change(&next)
        guard next != state else { return }
        state = next
        storage.state = next
        onReminders(next)
    }

    /// One of a kind per meeting point: the newest wish counts.
    private func enqueue(_ op: MeetupOp) {
        update { s in
            s.waiting.removeAll { $0.id == op.id && $0.kind == op.kind }
            s.waiting.append(op)
        }
        onWaiting()
    }

    @discardableResult
    func plan(at: Date, resort: String, place: MeetPlace, invite: [String]) -> String {
        let id = String(format: "%016llx", UInt64.random(in: .min ... .max))
        let meetup = Meetup(
            id: id, by: state.me, at: Int64(at.timeIntervalSince1970 * 1000), resort: resort, place: place,
            people: invite.map { Meetup.Person(id: $0) }
        )
        enqueue(MeetupOp(kind: .save, id: id, meetup: meetup))
        return id
    }

    /// The answers so far stay, as they do on the service.
    func change(_ id: String, at: Date, resort: String, place: MeetPlace, invite: [String]) {
        guard var meetup = state.shown.first(where: { $0.id == id }) else { return }
        meetup.people = invite.map { meetup.person($0) ?? Meetup.Person(id: $0) }
        meetup.at = Int64(at.timeIntervalSince1970 * 1000)
        meetup.resort = resort
        meetup.place = place
        enqueue(MeetupOp(kind: .save, id: id, meetup: meetup))
    }

    func cancel(_ id: String) {
        // Never sent: then nobody has to hear that it is off. A half-finished send is cleared up by the cancel.
        update { s in s.waiting.removeAll { $0.id == id && $0.kind == .save } }
        enqueue(MeetupOp(kind: .cancel, id: id))
    }

    func answer(_ id: String, yes: Bool) {
        guard let meetup = state.known.first(where: { $0.id == id }) else { return }
        enqueue(MeetupOp(kind: .answer, id: id, rev: meetup.rev, answer: (yes ? Meetup.Answer.yes : .no).rawValue))
    }

    /// Sends what waits, oldest first. Without a connection it throws, and everything stays for the next time.
    /// - Parameter isCurrent: false once this phone has left the team in the meantime.
    func send(_ api: TeamApi, _ m: TeamMembership, isCurrent: () -> Bool) async throws {
        try await registerPush(api, m)
        while isCurrent(), let op = state.waiting.first {
            do {
                let snapshot: TeamSnapshot
                switch op.kind {
                case .save:
                    guard let meetup = op.meetup else { throw TeamApiError.other("bad_meetup") }
                    snapshot = try await api.saveMeetup(m, meetup)
                case .cancel: snapshot = try await api.cancelMeetup(m, id: op.id)
                case .answer: snapshot = try await api.answerMeetup(m, id: op.id, rev: op.rev, answer: op.answer)
                }
                guard isCurrent() else { return }
                // What the service now knows comes first: otherwise it would vanish from the screen for a moment.
                received(snapshot)
                update { s in s.waiting.removeAll { $0 == op } }
            } catch TeamApiError.other {
                guard isCurrent() else { return }
                // Refused for good. Only worth a word when the person did it themselves and it was not already over.
                if op.kind == .save || op.answer != nil { refused = true }
                update { s in s.waiting.removeAll { $0 == op } }
            }
        }
    }

    private func registerPush(_ api: TeamApi, _ m: TeamMembership) async throws {
        guard let address = pushAddress() else { return }
        let key = [m.code, m.memberId, address.lang, address.tz, address.token].joined(separator: "/")
        if state.pushKey == key, now().timeIntervalSince(state.pushAt) < Self.pushAgain { return }
        let works: Bool
        do {
            works = try await api.registerPush(m, address)
        } catch TeamApiError.notMember {
            throw TeamApiError.notMember
        } catch TeamApiError.other {
            works = false // A service from before push messages.
        } catch {
            return // Next time. It must not hold up the positions.
        }
        update { s in
            s.pushKey = key
            s.pushAt = now()
            s.pushWorks = works
        }
    }

    /// Takes over what the service says and tells what is new since the last time, also if the app was closed since.
    func received(_ snapshot: TeamSnapshot) {
        let news = Self.news(from: state, to: snapshot)
        let me = snapshot.me
        update { s in
            var waiting = s.me == me || s.me.isEmpty ? s.waiting : []
            for m in snapshot.meetups where m.by != me {
                guard let mine = m.person(me), mine.seen < m.rev else { continue }
                if let i = waiting.firstIndex(where: { $0.id == m.id && $0.kind == .answer }) {
                    // An answer that waits also tells that it has arrived, but it was given to the version of then.
                    if waiting[i].answer == nil { waiting[i].rev = m.rev }
                } else {
                    waiting.append(MeetupOp(kind: .answer, id: m.id, rev: m.rev))
                }
            }
            s.me = me
            s.known = snapshot.meetups
            s.waiting = waiting
            s.names = Dictionary(snapshot.members.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a })
        }
        news.forEach { onNews($0, state) }
    }

    private static func news(from before: MeetupState, to snapshot: TeamSnapshot) -> [MeetupNews] {
        let me = snapshot.me
        let old = before.me == me ? before.known : []
        var news: [MeetupNews] = []
        for m in snapshot.meetups {
            let known = old.first { $0.id == m.id }
            if m.by == me {
                guard let known, !m.cancelled else { continue }
                for p in m.people where p.said != nil && p.answer != known.person(p.id)?.answer {
                    news.append(.answered(m, who: p.id, yes: p.said == .yes))
                }
                continue
            }
            guard let mine = m.person(me) else { continue }
            if m.cancelled {
                if let known, !known.cancelled, mine.said != .no { news.append(.cancelled(m)) }
            } else if let known {
                if m.rev > known.rev, mine.said != .no { news.append(.changed(m)) }
            } else if mine.answer.isEmpty {
                news.append(.invited(m))
            }
        }
        // No longer asked, or the team removed it: for this phone that is the same as cancelled.
        for m in old where m.by != me && !m.cancelled && snapshot.now < m.at && m.person(me)?.said != .no {
            guard !snapshot.meetups.contains(where: { $0.id == m.id }) else { continue }
            var gone = m
            gone.cancelled = true
            news.append(.cancelled(gone))
        }
        return news
    }

    /// Out of the team: nothing is left to go to.
    func clear() { update { $0 = MeetupState() } }

    /// For what has changed on the phone itself, such as notifications that were only now allowed.
    func remindAgain() { onReminders(state) }
}
