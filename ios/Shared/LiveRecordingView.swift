import AppIntents
import SwiftUI
import WidgetKit

/// The lock screen card. Also the banner on phones without a Dynamic Island.
@available(iOS 16.2, *)
struct LiveRecordingView: View {
    let attributes: LiveRecordingAttributes
    let state: LiveRecordingAttributes.ContentState
    let isStale: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                LiveRecordingStatus(attributes: attributes, state: state, isStale: isStale)
                Spacer(minLength: 8)
                if !isStale {
                    LiveRecordingTime(state: state)
                        .font(.title3.weight(.semibold))
                        .multilineTextAlignment(.trailing)
                        .frame(maxWidth: 110, alignment: .trailing)
                }
            }
            HStack(spacing: 12) {
                LiveRecordingNumbers(attributes: attributes, state: state)
                if !isStale { LiveRecordingButton(attributes: attributes, state: state) }
            }
        }
        .padding(16)
        // The system cuts the card off at 160 points.
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
    }
}

@available(iOS 16.2, *)
struct LiveRecordingStatus: View {
    let attributes: LiveRecordingAttributes
    let state: LiveRecordingAttributes.ContentState
    let isStale: Bool

    private var isPaused: Bool { state.runningSince == nil }

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: isStale ? "exclamationmark.triangle.fill" : isPaused ? "pause.fill" : "record.circle")
                .foregroundStyle(isStale || isPaused ? Color.orange : Color.red)
                .accessibilityHidden(true)
            Text(isStale ? attributes.labels.interrupted : isPaused ? attributes.labels.paused : attributes.labels.recording)
                .lineLimit(2)
                .minimumScaleFactor(0.8)
        }
        .font(.subheadline.weight(.semibold))
    }
}

@available(iOS 16.2, *)
struct LiveRecordingTime: View {
    let state: LiveRecordingAttributes.ContentState

    var body: some View {
        Group {
            if let since = state.runningSince {
                // A recording ends by itself after twelve hours.
                Text(timerInterval: since...since.addingTimeInterval(12 * 3600), countsDown: false)
            } else {
                Text(state.pausedAt)
            }
        }
        .monospacedDigit()
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
}

@available(iOS 16.2, *)
struct LiveRecordingNumbers: View {
    let attributes: LiveRecordingAttributes
    let state: LiveRecordingAttributes.ContentState

    var body: some View {
        HStack(spacing: 12) {
            if let runs = state.runs { number(attributes.labels.runs, runs) }
            if let drop = state.drop { number(attributes.labels.drop, drop) }
            number(attributes.labels.distance, state.distance)
        }
    }

    private func number(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.caption).foregroundStyle(.secondary)
            Text(value).font(.title3.weight(.bold)).monospacedDigit()
        }
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// From iOS 17. Before that a tap on the card opens the app.
@available(iOS 16.2, *)
struct LiveRecordingButton: View {
    let attributes: LiveRecordingAttributes
    let state: LiveRecordingAttributes.ContentState

    var body: some View {
        if #available(iOS 17.0, *) {
            let isPaused = state.runningSince == nil
            Button(intent: PauseRecordingIntent(pause: !isPaused)) {
                Image(systemName: isPaused ? "play.fill" : "pause.fill")
                    .font(.title3)
                    .frame(width: 44, height: 44)
                    .background(Circle().fill(.primary.opacity(0.15)))
                    .contentShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(isPaused ? attributes.labels.resume : attributes.labels.pause)
        }
    }
}
