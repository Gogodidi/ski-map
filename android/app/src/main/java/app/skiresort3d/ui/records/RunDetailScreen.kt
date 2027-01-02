package app.skiresort3d.ui.records

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.data.tracking.RideAnalysis
import app.skiresort3d.data.tracking.RideLeg
import app.skiresort3d.data.tracking.RunTurns
import app.skiresort3d.ui.help.HelpButton
import app.skiresort3d.ui.i18n.AppStrings
import app.skiresort3d.ui.i18n.RideStrings
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineBorder
import app.skiresort3d.ui.theme.AlpineIce
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import kotlin.math.roundToInt

/** Everything about one run, with its own 3D replay. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RunDetailScreen(
    run: RideLeg,
    analysis: RideAnalysis,
    points: List<TrackPointEntity>,
    unitSystem: UnitSystem,
    strings: AppStrings,
    rides: RideStrings,
    onBack: () -> Unit,
    onOpenRun: (Int) -> Unit,
    onReplay: () -> Unit,
    modifier: Modifier = Modifier,
    turns: RunTurns? = null,
) {
    BackHandler(onBack = onBack)
    Column(modifier = modifier.fillMaxSize().background(AlpineIce).statusBarsPadding()) {
        TopAppBar(
            windowInsets = WindowInsets(0),
            colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.White, titleContentColor = AlpineInk),
            navigationIcon = {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = strings.backToList)
                }
            },
            title = { Text(rides.runName(run.runNumber), fontSize = 17.sp, fontWeight = FontWeight.Bold) },
            actions = {
                IconButton(onClick = { onOpenRun(run.runNumber - 1) }, enabled = run.runNumber > 1) {
                    Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, contentDescription = rides.previousRun)
                }
                IconButton(onClick = { onOpenRun(run.runNumber + 1) }, enabled = run.runNumber < analysis.runs.size) {
                    Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = rides.nextRun)
                }
            },
        )
        // A new run starts at the top of the page again.
        key(run.runNumber) {
            Column(
                modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    RunBadge(run, size = 40)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(runPlace(run, rides), fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, color = AlpineInk)
                        Text("${clockTime(run.startTimeMs)}–${clockTime(run.endTimeMs)}", fontSize = 13.sp, color = AlpineMuted)
                        val marks = runMarks(run, analysis, rides)
                        if (marks.isNotEmpty()) MarkRow(marks)
                    }
                    HelpButton("run", strings.localeCode)
                }
                Button(
                    onClick = onReplay,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
                ) {
                    Icon(Icons.Rounded.PlayArrow, null, Modifier.size(20.dp))
                    Spacer(Modifier.size(6.dp))
                    Text(rides.replayRun, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                }
                RideCard { RunRoute(points, run, unitSystem, rides, path = turns?.path) }
                if (turns != null && turns.turns.size >= MIN_TURNS_SHOWN) RideCard { TurnCard(turns, rides) }
                RideCard { RunStats(run, unitSystem, rides) }
                if (run.pistes.isNotEmpty()) RideCard { PisteList(run, unitSystem, rides) }
                RideCard { RunChart(points, run, RunMetric.ELEVATION, unitSystem, rides) }
                RideCard { RunChart(points, run, RunMetric.SPEED, unitSystem, rides) }
            }
        }
    }
}

@Composable
internal fun RideCard(content: @Composable () -> Unit) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(1.dp, AlpineBorder),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Box(Modifier.padding(14.dp)) { content() }
    }
}

@Composable
private fun RunStats(run: RideLeg, unitSystem: UnitSystem, rides: RideStrings) {
    val cells = buildList {
        add(rides.drop to formatEle(run.dropM, unitSystem))
        add(rides.distance to formatDist(run.distanceM, unitSystem))
        add(rides.topSpeed to formatSpeed(run.maxSpeedKmh, unitSystem))
        add(rides.avgSpeed to formatSpeed(run.avgSpeedKmh, unitSystem))
        add(rides.moving to formatDuration(run.movingSec))
        add(rides.stopped to formatDuration((run.durationSec - run.movingSec).coerceAtLeast(0)))
        run.avgSlopeDeg?.let { add(rides.avgSlope to "${it.roundToInt()}°") }
        run.maxSlopeDeg?.let { add(rides.maxSlope to "${it.roundToInt()}°") }
        run.startEleM?.let { add(rides.startElevation to formatEle(it, unitSystem)) }
        run.endEleM?.let { add(rides.endElevation to formatEle(it, unitSystem)) }
    }
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        for (row in cells.chunked(2)) {
            Row(Modifier.fillMaxWidth()) {
                for ((label, value) in row) {
                    Column(Modifier.weight(1f)) {
                        Text(label, fontSize = 13.sp, color = AlpineMuted)
                        Text(value, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = AlpineInk)
                    }
                }
                if (row.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun PisteList(run: RideLeg, unitSystem: UnitSystem, rides: RideStrings) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(rides.pistesTitle, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
        for (piste in run.pistes) {
            val color = trailColorName(piste.difficulty, rides)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.size(12.dp).background(trailColor(piste.difficulty), CircleShape))
                Text(piste.name ?: rides.unnamed(color), fontSize = 14.sp, color = AlpineInk, modifier = Modifier.weight(1f))
                if (piste.name != null) Text(color, fontSize = 13.sp, color = AlpineMuted)
                Text(formatDist(piste.distanceM, unitSystem), fontSize = 13.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
            }
        }
        if (run.otherDistanceM >= MIN_LISTED_M) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.size(12.dp).border(1.5.dp, AlpineMuted, CircleShape))
                Text(rides.otherGround, fontSize = 14.sp, color = AlpineInk, modifier = Modifier.weight(1f))
                Text(formatDist(run.otherDistanceM, unitSystem), fontSize = 13.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
            }
        }
    }
}

private const val MIN_LISTED_M = 50.0
