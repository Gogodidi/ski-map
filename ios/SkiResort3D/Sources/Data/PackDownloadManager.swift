import Foundation
import CryptoKit

struct RemotePacksManifest: Codable, Equatable {
    let schemaVersion: Int
    let tag: String
    let baseUrl: String
    let totalPacks: Int
    let packs: [String: RemotePackEntry]

    init(schemaVersion: Int = 1, tag: String = "", baseUrl: String, totalPacks: Int = 0, packs: [String: RemotePackEntry] = [:]) {
        self.schemaVersion = schemaVersion
        self.tag = tag
        self.baseUrl = baseUrl
        self.totalPacks = totalPacks
        self.packs = packs
    }
}

struct RemotePackEntry: Codable, Equatable {
    let file: String
    let sizeBytes: Int64
    let sha256: String
}

extension RemotePackEntry {
    /// True for packs that are not next to the Japanese ones: their entry holds the whole address.
    var hasOwnAddress: Bool { file.hasPrefix("https://") }
}

extension RemotePacksManifest {
    func address(of entry: RemotePackEntry) -> String {
        if entry.hasOwnAddress { return entry.file }
        return (baseUrl.hasSuffix("/") ? baseUrl : baseUrl + "/") + entry.file
    }

    /// One list from the two places that publish packs. When one of them can't be reached, what is
    /// stored from it stays. Nil when neither answered.
    static func merged(japan: Self?, france: Self?, stored: Self?) -> Self? {
        guard let base = japan ?? (france == nil ? nil : stored ?? france) else { return nil }
        let french = france.map { list in
            list.packs.mapValues { RemotePackEntry(file: list.address(of: $0), sizeBytes: $0.sizeBytes, sha256: $0.sha256) }
        } ?? stored?.packs.filter { $0.value.hasOwnAddress } ?? [:]
        let japanese = japan?.packs ?? stored?.packs.filter { !$0.value.hasOwnAddress } ?? [:]
        let packs = japanese.merging(french) { $1 }
        return Self(
            schemaVersion: base.schemaVersion, tag: base.tag, baseUrl: base.baseUrl, totalPacks: packs.count, packs: packs
        )
    }
}

enum PackDownloadStatus: Equatable {
    case idle
    case downloading(progress: Double, downloadedBytes: Int64, totalBytes: Int64)
    case extracting
    case error(String)
}

enum PackDownloadError: LocalizedError, Equatable {
    case invalidRequest(String)
    case notInManifest(String)
    case http(status: Int, file: String)
    case checksumMismatch(String)

    /// For logs. The screens show `AppStrings.packDownloadError`.
    var errorDescription: String? {
        switch self {
        case .invalidRequest(let detail): return "Invalid pack request: \(detail)"
        case .notInManifest(let id): return "Resort pack '\(id)' not found in remote manifest"
        case .http(let status, let file): return "HTTP \(status) fetching \(file)"
        case .checksumMismatch(let id): return "Checksum mismatch for \(id)"
        }
    }

    /// The packs were published again after this phone stored the manifest: its checksum or file name is old.
    var mayBeStaleManifest: Bool {
        switch self {
        case .checksumMismatch: return true
        case .http(let status, _): return status == 404 || status == 410
        case .invalidRequest, .notInManifest: return false
        }
    }
}

/// Downloads, SHA-256 verifies, and extracts offline 3D resort packs shared with Android (`maps-manifest` / `maps-v1`).
final class PackDownloadManager {
    static let sha256MarkerFile = ".sha256"
    static let manifestURL =
        "https://github.com/cheanlee0321/3d_ski_resort_map_android-releases/releases/download/maps-manifest/packs_manifest.json"
    static let fallbackManifestURL =
        "https://github.com/cheanlee0321/3d_ski_resort_map_android-releases/releases/download/maps-v1/packs_manifest.json"

    /// The French packs, which the original author does not publish.
    static let franceManifestURL =
        "https://github.com/Gogodidi/ski-map/releases/download/maps-france-v1/packs_manifest.json"

    private static let resortIdPattern = try! NSRegularExpression(pattern: "^[a-z0-9][a-z0-9_-]*$")

    private let repository: PackRepository
    private let session: URLSession
    private var cachedManifest: RemotePacksManifest?
    private let lock = NSLock()

    private var localManifestURL: URL {
        repository.appSupportURL.appendingPathComponent("packs_manifest.json")
    }

    init(repository: PackRepository = .shared, configuration config: URLSessionConfiguration = .default) {
        self.repository = repository
        // A cached manifest or pack from before a new upload would fail the checksum again and again.
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.urlCache = nil
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 300
        self.session = URLSession(configuration: config)
    }

    static func isValidResortId(_ resortId: String) -> Bool {
        let range = NSRange(location: 0, length: resortId.utf16.count)
        return resortIdPattern.firstMatch(in: resortId, options: [], range: range) != nil
    }

    func getCachedManifest() -> RemotePacksManifest? {
        lock.lock()
        if let cached = cachedManifest {
            lock.unlock()
            return cached
        }
        lock.unlock()

        if let data = try? Data(contentsOf: localManifestURL),
           let parsed = try? JSONDecoder().decode(RemotePacksManifest.self, from: data) {
            lock.lock()
            cachedManifest = parsed
            lock.unlock()
            return parsed
        }
        return nil
    }

    func fetchManifest(forceRefresh: Bool = false) async throws -> RemotePacksManifest {
        if !forceRefresh, let cached = getCachedManifest() {
            return cached
        }

        var japan: RemotePacksManifest?
        var france: RemotePacksManifest?
        var firstError: Error?
        do {
            japan = try await fetchList([Self.manifestURL, Self.fallbackManifestURL])
        } catch {
            firstError = error
        }
        do {
            france = try await fetchList([Self.franceManifestURL])
        } catch {
            firstError = firstError ?? error
        }

        guard let merged = RemotePacksManifest.merged(japan: japan, france: france, stored: getCachedManifest()) else {
            throw firstError ?? PackDownloadError.invalidRequest("packs_manifest.json")
        }
        try? JSONEncoder().encode(merged).write(to: localManifestURL, options: .atomic)
        lock.withLock { cachedManifest = merged }
        return merged
    }

    /// The list at the first of `urls` that answers.
    private func fetchList(_ urls: [String]) async throws -> RemotePacksManifest {
        var lastError: Error?
        for urlString in urls {
            guard let url = URL(string: urlString), url.scheme == "https" else { continue }
            do {
                var request = URLRequest(url: url)
                request.setValue("SkiResort3D-iOS", forHTTPHeaderField: "User-Agent")
                let (data, response) = try await session.data(for: request)
                if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
                    throw PackDownloadError.http(status: http.statusCode, file: "packs_manifest.json")
                }
                return try JSONDecoder().decode(RemotePacksManifest.self, from: data)
            } catch {
                lastError = error
            }
        }
        throw lastError ?? PackDownloadError.invalidRequest("packs_manifest.json")
    }

    /// Reports progress through `onStatus` and throws on failure; the caller words the error for the screen.
    func downloadPack(
        resortId: String,
        onStatus: @escaping @MainActor (PackDownloadStatus) -> Void
    ) async throws {
        guard Self.isValidResortId(resortId) else {
            throw PackDownloadError.invalidRequest(resortId)
        }

        let fm = FileManager.default
        let tempZipURL = fm.temporaryDirectory.appendingPathComponent("\(resortId).zip.part")
        let stagingDir = repository.packsRootURL.appendingPathComponent(".tmp_\(resortId)", isDirectory: true)
        let backupDir = repository.packsRootURL.appendingPathComponent(".bak_\(resortId)", isDirectory: true)
        let targetDir = repository.downloadedPackDir(resortId: resortId)

        defer {
            try? fm.removeItem(at: tempZipURL)
            try? fm.removeItem(at: stagingDir)
        }

        do {
            var manifest = try await fetchManifest(forceRefresh: getCachedManifest() == nil)
            if manifest.packs[resortId] == nil {
                manifest = try await fetchManifest(forceRefresh: true)
            }
            let actualHex: String
            do {
                actualHex = try await fetchArchive(resortId: resortId, manifest: manifest, to: tempZipURL, onStatus: onStatus)
            } catch let error as PackDownloadError where error.mayBeStaleManifest {
                manifest = try await fetchManifest(forceRefresh: true)
                actualHex = try await fetchArchive(resortId: resortId, manifest: manifest, to: tempZipURL, onStatus: onStatus)
            }

            await onStatus(.extracting)
            try? fm.removeItem(at: stagingDir)
            try ZipExtractor.extract(archiveURL: tempZipURL, to: stagingDir)
            let markerURL = stagingDir.appendingPathComponent(Self.sha256MarkerFile)
            try actualHex.data(using: .utf8)?.write(to: markerURL, options: .atomic)

            try? fm.removeItem(at: backupDir)
            let hadExisting = fm.fileExists(atPath: targetDir.path)
            if hadExisting {
                try fm.moveItem(at: targetDir, to: backupDir)
            }
            do {
                try fm.moveItem(at: stagingDir, to: targetDir)
                if hadExisting {
                    try? fm.removeItem(at: backupDir)
                }
            } catch {
                if hadExisting, fm.fileExists(atPath: backupDir.path) {
                    try? fm.removeItem(at: targetDir)
                    try? fm.moveItem(at: backupDir, to: targetDir)
                }
                throw error
            }

            repository.invalidateCatalogCache()
            await onStatus(.idle)
        } catch {
            // URLSession reports a cancelled task as URLError.cancelled.
            if error is CancellationError || Task.isCancelled {
                await onStatus(.idle)
                throw CancellationError()
            }
            throw error
        }
    }

    /// Downloads one archive to `fileURL` and returns its SHA-256, which matches the manifest.
    private func fetchArchive(
        resortId: String,
        manifest: RemotePacksManifest,
        to fileURL: URL,
        onStatus: @escaping @MainActor (PackDownloadStatus) -> Void
    ) async throws -> String {
        guard let packEntry = manifest.packs[resortId] else {
            throw PackDownloadError.notInManifest(resortId)
        }
        guard let downloadURL = URL(string: manifest.address(of: packEntry)), downloadURL.scheme == "https" else {
            throw PackDownloadError.invalidRequest(packEntry.file)
        }

        await onStatus(.downloading(progress: 0, downloadedBytes: 0, totalBytes: packEntry.sizeBytes))

        var request = URLRequest(url: downloadURL)
        request.setValue("SkiResort3D-iOS", forHTTPHeaderField: "User-Agent")
        let (asyncBytes, response) = try await session.bytes(for: request)
        if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            throw PackDownloadError.http(status: http.statusCode, file: packEntry.file)
        }

        let expectedTotal = response.expectedContentLength > 0 ? response.expectedContentLength : packEntry.sizeBytes
        let fm = FileManager.default
        try? fm.removeItem(at: fileURL)
        fm.createFile(atPath: fileURL.path, contents: nil)
        let handle = try FileHandle(forWritingTo: fileURL)
        defer { try? handle.close() }

        var hasher = SHA256()
        var chunk = Data()
        chunk.reserveCapacity(64 * 1024)
        var downloaded: Int64 = 0
        var lastEmitNs: UInt64 = 0

        for try await byte in asyncBytes {
            chunk.append(byte)
            if chunk.count >= 64 * 1024 {
                try Task.checkCancellation()
                try handle.write(contentsOf: chunk)
                hasher.update(data: chunk)
                downloaded += Int64(chunk.count)
                chunk.removeAll(keepingCapacity: true)

                let now = DispatchTime.now().uptimeNanoseconds
                if now - lastEmitNs >= 80_000_000 {
                    lastEmitNs = now
                    let prog = expectedTotal > 0 ? min(1.0, Double(downloaded) / Double(expectedTotal)) : 0
                    await onStatus(.downloading(progress: prog, downloadedBytes: downloaded, totalBytes: expectedTotal))
                }
            }
        }
        if !chunk.isEmpty {
            try handle.write(contentsOf: chunk)
            hasher.update(data: chunk)
        }

        let actualHex = hasher.finalize().map { String(format: "%02x", $0) }.joined()
        if !packEntry.sha256.isEmpty && actualHex.lowercased() != packEntry.sha256.lowercased() {
            throw PackDownloadError.checksumMismatch(resortId)
        }
        return actualHex
    }

    func getLocalPackSha256(resortId: String) -> String? {
        guard Self.isValidResortId(resortId) else { return nil }
        let marker = repository.downloadedPackDir(resortId: resortId).appendingPathComponent(Self.sha256MarkerFile)
        guard let text = try? String(contentsOf: marker, encoding: .utf8) else { return nil }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    func hasUpdateAvailable(resortId: String, manifest: RemotePacksManifest?) -> Bool {
        guard Self.isValidResortId(resortId) else { return false }
        guard repository.isPackDownloaded(resortId: resortId) else { return false }
        guard let remoteSha = manifest?.packs[resortId]?.sha256.trimmingCharacters(in: .whitespacesAndNewlines),
              !remoteSha.isEmpty else {
            return false
        }
        let localSha = getLocalPackSha256(resortId: resortId)
        return remoteSha.lowercased() != localSha?.lowercased()
    }

    @discardableResult
    func deleteDownloadedPack(resortId: String) -> Bool {
        guard Self.isValidResortId(resortId) else { return false }
        let dir = repository.downloadedPackDir(resortId: resortId)
        guard FileManager.default.fileExists(atPath: dir.path) else { return false }
        do {
            try FileManager.default.removeItem(at: dir)
            repository.invalidateCatalogCache()
            return true
        } catch {
            return false
        }
    }

    @discardableResult
    func pruneOrphanedPacks(validResortIds: Set<String>) -> Int {
        guard !validResortIds.isEmpty else { return 0 }
        let fm = FileManager.default
        guard let items = try? fm.contentsOfDirectory(at: repository.packsRootURL, includingPropertiesForKeys: nil) else {
            return 0
        }
        var removed = 0
        for item in items {
            let name = item.lastPathComponent
            if name.hasPrefix(".tmp_") || name.hasPrefix(".bak_") { continue }
            if !validResortIds.contains(name) {
                if (try? fm.removeItem(at: item)) != nil {
                    removed += 1
                }
            }
        }
        if removed > 0 {
            repository.invalidateCatalogCache()
        }
        return removed
    }
}
