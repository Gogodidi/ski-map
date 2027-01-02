import Foundation

/// A recording in someone's Garmin Connect account.
struct GarminActivity: Decodable, Equatable {
    struct Kind: Decodable, Equatable { let typeKey: String }

    let activityId: Int64
    let activityName: String?
    let activityType: Kind?
    /// "2027-02-14 08:12:00", in UTC.
    let startTimeGMT: String?
    let duration: Double?
    let elapsedDuration: Double?

    /// Downhill and backcountry, on skis or a snowboard. Cross-country has no runs to count.
    var isSkiing: Bool {
        guard let key = activityType?.typeKey.lowercased() else { return false }
        return (key.contains("ski") || key.contains("snowboard"))
            && !["cross_country", "skate", "water", "jet"].contains(where: key.contains)
    }

    /// From start to end in milliseconds, pauses included.
    var span: ClosedRange<Int64>? {
        guard let startTimeGMT, let start = Self.time.date(from: String(startTimeGMT.prefix(19)).replacingOccurrences(of: "T", with: " "))
        else { return nil }
        let startMs = Int64(start.timeIntervalSince1970 * 1000)
        return startMs...(startMs + Int64(max(duration ?? 0, elapsedDuration ?? 0, 0) * 1000))
    }

    private static let time: DateFormatter = {
        let format = DateFormatter()
        format.locale = Locale(identifier: "en_US_POSIX")
        format.timeZone = TimeZone(identifier: "UTC")
        format.dateFormat = "yyyy-MM-dd HH:mm:ss"
        return format
    }()

    private struct Lenient: Decodable {
        let activity: GarminActivity?
        init(from decoder: Decoder) { activity = try? GarminActivity(from: decoder) }
    }

    private struct Wrapped: Decodable { let activityList: [Lenient] }

    /// @return the activities, and how many the page held, readable or not.
    static func page(from data: Data) throws -> (activities: [GarminActivity], count: Int) {
        let decoder = JSONDecoder()
        guard let items = (try? decoder.decode([Lenient].self, from: data)) ?? (try? decoder.decode(Wrapped.self, from: data))?.activityList
        else { throw GarminProblem.unexpected }
        return (items.compactMap(\.activity), items.count)
    }
}

enum GarminProblem: Error, Equatable {
    /// Mistyped, expired, or deleted in Garmin Connect.
    case badKey
    case tooManyRequests
    case offline
    case unexpected
}

protocol GarminApi {
    func token(key: String) async throws -> String
    func activities(token: String, from: String, to: String, start: Int, limit: Int) async throws -> (activities: [GarminActivity], count: Int)
    /// A ZIP archive with the file that the watch wrote.
    func download(token: String, id: Int64) async throws -> Data
}

/// Garmin's Personal API: https://developer.garmin.com/gc-developer-program/personal/personal-api
struct GarminApiClient: GarminApi {
    var baseURL = URL(string: "https://personal.connectapi.garmin.com")!
    var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 120
        return URLSession(configuration: config)
    }()

    func token(key: String) async throws -> String {
        let data = try await send("POST", "personalapitoken-service/personal-api/personal-api-key/token", authorization: "ApiKey \(key)")
        let token = String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
        // A JWT; a Wi-Fi sign-in page would be something else.
        guard token.split(separator: ".").count == 3, !token.contains(where: \.isWhitespace) else { throw GarminProblem.unexpected }
        return token
    }

    func activities(token: String, from: String, to: String, start: Int, limit: Int) async throws -> (activities: [GarminActivity], count: Int) {
        try GarminActivity.page(from: await send("GET", "activitylist-service/activities/search/activities", query: [
            URLQueryItem(name: "start", value: String(start)),
            URLQueryItem(name: "limit", value: String(limit)),
            URLQueryItem(name: "startDate", value: from),
            URLQueryItem(name: "endDate", value: to),
        ], authorization: "Bearer \(token)"))
    }

    func download(token: String, id: Int64) async throws -> Data {
        try await send("GET", "download-service/files/activity/\(id)", authorization: "Bearer \(token)")
    }

    private func send(_ method: String, _ path: String, query: [URLQueryItem] = [], authorization: String) async throws -> Data {
        var parts = URLComponents(url: baseURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { parts.queryItems = query }
        var request = URLRequest(url: parts.url!)
        request.httpMethod = method
        request.setValue(authorization, forHTTPHeaderField: "Authorization")
        request.setValue("*/*", forHTTPHeaderField: "Accept")
        guard let (data, response) = try? await session.data(for: request), let http = response as? HTTPURLResponse else {
            throw GarminProblem.offline
        }
        switch http.statusCode {
        case 200...299: return data
        case 401, 403: throw GarminProblem.badKey
        case 429: throw GarminProblem.tooManyRequests
        default: throw GarminProblem.unexpected
        }
    }
}

enum GarminImportOutcome {
    case added
    /// The phone recorded that time too, and got the parts it lacked.
    case filledIn
    case alreadyRecorded
    case nothingToShow
    /// The phone is still recording that time.
    case waiting
}

protocol GarminImporting {
    /// Whether the phone is still recording that time. Only its whole recording shows what it lacks.
    @MainActor func mustWait(_ span: ClosedRange<Int64>) -> Bool
    func add(_ zip: Data, of activity: GarminActivity) async throws -> GarminImportOutcome
}

struct GarminImporter: GarminImporting {
    /// Before Garmin's number of an activity, in the id of its record.
    static let idPrefix = "garmin-"

    let database: SkiResortDatabase
    let repository: PackRepository
    /// Start of the recording that is running now, or nil.
    var recordingSince: @MainActor () -> Int64? = { nil }

    @MainActor func mustWait(_ span: ClosedRange<Int64>) -> Bool {
        recordingSince().map { $0 <= span.upperBound } ?? false
    }

    func add(_ zip: Data, of activity: GarminActivity) async throws -> GarminImportOutcome {
        let imported: ImportedTrackResult
        do {
            // A day has some 20,000 points to go through.
            imported = try await Task.detached(priority: .utility) { [repository] in
                guard let (data, ext) = try TrackFileImporter.unpack(zip) else { throw TrackImportError.noPointsFound }
                return try TrackFileImporter.importData(
                    data, fileExtension: ext, title: activity.activityName ?? "Garmin", activityType: "ski",
                    trackId: Self.idPrefix + String(activity.activityId), repository: repository
                )
            }.value
        } catch TrackImportError.noPointsFound {
            return .nothingToShow
        }
        let times = imported.points.map(\.timestampMs)
        if let first = times.min(), let last = times.max(), await mustWait(first...last) { return .waiting }
        let filled = await Self.fillIn(imported.points, database: database, repository: repository)
        if !filled.isEmpty { return filled.contains(where: \.gotMore) ? .filledIn : .alreadyRecorded }
        await database.insertTrack(imported.track, points: imported.points, segments: imported.segments)
        return .added
    }

    /// Puts what only `points` have into the recordings of the same time, and counts those again.
    static func fillIn(
        _ points: [TrackPoint], storedAs: String? = nil, database: SkiResortDatabase, repository: PackRepository
    ) async -> [(track: TrackRecord, gotMore: Bool)] {
        let filled = await database.fillIn(points.sorted { $0.timestampMs < $1.timestampMs }, storedAs: storedAs)
        for (track, gotMore) in filled where gotMore {
            let all = await database.fetchPoints(trackId: track.id)
            let computed = await Task.detached(priority: .utility) {
                TrackAnalysisService.compute(track: track, points: all, repository: repository)
            }.value
            await database.upsertTrack(computed.updatedTrack)
            await database.replaceSegments(trackId: track.id, segments: computed.segments)
        }
        return filled
    }

    /// A day from the watch that came in before another recording of it joins that recording.
    static func joinWatchDays(database: SkiResortDatabase, repository: PackRepository) async {
        let tracks = await database.fetchTracks().filter { !$0.isRecording && $0.activityType == "ski" }
        for day in tracks where day.id.hasPrefix(idPrefix) {
            // Points are many, so only those of a day that has something else too.
            guard tracks.contains(where: {
                $0.id != day.id && $0.startTimeMs <= day.endTimeMs ?? day.startTimeMs && ($0.endTimeMs ?? $0.startTimeMs) >= day.startTimeMs
            }) else { continue }
            _ = await fillIn(await database.fetchPoints(trackId: day.id), storedAs: day.id, database: database, repository: repository)
        }
    }
}

protocol GarminKeyStorage {
    var data: Data? { get nonmutating set }
}

extension KeychainItem: GarminKeyStorage {}

/// Brings the ski days that a Garmin watch recorded into the records, by way of the person's own Garmin Connect account.
@MainActor
final class GarminConnect: ObservableObject {
    struct Result: Equatable {
        var added = 0
        var filledIn = 0
        var alreadyRecorded = 0
        var waiting = 0
        var unreadable = 0
    }

    @Published private(set) var isConnected: Bool
    @Published private(set) var isSyncing = false
    @Published private(set) var problem: GarminProblem?
    @Published private(set) var lastResult: Result?
    @Published private(set) var lastSync: Date?

    /// The records have changed.
    var onAdded: () async -> Void = {}

    static let keyPage = URL(string: "https://connect.garmin.com/app/settings/personalApiToken")!
    private static let pageSize = 100
    private static let autoInterval: TimeInterval = 15 * 60

    private let api: GarminApi
    private let importer: GarminImporting
    private let defaults: UserDefaults
    private let keychain: GarminKeyStorage
    private let now: () -> Date
    private var token: String?
    private var lastTry: Date?

    init(
        api: GarminApi = GarminApiClient(),
        importer: GarminImporting,
        defaults: UserDefaults = .standard,
        keychain: GarminKeyStorage = KeychainItem(service: "com.ericlin.skimap.garmin", account: "key"),
        now: @escaping () -> Date = Date.init
    ) {
        self.api = api
        self.importer = importer
        self.defaults = defaults
        self.keychain = keychain
        self.now = now
        // The Keychain survives deleting the app; a fresh install starts without the account.
        if !defaults.bool(forKey: "garmin.v1.connected") { keychain.data = nil }
        isConnected = keychain.data != nil
        lastSync = defaults.object(forKey: "garmin.v1.lastSync") as? Date
    }

    private var key: String? { keychain.data.map { String(decoding: $0, as: UTF8.self) } }

    /// Activities that are in the records or were. One that someone deleted here does not come back.
    private var done: Set<Int64> {
        get { Set((defaults.array(forKey: "garmin.v1.done") as? [NSNumber] ?? []).map(\.int64Value)) }
        set { defaults.set(newValue.map { NSNumber(value: $0) }, forKey: "garmin.v1.done") }
    }

    /// Checks the key with Garmin before it is kept.
    func connect(key typed: String) async {
        let key = typed.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !key.isEmpty, !isSyncing else { return }
        isSyncing = true
        problem = nil
        do {
            guard key.allSatisfy({ $0.isASCII && !$0.isWhitespace }) else { throw GarminProblem.badKey }
            token = try await api.token(key: key)
            keychain.data = Data(key.utf8)
            guard keychain.data != nil else { throw GarminProblem.unexpected }
            defaults.set(true, forKey: "garmin.v1.connected")
            isConnected = true
            isSyncing = false
            await sync()
        } catch {
            problem = error as? GarminProblem ?? .unexpected
            isSyncing = false
        }
    }

    func disconnect() {
        keychain.data = nil
        defaults.set(false, forKey: "garmin.v1.connected")
        defaults.removeObject(forKey: "garmin.v1.lastSync")
        token = nil
        isConnected = false
        problem = nil
        lastResult = nil
        lastSync = nil
        lastTry = nil
    }

    func syncIfDue() {
        guard isConnected, problem != .badKey, lastTry.map({ now().timeIntervalSince($0) >= Self.autoInterval }) ?? true else { return }
        Task { await sync() }
    }

    /// What had to wait for the phone's recording comes in now.
    func recordingEnded() {
        if let waiting = lastResult?.waiting, waiting > 0 { Task { await sync() } }
    }

    func sync() async {
        guard let key, !isSyncing else { return }
        isSyncing = true
        defer { isSyncing = false }
        lastTry = now()
        problem = nil
        var result = Result()
        do {
            for activity in try await skiing(key: key) where !done.contains(activity.activityId) {
                if let span = activity.span, importer.mustWait(span) {
                    result.waiting += 1
                    continue
                }
                let zip = try await withToken(key) { try await self.api.download(token: $0, id: activity.activityId) }
                guard isConnected else { return }
                do {
                    let outcome = try await importer.add(zip, of: activity)
                    if outcome != .waiting { done.insert(activity.activityId) }
                    switch outcome {
                    case .added: result.added += 1
                    case .filledIn: result.filledIn += 1
                    case .alreadyRecorded: result.alreadyRecorded += 1
                    case .waiting: result.waiting += 1
                    case .nothingToShow: break
                    }
                    if outcome == .added || outcome == .filledIn { await onAdded() }
                } catch {
                    // One broken file must not hold up the others.
                    result.unreadable += 1
                }
            }
            guard isConnected else { return }
            lastSync = now()
            defaults.set(lastSync, forKey: "garmin.v1.lastSync")
        } catch {
            guard isConnected else { return }
            problem = error as? GarminProblem ?? .unexpected
        }
        lastResult = result
    }

    /// This season's, oldest first.
    private func skiing(key: String) async throws -> [GarminActivity] {
        let (from, to) = Self.season(now())
        var found: [GarminActivity] = []
        var start = 0
        while true {
            let page = try await withToken(key) { [start] in
                try await self.api.activities(token: $0, from: from, to: to, start: start, limit: Self.pageSize)
            }
            found += page.activities
            start += Self.pageSize
            if page.count < Self.pageSize { break }
        }
        return found.filter(\.isSkiing).sorted { ($0.startTimeGMT ?? "") < ($1.startTimeGMT ?? "") }
    }

    /// From 1 September to tomorrow: where the watch is, it may be a day later than here.
    static func season(_ date: Date, calendar: Calendar = Calendar(identifier: .gregorian)) -> (from: String, to: String) {
        let today = calendar.dateComponents([.year, .month], from: date)
        let tomorrow = calendar.dateComponents([.year, .month, .day], from: calendar.date(byAdding: .day, value: 1, to: date) ?? date)
        let year = today.month! >= 9 ? today.year! : today.year! - 1
        return ("\(year)-09-01", String(format: "%04d-%02d-%02d", tomorrow.year!, tomorrow.month!, tomorrow.day!))
    }

    /// Tokens last a day, and less when the key itself runs out.
    private func withToken<T>(_ key: String, _ call: (String) async throws -> T) async throws -> T {
        if let token {
            do { return try await call(token) } catch GarminProblem.badKey { self.token = nil }
        }
        let fresh = try await api.token(key: key)
        token = fresh
        return try await call(fresh)
    }
}
