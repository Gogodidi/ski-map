import ActivityKit
import AppIntents
import Foundation

/// What the lock screen shows of a running recording. Built into the app, which fills it in, and into the
/// widget extension, which draws it. Every text arrives ready in the language and units of the app.
@available(iOS 16.2, *)
struct LiveRecordingAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        /// Nil during a pause. The system counts on from here by itself, so no update is needed for the time.
        var runningSince: Date?
        /// The time while paused.
        var pausedAt: String
        /// Nil for a hike.
        var runs: String?
        var drop: String?
        var distance: String
    }

    struct Labels: Codable, Hashable {
        var recording: String
        var paused: String
        var interrupted: String
        var runs: String
        var drop: String
        var distance: String
        var pause: String
        var resume: String
    }

    let trackId: String
    let isSki: Bool
    let labels: Labels
}

/// The way from the button on the lock screen to the recording. The app sets `onPause`; the extension never runs it.
@MainActor
enum LiveRecordingControl {
    static var onPause: (@MainActor (Bool) async -> Void)?

    static func setPaused(_ paused: Bool) async {
        if let onPause {
            await onPause(paused)
        } else if #available(iOS 16.2, *) {
            // The app was closed and has just been started for this tap: there is no recording any more.
            await endAll()
        }
    }

    @available(iOS 16.2, *)
    static func endAll() async {
        for activity in Activity<LiveRecordingAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }
}

/// Says which state it wants instead of switching, so that a second tap cannot undo the first.
/// As a `LiveActivityIntent` it runs in the app, where the recording is.
@available(iOS 17.0, *)
struct PauseRecordingIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Pause or resume the recording"
    static var isDiscoverable: Bool { false }
    /// Pausing shows nothing private, so the phone may stay locked.
    static var authenticationPolicy: IntentAuthenticationPolicy { .alwaysAllowed }

    @Parameter(title: "Pause")
    var pause: Bool

    init() {}

    init(pause: Bool) {
        self.pause = pause
    }

    func perform() async throws -> some IntentResult {
        await LiveRecordingControl.setPaused(pause)
        return .result()
    }
}
