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
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.rounded.Notes
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Hotel
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material.icons.rounded.Route
import androidx.compose.material.icons.rounded.Timeline
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.model.ResortItem
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.data.trips.AddedDay
import app.skiresort3d.data.trips.AddedDays
import app.skiresort3d.data.trips.SavedTrip
import app.skiresort3d.data.trips.ScoreSharing
import app.skiresort3d.data.trips.TripRoute
import app.skiresort3d.data.trips.TripSnapshot
import app.skiresort3d.data.trips.stopNames
import app.skiresort3d.data.trips.title
import app.skiresort3d.ui.records.formatDist
import app.skiresort3d.ui.records.formatEle
import app.skiresort3d.ui.records.formatSpeed
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineBorder
import app.skiresort3d.ui.theme.AlpineIce
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import app.skiresort3d.ui.theme.listPadding
import java.time.LocalDate

/** What a trip's page can ask for. */
internal interface TripActions {
    fun back()
    fun openMap()
    fun invite()
    fun editTrip()
    fun editDay(date: LocalDate)
    fun chooseLodging(date: LocalDate?)
    fun clearLodging(date: LocalDate?)
    fun showRoute(route: TripRoute, date: LocalDate)
    /** @param date null for the whole trip, which can only be looked at */
    fun showSkied(date: LocalDate?, records: Collection<DayRecord>)
    fun openTrack(track: TrackEntity)
    fun shareLocation()
    fun removeMember(member: TripSnapshot.Member)
    fun shareScores(on: Boolean)
    fun leave(delete: Boolean)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun TripScreen(
    trip: SavedTrip,
    resort: ResortItem?,
    tracks: List<TrackEntity>,
    /** Filled in by hand, by [AddedDays.key]. */
    added: Map<String, AddedDay>,
    photos: Map<String, ByteArray>,
    sharing: ScoreSharing,
    busy: Boolean,
    offline: Boolean,
    /** Positions are shared with these people now, or can be with the switch in Team. */
    isTeam: Boolean,
    today: LocalDate,
    unitSystem: UnitSystem,
    localeCode: String,
    t: TripStrings,
    actions: TripActions,
    modifier: Modifier = Modifier,
) {
    val records = remember(tracks, trip) { recordsByDay(tracks, trip) }
    val filled = trip.dates.mapNotNull { date -> added[AddedDays.key(trip.resortId, date.toString())]?.let { date to it } }.toMap()
    val hasTotal = records.isNotEmpty() || filled.isNotEmpty()
    Column(modifier.fillMaxSize().background(AlpineIce)) {
        TopAppBar(
            windowInsets = WindowInsets(0),
            colors = TopAppBarDefaults.topAppBarColors(containerColor = AlpineIce, titleContentColor = AlpineInk),
            navigationIcon = {
                IconButton(onClick = actions::back) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = t.backToTrips, tint = AlpineMuted)
                }
            },
            title = { Text(trip.name, fontWeight = FontWeight.Bold, fontSize = 19.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) },
            actions = {
                if (busy) CircularProgressIndicator(Modifier.padding(end = 8.dp).size(18.dp), strokeWidth = 2.dp)
                TripMenu(trip, t, actions)
            },
        )
        // During the trip, today is what people come for. The header, the people, a total and the leaderboard stand above the days.
        val todayAt = trip.dates.indexOf(today).let { if (it < 1) 0 else it + 2 + (if (hasTotal) 1 else 0) + (if (trip.hasLeaderboard) 1 else 0) }
        LazyColumn(
            state = rememberLazyListState(initialFirstVisibleItemIndex = todayAt),
            modifier = Modifier.fillMaxSize(),
            contentPadding = listPadding(horizontal = 14.dp, top = 4.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (offline) item(key = "offline") { Text(t.offlineView, fontSize = 13.sp, color = AlpineMuted, modifier = Modifier.padding(horizontal = 4.dp)) }
            item(key = "head") { Head(trip, resort, today, localeCode, t, actions) }
            if (hasTotal) item(key = "total") {
                TripPanel(t.total) {
                    if (records.isNotEmpty()) Stats(DayRecord(records.values.flatMap { it.tracks }), unitSystem, t)
                    Skied(t.skiedTrip, filled.values, unitSystem, t) { actions.showSkied(null, records.values) }
                    Text(if (trip.me?.scores != null) t.onlyTotalsShared else t.onlyOnPhone, fontSize = 13.sp, color = AlpineMuted)
                }
            }
            if (trip.hasLeaderboard) item(key = "leaderboard") {
                LeaderboardPanel(trip, photos, sharing, today, unitSystem, localeCode, t, actions::shareScores)
            }
            item(key = "people") { People(trip, photos, busy, t, actions) }
            items(trip.dates, key = { it.toString() }) { date ->
                DayCard(trip, date, records[date], filled[date], today, unitSystem, localeCode, t, actions)
            }
            item(key = "location") {
                TripPanel {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Icon(Icons.Rounded.LocationOn, contentDescription = null, tint = AlpineMuted)
                        Column {
                            Text(t.location, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk)
                            Text(t.locationBody, fontSize = 13.sp, lineHeight = 19.sp, color = AlpineMuted)
                            TextButton(onClick = actions::shareLocation, enabled = !busy, contentPadding = PaddingValues(0.dp)) {
                                Text(if (isTeam) t.locationOpen else t.locationUse, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TripMenu(trip: SavedTrip, t: TripStrings, actions: TripActions) {
    var open by remember { mutableStateOf(false) }
    var ending by remember { mutableStateOf<Boolean?>(null) }
    Box {
        IconButton(onClick = { open = true }) { Icon(Icons.Rounded.MoreVert, contentDescription = t.more, tint = AlpineMuted) }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            if (trip.isCaptain) DropdownMenuItem(text = { Text(t.edit) }, onClick = { open = false; actions.editTrip() })
            if (trip.members.size > 1) DropdownMenuItem(text = { Text(t.leave) }, onClick = { open = false; ending = false })
            if (trip.isCaptain) DropdownMenuItem(text = { Text(t.delete, color = DangerRed) }, onClick = { open = false; ending = true })
        }
    }
    ending?.let { delete ->
        TripConfirm(if (delete) t.deleteConfirm else t.leaveConfirm, if (delete) t.delete else t.leave, t, { ending = null }) { actions.leave(delete) }
    }
}

@Composable
private fun Head(trip: SavedTrip, resort: ResortItem?, today: LocalDate, localeCode: String, t: TripStrings, actions: TripActions) {
    Card(
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
    ) {
        ResortPhoto(resort, Modifier.aspectRatio(2f))
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(trip.status(today, t), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = AlpineBlue)
            Text(resort?.displayName(localeCode) ?: trip.resortId, fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
            Text(datesLabel(trip.start, trip.end, localeCode), fontSize = 15.sp, color = AlpineMuted)
            Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = actions::openMap, shape = RoundedCornerShape(12.dp), contentPadding = PaddingValues(horizontal = 8.dp), modifier = Modifier.weight(1f).heightIn(min = 48.dp)) {
                    IconLabel(Icons.Rounded.Map, t.openMap)
                }
                Button(
                    onClick = actions::invite,
                    colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
                    shape = RoundedCornerShape(12.dp),
                    contentPadding = PaddingValues(horizontal = 8.dp),
                    modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                ) { IconLabel(Icons.Rounded.PersonAdd, t.invite) }
            }
        }
    }
}

@Composable
private fun Stats(record: DayRecord, unitSystem: UnitSystem, t: TripStrings) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf(
            t.runs to record.runs.toString(),
            t.down to formatEle(record.dropM, unitSystem),
            t.distance to formatDist(record.distanceM, unitSystem),
            t.topSpeed to formatSpeed(record.maxSpeedKmh, unitSystem),
        ).forEach { (label, value) ->
            Column(Modifier.weight(if (label == t.runs) 0.7f else 1f)) {
                Text(label, fontSize = 13.sp, color = AlpineMuted, maxLines = 1)
                Text(value, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun People(trip: SavedTrip, photos: Map<String, ByteArray>, busy: Boolean, t: TripStrings, actions: TripActions) {
    var removing by remember { mutableStateOf<TripSnapshot.Member?>(null) }
    TripPanel("${t.who} (${trip.members.size})") {
        trip.members.forEachIndexed { index, member ->
            if (index > 0) HorizontalDivider(color = AlpineBorder)
            val mine = member.id == trip.memberId
            Row(
                Modifier.fillMaxWidth().heightIn(min = 48.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                MemberAvatar(member, photos, 40.dp)
                Column(Modifier.weight(1f)) {
                    // Beside the name, or below it when there is no room.
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            if (mine) t.you(member.name) else member.name,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = AlpineInk,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (member.id == trip.snapshot.team.captainId) {
                            Text(t.organizer, fontSize = 15.sp, color = AlpineMuted, maxLines = 1)
                        }
                    }
                    Text("${t.lodging} · ${member.stay?.name ?: t.notChosen}", fontSize = 13.sp, color = AlpineMuted, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                if (mine) {
                    LodgingButton(set = member.stay != null, busy, t, { actions.chooseLodging(null) }, { actions.clearLodging(null) })
                } else if (trip.isCaptain) {
                    var menu by remember { mutableStateOf(false) }
                    Box {
                        IconButton(onClick = { menu = true }, enabled = !busy) {
                            Icon(Icons.Rounded.MoreVert, contentDescription = t.memberActions(member.name), tint = AlpineMuted)
                        }
                        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                            DropdownMenuItem(text = { Text(t.remove, color = DangerRed) }, onClick = { menu = false; removing = member })
                        }
                    }
                }
            }
        }
    }
    removing?.let { member -> TripConfirm(t.removeConfirm(member.name), t.remove, t, { removing = null }) { actions.removeMember(member) } }
}

@Composable
private fun LodgingButton(set: Boolean, busy: Boolean, t: TripStrings, onChoose: () -> Unit, onClear: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    Box {
        TextButton(onClick = { if (set) menu = true else onChoose() }, enabled = !busy) {
            Text(if (set) t.changeLodging else t.chooseLodging, fontWeight = FontWeight.Bold)
        }
        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
            DropdownMenuItem(text = { Text(t.chooseLodging) }, onClick = { menu = false; onChoose() })
            DropdownMenuItem(text = { Text(t.clearLodging) }, onClick = { menu = false; onClear() })
        }
    }
}

@Composable
private fun DayCard(
    trip: SavedTrip,
    date: LocalDate,
    record: DayRecord?,
    filled: AddedDay?,
    today: LocalDate,
    unitSystem: UnitSystem,
    localeCode: String,
    t: TripStrings,
    actions: TripActions,
) {
    val day = trip.day(date)
    val number = trip.dates.indexOf(date) + 1
    val otherStay = trip.me?.stays?.get(date.toString())
    TripPanel {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(dayLabel(date, localeCode), fontSize = 17.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
                Text(
                    if (date == today) "${t.day(number)} · ${t.today}" else t.day(number),
                    fontSize = 13.sp,
                    fontWeight = if (date == today) FontWeight.Bold else FontWeight.Normal,
                    color = if (date == today) AlpineBlue else AlpineMuted,
                )
            }
            IconButton(onClick = { actions.editDay(date) }) {
                Icon(Icons.Rounded.Edit, contentDescription = "${t.planDay} ${dayLabel(date, localeCode)}", tint = AlpineBlue, modifier = Modifier.size(20.dp))
            }
        }
        if (day.note.isNotEmpty()) DayLine(Icons.AutoMirrored.Rounded.Notes, day.note)
        val route = day.route
        if (route != null) {
            DayLine(
                Icons.Rounded.Route,
                route.title,
                detail = route.stopNames.takeIf { route.name.isNotBlank() && it.isNotEmpty() },
                onClick = { actions.showRoute(route, date) },
            )
        } else if (date >= today) {
            DayLine(Icons.Rounded.Route, t.noRoute, muted = true)
        }
        if (otherStay != null) DayLine(Icons.Rounded.Hotel, otherStay.name)
        if (record != null) {
            Stats(record, unitSystem, t)
            record.tracks.forEach { track -> DayLine(Icons.Rounded.Timeline, track.title, onClick = { actions.openTrack(track) }) }
        } else if (date < today) {
            DayLine(Icons.Rounded.Timeline, t.notRecorded, muted = true)
        }
        if (record != null || filled != null || date <= today) {
            val text = if (record == null && filled == null) t.fillIn else t.skiedDay
            Skied(text, listOfNotNull(filled), unitSystem, t) { actions.showSkied(date, listOfNotNull(record)) }
        }
    }
}

/** Opens the map with the way skied. What was filled in by hand stays apart from the recorded numbers. */
@Composable
private fun Skied(text: String, filled: Collection<AddedDay>, unitSystem: UnitSystem, t: TripStrings, onClick: () -> Unit) {
    val runs = filled.sumOf { it.runs }
    val lifts = filled.sumOf { it.lifts }
    val detail = when {
        runs > 0 -> t.filledRuns(runs, formatDist(filled.sumOf { it.distanceM }, unitSystem), formatEle(filled.sumOf { it.dropM }, unitSystem))
        lifts > 0 -> t.filledLifts(lifts)
        else -> null
    }
    DayLine(Icons.Rounded.Map, text, detail = detail, onClick = onClick)
}

@Composable
internal fun DayLine(icon: ImageVector, text: String, detail: String? = null, muted: Boolean = false, onClick: (() -> Unit)? = null) {
    Row(
        Modifier.fillMaxWidth().then(if (onClick != null) Modifier.heightIn(min = 44.dp).clickable(onClick = onClick) else Modifier),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, contentDescription = null, tint = AlpineMuted, modifier = Modifier.size(20.dp))
        Column(Modifier.weight(1f)) {
            Text(text, fontSize = 15.sp, lineHeight = 21.sp, color = if (muted) AlpineMuted else AlpineInk)
            if (detail != null) Text(detail, fontSize = 13.sp, color = AlpineMuted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (onClick != null) Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = null, tint = AlpineMuted)
    }
}
