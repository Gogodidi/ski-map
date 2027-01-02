package app.skiresort3d.ui.records

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.tracking.RunTurns
import app.skiresort3d.data.tracking.SkiTurn
import app.skiresort3d.ui.i18n.RideStrings
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import java.util.Locale
import kotlin.math.roundToInt

/** Fewer turns than this say nothing about rhythm or balance. */
internal const val MIN_TURNS_SHOWN = 4

/** Left and right turns of a run. The bar shows how the turning time was shared between the sides. */
@Composable
internal fun TurnCard(turns: RunTurns, rides: RideStrings) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(rides.turnsTitle, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
        Text(rides.turnRhythm(seconds(turns.averageSec)), fontSize = 14.sp, color = AlpineInk)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            TurnSide(rides.leftTurns, turns.left, rides, Alignment.Start, Modifier.weight(1f))
            TurnSide(rides.rightTurns, turns.right, rides, Alignment.End, Modifier.weight(1f))
        }
        val left = turns.left.sumOf { it.seconds }.toFloat().coerceAtLeast(0.1f)
        val right = turns.right.sumOf { it.seconds }.toFloat().coerceAtLeast(0.1f)
        Row(
            Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(5.dp)),
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Box(Modifier.weight(left).height(10.dp).background(AlpineBlue))
            Box(Modifier.weight(right).height(10.dp).background(AlpineInk))
        }
        Text(rides.turnsNote, fontSize = 12.sp, color = AlpineMuted)
    }
}

@Composable
private fun TurnSide(label: String, turns: List<SkiTurn>, rides: RideStrings, align: Alignment.Horizontal, modifier: Modifier) {
    Column(modifier, horizontalAlignment = align) {
        Text(label, fontSize = 13.sp, color = AlpineMuted)
        Text(rides.turnCount(turns.size), fontSize = 20.sp, fontWeight = FontWeight.ExtraBold, color = AlpineInk)
        if (turns.isNotEmpty()) {
            val average = rides.turnAverage(
                seconds(turns.sumOf { it.seconds } / turns.size),
                (turns.sumOf { it.angleDeg } / turns.size).roundToInt(),
            )
            Text(average, fontSize = 13.sp, color = AlpineMuted)
        }
    }
}

private fun seconds(value: Double): String = String.format(Locale.US, "%.1f", value)
