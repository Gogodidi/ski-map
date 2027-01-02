import SwiftUI
import XCTest
@testable import SkiResort3D

@available(iOS 16.2, *)
@MainActor
final class LiveRecordingTests: XCTestCase {
    private func state(running: Bool, ski: Bool = true, units: UnitSystem = .metric) -> LiveRecordingAttributes.ContentState {
        RecordingLiveActivity.state(
            startTimeMs: 1_700_000_000_000, isSki: ski, isRunning: running, elapsedSec: 3_725,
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
        XCTAssertEqual(paused.drop, "40989 ft")

        let hike = state(running: true, ski: false)
        XCTAssertNil(hike.runs)
        XCTAssertNil(hike.drop)
    }

    /// The system cuts the card off at 160 points.
    func testTheCardFitsOnTheLockScreen() {
        for code in ["zh-TW", "ja", "en"] {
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
