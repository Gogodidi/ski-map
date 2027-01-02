package app.skiresort3d.ui.records

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.db.TrackPointEntity
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.data.tracking.RideAnalysis
import app.skiresort3d.data.tracking.RideLeg
import app.skiresort3d.ui.i18n.RideStrings
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot

private val GridLine = Color(0xFFE4E8EE)
private val LiftLine = Color(0xFF98A4B3)
private const val MAX_SAMPLES = 500

/** Same colors as the pistes on the map (iOS: GS.Color.Trail). */
internal fun trailColor(difficulty: String?): Color = when (difficulty) {
    "novice", "green", "easy" -> Color(0xFF178A4C)
    "blue" -> Color(0xFF1A66D9)
    "intermediate", "red" -> Color(0xFFD93A22)
    "advanced", "expert", "extreme", "black" -> Color(0xFF0F1720)
    else -> Color(0xFF526B80)
}

internal fun trailColorName(difficulty: String?, rides: RideStrings): String = when (difficulty) {
    "novice", "green", "easy" -> rides.green
    "blue" -> rides.blue
    "intermediate", "red" -> rides.red
    "advanced", "expert", "extreme", "black" -> rides.black
    else -> rides.otherPiste
}

/** Slow to fast (iOS: GS.Color.Data.speed). */
internal val SpeedRamp = listOf(
    Color(0xFF7FA8EE), Color(0xFF3F6FD8), Color(0xFF5B3FB8), Color(0xFF8E2C8A),
)

internal fun clockTime(ms: Long): String = SimpleDateFormat("HH:mm", Locale.US).format(Date(ms))

private fun eleOf(p: TrackPointEntity): Double? = (p.filteredEleM ?: p.rawEleM)?.takeIf { it.isFinite() }

private fun sampleIndices(from: Int, to: Int, max: Int = MAX_SAMPLES): IntArray {
    val count = to - from + 1
    if (count <= max) return IntArray(count) { from + it }
    return IntArray(max) { from + (it.toLong() * (count - 1) / (max - 1)).toInt() }
}

/** The whole day as one elevation line: runs in their piste color with their number, lifts in gray. */
@Composable
internal fun DayTimeline(
    points: List<TrackPointEntity>,
    analysis: RideAnalysis,
    unitSystem: UnitSystem,
    rides: RideStrings,
    onOpenRun: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    // Every leg keeps its own end points, so short runs do not vanish on a long day.
    val samples = remember(points, analysis) {
        (sampleIndices(0, points.size - 1).toList() + analysis.legs.flatMap { listOf(it.startIndex, it.endIndex) })
            .distinct().sorted().filter { eleOf(points[it]) != null }
    }
    if (samples.size < 2) return
    val eles = remember(samples) {
        val lifts = analysis.lifts
        samples.map { i ->
            // The ground drops away under a cable car, so a lift is drawn straight from station to station.
            val lift = lifts.firstOrNull { i in it.startIndex..it.endIndex }
            val e0 = lift?.startEleM
            val e1 = lift?.endEleM
            if (lift != null && e0 != null && e1 != null && lift.endTimeMs > lift.startTimeMs) {
                e0 + (e1 - e0) * (points[i].timestampMs - lift.startTimeMs) / (lift.endTimeMs - lift.startTimeMs)
            } else {
                eleOf(points[i])!!
            }
        }
    }
    val minE = eles.min()
    val maxE = eles.max()
    val t0 = points[samples.first()].timestampMs
    val span = (points[samples.last()].timestampMs - t0).coerceAtLeast(1L)
    val measurer = rememberTextMeasurer()
    val openRun by rememberUpdatedState(onOpenRun)

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        ChartTitle(rides.timelineTitle, "${formatEle(minE, unitSystem)} – ${formatEle(maxE, unitSystem)}")
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(168.dp)
                .semantics { contentDescription = rides.timelineTitle }
                .pointerInput(analysis) {
                    detectTapGestures { tap ->
                        val t = t0 + (tap.x / size.width * span).toLong()
                        val slack = span / 30
                        analysis.runs
                            .map { it to if (t in it.startTimeMs..it.endTimeMs) 0L else minOf(abs(t - it.startTimeMs), abs(t - it.endTimeMs)) }
                            .minByOrNull { it.second }
                            ?.takeIf { it.second <= slack }
                            ?.let { openRun(it.first.runNumber) }
                    }
                },
        ) {
            val top = 26.dp.toPx()
            val bottom = size.height - 2.dp.toPx()
            val range = (maxE - minE).coerceAtLeast(1.0)
            fun x(i: Int) = ((points[i].timestampMs - t0).toDouble() / span * size.width).toFloat()
            fun y(e: Double) = (bottom - (e - minE) / range * (bottom - top)).toFloat()
            for (g in 0..2) {
                val gy = top + (bottom - top) * g / 2f
                drawLine(GridLine, Offset(0f, gy), Offset(size.width, gy), 1.dp.toPx())
            }
            val whole = Path()
            samples.forEachIndexed { k, i -> if (k == 0) whole.moveTo(x(i), y(eles[k])) else whole.lineTo(x(i), y(eles[k])) }
            drawPath(whole, LiftLine.copy(alpha = 0.45f), style = Stroke(1.5.dp.toPx(), join = StrokeJoin.Round))
            for (leg in analysis.legs) {
                val color = if (leg.kind == RideLeg.Kind.RUN) trailColor(leg.mainDifficulty) else LiftLine
                val line = Path()
                var first = Float.NaN
                var last = 0f
                samples.forEachIndexed { k, i ->
                    if (i in leg.startIndex..leg.endIndex) {
                        last = x(i)
                        if (first.isNaN()) {
                            first = last
                            line.moveTo(last, y(eles[k]))
                        } else {
                            line.lineTo(last, y(eles[k]))
                        }
                    }
                }
                if (first.isNaN()) continue
                if (leg.kind == RideLeg.Kind.RUN) {
                    val fill = Path().apply {
                        addPath(line)
                        lineTo(last, bottom)
                        lineTo(first, bottom)
                        close()
                    }
                    drawPath(fill, color.copy(alpha = 0.14f))
                }
                drawPath(line, color, style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
            var nextFree = 0f
            val labelStyle = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
            for (run in analysis.runs) {
                val label = measurer.measure("${run.runNumber}", labelStyle)
                val lx = ((x(run.startIndex) + x(run.endIndex)) / 2f - label.size.width / 2f)
                    .coerceIn(0f, size.width - label.size.width)
                if (lx < nextFree) continue
                val topOfRun = run.startEleM?.let { y(it) } ?: top
                drawText(label, topLeft = Offset(lx, (topOfRun - label.size.height - 3.dp.toPx()).coerceAtLeast(0f)))
                nextFree = lx + label.size.width + 3.dp.toPx()
            }
        }
        AxisRow(clockTime(t0), clockTime(t0 + span / 2), clockTime(t0 + span))
        Text(rides.timelineHint, fontSize = 12.sp, color = AlpineMuted)
    }
}

/** The run seen from above, colored by speed. */
@Composable
internal fun RunRoute(
    points: List<TrackPointEntity>,
    run: RideLeg,
    unitSystem: UnitSystem,
    rides: RideStrings,
    modifier: Modifier = Modifier,
) {
    val idx = remember(points, run) { sampleIndices(run.startIndex, run.endIndex) }
    val speeds = remember(points, run) { smoothedSpeeds(points, idx) }
    val top = run.maxSpeedKmh.coerceAtLeast(1.0)
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        ChartTitle(rides.routeTitle, null)
        Canvas(
            modifier = Modifier.fillMaxWidth().height(220.dp).semantics { contentDescription = rides.routeTitle },
        ) {
            val k = cos(Math.toRadians(points[idx[0]].lat))
            val xs = idx.map { points[it].lon * k }
            val ys = idx.map { -points[it].lat }
            val pad = 14.dp.toPx()
            val w = (xs.max() - xs.min()).coerceAtLeast(1e-7)
            val h = (ys.max() - ys.min()).coerceAtLeast(1e-7)
            val scale = minOf((size.width - 2 * pad) / w, (size.height - 2 * pad) / h)
            val ox = (size.width - w * scale) / 2
            val oy = (size.height - h * scale) / 2
            fun at(i: Int) = Offset((ox + (xs[i] - xs.min()) * scale).toFloat(), (oy + (ys[i] - ys.min()) * scale).toFloat())
            val pts = idx.indices.map { at(it) }
            for (i in 1 until pts.size) {
                drawLine(speedColor(speeds[i] / top), pts[i - 1], pts[i], 5.dp.toPx(), StrokeCap.Round)
            }
            marker(pts.first(), filled = false)
            marker(pts.last(), filled = true)
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(rides.slow, fontSize = 12.sp, color = AlpineMuted)
            Canvas(Modifier.width(110.dp).height(6.dp)) {
                drawRoundRect(Brush.horizontalGradient(SpeedRamp), size = Size(size.width, size.height), cornerRadius = CornerRadius(size.height / 2))
            }
            Text(formatSpeed(run.maxSpeedKmh, unitSystem), fontSize = 12.sp, color = AlpineMuted)
        }
    }
}

private fun DrawScope.marker(at: Offset, filled: Boolean) {
    drawCircle(Color.White, 8.dp.toPx(), at)
    if (filled) drawCircle(AlpineInk, 6.dp.toPx(), at) else drawCircle(AlpineInk, 5.dp.toPx(), at, style = Stroke(2.5.dp.toPx()))
}

private fun speedColor(share: Double): Color {
    val pos = share.coerceIn(0.0, 1.0) * (SpeedRamp.size - 1)
    val i = pos.toInt().coerceAtMost(SpeedRamp.size - 2)
    return androidx.compose.ui.graphics.lerp(SpeedRamp[i], SpeedRamp[i + 1], (pos - i).toFloat())
}

/** Reported speed, or distance over time where the phone gave none; median of three against spikes. */
private fun smoothedSpeeds(points: List<TrackPointEntity>, idx: IntArray): List<Double> {
    val raw = idx.indices.map { k ->
        val p = points[idx[k]]
        p.speedMps?.takeIf { it.isFinite() }?.times(3.6) ?: run {
            val q = points[idx[(k - 1).coerceAtLeast(0)]]
            val sec = (p.timestampMs - q.timestampMs) / 1000.0
            val m = hypot((p.lat - q.lat) * 111_195.0, (p.lon - q.lon) * 111_195.0 * cos(Math.toRadians(p.lat)))
            if (sec > 0) m / sec * 3.6 else 0.0
        }
    }
    return raw.indices.map { i ->
        if (i == 0 || i == raw.size - 1) raw[i] else listOf(raw[i - 1], raw[i], raw[i + 1]).sorted()[1]
    }
}

internal enum class RunMetric { ELEVATION, SPEED }

/** Elevation or speed over the run. Drag sideways or tap to read a value. */
@Composable
internal fun RunChart(
    points: List<TrackPointEntity>,
    run: RideLeg,
    metric: RunMetric,
    unitSystem: UnitSystem,
    rides: RideStrings,
    modifier: Modifier = Modifier,
) {
    val isSpeed = metric == RunMetric.SPEED
    val idx = remember(points, run, metric) {
        sampleIndices(run.startIndex, run.endIndex).filter { isSpeed || eleOf(points[it]) != null }.toIntArray()
    }
    if (idx.size < 2) return
    val values = remember(points, run, metric) {
        if (isSpeed) smoothedSpeeds(points, idx) else idx.map { eleOf(points[it])!! }
    }
    var picked by remember(run, metric) { mutableStateOf<Int?>(null) }
    val color = if (isSpeed) SpeedRamp.last() else trailColor(run.mainDifficulty)
    val lo = if (isSpeed) 0.0 else values.min()
    val hi = values.max().coerceAtLeast(lo + 1.0)
    fun show(v: Double) = if (isSpeed) formatSpeed(v, unitSystem) else formatEle(v, unitSystem)
    val t0 = run.startTimeMs
    val span = (run.endTimeMs - t0).coerceAtLeast(1L)
    val note = picked?.let { "${formatDuration((points[idx[it]].timestampMs - t0) / 1000)} · ${show(values[it])}" }
        ?: if (isSpeed) "${rides.avgSpeed} ${show(run.avgSpeedKmh)}" else "${show(values.min())} – ${show(values.max())}"

    fun nearest(px: Float, width: Int): Int {
        val t = t0 + (px / width * span).toLong()
        return idx.indices.minByOrNull { abs(points[idx[it]].timestampMs - t) } ?: 0
    }

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        ChartTitle(if (isSpeed) rides.speed else rides.elevation, note)
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(120.dp)
                .semantics { contentDescription = "${if (isSpeed) rides.speed else rides.elevation} $note" }
                .pointerInput(run, metric) { detectTapGestures { picked = nearest(it.x, size.width) } }
                .pointerInput(run, metric) {
                    detectHorizontalDragGestures(onDragEnd = { picked = null }, onDragCancel = { picked = null }) { change, _ ->
                        change.consume()
                        picked = nearest(change.position.x, size.width)
                    }
                },
        ) {
            val top = 6.dp.toPx()
            val bottom = size.height - 2.dp.toPx()
            fun at(k: Int) = Offset(
                ((points[idx[k]].timestampMs - t0).toDouble() / span * size.width).toFloat(),
                (bottom - (values[k] - lo) / (hi - lo) * (bottom - top)).toFloat(),
            )
            for (g in 0..2) {
                val gy = top + (bottom - top) * g / 2f
                drawLine(GridLine, Offset(0f, gy), Offset(size.width, gy), 1.dp.toPx())
            }
            val line = Path()
            idx.indices.forEach { k -> at(k).let { if (k == 0) line.moveTo(it.x, it.y) else line.lineTo(it.x, it.y) } }
            if (!isSpeed) {
                val fill = Path().apply {
                    addPath(line)
                    lineTo(at(idx.size - 1).x, bottom)
                    lineTo(at(0).x, bottom)
                    close()
                }
                drawPath(fill, color.copy(alpha = 0.14f))
            }
            drawPath(line, color, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            picked?.let {
                val p = at(it)
                drawLine(AlpineMuted, Offset(p.x, top), Offset(p.x, bottom), 1.dp.toPx())
                drawCircle(Color.White, 6.dp.toPx(), p)
                drawCircle(color, 4.dp.toPx(), p)
            }
        }
        AxisRow("00:00", formatDuration(span / 2000), formatDuration(span / 1000))
    }
}

@Composable
private fun ChartTitle(title: String, note: String?) {
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(title, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
        Spacer(Modifier.weight(1f))
        if (note != null) Text(note, fontSize = 13.sp, color = AlpineMuted)
    }
}

@Composable
private fun AxisRow(start: String, middle: String, end: String) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        for (label in listOf(start, middle, end)) Text(label, fontSize = 12.sp, color = AlpineMuted)
    }
}
