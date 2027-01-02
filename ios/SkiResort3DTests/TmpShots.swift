import SwiftUI
import XCTest
@testable import SkiResort3D

@MainActor final class TmpShots: XCTestCase {
    func testShots() async throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let defaults = try XCTUnwrap(UserDefaults(suiteName: "shots"))
        let s = MainViewModel(settingsStore: SettingsStore(defaults: defaults)).strings
        let zh = AppStrings(languageCode: "zh-TW")
        _ = s
        var chosen = TeamProfile(name: "Gogo"); chosen.use(picture: "peep-03", background: "#FFC8DD")
        for (name, profile, style) in [("start", TeamProfile(), UIUserInterfaceStyle.light), ("chosen", chosen, .light), ("dark", chosen, .dark)] {
            let w = UIWindow(windowScene: scene)
            w.overrideUserInterfaceStyle = style
            w.rootViewController = UIHostingController(rootView: ProfileSetupView(profile: profile, strings: zh) { _ in })
            w.makeKeyAndVisible()
            try await Task.sleep(nanoseconds: 2_000_000_000)
            let png = UIGraphicsImageRenderer(bounds: w.bounds).pngData { _ in w.drawHierarchy(in: w.bounds, afterScreenUpdates: true) }
            try png.write(to: URL(fileURLWithPath: "/tmp/ios-\(name).png"))
            w.isHidden = true
        }
    }
}
