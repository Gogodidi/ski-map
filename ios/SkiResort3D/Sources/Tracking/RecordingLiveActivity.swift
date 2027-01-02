import ActivityKit
import Combine
import Foundation

/// Shows the running recording on the lock screen and in the Dynamic Island (iOS 16.2 and later).
/// It only repeats what `LocationRecordingManager` already knows and never asks for a position.
@MainActor
final class RecordingLiveActivity {
    /// Without news for this long, the app was most likely closed.
    private static let staleAfter: TimeInterval = 600
    private static let refreshAfter: TimeInterval = 240

    private let location: LocationRecordingManager
    private let settings: SettingsStore
    private var cancellables = Set<AnyCancellable>()
    private var lastSentAt = Date.distantPast
    /// The recording whose card the person swiped away.
    private var dismissedTrackId: String?

    init(location: LocationRecordingManager, settings: SettingsStore) {
        self.location = location
        self.settings = settings
        guard #available(iOS 16.2, *) else { return }

        LiveRecordingControl.onPause = { [weak self, weak location] paused in
            // The same calls as the button in the app, so sharing with the team stops and starts with it.
            if paused { location?.pauseRecording() } else { location?.resumeRecording() }
            await self?.update()
        }
        // Left over from a run of the app that was closed while it recorded.
        Task { await LiveRecordingControl.endAll() }

        location.$recordingState
            .removeDuplicates()
            .dropFirst()
            .receive(on: DispatchQueue.main)
            .sink { [weak self] state in
                Task {
                    if state == .idle { await LiveRecordingControl.endAll() } else { await self?.showOrUpdate() }
                }
            }
            .store(in: &cancellables)
        location.$liveTotals
            .dropFirst()
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in Task { await self?.update() } }
            .store(in: &cancellables)
        // Standing still with battery saver brings no positions: keep the card from looking abandoned.
        location.$liveElapsedSec
            .dropFirst()
            .receive(on: DispatchQueue.main)
            .sink { [weak self] _ in
                guard let self, Date().timeIntervalSince(self.lastSentAt) > Self.refreshAfter else { return }
                self.lastSentAt = Date()
                Task { await self.update(force: true) }
            }
            .store(in: &cancellables)
    }

    /// The app came to the front. iOS ends every card after eight hours, and only now may a new one start.
    func appBecameActive() {
        guard #available(iOS 16.2, *) else { return }
        Task { await showOrUpdate() }
    }

    @available(iOS 16.2, *)
    private func showOrUpdate() async {
        guard location.recordingState != .idle, let track = location.activeTrack, dismissedTrackId != track.id else { return }
        let all = Activity<LiveRecordingAttributes>.activities
        if all.contains(where: { $0.attributes.trackId == track.id && Self.isShown($0.activityState) }) {
            await update()
            return
        }
        for old in all { await old.end(nil, dismissalPolicy: .immediate) }
        guard location.recordingState != .idle, location.activeTrack?.id == track.id,
              ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let attributes = LiveRecordingAttributes(
            trackId: track.id, isSki: track.activityType == "ski", labels: settings.strings.liveRecordingLabels
        )
        // Not possible from the background; then it starts when the app is opened again.
        guard let activity = try? Activity.request(attributes: attributes, content: content(), pushType: nil) else { return }
        lastSentAt = Date()
        Task { [weak self] in
            var endedBySystem = false
            for await state in activity.activityStateUpdates {
                if state == .ended { endedBySystem = true }
                if state == .dismissed, !endedBySystem, self?.location.activeTrack?.id == track.id {
                    self?.dismissedTrackId = track.id
                }
            }
        }
    }

    private func update(force: Bool = false) async {
        guard #available(iOS 16.2, *), location.recordingState != .idle, let track = location.activeTrack else { return }
        let new = content()
        for activity in Activity<LiveRecordingAttributes>.activities
        where activity.attributes.trackId == track.id && Self.isShown(activity.activityState) {
            // Nothing new to read: leave the screen alone.
            if !force, activity.content.state == new.state { continue }
            lastSentAt = Date()
            await activity.update(new)
        }
    }

    @available(iOS 16.2, *)
    private static func isShown(_ state: ActivityState) -> Bool { state == .active || state == .stale }

    @available(iOS 16.2, *)
    private func content() -> ActivityContent<LiveRecordingAttributes.ContentState> {
        let runningSince = location.runningSince
        return ActivityContent(
            state: Self.state(
                runningSince: runningSince,
                isSki: location.activeTrack?.activityType == "ski",
                elapsedSec: location.liveElapsedSec,
                totals: location.liveTotals,
                distanceM: location.liveDistanceM,
                units: settings.settings.unitSystem
            ),
            // During a pause nothing changes, so there is nothing to go stale.
            staleDate: runningSince != nil ? Date().addingTimeInterval(Self.staleAfter) : nil
        )
    }

    @available(iOS 16.2, *)
    static func state(
        runningSince: Date?, isSki: Bool, elapsedSec: Int64,
        totals: LiveDayTotals, distanceM: Double, units: UnitSystem
    ) -> LiveRecordingAttributes.ContentState {
        let time = UnitFormatter.formatDuration(elapsedSec)
        return LiveRecordingAttributes.ContentState(
            runningSince: runningSince,
            // The running time is written by the system, as 6:44 and not 06:44.
            pausedAt: runningSince != nil ? "" : time.hasPrefix("0") ? String(time.dropFirst()) : time,
            runs: isSki ? String(totals.runs) : nil,
            drop: isSki ? UnitFormatter.formatElevation(totals.dropM, units: units) : nil,
            distance: UnitFormatter.formatDistance(distanceM, units: units)
        )
    }
}
