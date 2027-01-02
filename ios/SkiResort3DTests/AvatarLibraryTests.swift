import SwiftUI
import XCTest
@testable import SkiResort3D

@MainActor
final class AvatarLibraryTests: XCTestCase {
    private let library = AvatarLibrary.shared

    func testEveryPictureIsInTheAppAndInACategory() {
        XCTAssertGreaterThan(library.pictures.count, 500)
        let ids = Set(library.pictures.map(\.id))
        XCTAssertEqual(Set(library.categories.flatMap(\.pictures)), ids)
        for id in ids { XCTAssertNotNil(AvatarLibrary.image(id), id) }
    }

    func testSearchWorksInEveryLanguage() {
        for word in ["狐狸", "キツネ", "fox", " FOX ", "renard"] {
            XCTAssertTrue(library.search(word).contains { $0.id == "1f98a" }, word)
        }
        XCTAssertFalse(library.search("ox").contains { $0.id == "1f98a" })
        XCTAssertTrue(library.search("no such picture").isEmpty)
        XCTAssertTrue(library.search("  ").isEmpty)
    }

    func testAPictureIsSentAsASmallPhoto() throws {
        var profile = TeamProfile(name: "Eric", emoji: "🦊")
        for id in ["1f98a", "peep-01", "line-01", "ink-01"] {
            profile.use(picture: id, background: "#FFC8DD")
            let photo = try XCTUnwrap(profile.photo)
            XCTAssertEqual(Array(photo.prefix(3)), [0xFF, 0xD8, 0xFF])
            XCTAssertLessThanOrEqual(photo.count, TeamPhoto.maxBytes)
            XCTAssertEqual(profile.emoji, "")
            XCTAssertEqual(profile.picture, id)
        }
        profile.use(photo: Data([1]))
        XCTAssertNil(profile.picture)
    }

    func testProfilesFromEarlierVersionsStillLoad() throws {
        let old = try JSONDecoder().decode(TeamProfile.self, from: Data(#"{"name":"Eric","emoji":"🦊"}"#.utf8))
        XCTAssertEqual(old, TeamProfile(name: "Eric", emoji: "🦊"))
        XCTAssertTrue(old.hasAvatar)
    }

    func testSetupIsAskedOnceAndKeepsAnInvitation() async throws {
        let storage = SetupStorage()
        // Only the service knows that this code is for a plain team, not for a ski trip.
        let service = FakeTripApi()
        service.isPlainTeam = true
        func launch() -> MainViewModel {
            let team = LiveTeamBackend(storage: storage, runsLoop: false)
            return MainViewModel(teamBackend: team, trips: TripsModel(team: team, api: service, storage: MemoryTripStorage()))
        }
        let first = launch()
        XCTAssertTrue(first.profileSetupOpen)
        first.handleIncomingURL(try XCTUnwrap(URL(string: "skiresort3d://join/ABC234")))
        XCTAssertNil(first.invitedTeamCode)

        var profile = TeamProfile(name: " Eric ")
        profile.use(picture: "1f98a")
        first.finishProfileSetup(profile)
        XCTAssertFalse(first.profileSetupOpen)
        try await Task.sleep(nanoseconds: 1_000_000_000)
        XCTAssertEqual(first.invitedTeamCode, "ABC234")
        XCTAssertFalse(launch().profileSetupOpen)

        // A name without an avatar is not enough: that is how 1.3.0 left people who skipped it.
        storage.profile = TeamProfile(name: "Eric")
        XCTAssertTrue(launch().profileSetupOpen)
        storage.profile = TeamProfile(name: "Eric", emoji: "🦊")
        XCTAssertFalse(launch().profileSetupOpen)
    }

    func testASearchStartsAtTheTopAndKeepsTheKeyboard() async throws {
        let strings = AppStrings(code: "en")
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene)
        window.rootViewController = UIHostingController(
            rootView: ProfileSetupView(profile: TeamProfile(), strings: strings) { _ in }
        )
        window.makeKeyAndVisible()
        defer { window.isHidden = true }
        func views<V: UIView>(_ type: V.Type, in view: UIView) -> [V] {
            view.subviews.flatMap { [$0 as? V].compactMap { $0 } + views(type, in: $0) }
        }
        func list() -> UIScrollView? {
            views(UIScrollView.self, in: window).first { $0.contentSize.height > $0.bounds.height + 200 }
        }
        func searchField() -> UITextField? {
            views(UITextField.self, in: window).first { $0.placeholder == strings.avatarSearch }
        }
        for _ in 0..<50 where list() == nil || searchField() == nil { try await Task.sleep(nanoseconds: 100_000_000) }

        // One letter has many results, so the list stays long enough to keep an old position
        try XCTUnwrap(list()).setContentOffset(CGPoint(x: 0, y: 200), animated: false)
        let field = try XCTUnwrap(searchField())
        XCTAssertTrue(field.becomeFirstResponder())
        field.insertText("f")
        try await Task.sleep(nanoseconds: 1_500_000_000)
        let results = try XCTUnwrap(list())
        XCTAssertEqual(results.contentOffset.y, -results.adjustedContentInset.top, accuracy: 1)
        XCTAssertEqual(searchField()?.isFirstResponder, true)

        field.deleteBackward()
        try await Task.sleep(nanoseconds: 1_000_000_000)
        XCTAssertEqual(searchField()?.text, "")
        XCTAssertEqual(searchField()?.isFirstResponder, true)
    }
}

private final class SetupStorage: TeamStorage {
    var membership: TeamMembership?
    var inviteCode = ""
    var profile = TeamProfile()
    var sharingUntil: Date?
    var mustDeletePosition = false
    var sharesWhileRecording = true
    var sosUntil: Date?
    var toldCalls: [String: Int64] = [:]
    var rope: TeamRope?
}
