import SwiftUI

/// Pause and stop of a running recording. Side by side while both names keep one line, otherwise stacked.
struct RecordingButtons: View {
    let isRecording: Bool
    let strings: AppStrings
    let onPauseOrResume: () -> Void
    let onStop: () -> Void

    var body: some View {
        ViewThatFits(in: .horizontal) {
            // Equal halves
            HStack(spacing: GS.Space.s8) {
                pause(asWideAsStop: true)
                stop
            }
            // Small phones: the longer name takes what the other leaves
            HStack(spacing: GS.Space.s8) {
                pause(asWideAsStop: false)
                stop.layoutPriority(1)
            }
            VStack(spacing: GS.Space.s8) {
                pause(asWideAsStop: false, wraps: true)
                Button(action: onStop) {
                    label(strings.stopRecording, icon: "stop.fill", wraps: true).foregroundColor(GS.Color.danger)
                }
                .buttonStyle(.gsSecondary)
            }
        }
    }

    private func pause(asWideAsStop: Bool, wraps: Bool = false) -> some View {
        Button(action: onPauseOrResume) {
            ZStack {
                if asWideAsStop { label(strings.stopRecording, icon: "stop.fill").hidden() }
                label(
                    isRecording ? strings.pauseRecording : strings.resumeRecording,
                    icon: isRecording ? "pause.fill" : "play.fill",
                    wraps: wraps
                )
            }
        }
        .buttonStyle(.gsSecondary)
    }

    private var stop: some View {
        Button(action: onStop) {
            label(strings.stopRecording, icon: "stop.fill").foregroundColor(GS.Color.danger)
        }
        .buttonStyle(.gsSecondary)
    }

    /// Not a `Label`: inside `fixedSize` it gave its title no width, so only the icon showed.
    private func label(_ title: String, icon: String, wraps: Bool = false) -> some View {
        HStack(spacing: GS.Space.s8) {
            Image(systemName: icon).accessibilityHidden(true)
            if wraps { Text(title) } else { Text(title).lineLimit(1).fixedSize() }
        }
    }
}
