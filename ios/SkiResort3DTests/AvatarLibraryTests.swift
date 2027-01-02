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
        for word in ["狐狸", "キツネ", "fox", " FOX "] {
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
