import UIKit

/// The notes and art of one version, from `Resources/WhatsNew`. The text is the same file as
/// `android/release-notes/<version>.json`, so both apps say the same.
struct WhatsNewRelease: Identifiable, Equatable {
    let version: String
    /// Language code to text, one point per line.
    let notes: [String: String]

    var id: String { version }

    init(version: String, notes: [String: String]) {
        self.version = version
        self.notes = notes
    }

    /// Nil when this version has no notes or no art.
    init?(version: String, bundle: Bundle = .main) {
        guard let url = Self.url("\(version).json", in: bundle),
              let data = try? Data(contentsOf: url),
              let notes = try? JSONDecoder().decode([String: String].self, from: data),
              Self.url("\(version)-art.jpg", in: bundle) != nil,
              Self.url("\(version)-art-dark.jpg", in: bundle) != nil else { return nil }
        self.init(version: version, notes: notes)
    }

    static var current: WhatsNewRelease? { WhatsNewRelease(version: AppUpdateManager.currentVersionName) }

    func points(languageCode: String) -> [String] {
        (notes[languageCode] ?? notes["en"] ?? "")
            .split(separator: "\n")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
    }

    func art(dark: Bool, bundle: Bundle = .main) -> UIImage? {
        Self.url(dark ? "\(version)-art-dark.jpg" : "\(version)-art.jpg", in: bundle)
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
    static let versionKey = "skiresort3d.ios.lastLaunchedVersion.v1"

    /// True on the first launch after an update. Versions up to 1.1.2 stored no version, so for those
    /// `hasEarlierData` tells an update from a new install. Call before this launch writes any data.
    static func recordLaunch(version: String, hasEarlierData: Bool, defaults: UserDefaults = .standard) -> Bool {
        let last = defaults.string(forKey: versionKey)
        defaults.set(version, forKey: versionKey)
        guard let last else { return hasEarlierData }
        return last != version
    }
}
