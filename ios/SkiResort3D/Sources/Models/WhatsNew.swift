import UIKit

/// The notes and art of one release, from `Resources/WhatsNew`. The text is the same file as
/// `android/release-notes/<version>-<build>.json`, so both apps say the same.
struct WhatsNewRelease: Identifiable, Equatable {
    /// Version and build, such as "1.4.0-10": several builds can have the same version.
    let id: String
    /// Language code to text, one point per line.
    let notes: [String: String]

    /// As people read it, such as "1.4.0 (10)".
    var version: String {
        let parts = id.split(separator: "-", maxSplits: 1)
        return parts.count == 2 ? "\(parts[0]) (\(parts[1]))" : id
    }

    init(id: String, notes: [String: String]) {
        self.id = id
        self.notes = notes
    }

    /// Nil when this release has no notes or no art.
    init?(id: String, bundle: Bundle = .main) {
        guard let url = Self.url("\(id).json", in: bundle),
              let data = try? Data(contentsOf: url),
              let notes = try? JSONDecoder().decode([String: String].self, from: data),
              Self.url("\(id)-art.jpg", in: bundle) != nil,
              Self.url("\(id)-art-dark.jpg", in: bundle) != nil else { return nil }
        self.init(id: id, notes: notes)
    }

    static var current: WhatsNewRelease? { WhatsNewRelease(id: AppUpdateManager.currentRelease) }

    func points(languageCode: String) -> [String] {
        (notes[languageCode] ?? notes["en"] ?? "")
            .split(separator: "\n")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
    }

    func art(dark: Bool, bundle: Bundle = .main) -> UIImage? {
        Self.url(dark ? "\(id)-art-dark.jpg" : "\(id)-art.jpg", in: bundle)
            .flatMap { UIImage(contentsOfFile: $0.path) }
    }

    private static func url(_ name: String, in bundle: Bundle) -> URL? {
        guard let url = bundle.resourceURL?.appendingPathComponent("WhatsNew/\(name)"),
              FileManager.default.fileExists(atPath: url.path) else { return nil }
        return url
    }
}

/// Decides, once per launch, whether the app was updated since the last one.
enum WhatsNewHistory {
    /// Holds version and build. Up to 1.4.0 (9) it held the version alone, which also counts as another release.
    static let releaseKey = "skiresort3d.ios.lastLaunchedVersion.v1"

    /// True on the first launch after an update. Versions up to 1.1.2 stored no version, so for those
    /// `hasEarlierData` tells an update from a new install. Call before this launch writes any data.
    static func recordLaunch(release: String, hasEarlierData: Bool, defaults: UserDefaults = .standard) -> Bool {
        let last = defaults.string(forKey: releaseKey)
        defaults.set(release, forKey: releaseKey)
        guard let last else { return hasEarlierData }
        return last != release
    }
}
