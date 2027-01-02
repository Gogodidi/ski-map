package app.skiresort3d.ui.trips

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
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
import androidx.compose.ui.platform.LocalDensity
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
import app.skiresort3d.data.trips.ScoreSharing
import app.skiresort3d.data.trips.TripScores
import app.skiresort3d.data.trips.TripSnapshot
import app.skiresort3d.ui.help.HelpButton
import app.skiresort3d.ui.records.formatDist
import app.skiresort3d.ui.records.formatEle
import app.skiresort3d.ui.records.formatSpeed
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import java.time.LocalDate
import kotlin.math.roundToInt

/** The eight of the friends leaderboard in Slopes, in its order. */
internal enum class RankBy(val needsDays: Boolean = false) {
    /** With only one day, these say nothing new. */
    DAYS(needsDays = true),
    DROP,
    BEST_DROP(needsDays = true),
    RUNS,
    TIME,
    DISTANCE,
    BEST_DISTANCE(needsDays = true),
    SPEED;

    fun value(score: DayScore): Double = when (this) {
        DAYS -> score.days.toDouble()
        DROP -> score.drop.toDouble()
        BEST_DROP -> score.bestDrop.toDouble()
        RUNS -> score.runs.toDouble()
        TIME -> score.time.toDouble()
        DISTANCE -> score.distance.toDouble()
        BEST_DISTANCE -> score.bestDistance.toDouble()
        SPEED -> score.speed
    }

    fun label(oneDay: Boolean, t: TripStrings): String = when (this) {
        DAYS -> t.rankDays
        DROP -> if (oneDay) t.rankDayDrop else t.rankDrop
        BEST_DROP -> t.rankBestDrop
        RUNS -> t.runs
        TIME -> t.rankTime
        DISTANCE -> if (oneDay) t.rankDayDistance else t.rankDistance
        BEST_DISTANCE -> t.rankBestDistance
        SPEED -> t.rankSpeed
    }

    fun text(value: Double, unitSystem: UnitSystem, t: TripStrings): String = when (this) {
        DAYS -> t.rankDayCount(value.roundToInt())
        DROP, BEST_DROP -> formatEle(value, unitSystem)
        RUNS -> t.rankRuns(value.roundToInt())
        TIME -> (value / 60).roundToInt().let { t.rankDuration(it / 60, it % 60) }
        DISTANCE, BEST_DISTANCE -> formatDist(value, unitSystem)
        SPEED -> formatSpeed(value, unitSystem)
    }
}

internal sealed interface RankOver {
    data class Day(val date: LocalDate) : RankOver
    data object Trip : RankOver
    /** From July to June, by the year it starts in. */
    data class Season(val year: Int) : RankOver
}

internal data class Standing(
    val member: TripSnapshot.Member,
    /** null for someone without a result yet. The same result gets the same place. */
    val place: Int?,
    val total: DayScore,
    /** How much the latest day added, while it is recent. */
    val gain: Double = 0.0,
    /** The latest day brought a better place. */
    val isUp: Boolean = false,
)

internal fun seasonOf(date: LocalDate): Int = if (date.monthValue >= 7) date.year else date.year - 1

/** What this phone tells the others. Days without anything are left out. */
internal fun scoresOf(trip: SavedTrip, tracks: List<TrackEntity>, added: Map<String, AddedDay>, today: LocalDate): TripScores {
    val records = recordsByDay(tracks)
    val days = trip.dates.mapNotNull { date ->
        val filled = added[AddedDays.key(trip.resortId, date.toString())]
        val score = (records[date]?.let(::scoreOf) ?: DayScore()).copy(
            addedRuns = (filled?.runs ?: 0).coerceIn(0, DayScore.MAX_RUNS),
            addedDrop = whole(filled?.dropM, DayScore.MAX_DROP_M),
        )
        if (score == DayScore()) null else date.toString() to score
    }.toMap()
    val seasons = records
        // Those of a trip that is over have no business with what comes after it.
        .filterKeys { !trip.isOver(today) || it <= trip.end }
        .mapValues { scoreOf(it.value) }
        .filterValues { it.isRecorded }
        .entries.groupBy { seasonOf(it.key) }
        .entries.sortedByDescending { it.key }.take(MAX_SEASONS)
        .associate { (year, scores) -> year.toString() to scores.map { it.value.asDay() }.reduce(DayScore::plus) }
    return TripScores(days, seasons)
}

private const val MAX_SEASONS = 20
/** From here on a top speed is a GPS error: older recordings cut those off at 180 km/h. */
private const val GPS_ERROR_KMH = 179.0

private fun scoreOf(record: DayRecord) = DayScore(
    runs = record.runs.coerceIn(0, DayScore.MAX_RUNS),
    drop = whole(record.dropM, DayScore.MAX_DROP_M),
    distance = whole(record.distanceM, DayScore.MAX_DISTANCE_M),
    time = whole(record.tracks.sumOf(::skiingSec), DayScore.MAX_TIME_SEC),
    speed = record.skied.map { it.maxSpeedKmh }.filter { it.isFinite() && it > 0 && it < GPS_ERROR_KMH }.maxOrNull()
        ?.let { (it * 10).roundToInt() / 10.0 } ?: 0.0,
)

/** Skiing down, without lifts and stops. A recording keeps only the average speed that came from it. */
private fun skiingSec(track: TrackEntity): Double =
    if (track.skiRunCount > 0 && track.avgSpeedKmh > 0) track.skiDescentDistanceM * 3.6 / track.avgSpeedKmh else 0.0

private fun whole(value: Double?, max: Int): Int = (value?.takeIf { it.isFinite() } ?: 0.0).coerceIn(0.0, max.toDouble()).roundToInt()

private fun List<DayScore>.added(): DayScore = map { it.asDay() }.fold(DayScore(), DayScore::plus)

private fun ranked(totals: List<Pair<TripSnapshot.Member, DayScore>>, by: RankBy): List<Standing> =
    totals.sortedByDescending { by.value(it.second) }.map { (member, total) ->
        val value = by.value(total)
        Standing(member, if (value > 0) totals.count { by.value(it.second) > value } + 1 else null, total)
    }

/** Those who share, the best first. Only what the phones recorded counts for the place. */
internal fun standings(trip: SavedTrip, over: RankOver, by: RankBy, today: LocalDate): List<Standing> {
    val sharing = trip.members.mapNotNull { member -> member.scores?.let { member to it } }
    fun tripTotals(until: String? = null) = ranked(
        sharing.map { (member, scores) -> member to scores.filterKeys { until == null || it < until }.values.toList().added() }, by,
    )
    return when (over) {
        is RankOver.Day -> ranked(sharing.map { (member, scores) -> member to listOfNotNull(scores[over.date.toString()]).added() }, by)
        is RankOver.Season -> ranked(sharing.map { (member, _) -> member to (member.seasons[over.year.toString()] ?: DayScore()) }, by)
        RankOver.Trip -> {
            val latest = sharing.flatMap { it.second.entries }.filter { it.value.isRecorded }.maxOfOrNull { it.key }
            val now = tripTotals()
            if (latest == null || LocalDate.parse(latest) < today.minusDays(MOVES_SHOWN_DAYS)) return now
            val before = tripTotals(until = latest).associateBy { it.member.id }
            now.map { standing ->
                val old = before.getValue(standing.member.id)
                // The first day is not a gain on anything.
                if (old.place == null || standing.place == null) standing
                else standing.copy(gain = by.value(standing.total) - by.value(old.total), isUp = standing.place < old.place)
            }
        }
    }
}

/** Slopes shows what has moved for two weeks. */
private const val MOVES_SHOWN_DAYS = 14L

/** Seasons that anyone has something in, and this one. */
internal fun seasonsOf(trip: SavedTrip, today: LocalDate): List<Int> =
    (trip.members.flatMap { it.seasons.keys }.mapNotNull { it.toIntOrNull() } + seasonOf(today)).distinct().sorted()

/** The day to open with: today during the trip, otherwise the last one with a result. */
internal fun firstRankedDay(trip: SavedTrip, today: LocalDate): LocalDate =
    if (today in trip.start..trip.end) today
    else trip.dates.lastOrNull { date -> trip.members.any { it.scores?.containsKey(date.toString()) == true } } ?: trip.start

/** Alone there is nobody to compare with. */
internal val SavedTrip.hasLeaderboard: Boolean get() = members.size > 1

private enum class Range { DAY, TRIP, SEASON }

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun LeaderboardPanel(
    trip: SavedTrip,
    photos: Map<String, ByteArray>,
    sharing: ScoreSharing,
    today: LocalDate,
    unitSystem: UnitSystem,
    localeCode: String,
    t: TripStrings,
    onShare: (Boolean) -> Unit,
) {
    val started = today >= trip.start
    var chosenRange by rememberSaveable(trip.id) { mutableStateOf(if (trip.isOver(today)) Range.TRIP else Range.DAY) }
    var dayText by rememberSaveable(trip.id) { mutableStateOf(firstRankedDay(trip, today).toString()) }
    var season by rememberSaveable(trip.id) { mutableStateOf(seasonOf(today)) }
    var by by rememberSaveable(trip.id) { mutableStateOf(RankBy.DROP) }
    var comparing by rememberSaveable(trip.id) { mutableStateOf<String?>(null) }
    // Before the trip there is only the season to compare.
    val range = if (started) chosenRange else Range.SEASON
    // The dates of the trip can change while this is open.
    val day = LocalDate.parse(dayText).coerceIn(trip.start, trip.end)
    val over = when (range) {
        Range.DAY -> RankOver.Day(day)
        Range.TRIP -> RankOver.Trip
        Range.SEASON -> RankOver.Season(season)
    }
    val oneDay = range == Range.DAY
    val choices = RankBy.entries.filter { !oneDay || !it.needsDays }
    val rankedBy = by.takeIf { it in choices } ?: RankBy.DROP
    val list = standings(trip, over, rankedBy, today)

    TripPanel {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(t.rankTitle, fontSize = 17.sp, fontWeight = FontWeight.Bold, color = AlpineInk, modifier = Modifier.weight(1f))
            HelpButton("leaderboard", localeCode)
        }
        if (list.isNotEmpty()) {
            if (started) Choice(listOf(Range.DAY to t.rankDay, Range.TRIP to t.rankTrip, Range.SEASON to t.rankSeason), range) { chosenRange = it }
            if (range == Range.DAY) {
                val number = if (day == today) t.today else t.day(trip.dates.indexOf(day) + 1)
                Stepper(
                    "${dayLabel(day, localeCode)} · $number", t.rankDayBefore, t.rankDayAfter, day > trip.start, day < minOf(today, trip.end),
                ) { dayText = day.plusDays(it.toLong()).toString() }
            }
            if (range == Range.SEASON) {
                val seasons = seasonsOf(trip, today)
                val at = seasons.indexOf(season)
                Stepper(t.rankSeasonName(season), t.rankSeasonBefore, t.rankSeasonAfter, at > 0, at in 0 until seasons.lastIndex) { season = seasons[at + it] }
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                choices.forEach { choice ->
                    FilterChip(
                        selected = choice == rankedBy,
                        onClick = { by = choice },
                        label = { Text(choice.label(oneDay, t), fontSize = 14.sp, fontWeight = FontWeight.SemiBold) },
                        colors = FilterChipDefaults.filterChipColors(
                            labelColor = AlpineInk,
                            selectedContainerColor = Color(0xFFE3EEFB),
                            selectedLabelColor = AlpineBlue,
                        ),
                    )
                }
            }
        }
        list.forEach { Place(it, mine = it.member.id == trip.memberId, rankedBy, photos, unitSystem, t) { comparing = it.member.id } }
        val others = trip.members.size - list.size
        if (list.isEmpty()) Text(t.rankNobody, fontSize = 15.sp, color = AlpineMuted)
        else if (others > 0) Text(t.rankNotIn(others), fontSize = 13.sp, color = AlpineMuted)
        Sharing(sharing, t, onShare)
    }

    list.firstOrNull { it.member.id == comparing }?.let { chosen ->
        val title = when (over) {
            is RankOver.Day -> dayLabel(over.date, localeCode)
            RankOver.Trip -> t.rankTrip
            is RankOver.Season -> t.rankSeasonName(over.year)
        }
        val me = list.firstOrNull { it.member.id == trip.memberId }?.takeIf { it != chosen }
        Comparison(title, listOfNotNull(me, chosen), trip.memberId, choices, oneDay, photos, unitSystem, t) { comparing = null }
    }
}

/** What the others see of me. Nothing is sent before this phone has shown it once. */
@Composable
private fun Sharing(sharing: ScoreSharing, t: TripStrings, onShare: (Boolean) -> Unit) {
    val text = if (!sharing.on) t.rankOff else if (sharing.explained) t.rankSharing else t.rankWhat
    Text(text, fontSize = 13.sp, lineHeight = 19.sp, color = AlpineMuted)
    if (!sharing.on) {
        TextButton(onClick = { onShare(true) }, contentPadding = PaddingValues(0.dp)) { Text(t.rankTurnOn, fontWeight = FontWeight.Bold) }
    } else if (!sharing.explained) {
        Button(
            onClick = { onShare(true) },
            colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) { Text(t.rankUnderstood, fontWeight = FontWeight.Bold, fontSize = 15.sp) }
        TextButton(onClick = { onShare(false) }, modifier = Modifier.fillMaxWidth()) { Text(t.rankDontShare, color = AlpineMuted, fontWeight = FontWeight.Bold) }
    }
}

/** Me and one of the others, side by side, with the better one in blue. */
@Composable
private fun Comparison(
    title: String,
    who: List<Standing>,
    myId: String,
    rows: List<RankBy>,
    oneDay: Boolean,
    photos: Map<String, ByteArray>,
    unitSystem: UnitSystem,
    t: TripStrings,
    onDismiss: () -> Unit,
) {
    val stacked = hasVeryLargeText()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title, fontWeight = FontWeight.Bold, fontSize = 19.sp) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (!stacked) Box(Modifier.weight(1f))
                    who.forEach { standing ->
                        val member = standing.member
                        Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            MemberAvatar(member, photos, 40.dp)
                            Text(
                                if (member.id == myId) t.you(member.name) else member.name,
                                fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk, maxLines = 1, overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
                rows.forEach { row ->
                    val best = who.maxOf { row.value(it.total) }
                    val tied = who.all { row.value(it.total) == best }
                    val label = @Composable { modifier: Modifier -> Text(row.label(oneDay, t), fontSize = 13.sp, color = AlpineMuted, modifier = modifier) }
                    Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, horizontalAlignment = Alignment.CenterHorizontally) {
                        if (stacked) label(Modifier)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            if (!stacked) label(Modifier.weight(1f))
                            who.forEach { standing ->
                                val value = row.value(standing.total)
                                Text(
                                    if (value > 0) row.text(value, unitSystem, t) else "–",
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (value == best && !tied) AlpineBlue else AlpineInk,
                                    textAlign = TextAlign.Center,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text(t.done, fontWeight = FontWeight.Bold) } },
    )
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
private fun Stepper(text: String, before: String, after: String, hasBefore: Boolean, hasAfter: Boolean, onStep: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = { onStep(-1) }, enabled = hasBefore) {
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, contentDescription = before)
        }
        Text(text, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk, textAlign = TextAlign.Center, modifier = Modifier.weight(1f))
        IconButton(onClick = { onStep(1) }, enabled = hasAfter) {
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = after)
        }
    }
}

private val GainGreen = Color(0xFF15803D)

/** Then a name and a result don't fit beside each other. */
@Composable
private fun hasVeryLargeText() = LocalDensity.current.fontScale > 1.5f

@Composable
private fun Place(
    standing: Standing,
    mine: Boolean,
    by: RankBy,
    photos: Map<String, ByteArray>,
    unitSystem: UnitSystem,
    t: TripStrings,
    onClick: () -> Unit,
) {
    val member = standing.member
    val place = standing.place
    val total = standing.total
    val stacked = hasVeryLargeText()
    val frame = Modifier
        .fillMaxWidth()
        .clip(RoundedCornerShape(12.dp))
        .background(if (mine) Color(0xFFF0F6FD) else Color.Transparent)
        .clickable(onClickLabel = t.rankCompare, onClick = onClick)
        .padding(horizontal = 8.dp, vertical = 6.dp)
        .heightIn(min = 40.dp)
    val badge: @Composable () -> Unit = {
        val first = place == 1
        Box(
            Modifier.size(with(LocalDensity.current) { maxOf(26.dp, 26.sp.toDp()) }).clip(CircleShape).background(if (first) AlpineBlue else Color.Transparent)
                .clearAndSetSemantics { place?.let { contentDescription = t.rankPlace(it) } },
            contentAlignment = Alignment.Center,
        ) { Text(place?.toString() ?: "–", fontSize = 15.sp, fontWeight = FontWeight.Bold, color = if (first) Color.White else AlpineMuted) }
        MemberAvatar(member, photos, 36.dp)
    }
    val name: @Composable () -> Unit = {
        Text(
            if (mine) t.you(member.name) else member.name,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            color = AlpineInk,
            maxLines = if (stacked) 3 else 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (total.addedRuns > 0) {
            Text(t.rankAdded(total.addedRuns, formatEle(total.addedDrop.toDouble(), unitSystem)), fontSize = 13.sp, lineHeight = 18.sp, color = AlpineMuted)
        }
    }
    val result: @Composable () -> Unit = {
        if (place == null) {
            Text(t.rankNone, fontSize = 13.sp, color = AlpineMuted)
        } else {
            Text(by.text(by.value(total), unitSystem, t), fontSize = 17.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
            if (standing.gain > 0) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (standing.isUp) Icon(Icons.Rounded.ArrowUpward, contentDescription = t.rankUp, tint = GainGreen, modifier = Modifier.size(14.dp))
                    Text("+${by.text(standing.gain, unitSystem, t)}", fontSize = 13.sp, color = GainGreen)
                }
            }
        }
    }
    val gap = Arrangement.spacedBy(10.dp)
    if (stacked) {
        Column(frame, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = gap) { badge() }
            name()
            result()
        }
    } else {
        Row(frame, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = gap) {
            badge()
            Column(Modifier.weight(1f)) { name() }
            Column(horizontalAlignment = Alignment.End) { result() }
        }
    }
}
