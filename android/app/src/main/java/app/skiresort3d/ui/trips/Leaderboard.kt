package app.skiresort3d.ui.trips

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.data.trips.AddedDay
import app.skiresort3d.data.trips.AddedDays
import app.skiresort3d.data.trips.DayScore
import app.skiresort3d.data.trips.SavedTrip
import app.skiresort3d.data.trips.TripSnapshot
import app.skiresort3d.ui.help.HelpButton
import app.skiresort3d.ui.records.formatEle
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import java.time.LocalDate
import kotlin.math.roundToInt

/** Never the speed: nobody should go faster for a place in a list. */
internal enum class RankBy { DROP, RUNS }

internal data class Standing(
    val member: TripSnapshot.Member,
    /** null for someone without a result yet. The same result gets the same place. */
    val place: Int?,
    val total: DayScore,
)

/** What this phone tells the others about the days of a trip. Days without anything are left out. */
internal fun scoresOf(trip: SavedTrip, tracks: List<TrackEntity>, added: Map<String, AddedDay>): Map<String, DayScore> {
    val records = recordsByDay(tracks, trip)
    return trip.dates.mapNotNull { date ->
        val record = records[date]
        val filled = added[AddedDays.key(trip.resortId, date.toString())]
        val score = DayScore(
            runs = (record?.runs ?: 0).coerceIn(0, DayScore.MAX_RUNS),
            drop = metres(record?.dropM),
            addedRuns = (filled?.runs ?: 0).coerceIn(0, DayScore.MAX_RUNS),
            addedDrop = metres(filled?.dropM),
        )
        if (score == DayScore()) null else date.toString() to score
    }.toMap()
}

private fun metres(value: Double?): Int = (value?.takeIf { it.isFinite() } ?: 0.0).coerceIn(0.0, DayScore.MAX_DROP_M.toDouble()).roundToInt()

/**
 * Those who take part, the best first. Only what the phones recorded counts for the place.
 * @param date null for the whole trip
 */
internal fun standings(trip: SavedTrip, date: LocalDate?, by: RankBy): List<Standing> {
    fun DayScore.value() = if (by == RankBy.DROP) drop else runs
    val totals = trip.members.mapNotNull { member ->
        val scores = member.scores ?: return@mapNotNull null
        val days = if (date != null) listOfNotNull(scores[date.toString()]) else scores.values
        member to days.fold(DayScore(), DayScore::plus)
    }.sortedByDescending { it.second.value() }
    return totals.map { (member, total) ->
        Standing(member, if (total.value() > 0) totals.count { it.second.value() > total.value() } + 1 else null, total)
    }
}

/** The day to open with: today during the trip, otherwise the last one with a result. */
internal fun firstRankedDay(trip: SavedTrip, today: LocalDate): LocalDate =
    if (today in trip.start..trip.end) today
    else trip.dates.lastOrNull { date -> trip.members.any { it.scores?.containsKey(date.toString()) == true } } ?: trip.start

/** Alone there is nobody to compare with, but whoever takes part must be able to stop. */
internal val SavedTrip.hasLeaderboard: Boolean get() = members.size > 1 || me?.scores != null

@Composable
internal fun LeaderboardPanel(
    trip: SavedTrip,
    photos: Map<String, ByteArray>,
    today: LocalDate,
    busy: Boolean,
    unitSystem: UnitSystem,
    localeCode: String,
    t: TripStrings,
    onJoin: () -> Unit,
    onLeave: () -> Unit,
) {
    val started = today >= trip.start
    var oneDay by rememberSaveable(trip.id) { mutableStateOf(started && !trip.isOver(today)) }
    var dayText by rememberSaveable(trip.id) { mutableStateOf(firstRankedDay(trip, today).toString()) }
    var by by rememberSaveable(trip.id) { mutableStateOf(RankBy.DROP) }
    var leaving by rememberSaveable { mutableStateOf(false) }
    // The dates of the trip can change while this is open.
    val day = LocalDate.parse(dayText).coerceIn(trip.start, trip.end)
    val takesPart = trip.me?.scores != null
    val list = standings(trip, day.takeIf { started && oneDay }, by)

    TripPanel {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(t.rankTitle, fontSize = 17.sp, fontWeight = FontWeight.Bold, color = AlpineInk, modifier = Modifier.weight(1f))
            HelpButton("leaderboard", localeCode)
        }
        if (started && list.isNotEmpty()) {
            Choice(listOf(false to t.rankTrip, true to t.rankDay), oneDay) { oneDay = it }
            if (oneDay) DayStepper(trip, day, today, localeCode, t) { dayText = it.toString() }
            Choice(listOf(RankBy.DROP to t.rankDrop, RankBy.RUNS to t.runs), by) { by = it }
        }
        list.forEach { Place(it, mine = it.member.id == trip.memberId, by, photos, unitSystem, t) }
        val others = trip.members.size - list.size
        if (list.isEmpty()) Text(t.rankNobody, fontSize = 15.sp, color = AlpineMuted)
        else if (others > 0) Text(t.rankNotIn(others), fontSize = 13.sp, color = AlpineMuted)

        if (takesPart) {
            Text(t.rankSharing, fontSize = 13.sp, lineHeight = 19.sp, color = AlpineMuted)
            TextButton(onClick = { leaving = true }, enabled = !busy, contentPadding = PaddingValues(0.dp)) {
                Text(t.rankLeave, color = AlpineMuted, fontWeight = FontWeight.Bold)
            }
        } else {
            Text(t.rankIntro, fontSize = 13.sp, lineHeight = 19.sp, color = AlpineMuted)
            Button(
                onClick = onJoin,
                enabled = !busy,
                colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) { Text(t.rankJoin, fontWeight = FontWeight.Bold, fontSize = 15.sp) }
        }
    }
    if (leaving) TripConfirm(t.rankLeaveConfirm, t.rankLeave, t, { leaving = false }, onLeave)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun <T> Choice(options: List<Pair<T, String>>, chosen: T, onChoose: (T) -> Unit) {
    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
        options.forEachIndexed { index, (value, label) ->
            SegmentedButton(
                selected = value == chosen,
                onClick = { onChoose(value) },
                shape = SegmentedButtonDefaults.itemShape(index, options.size),
                icon = {},
                colors = SegmentedButtonDefaults.colors(
                    activeContainerColor = Color(0xFFE3EEFB),
                    activeContentColor = AlpineBlue,
                    inactiveContentColor = AlpineInk,
                ),
                modifier = Modifier.heightIn(min = 48.dp),
            ) { Text(label, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1) }
        }
    }
}

@Composable
private fun DayStepper(trip: SavedTrip, day: LocalDate, today: LocalDate, localeCode: String, t: TripStrings, onDay: (LocalDate) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = { onDay(day.minusDays(1)) }, enabled = day > trip.start) {
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, contentDescription = t.rankDayBefore)
        }
        Text(
            listOf(dayLabel(day, localeCode), if (day == today) t.today else t.day(trip.dates.indexOf(day) + 1)).joinToString(" · "),
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            color = AlpineInk,
            textAlign = TextAlign.Center,
            modifier = Modifier.weight(1f),
        )
        IconButton(onClick = { onDay(day.plusDays(1)) }, enabled = day < minOf(today, trip.end)) {
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = t.rankDayAfter)
        }
    }
}

@Composable
private fun Place(standing: Standing, mine: Boolean, by: RankBy, photos: Map<String, ByteArray>, unitSystem: UnitSystem, t: TripStrings) {
    val (member, place, total) = standing
    val drop = formatEle(total.drop.toDouble(), unitSystem)
    val runs = t.rankRuns(total.runs)
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(if (mine) Color(0xFFF0F6FD) else Color.Transparent)
            .padding(horizontal = 8.dp, vertical = 6.dp)
            .heightIn(min = 40.dp)
            .semantics(mergeDescendants = true) {},
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        val first = place == 1
        Box(
            Modifier.size(26.dp).clip(CircleShape).background(if (first) AlpineBlue else Color.Transparent)
                .clearAndSetSemantics { place?.let { contentDescription = t.rankPlace(it) } },
            contentAlignment = Alignment.Center,
        ) { Text(place?.toString() ?: "–", fontSize = 15.sp, fontWeight = FontWeight.Bold, color = if (first) Color.White else AlpineMuted) }
        MemberAvatar(member, photos, 36.dp)
        Column(Modifier.weight(1f)) {
            Text(
                if (mine) t.you(member.name) else member.name,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                color = AlpineInk,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (total.addedRuns > 0) {
                Text(t.rankAdded(total.addedRuns, formatEle(total.addedDrop.toDouble(), unitSystem)), fontSize = 13.sp, lineHeight = 18.sp, color = AlpineMuted)
            }
        }
        if (place == null) {
            Text(t.rankNone, fontSize = 13.sp, color = AlpineMuted)
        } else {
            Column(horizontalAlignment = Alignment.End) {
                Text(if (by == RankBy.DROP) drop else runs, fontSize = 17.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
                Text(if (by == RankBy.DROP) runs else drop, fontSize = 13.sp, color = AlpineMuted)
            }
        }
    }
}
