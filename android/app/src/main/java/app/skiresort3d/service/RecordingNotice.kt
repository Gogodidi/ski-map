package app.skiresort3d.service

import app.skiresort3d.data.model.AppSettings
import app.skiresort3d.ui.i18n.appStringsFor
import app.skiresort3d.ui.i18n.rideStringsFor
import app.skiresort3d.ui.records.formatDist
import app.skiresort3d.ui.records.formatDuration
import app.skiresort3d.ui.records.formatEle

/** What the notification of a running recording says, also on the lock screen. */
data class RecordingNotice(val title: String, val text: String, val toggle: String, val stop: String) {
    companion object {
        fun of(state: ActiveRecordingState, paused: Boolean, settings: AppSettings): RecordingNotice {
            val s = appStringsFor(settings.resolvedLocaleCode())
            val rides = rideStringsFor(settings.resolvedLocaleCode())
            val units = settings.unitSystem
            val isSki = state.activityType == "ski"
            return RecordingNotice(
                title = (if (isSki) s.modeSki else s.modeHike) + " · " + if (paused) s.recordingPaused else s.recordingActive,
                text = listOfNotNull(
                    // While recording, the notification has a running clock of its own.
                    formatDuration(state.elapsedSec).takeIf { paused },
                    rides.runsCount(state.runCount).takeIf { isSki },
                    rides.dayDrop(formatEle(state.dropM, units)).takeIf { isSki },
                    formatDist(state.distanceM, units),
                ).joinToString(" · "),
                toggle = if (paused) s.resumeBtn else s.pauseBtn,
                stop = s.stopSaveBtn,
            )
        }
    }
}
