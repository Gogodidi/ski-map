import Foundation
import Security
import UIKit

protocol TeamStorage: AnyObject {
    var membership: TeamMembership? { get set }
    /// The code to invite others with, as last seen.
    var inviteCode: String { get set }
    var profile: TeamProfile { get set }
    /// When sharing switches itself off; nil while it is off. Still set at the next start, it means the app was closed while sharing.
    var sharingUntil: Date? { get set }
    /// The last position may still be on the service and must be deleted once there is a connection.
    var mustDeletePosition: Bool { get set }
    /// Off when the person records without sharing.
    var sharesWhileRecording: Bool { get set }
    /// When a call for help ends by itself; nil without one.
    var sosUntil: Date? { get set }
    /// The teammates' calls for help that this phone has told about, and when each began.
    var toldCalls: [String: Int64] { get set }
    var rope: TeamRope? { get set }
}

/// One secret in the Keychain, on this device only, so a restored backup never acts as this phone.
struct KeychainItem {
    let service: String
    let account: String

    private var query: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }

    var data: Data? {
        get {
            var query = query
            query[kSecReturnData as String] = true
            var out: CFTypeRef?
            guard SecItemCopyMatching(query as CFDictionary, &out) == errSecSuccess else { return nil }
            return out as? Data
        }
        nonmutating set {
            SecItemDelete(query as CFDictionary)
            guard let newValue else { return }
            var item = query
            item[kSecValueData as String] = newValue
            // Readable while the phone is locked in a pocket, once it has been unlocked after a restart.
            item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            SecItemAdd(item as CFDictionary, nil)
        }
    }
}

/// Membership in the Keychain (this device only, so a restored backup never acts as this phone), the rest in UserDefaults.
final class DeviceTeamStorage: TeamStorage {
    private let defaults: UserDefaults
    private let keychain = KeychainItem(service: "com.ericlin.skimap.team", account: "membership")
    private static let installedKey = "team.v1.installed"

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        // The Keychain survives deleting the app; a fresh install must not rejoin an old team.
        if !defaults.bool(forKey: Self.installedKey) {
            defaults.set(true, forKey: Self.installedKey)
            membership = nil
        }
    }

    var membership: TeamMembership? {
        get { keychain.data.flatMap { try? JSONDecoder().decode(TeamMembership.self, from: $0) } }
        set { keychain.data = newValue.flatMap { try? JSONEncoder().encode($0) } }
    }

    var profile: TeamProfile {
        get {
            defaults.data(forKey: "team.v1.profile")
                .flatMap { try? JSONDecoder().decode(TeamProfile.self, from: $0) } ?? TeamProfile()
        }
        set { defaults.set(try? JSONEncoder().encode(newValue), forKey: "team.v1.profile") }
    }

    var inviteCode: String {
        get { defaults.string(forKey: "team.v1.inviteCode") ?? "" }
        set { defaults.set(newValue, forKey: "team.v1.inviteCode") }
    }

    var sharingUntil: Date? {
        get { defaults.object(forKey: "team.v1.sharingUntil") as? Date }
        set { defaults.set(newValue, forKey: "team.v1.sharingUntil") }
    }

    var mustDeletePosition: Bool {
        get { defaults.bool(forKey: "team.v1.mustDeletePosition") }
        set { defaults.set(newValue, forKey: "team.v1.mustDeletePosition") }
    }

    var sharesWhileRecording: Bool {
        get { defaults.object(forKey: "team.v1.sharesWhileRecording") as? Bool ?? true }
        set { defaults.set(newValue, forKey: "team.v1.sharesWhileRecording") }
    }

    var sosUntil: Date? {
        get { defaults.object(forKey: "team.v1.sosUntil") as? Date }
        set { defaults.set(newValue, forKey: "team.v1.sosUntil") }
    }

    var toldCalls: [String: Int64] {
        get { (defaults.dictionary(forKey: "team.v1.toldCalls") ?? [:]).compactMapValues { ($0 as? NSNumber)?.int64Value } }
        set { defaults.set(newValue.mapValues { NSNumber(value: $0) }, forKey: "team.v1.toldCalls") }
    }

    var rope: TeamRope? {
        get { defaults.data(forKey: "team.v1.rope").flatMap { try? JSONDecoder().decode(TeamRope.self, from: $0) } }
        set { defaults.set(newValue.flatMap { try? JSONEncoder().encode($0) }, forKey: "team.v1.rope") }
    }
}

enum TeamPhoto {
    static let side: CGFloat = 192
    static let maxBytes = 48 * 1024

    /// Square, small, and redrawn: the original's metadata, such as where it was taken, is not kept.
    static func prepare(_ data: Data) -> Data? {
        guard let image = UIImage(data: data), image.size.width > 0, image.size.height > 0 else { return nil }
        return draw(image, on: .white)
    }

    static func draw(_ image: UIImage, on background: UIColor) -> Data? {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        let scale = side / min(image.size.width, image.size.height)
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        let square = UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format).image { context in
            background.setFill()
            context.fill(CGRect(x: 0, y: 0, width: side, height: side))
            image.draw(in: CGRect(x: (side - size.width) / 2, y: (side - size.height) / 2, width: size.width, height: size.height))
        }
        for quality in [0.8, 0.6, 0.4, 0.2] {
            if let jpeg = square.jpegData(compressionQuality: quality), jpeg.count <= maxBytes { return jpeg }
        }
        return nil
    }
}
