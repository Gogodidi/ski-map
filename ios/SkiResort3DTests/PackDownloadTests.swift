import CryptoKit
import XCTest
@testable import SkiResort3D

/// Packs can be published again while a phone still holds the older manifest.
final class PackDownloadTests: XCTestCase {
    private var root: URL!
    private var repository: PackRepository!

    override func setUp() {
        super.setUp()
        root = FileManager.default.temporaryDirectory.appendingPathComponent("packs-\(UUID().uuidString)")
        repository = PackRepository(supportURL: root)
        StubServer.reset()
    }

    override func tearDown() {
        try? FileManager.default.removeItem(at: root)
        super.tearDown()
    }

    private func makeManager() -> PackDownloadManager {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [StubServer.self]
        return PackDownloadManager(repository: repository, configuration: config)
    }

    private func zip(_ text: String) -> Data {
        ZipAndUpdateTests.buildSingleEntryStoredZip(entryName: "near.bin", content: Data(text.utf8))
    }

    private func manifest(file: String = "rusutsu.zip", for archive: Data) throws -> Data {
        let sha = SHA256.hash(data: archive).map { String(format: "%02x", $0) }.joined()
        return try JSONEncoder().encode(RemotePacksManifest(
            baseUrl: "https://packs.test/",
            packs: ["rusutsu": RemotePackEntry(file: file, sizeBytes: Int64(archive.count), sha256: sha)]
        ))
    }

    private func store(_ manifest: Data) throws {
        try manifest.write(to: root.appendingPathComponent("packs_manifest.json"))
    }

    func testDownloadRecoversWhenPacksWerePublishedAgain() async throws {
        try store(manifest(for: zip("old")))
        StubServer.files = ["packs_manifest.json": try manifest(for: zip("new")), "rusutsu.zip": zip("new")]

        try await makeManager().downloadPack(resortId: "rusutsu") { _ in }

        let saved = repository.downloadedPackDir(resortId: "rusutsu").appendingPathComponent("near.bin")
        XCTAssertEqual(try String(contentsOf: saved, encoding: .utf8), "new")
    }

    func testDownloadRecoversWhenTheFileWasRenamed() async throws {
        try store(manifest(file: "gone.zip", for: zip("new")))
        StubServer.files = ["packs_manifest.json": try manifest(for: zip("new")), "rusutsu.zip": zip("new")]

        try await makeManager().downloadPack(resortId: "rusutsu") { _ in }

        XCTAssertTrue(repository.isPackDownloaded(resortId: "rusutsu"))
    }

    func testDamagedFileIsRefusedAfterOneRetry() async throws {
        StubServer.files = ["packs_manifest.json": try manifest(for: zip("new")), "rusutsu.zip": zip("bad")]

        do {
            try await makeManager().downloadPack(resortId: "rusutsu") { _ in }
            XCTFail("A file with the wrong checksum must not be saved")
        } catch {
            XCTAssertEqual(error as? PackDownloadError, .checksumMismatch("rusutsu"))
        }
        XCTAssertEqual(StubServer.requests.filter { $0 == "rusutsu.zip" }.count, 2)
        XCTAssertFalse(repository.isPackDownloaded(resortId: "rusutsu"))
    }

    func testErrorsAreWordedForPeople() {
        let errors: [Error] = [
            PackDownloadError.checksumMismatch("rusutsu"), PackDownloadError.http(status: 503, file: "rusutsu.zip"),
            PackDownloadError.notInManifest("rusutsu"), URLError(.notConnectedToInternet),
            CocoaError(.fileWriteOutOfSpace), ZipExtractionError.invalidArchive("x")
        ]
        for code in ["zh-TW", "ja", "en", "fr"] {
            let texts = errors.map { AppStrings(code: code).packDownloadError($0) }
            XCTAssertEqual(Set(texts).count, errors.count)
            XCTAssertFalse(texts.contains { $0.contains("rusutsu") || $0.contains("503") })
        }
    }
}

/// Serves files by their last path component; anything else is a 404.
private final class StubServer: URLProtocol {
    private static let lock = NSLock()
    private static var _files: [String: Data] = [:]
    private static var _requests: [String] = []

    static var files: [String: Data] {
        get { lock.withLock { _files } }
        set { lock.withLock { _files = newValue } }
    }
    static var requests: [String] { lock.withLock { _requests } }

    static func reset() {
        lock.withLock {
            _files = [:]
            _requests = []
        }
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        guard let url = request.url else { return }
        let name = url.lastPathComponent
        let body: Data? = Self.lock.withLock {
            Self._requests.append(name)
            return Self._files[name]
        }
        let response = HTTPURLResponse(url: url, statusCode: body == nil ? 404 : 200, httpVersion: nil, headerFields: nil)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        if let body { client?.urlProtocol(self, didLoad: body) }
        client?.urlProtocolDidFinishLoading(self)
    }
}
