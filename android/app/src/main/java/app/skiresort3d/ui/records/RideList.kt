package app.skiresort3d.ui.records

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Coffee
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.material.icons.rounded.AirlineSeatReclineNormal
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.data.tracking.RideAnalysis
import app.skiresort3d.data.tracking.RideLeg
import app.skiresort3d.ui.i18n.RideStrings
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineBorder
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import app.skiresort3d.ui.theme.OnlineBlueBg

private const val MIN_REST_MS = 10 * 60_000L

/** One line in the list of the day. */
internal sealed interface RideRow {
    data class Leg(val leg: RideLeg) : RideRow
    data class Rest(val startMs: Long, val minutes: Long) : RideRow
}

/** Runs and lifts in order, with the breaks of 10 minutes or more between them. */
internal fun rideRows(analysis: RideAnalysis): List<RideRow> = buildList {
    analysis.legs.forEachIndexed { i, leg ->
        val previous = analysis.legs.getOrNull(i - 1)
        if (previous != null && leg.startTimeMs - previous.endTimeMs >= MIN_REST_MS) {
            add(RideRow.Rest(previous.endTimeMs, (leg.startTimeMs - previous.endTimeMs) / 60_000L))
        }
        add(RideRow.Leg(leg))
    }
}

/** What stands out about this run on this day; nothing when there is only one. */
internal fun runMarks(run: RideLeg, analysis: RideAnalysis, rides: RideStrings): List<String> {
    if (analysis.runs.size < 2) return emptyList()
    return listOfNotNull(
        rides.fastest.takeIf { analysis.fastest == run },
        rides.biggestDrop.takeIf { analysis.biggestDrop == run },
        rides.longest.takeIf { analysis.longest == run },
    )
}

/** Piste names, or the piste color when the map has no name for it. */
internal fun runPlace(run: RideLeg, rides: RideStrings): String = when {
    run.pisteNames.isNotEmpty() -> run.pisteNames.joinToString(" · ")
    run.pistes.isNotEmpty() -> rides.unnamed(trailColorName(run.mainDifficulty, rides))
    else -> rides.offPiste
}

@Composable
internal fun RunBadge(run: RideLeg, size: Int = 34) {
    Box(
        modifier = Modifier.size(size.dp).clip(CircleShape).background(trailColor(run.mainDifficulty)),
        contentAlignment = Alignment.Center,
    ) {
        Text("${run.runNumber}", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.ExtraBold)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun MarkRow(marks: List<String>) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        for (mark in marks) {
            Surface(color = OnlineBlueBg, shape = RoundedCornerShape(6.dp)) {
                Text(mark, color = AlpineBlue, fontSize = 12.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp))
            }
        }
    }
}

@Composable
internal fun RunRow(run: RideLeg, analysis: RideAnalysis, unitSystem: UnitSystem, rides: RideStrings, onClick: () -> Unit) {
    Surface(
        color = Color.White,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, AlpineBorder),
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(start = 12.dp, top = 12.dp, bottom = 12.dp, end = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            RunBadge(run)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(runPlace(run, rides), fontSize = 15.sp, fontWeight = FontWeight.Bold, color = AlpineInk, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(
                    "${clockTime(run.startTimeMs)} · ${formatDuration(run.durationSec)} · ${formatDist(run.distanceM, unitSystem)}",
                    fontSize = 13.sp,
                    color = AlpineMuted,
                )
                val marks = runMarks(run, analysis, rides)
                if (marks.isNotEmpty()) MarkRow(marks)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text("−${formatEle(run.dropM, unitSystem)}", fontSize = 15.sp, fontWeight = FontWeight.ExtraBold, color = AlpineInk)
                Text(formatSpeed(run.maxSpeedKmh, unitSystem), fontSize = 13.sp, color = AlpineMuted)
            }
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, null, tint = AlpineMuted, modifier = Modifier.size(20.dp))
        }
    }
}

@Composable
internal fun LiftRow(lift: RideLeg, unitSystem: UnitSystem, rides: RideStrings) {
    SlimRow(
        icon = Icons.Rounded.AirlineSeatReclineNormal,
        text = lift.liftName ?: rides.lift,
        detail = formatDuration(lift.durationSec) + if (lift.climbM >= 1) " · +${formatEle(lift.climbM, unitSystem)}" else "",
    )
}

@Composable
internal fun RestRow(rest: RideRow.Rest, rides: RideStrings) {
    SlimRow(icon = Icons.Rounded.Coffee, text = rides.rest(rides.minutes(rest.minutes)), detail = clockTime(rest.startMs))
}

@Composable
private fun SlimRow(icon: ImageVector, text: String, detail: String) {
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = 32.dp).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(34.dp), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = AlpineMuted, modifier = Modifier.size(18.dp))
        }
        Text(text, fontSize = 13.sp, color = AlpineMuted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        Text(detail, fontSize = 13.sp, color = AlpineMuted)
    }
}
