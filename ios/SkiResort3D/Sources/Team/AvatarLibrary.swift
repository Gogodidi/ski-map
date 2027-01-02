import UIKit

/// The pictures in `/avatars/library`, shared with the Android app. Bundled, so they work without a connection.
struct AvatarLibrary: Decodable {
    struct Category: Decodable, Identifiable {
        let id: String
        let zh: String
        let ja: String
        let en: String
        let fr: String
        let pictures: [String]

        func title(_ strings: AppStrings) -> String { strings.t(zh, ja, en, fr) }
    }

    struct Picture: Decodable, Identifiable {
        let id: String
        let zh: String
        let ja: String
        let en: String
        let fr: String
        /// More search words, in all four languages.
        let k: String

        func name(_ strings: AppStrings) -> String { strings.t(zh, ja, en, fr) }

        fileprivate var haystack: String {
            " " + "\(zh) \(ja) \(en) \(fr) \(k)".lowercased().replacingOccurrences(of: "-", with: " ")
        }
    }

    let backgrounds: [String]
    let categories: [Category]
    let pictures: [Picture]

    static let shared: AvatarLibrary = load() ?? AvatarLibrary(backgrounds: ["#BDE0FE"], categories: [], pictures: [])

    static let byId: [String: Picture] = Dictionary(shared.pictures.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })

    static func load(bundle: Bundle = .main) -> AvatarLibrary? {
        url("index.json", in: bundle)
            .flatMap { try? Data(contentsOf: $0) }
            .flatMap { try? JSONDecoder().decode(AvatarLibrary.self, from: $0) }
    }

    private static func url(_ name: String, in bundle: Bundle = .main) -> URL? {
        bundle.resourceURL?.appendingPathComponent("library/\(name)")
    }

    private static let cache = NSCache<NSString, UIImage>()

    static func image(_ id: String) -> UIImage? {
        if let known = cache.object(forKey: id as NSString) { return known }
        guard let path = url("\(id).webp")?.path, let image = UIImage(contentsOfFile: path) else { return nil }
        cache.setObject(image, forKey: id as NSString)
        return image
    }

    /// Every word must match: Latin words from their start, others anywhere.
    func search(_ text: String) -> [Picture] {
        let words = text.lowercased()
            .components(separatedBy: CharacterSet.whitespacesAndNewlines.union(CharacterSet(charactersIn: "-")))
            .filter { !$0.isEmpty }
        guard !words.isEmpty else { return [] }
        return pictures.filter { picture in
            let haystack = picture.haystack
            return words.allSatisfy { haystack.contains($0.allSatisfy(\.isASCII) ? " \($0)" : $0) }
        }
    }

    /// Soft colors only: the last ones in the list are strong, and for people who choose them.
    func suggestedBackground(for id: String) -> String {
        let soft = backgrounds.prefix(8)
        let sum = id.utf8.reduce(0) { $0 + Int($1) }
        return soft[sum % soft.count]
    }

    /// Something friendly to start with, so that nobody is left without a picture.
    func randomPicture() -> String? {
        categories.first { $0.id == "animals" }?.pictures.prefix(24).randomElement()
    }
}

extension TeamProfile {
    /// Drawn as a photo: teammates with an older version, the map and the service need nothing new.
    mutating func use(picture id: String, background: String? = nil) {
        let color = background ?? AvatarLibrary.shared.suggestedBackground(for: id)
        guard let image = AvatarLibrary.image(id),
              let drawn = TeamPhoto.draw(image, on: GS.UIPalette.hex(UInt32(color.dropFirst(), radix: 16) ?? 0xFFFFFF))
        else { return }
        photo = drawn
        emoji = ""
        picture = id
        pictureBackground = color
    }

    mutating func use(photo data: Data) {
        photo = data
        emoji = ""
        picture = nil
        pictureBackground = nil
    }

    var hasAvatar: Bool { photo != nil || !emoji.isEmpty }
}
