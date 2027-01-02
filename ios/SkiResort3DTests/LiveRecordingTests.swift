import SwiftUI
import XCTest
@testable import SkiResort3D

@available(iOS 16.2, *)
@MainActor
final class LiveRecordingTests: XCTestCase {
    private func state(running: Bool, ski: Bool = true, units: UnitSystem = .metric, elapsedSec: Int64 = 3_725) -> LiveRecordingAttributes.ContentState {
        RecordingLiveActivity.state(
            runningSince: running ? Date(timeIntervalSince1970: 1_700_000_000) : nil, isSki: ski, elapsedSec: elapsedSec,
            totals: LiveDayTotals(runs: 12, dropM: 12_493.4), distanceM: 48_230, units: units
        )
    }

    func testTheCardSaysWhatTheAppSays() {
        let running = state(running: true)
        XCTAssertEqual(running.runningSince, Date(timeIntervalSince1970: 1_700_000_000))
        XCTAssertEqual(running.runs, "12")
        XCTAssertEqual(running.drop, "12493 m")
        XCTAssertEqual(running.distance, "48.23 km")

        let paused = state(running: false, units: .imperial)
        XCTAssertNil(paused.runningSince)
        XCTAssertEqual(paused.pausedAt, "1:02:05")
        XCTAssertEqual(state(running: false, elapsedSec: 406).pausedAt, "6:46")
        XCTAssertEqual(state(running: false, elapsedSec: 5).pausedAt, "0:05")
        XCTAssertEqual(paused.drop, "40989 ft")

        let hike = state(running: true, ski: false)
        XCTAssertNil(hike.runs)
        XCTAssertNil(hike.drop)
    }

    func testPausesAreNotCounted() {
        let start = Date(timeIntervalSince1970: 1_700_000_000)
        func at(_ seconds: TimeInterval) -> Date { start.addingTimeInterval(seconds) }
        var clock = RecordingClock(startedAt: start)
        XCTAssertEqual(clock.runningSince, start)
        XCTAssertEqual(clock.elapsedSec(at: at(14)), 14)

        clock.pause(at: at(14))
        XCTAssertNil(clock.runningSince)
        XCTAssertEqual(clock.elapsedSec(at: at(284)), 14)
        clock.pause(at: at(100)) // A second tap changes nothing.
        clock.resume(at: at(284))
        XCTAssertEqual(clock.runningSince, at(270))
        XCTAssertEqual(clock.elapsedSec(at: at(284)), 14)
        XCTAssertEqual(clock.elapsedSec(at: at(300)), 30)

        clock.pause(at: at(300))
        clock.resume(at: at(330))
        clock.resume(at: at(400))
        XCTAssertEqual(clock.runningSince, at(300))
        XCTAssertEqual(clock.elapsedSec(at: at(360)), 60)
    }

    /// The system cuts the card off at 160 points.
    func testTheCardFitsOnTheLockScreen() {
        for code in ["zh-TW", "ja", "en", "fr"] {
            let attributes = LiveRecordingAttributes(trackId: "t", isSki: true, labels: AppStrings(code: code).liveRecordingLabels)
            for (running, stale) in [(true, false), (false, false), (true, true)] {
                let card = LiveRecordingView(attributes: attributes, state: state(running: running), isStale: stale)
                    .environment(\.dynamicTypeSize, .accessibility3)
                let size = UIHostingController(rootView: card).sizeThatFits(in: CGSize(width: 343, height: 1_000))
                XCTAssertLessThanOrEqual(size.height, 160, "\(code) running \(running) stale \(stale)")
                XCTAssertLessThanOrEqual(size.width, 343)
            }
        }
    }

    /// The button asks for a state, so without a recording nothing may start.
    func testTheButtonDoesNothingWithoutARecording() async {
        let location = LocationRecordingManager()
        let activity = RecordingLiveActivity(location: location, settings: SettingsStore())
        await LiveRecordingControl.setPaused(true)
        XCTAssertEqual(location.recordingState, .idle)
        await LiveRecordingControl.setPaused(false)
        XCTAssertEqual(location.recordingState, .idle)
        withExtendedLifetime(activity) {}
    }
}
