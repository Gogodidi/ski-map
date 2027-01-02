import SwiftUI
import WidgetKit

@main
struct SkiMapLiveBundle: WidgetBundle {
    var body: some Widget {
        LiveRecordingWidget()
    }
}

/// The running recording on the lock screen and in the Dynamic Island.
struct LiveRecordingWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: LiveRecordingAttributes.self) { context in
            LiveRecordingView(attributes: context.attributes, state: context.state, isStale: context.isStale)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    LiveRecordingStatus(attributes: context.attributes, state: context.state, isStale: context.isStale)
                        .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if !context.isStale {
                        LiveRecordingTime(state: context.state)
                            .font(.headline)
                            .multilineTextAlignment(.trailing)
                            .padding(.trailing, 4)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    HStack(spacing: 12) {
                        LiveRecordingNumbers(attributes: context.attributes, state: context.state)
                        if !context.isStale { LiveRecordingButton(attributes: context.attributes, state: context.state) }
                    }
                    .padding(.horizontal, 4)
                }
            } compactLeading: {
                HStack(spacing: 4) {
                    icon(context)
                    if let runs = context.state.runs { Text(runs).monospacedDigit() }
                }
                .font(.subheadline.weight(.semibold))
            } compactTrailing: {
                Text(context.state.drop ?? context.state.distance)
                    .font(.subheadline.weight(.semibold))
                    .monospacedDigit()
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            } minimal: {
                icon(context)
            }
        }
    }

    private func icon(_ context: ActivityViewContext<LiveRecordingAttributes>) -> some View {
        let isPaused = context.state.runningSince == nil
        let activity = context.attributes.isSki ? "figure.skiing.downhill" : "figure.hiking"
        return Image(systemName: isPaused ? "pause.fill" : activity)
            .foregroundStyle(isPaused || context.isStale ? Color.orange : Color.cyan)
            .accessibilityLabel(isPaused ? context.attributes.labels.paused : context.attributes.labels.recording)
    }
}
