package app.skiresort3d.ui.trips

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.DateRange
import androidx.compose.material.icons.rounded.Landscape
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DateRangePicker
import androidx.compose.material3.DateRangePickerState
import androidx.compose.material3.DisplayMode
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import app.skiresort3d.BuildConfig
import app.skiresort3d.data.model.ResortItem
import app.skiresort3d.data.team.TeamQrHelper
import app.skiresort3d.data.team.TeamRules
import app.skiresort3d.data.trips.SavedTrip
import app.skiresort3d.data.trips.TripDay
import app.skiresort3d.data.trips.TripRoute
import app.skiresort3d.data.trips.TripSnapshot
import app.skiresort3d.data.trips.stopNames
import app.skiresort3d.data.trips.title
import app.skiresort3d.ui.common.DoneKeyboardOptions
import app.skiresort3d.ui.common.doneKeyboardActions
import app.skiresort3d.ui.common.keyboardField
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineBorder
import app.skiresort3d.ui.theme.AlpineIce
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.Locale

internal val DangerRed = Color(0xFFDC2626)
private const val MAX_TRIP_DAYS = 60
private const val MAX_NAME = 32
private const val MAX_NOTE = 200

internal fun tripLink(code: String) = TeamRules.buildInviteLink(BuildConfig.TEAM_API_URL, code)

internal fun shareTrip(context: Context, trip: SavedTrip, localeCode: String, t: TripStrings) {
    val text = t.inviteMessage(trip.name, datesLabel(trip.start, trip.end, localeCode), tripLink(trip.code))
    runCatching {
        context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null))
    }
}

@Composable
internal fun TripConfirm(question: String, action: String, t: TripStrings, onDismiss: () -> Unit, onConfirm: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        text = { Text(question, fontSize = 16.sp, color = AlpineInk) },
        confirmButton = { TextButton(onClick = { onDismiss(); onConfirm() }) { Text(action, color = DangerRed, fontWeight = FontWeight.Bold) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(t.cancel) } },
    )
}

/** A page of its own above everything, for choosing from long lists and for the calendar. */
@Composable
private fun FullPage(title: String, t: TripStrings, onDismiss: () -> Unit, action: @Composable () -> Unit = {}, content: @Composable () -> Unit) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Surface(color = AlpineIce, modifier = Modifier.fillMaxSize()) {
            Column(Modifier.systemBarsPadding().imePadding()) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = onDismiss) { Text(t.cancel) }
                    Text(title, fontSize = 17.sp, fontWeight = FontWeight.Bold, color = AlpineInk, textAlign = TextAlign.Center, modifier = Modifier.weight(1f))
                    action()
                }
                content()
            }
        }
    }
}

/** New trip, or the organizer changing one. */
@Composable
fun TripForm(
    trip: SavedTrip?,
    resorts: List<ResortItem>,
    suggestedResortId: String?,
    today: LocalDate,
    sharesScores: Boolean,
    localeCode: String,
    t: TripStrings,
    onDismiss: () -> Unit,
    onSave: (String, TripSnapshot.Trip) -> Unit,
) {
    var resortId by rememberSaveable { mutableStateOf(trip?.resortId ?: suggestedResortId) }
    var start by rememberSaveable { mutableStateOf(trip?.start?.toString()) }
    var end by rememberSaveable { mutableStateOf(trip?.end?.toString()) }
    var typed by rememberSaveable { mutableStateOf(trip?.name) }
    var picking by rememberSaveable { mutableStateOf<String?>(null) }
    val resortName = resorts.firstOrNull { it.id == resortId }?.displayName(localeCode)
    val name = typed ?: resortName?.let { t.defaultName(it.substringBefore("（").substringBefore(" (").trim()).take(MAX_NAME) }.orEmpty()
    AlertDialog(
        onDismissRequest = onDismiss,
        modifier = Modifier.imePadding(),
        properties = DialogProperties(decorFitsSystemWindows = false),
        title = { Text(if (trip == null) t.create else t.edit, fontWeight = FontWeight.Bold) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                PickRow(Icons.Rounded.Landscape, t.resort, resortName ?: t.chooseResort) { picking = "resort" }
                PickRow(
                    Icons.Rounded.DateRange,
                    t.dates,
                    if (start != null && end != null) datesLabel(LocalDate.parse(start), LocalDate.parse(end), localeCode) else t.chooseDates,
                ) { picking = "dates" }
                OutlinedTextField(
                    value = name,
                    onValueChange = { typed = it.take(MAX_NAME) },
                    label = { Text(t.name) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().keyboardField(),
                    keyboardOptions = DoneKeyboardOptions,
                    keyboardActions = doneKeyboardActions(),
                )
                if (trip == null && sharesScores) Text(t.rankWhat, fontSize = 13.sp, lineHeight = 19.sp, color = AlpineMuted)
            }
        },
        confirmButton = {
            TextButton(
                enabled = resortId != null && start != null && end != null && name.isNotBlank(),
                onClick = { onSave(name.trim(), TripSnapshot.Trip(resortId!!, start!!, end!!)) },
            ) { Text(if (trip == null) t.createBtn else t.save, fontWeight = FontWeight.Bold) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(t.cancel) } },
    )
    when (picking) {
        "resort" -> ResortPicker(resorts, suggestedResortId, localeCode, t, { picking = null }) { resortId = it.id; picking = null }
        "dates" -> DatesPicker(start?.let(LocalDate::parse), end?.let(LocalDate::parse), today, localeCode, t, { picking = null }) { first, last ->
            start = first.toString()
            end = last.toString()
            picking = null
        }
    }
}

@Composable
private fun PickRow(icon: ImageVector, label: String, value: String, onClick: () -> Unit) {
    Surface(onClick = onClick, shape = RoundedCornerShape(12.dp), color = AlpineIce, modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Icon(icon, contentDescription = null, tint = AlpineBlue)
            Column {
                Text(label, fontSize = 13.sp, color = AlpineMuted)
                Text(value, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk)
            }
        }
    }
}

@Composable
private fun ResortPicker(resorts: List<ResortItem>, firstId: String?, localeCode: String, t: TripStrings, onDismiss: () -> Unit, onPick: (ResortItem) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    val words = query.trim().lowercase()
    val shown = resorts
        .filter { r -> words.isEmpty() || (listOf(r.nameZh, r.nameJa, r.nameEn, r.regionName) + r.aboutResorts).any { words in it.lowercase() } }
        .sortedByDescending { it.id == firstId }
    FullPage(t.chooseResort, t, onDismiss, action = { TextButton(onClick = {}, enabled = false) { Text("") } }) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            placeholder = { Text(t.searchResort) },
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth().keyboardField().padding(horizontal = 14.dp, vertical = 6.dp),
            keyboardOptions = DoneKeyboardOptions,
            keyboardActions = doneKeyboardActions(),
        )
        LazyColumn(Modifier.fillMaxSize()) {
            items(shown, key = { it.id }) { resort ->
                Column(Modifier.fillMaxWidth().clickable { onPick(resort) }.padding(horizontal = 20.dp, vertical = 12.dp)) {
                    Text(resort.displayName(localeCode), fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk)
                    val detail = resort.displaySubtitle(null, localeCode)
                    if (detail.isNotBlank()) Text(detail, fontSize = 13.sp, color = AlpineMuted)
                }
                HorizontalDivider(color = AlpineBorder, modifier = Modifier.padding(start = 20.dp))
            }
        }
    }
}

// The calendar counts days in UTC.
private fun LocalDate.utcMillis() = atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
private fun Long.utcDate() = Instant.ofEpochMilli(this).atZone(ZoneOffset.UTC).toLocalDate()

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DatesPicker(
    start: LocalDate?,
    end: LocalDate?,
    today: LocalDate,
    localeCode: String,
    t: TripStrings,
    onDismiss: () -> Unit,
    onPick: (LocalDate, LocalDate) -> Unit,
) {
    // A trip that has begun keeps its first day.
    val earliest = minOf(start ?: today, today)
    val state = remember {
        DateRangePickerState(
            locale = Locale.forLanguageTag(localeCode),
            initialSelectedStartDateMillis = start?.utcMillis(),
            initialSelectedEndDateMillis = end?.utcMillis(),
            initialDisplayedMonthMillis = (start ?: today).utcMillis(),
            yearRange = earliest.year..today.year + 2,
            initialDisplayMode = DisplayMode.Picker,
            selectableDates = object : SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long) = utcTimeMillis >= earliest.utcMillis()
                override fun isSelectableYear(year: Int) = year >= earliest.year
            },
        )
    }
    val first = state.selectedStartDateMillis?.utcDate()
    // One tap is a day trip.
    val last = state.selectedEndDateMillis?.utcDate() ?: first
    val tooLong = first != null && last != null && ChronoUnit.DAYS.between(first, last) >= MAX_TRIP_DAYS
    FullPage(t.chooseDates, t, onDismiss, action = {
        TextButton(enabled = first != null && !tooLong, onClick = { onPick(first!!, last!!) }) { Text(t.done, fontWeight = FontWeight.Bold) }
    }) {
        // The calendar names its months in the phone's language, not in the one chosen in the app.
        val configuration = LocalConfiguration.current
        val localized = remember(configuration, localeCode) { Configuration(configuration).apply { setLocale(Locale.forLanguageTag(localeCode)) } }
        CompositionLocalProvider(LocalConfiguration provides localized) { DateRangePicker(
            state = state,
            title = null,
            headline = {
                Text(
                    when {
                        tooLong -> t.tooLong
                        first != null && last != null -> datesLabel(first, last, localeCode)
                        else -> t.chooseDates
                    },
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (tooLong) DangerRed else AlpineInk,
                    modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp),
                )
            },
            showModeToggle = false,
            colors = DatePickerDefaults.colors(containerColor = AlpineIce),
            modifier = Modifier.fillMaxSize(),
        ) }
    }
}

@Composable
fun JoinByCodeDialog(t: TripStrings, onDismiss: () -> Unit, onScan: () -> Unit, onCode: (String) -> Unit) {
    var code by rememberSaveable { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        modifier = Modifier.imePadding(),
        properties = DialogProperties(decorFitsSystemWindows = false),
        title = { Text(t.join, fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(t.joinHint, fontSize = 15.sp, lineHeight = 21.sp, color = AlpineMuted)
                OutlinedTextField(
                    value = code,
                    // A pasted invite message becomes its code.
                    onValueChange = { code = if (TeamRules.isInviteLink(it)) TeamRules.normalizeInviteCode(it) else it.uppercase().take(32) },
                    label = { Text(t.codeLabel) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().keyboardField(),
                    keyboardOptions = DoneKeyboardOptions,
                    keyboardActions = doneKeyboardActions(),
                )
                OutlinedButton(onClick = onScan, shape = RoundedCornerShape(12.dp), modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    IconLabel(Icons.Rounded.QrCodeScanner, t.scan)
                }
            }
        },
        confirmButton = {
            TextButton(enabled = TeamRules.normalizeInviteCode(code).length == 6, onClick = { onCode(TeamRules.normalizeInviteCode(code)) }) {
                Text(t.joinBtn, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(t.cancel) } },
    )
}

/** Before joining: which trip it is, and what the others will see. */
@Composable
fun InvitationDialog(
    invitation: TripInvitation,
    resort: ResortItem?,
    sharesScores: Boolean,
    localeCode: String,
    t: TripStrings,
    onDismiss: () -> Unit,
    onJoin: () -> Unit,
) {
    val trip = invitation.invite.trip ?: return
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(t.joinTitle(invitation.invite.name), fontWeight = FontWeight.Bold) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Column {
                    Text(resort?.displayName(localeCode) ?: trip.resort, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk)
                    Text(
                        "${datesLabel(LocalDate.parse(trip.start), LocalDate.parse(trip.end), localeCode)}  ·  ${t.joinedPeople(invitation.invite.members)}",
                        fontSize = 15.sp,
                        color = AlpineMuted,
                    )
                }
                Text(t.joinBody, fontSize = 15.sp, lineHeight = 21.sp)
                if (sharesScores) Text(t.rankWhat, fontSize = 15.sp, lineHeight = 21.sp)
            }
        },
        confirmButton = { TextButton(onClick = onJoin) { Text(t.joinBtn, fontWeight = FontWeight.Bold) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(t.cancel) } },
    )
}

@Composable
fun InviteDialog(trip: SavedTrip, t: TripStrings, onDismiss: () -> Unit, onShare: () -> Unit) {
    val qr = remember(trip.code) { TeamQrHelper.generateQrBitmap(tripLink(trip.code), 640).asImageBitmap() }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(t.inviteTitle, fontWeight = FontWeight.Bold) },
        text = {
            Column(
                Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Image(qr, contentDescription = "QR Code", modifier = Modifier.size(220.dp))
                Text(trip.code, fontSize = 24.sp, fontWeight = FontWeight.ExtraBold, color = AlpineBlue, letterSpacing = 3.sp)
                Text(t.inviteHint, fontSize = 15.sp, lineHeight = 21.sp, color = AlpineMuted, textAlign = TextAlign.Center)
                Button(
                    onClick = onShare,
                    colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                ) { Text(t.share, fontWeight = FontWeight.Bold) }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text(t.done) } },
    )
}

@Composable
fun DayDialog(
    trip: SavedTrip,
    date: LocalDate,
    savedRoutes: List<TripRoute>,
    busy: Boolean,
    localeCode: String,
    t: TripStrings,
    onDismiss: () -> Unit,
    onLodging: () -> Unit,
    onClearLodging: () -> Unit,
    onSave: (TripDay) -> Unit,
) {
    // What was there when the person began: the service turns the change away if it is newer by then.
    val before = remember { trip.day(date) }
    var note by rememberSaveable { mutableStateOf(before.note) }
    var route by remember { mutableStateOf(before.route) }
    var choosing by remember { mutableStateOf(false) }
    val author = trip.members.firstOrNull { it.id == before.by }?.name
    val stay = trip.me?.stayOn(date)
    val other = trip.me?.stays?.containsKey(date.toString()) == true
    AlertDialog(
        onDismissRequest = onDismiss,
        modifier = Modifier.imePadding(),
        properties = DialogProperties(decorFitsSystemWindows = false),
        title = { Text(dayLabel(date, localeCode), fontWeight = FontWeight.Bold) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it.take(MAX_NOTE) },
                    label = { Text(t.note) },
                    placeholder = { Text(t.notePlaceholder) },
                    minLines = 2,
                    maxLines = 5,
                    modifier = Modifier.fillMaxWidth().keyboardField(),
                )
                if (author != null && before.rev > 0) Text(t.by(author), fontSize = 13.sp, color = AlpineMuted)
                Column {
                    Text(t.route, fontSize = 13.sp, color = AlpineMuted)
                    Text(route?.title ?: t.noRoute, fontSize = 16.sp, color = AlpineInk)
                    Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                        TextButton(contentPadding = PaddingValues(0.dp), onClick = { choosing = !choosing }) { Text(t.chooseRoute, fontWeight = FontWeight.Bold) }
                        if (route != null) TextButton(contentPadding = PaddingValues(0.dp), onClick = { route = null }) { Text(t.removeRoute) }
                    }
                    if (choosing) {
                        if (savedRoutes.isEmpty()) Text(t.noSavedRoutes, fontSize = 13.sp, lineHeight = 19.sp, color = AlpineMuted)
                        savedRoutes.forEach { saved ->
                            Column(
                                Modifier.fillMaxWidth().clickable {
                                    // Start and end are where its author stays, and the others need not know.
                                    route = saved.copy(start = null, end = null)
                                    choosing = false
                                }.padding(vertical = 10.dp),
                            ) {
                                Text(saved.title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk)
                                if (saved.name.isNotBlank()) Text(saved.stopNames, fontSize = 13.sp, color = AlpineMuted, maxLines = 2)
                            }
                        }
                    }
                }
                Column {
                    Text(t.tonight, fontSize = 13.sp, color = AlpineMuted)
                    Text(stay?.name ?: t.noLodging, fontSize = 16.sp, color = AlpineInk)
                    TextButton(contentPadding = PaddingValues(0.dp), onClick = onLodging, enabled = !busy) { Text(t.otherLodgingTonight, fontWeight = FontWeight.Bold) }
                    if (other) TextButton(contentPadding = PaddingValues(0.dp), onClick = onClearLodging, enabled = !busy) { Text(t.sameLodging) }
                }
            }
        },
        confirmButton = {
            TextButton(enabled = !busy, onClick = { onSave(before.copy(note = note.trim(), route = route)) }) { Text(t.save, fontWeight = FontWeight.Bold) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(t.cancel) } },
    )
}
