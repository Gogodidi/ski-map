import Foundation

// The running recording on the lock screen.
extension AppStrings {
    var liveRuns: String { t("趟數", "本数", "Runs", "Descentes") }

    @available(iOS 16.2, *)
    var liveRecordingLabels: LiveRecordingAttributes.Labels {
        LiveRecordingAttributes.Labels(
            recording: recordingActive,
            paused: recordingPaused,
            interrupted: t("紀錄可能中斷了，請打開 App", "記録が止まった可能性があります。アプリを開いてください", "Recording may have stopped. Open the app", "L’enregistrement s’est peut-être arrêté. Ouvrez l’app"),
            runs: liveRuns,
            drop: rideDrop,
            distance: distance,
            pause: pauseRecording,
            resume: resumeRecording
        )
    }
}
