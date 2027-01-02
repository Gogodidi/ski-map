package app.skiresort3d.ui.trips

import android.text.format.DateFormat
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.team.TeamAvatar
import app.skiresort3d.data.trips.SavedTrip
import app.skiresort3d.data.trips.TripSnapshot
import app.skiresort3d.ui.team.Avatar
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

private fun formatDate(date: LocalDate, skeleton: String, localeCode: String): String {
    val locale = Locale.forLanguageTag(localeCode)
    return DateTimeFormatter.ofPattern(DateFormat.getBestDateTimePattern(locale, skeleton), locale).format(date)
}

internal fun dayLabel(date: LocalDate, localeCode: String): String = formatDate(date, "MMMdEEE", localeCode)

internal fun datesLabel(start: LocalDate, end: LocalDate, localeCode: String): String {
    val first = formatDate(start, "MMMd", localeCode)
    return if (start == end) first else "$first – ${formatDate(end, "MMMd", localeCode)}"
}

/** In a longer line: each date stays whole, where Japanese and Chinese could break inside it. */
internal fun String.datesWhole() = split(" – ").joinToString(" – ") { it.toList().joinToString("\u2060") }

/** "42 days to go", "Day 3" or "Ended". */
internal fun SavedTrip.status(today: LocalDate, t: TripStrings): String = when {
    isOver(today) -> t.over
    today < start -> t.daysToGo(ChronoUnit.DAYS.between(today, start).toInt())
    else -> t.dayNumber(ChronoUnit.DAYS.between(start, today).toInt() + 1)
}

/** What this phone recorded on one day. Hikes are not part of a ski day. */
internal data class DayRecord(val tracks: List<TrackEntity>) {
    val runs get() = tracks.sumOf { it.skiRunCount }
    val dropM get() = tracks.sumOf { it.skiVerticalDropM }
    val distanceM get() = tracks.sumOf { it.skiDescentDistanceM }
    /** Only from recordings with a run: the others may have been on a bus. */
    val skied get() = tracks.filter { it.skiRunCount > 0 }
    val maxSpeedKmh get() = skied.maxOfOrNull { it.maxSpeedKmh } ?: 0.0
}

internal fun recordsByDay(tracks: List<TrackEntity>, trip: SavedTrip, zone: ZoneId = ZoneId.systemDefault()): Map<LocalDate, DayRecord> =
    recordsByDay(tracks, zone).filterKeys { it >= trip.start && it <= trip.end }

internal fun recordsByDay(tracks: List<TrackEntity>, zone: ZoneId = ZoneId.systemDefault()): Map<LocalDate, DayRecord> =
    tracks.filter { it.activityType == "ski" && it.isFinished }
        .groupBy { Instant.ofEpochMilli(it.startedAtMs).atZone(zone).toLocalDate() }
        .mapValues { (_, day) -> DayRecord(day.sortedBy { it.startedAtMs }) }

@Composable
internal fun TripPanel(title: String? = null, content: @Composable ColumnScope.() -> Unit) {
    Card(
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (title != null) Text(title, fontSize = 17.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
            content()
        }
    }
}

@Composable
internal fun MemberAvatar(member: TripSnapshot.Member, photos: Map<String, ByteArray>, size: Dp) {
    Avatar(member.name, member.color, TeamAvatar(member.emoji, photos[member.photo]), size)
}

/** Overlapping faces, with a count for those who don't fit. */
@Composable
internal fun AvatarStack(members: List<TripSnapshot.Member>, photos: Map<String, ByteArray>, size: Dp = 30.dp) {
    val shown = if (members.size > 5) members.take(4) else members
    Row(horizontalArrangement = Arrangement.spacedBy((-8).dp), verticalAlignment = Alignment.CenterVertically) {
        shown.forEach { member ->
            Surface(shape = CircleShape, color = Color.White) { Box(Modifier.padding(1.5.dp)) { MemberAvatar(member, photos, size) } }
        }
        if (shown.size < members.size) {
            Surface(shape = CircleShape, color = Color(0xFFEEF1F5), modifier = Modifier.size(size + 3.dp)) {
                Box(contentAlignment = Alignment.Center) {
                    Text("+${members.size - shown.size}", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = AlpineMuted)
                }
            }
        }
    }
}
