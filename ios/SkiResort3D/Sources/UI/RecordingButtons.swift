import SwiftUI

/// Pause and stop of a running recording. Side by side while both names keep one line, otherwise stacked.
struct RecordingButtons: View {
    let isRecording: Bool
    let strings: AppStrings
    let onPauseOrResume: () -> Void
    /// Runs after the question whether to stop was answered with yes.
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
                StopButton(strings: strings, wraps: true, onStop: onStop)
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
        StopButton(strings: strings, wraps: false, onStop: onStop)
    }
}

/// The question belongs to the button itself: iOS points its bubble at the view that asks.
private struct StopButton: View {
    let strings: AppStrings
    let wraps: Bool
    let onStop: () -> Void

    @State private var asking = false

    var body: some View {
        Button { asking = true } label: {
            label(strings.stopRecording, icon: "stop.fill", wraps: wraps).foregroundColor(GS.Color.danger)
        }
        .buttonStyle(.gsSecondary)
        .confirmationDialog(strings.recordsStopConfirm, isPresented: $asking, titleVisibility: .visible) {
            Button(strings.stopRecording, role: .destructive, action: onStop)
            Button(strings.recordsKeepRecording, role: .cancel) {}
        }
    }
}

/// Not a `Label`: inside `fixedSize` it gave its title no width, so only the icon showed.
private func label(_ title: String, icon: String, wraps: Bool = false) -> some View {
    HStack(spacing: GS.Space.s8) {
        Image(systemName: icon).accessibilityHidden(true)
        if wraps { Text(title) } else { Text(title).lineLimit(1).fixedSize() }
    }
}
