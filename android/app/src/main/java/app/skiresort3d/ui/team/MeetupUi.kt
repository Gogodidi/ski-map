package app.skiresort3d.ui.team

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import app.skiresort3d.data.team.MeetPlace
import app.skiresort3d.data.team.Meetup
import app.skiresort3d.data.team.MeetupState
import app.skiresort3d.data.team.TeamMember
import app.skiresort3d.service.MeetupNotifier
import app.skiresort3d.ui.help.HelpButton
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import app.skiresort3d.ui.theme.OfflineGreen
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

private const val MINUTE = 60_000L
private const val KEEP_MS = 3 * 60 * MINUTE
private val MeetupPurple = Color(0xFF6D28D9)
private val WarnBrown = Color(0xFF92400E)

/** What the person has filled in so far. Without an [id] it is a new one. */
data class MeetupDraft(
    val id: String? = null,
    val resort: String,
    val place: MeetPlace,
    val at: Long,
    val invite: Set<String> = emptySet(),
)

/** Which of the meeting point windows is open. The place is chosen on the map in between. */
@Stable
class MeetupFlow {
    var draft by mutableStateOf<MeetupDraft?>(null)
    var choosingPlace by mutableStateOf(false)

    /** One meeting point, opened from the map or a notification. */
    var openId by mutableStateOf<String?>(null)

    /** Invitations put off with "answer later". They stay in the Team tab. */
    var putOff by mutableStateOf(emptySet<String>())

    /** The map has answered: a place as JSON, or an empty text when none was chosen. */
    fun placePicked(json: String, resort: String, now: Long = System.currentTimeMillis()) {
        if (!choosingPlace) return
        choosingPlace = false
        val o = runCatching { JSONObject(json) }.getOrNull() ?: return
        val place = MeetPlace(o.optString("name"), o.optDouble("lat"), o.optDouble("lon"))
        if (place.name.isBlank() || !place.lat.isFinite() || !place.lon.isFinite()) return
        draft = draft?.copy(resort = resort, place = place) ?: MeetupDraft(resort = resort, place = place, at = roundedIn(60, now))
    }
}

/** [minutes] from now, on the next five minutes: "10:35" is easier to keep in mind than "10:32". */
internal fun roundedIn(minutes: Int, now: Long): Long = (now + minutes * MINUTE + 5 * MINUTE - 1) / (5 * MINUTE) * (5 * MINUTE)

fun MeetupState.current(now: Long = System.currentTimeMillis()): List<Meetup> = shown.filter { it.at + KEEP_MS > now }

/** Flags of the meeting points that concern me, for the map of one resort. */
fun MeetupState.flagsJson(resort: String?, t: MeetupStrings): String {
    val flags = JSONArray()
    for (m in current().filter { it.resort == resort && it.concerns(me) }) {
        flags.put(JSONObject().put("id", m.id).put("lat", m.place.lat).put("lon", m.place.lon).put("label", "${t.clock(m.at)} ${m.place.name}"))
    }
    return flags.toString()
}

/** The windows of meeting points. They can come up on any screen, so they live next to all of them. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MeetupWindows(
    flow: MeetupFlow,
    state: MeetupState,
    uiState: TeamUiState,
    t: MeetupStrings,
    actions: MeetupActions,
) {
    val now = rememberNow()
    val list = state.current(now)
    val draft = flow.draft
    val open = list.firstOrNull { it.id == flow.openId }
    val invitation = list.firstOrNull { it.awaitsAnswerOf(state.me) && it.id !in flow.putOff && it.at > now }
    when {
        draft != null && flow.choosingPlace -> Unit
        draft != null -> ModalBottomSheet(
            onDismissRequest = { flow.draft = null },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = Color.White,
        ) {
            MeetupForm(
                draft = draft,
                others = uiState.team?.members.orEmpty().filter { it.uid != state.me },
                uiState = uiState,
                t = t,
                now = now,
                onChange = { flow.draft = it },
                onChangePlace = { actions.pickPlace(draft.resort) },
                onSend = {
                    flow.draft = null
                    actions.send(draft)
                },
            )
        }
        open != null -> AlertDialog(
            onDismissRequest = { flow.openId = null },
            icon = { Icon(Icons.Rounded.Flag, contentDescription = null, tint = MeetupPurple) },
            title = { Text(t.title, fontWeight = FontWeight.Bold) },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    MeetupBody(open, state, uiState, t, actions) { flow.openId = null }
                }
            },
            confirmButton = { TextButton(onClick = { flow.openId = null }) { Text(t.close) } },
        )
        invitation != null && !flow.choosingPlace -> InvitationDialog(
            m = invitation,
            from = state.nameOf(invitation.by, t),
            t = t,
            onAnswer = { yes -> actions.answer(invitation.id, yes) },
            onShow = {
                flow.putOff += invitation.id
                actions.show(invitation)
            },
            onLater = { flow.putOff += invitation.id },
        )
    }
}

/** What the windows and the card can do. */
class MeetupActions(
    /** Opens the map of a resort to choose a place. */
    val pickPlace: (resort: String?) -> Unit,
    val send: (MeetupDraft) -> Unit,
    val answer: (id: String, yes: Boolean) -> Unit,
    val cancel: (id: String) -> Unit,
    val edit: (Meetup) -> Unit,
    val show: (Meetup) -> Unit,
)

@Composable
internal fun InvitationDialog(m: Meetup, from: String, t: MeetupStrings, onAnswer: (Boolean) -> Unit, onShow: () -> Unit, onLater: () -> Unit) {
    AlertDialog(
        onDismissRequest = onLater,
        icon = { Icon(Icons.Rounded.Flag, contentDescription = null, tint = MeetupPurple) },
        title = { Text(t.from(from), fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                When(m, t)
                Text(t.reminders, fontSize = 14.sp, color = AlpineMuted)
            }
        },
        confirmButton = {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                AnswerButtons(null, t, onAnswer)
                TextButton(onClick = onShow, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text(t.showOnMap) }
                TextButton(onClick = onLater, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text(t.later) }
            }
        },
    )
}

@Composable
private fun When(m: Meetup, t: MeetupStrings) {
    Text(t.moment(m.at), fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, color = AlpineInk)
    Text(m.place.name, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk)
}

/** Large enough for gloves. The answer already given is the filled one with a tick; `null` is an invitation that just came. */
@Composable
private fun AnswerButtons(given: String?, t: MeetupStrings, onAnswer: (Boolean) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for ((yes, label) in listOf(false to t.decline, true to t.accept)) {
            val filled = given == (if (yes) Meetup.YES else Meetup.NO) || (given == null && yes)
            val size = Modifier.weight(1f).heightIn(min = 52.dp)
            if (filled) {
                Button(
                    { onAnswer(yes) },
                    if (given == null) size else size.semantics { selected = true },
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
                ) {
                    if (given != null) Icon(Icons.Rounded.Check, contentDescription = null, Modifier.padding(end = 6.dp).size(18.dp))
                    Text(label, fontWeight = FontWeight.Bold)
                }
            } else {
                OutlinedButton({ onAnswer(yes) }, size, shape = RoundedCornerShape(12.dp)) { Text(label, fontWeight = FontWeight.Bold) }
            }
        }
    }
}

internal fun MeetupState.nameOf(id: String, t: MeetupStrings) = names[id]?.ifBlank { null } ?: t.someone

/** One meeting point with everyone's answer, and what I can do about it. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun MeetupBody(
    m: Meetup,
    state: MeetupState,
    uiState: TeamUiState,
    t: MeetupStrings,
    actions: MeetupActions,
    onLeave: () -> Unit = {},
) {
    var confirming by remember(m.id) { mutableStateOf(false) }
    val mine = m.by == state.me
    val members = uiState.team?.members.orEmpty().associateBy { it.uid }
    Text(if (mine) t.mine else t.from(state.nameOf(m.by, t)), fontSize = 14.sp, color = AlpineMuted)
    When(m, t)
    if (m.cancelled) {
        Text(t.cancelled, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = WarnBrown)
        return
    }
    if (state.isWaiting(m.id)) Text(if (mine) t.notSent else t.answerNotSent, fontSize = 14.sp, color = WarnBrown)
    for (p in m.people.filter { it.id != state.me }) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            val member = members[p.id]
            Avatar(state.nameOf(p.id, t), member?.colorHex.orEmpty(), uiState.avatars[p.id], 32.dp)
            Column(Modifier.weight(1f)) {
                Text(state.nameOf(p.id, t), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(statusOf(p, m, t), fontSize = 14.sp, color = if (p.answer == Meetup.YES) OfflineGreen else AlpineMuted)
            }
        }
    }
    if (mine && !state.isWaiting(m.id) && m.people.any { it.id != state.me && it.seen == 0 && it.answer.isEmpty() }) {
        Text(t.notDeliveredWhy, fontSize = 14.sp, color = AlpineMuted)
    }
    if (!mine) AnswerButtons(m.person(state.me)?.answer.orEmpty(), t) { yes -> actions.answer(m.id, yes) }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        TextButton(onClick = { onLeave(); actions.show(m) }) { Text(t.showOnMap, fontWeight = FontWeight.Bold) }
        if (mine) {
            TextButton(onClick = { onLeave(); actions.edit(m) }) { Text(t.edit, fontWeight = FontWeight.Bold) }
            TextButton(onClick = { confirming = true }) { Text(t.cancelIt, color = WarnBrown, fontWeight = FontWeight.Bold) }
        }
    }
    if (confirming) {
        AlertDialog(
            onDismissRequest = { confirming = false },
            text = { Text(t.cancelConfirm) },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirming = false
                        onLeave()
                        actions.cancel(m.id)
                    },
                ) { Text(t.yesCancel, color = WarnBrown, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { confirming = false }) { Text(t.keep) } },
        )
    }
}

internal fun statusOf(p: Meetup.Person, m: Meetup, t: MeetupStrings): String {
    val answer = when {
        p.answer == Meetup.YES -> t.accepted
        p.answer == Meetup.NO -> return t.declined
        p.seen == 0 -> return t.notDelivered
        else -> t.noAnswer
    }
    // They said yes to another time or place, which matters more than the yes.
    return if (p.seen < m.rev) "$answer · ${t.changeNotSeen}" else answer
}

/** The Team tab's own card. */
@Composable
fun MeetupCard(state: MeetupState, uiState: TeamUiState, t: MeetupStrings, localeCode: String, actions: MeetupActions) {
    val now = rememberNow()
    val context = LocalContext.current
    val alone = uiState.team?.members.orEmpty().none { it.uid != state.me }
    var canNotify by remember { mutableStateOf(MeetupNotifier.enabled(context)) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { canNotify = MeetupNotifier.enabled(context) }
    TeamPanel {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Rounded.Flag, contentDescription = null, tint = MeetupPurple, modifier = Modifier.size(22.dp))
            Text(t.title, fontSize = 16.sp, fontWeight = FontWeight.ExtraBold, color = AlpineInk, modifier = Modifier.weight(1f))
            HelpButton("meetup", localeCode)
        }
        Text(if (alone) t.needPeople else t.intro, fontSize = 14.sp, color = AlpineMuted)
        for (m in state.current(now)) {
            HorizontalDivider()
            MeetupBody(m, state, uiState, t, actions)
        }
        Button(
            onClick = { actions.pickPlace(null) },
            enabled = !alone,
            colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
        ) { Text(t.new, fontWeight = FontWeight.Bold) }
        if (!canNotify) {
            Text(t.notificationsOff, fontSize = 14.sp, color = WarnBrown)
            TextButton(onClick = { MeetupNotifier.openSettings(context) }, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(t.openSettings, fontWeight = FontWeight.Bold)
            }
        }
        if (!state.pushWorks) Text(t.pushOff, fontSize = 14.sp, color = AlpineMuted)
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun MeetupForm(
    draft: MeetupDraft,
    others: List<TeamMember>,
    uiState: TeamUiState,
    t: MeetupStrings,
    now: Long,
    onChange: (MeetupDraft) -> Unit,
    onChangePlace: () -> Unit,
    onSend: () -> Unit,
) {
    var pickingTime by remember { mutableStateOf(false) }
    val zone = ZoneId.systemDefault()
    val at = Instant.ofEpochMilli(draft.at).atZone(zone)
    val today = Instant.ofEpochMilli(now).atZone(zone).toLocalDate()
    fun setTime(date: LocalDate, time: LocalTime) = onChange(draft.copy(at = date.atTime(time).atZone(zone).toInstant().toEpochMilli()))
    val invited = draft.invite.intersect(others.map { it.uid }.toSet())
    val passed = draft.at <= now

    Column(
        modifier = Modifier
            .verticalScroll(rememberScrollState())
            .navigationBarsPadding()
            .padding(start = 20.dp, end = 20.dp, bottom = 20.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Label(t.place)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(draft.place.name, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = AlpineInk, modifier = Modifier.weight(1f))
            TextButton(onClick = onChangePlace) { Text(t.changePlace, fontWeight = FontWeight.Bold) }
        }
        HorizontalDivider()
        Label(t.time)
        Text(t.moment(draft.at, zone, now), fontSize = 28.sp, fontWeight = FontWeight.ExtraBold, color = if (passed) WarnBrown else AlpineInk)
        if (passed) Text(t.timePassed, fontSize = 14.sp, color = WarnBrown)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (minutes in listOf(30, 60, 120)) {
                Chip(draft.at == roundedIn(minutes, now), if (minutes < 60) t.inMinutes(minutes) else t.inHours(minutes / 60)) {
                    onChange(draft.copy(at = roundedIn(minutes, now)))
                }
            }
            Chip(false, t.otherTime) { pickingTime = true }
        }
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (day in 0L..13L) {
                val date = today.plusDays(day)
                Chip(date == at.toLocalDate(), t.dayName(date, today)) { setTime(date, at.toLocalTime()) }
            }
        }
        HorizontalDivider()
        Row(verticalAlignment = Alignment.CenterVertically) {
            Label(t.who, Modifier.weight(1f))
            TextButton(onClick = { onChange(draft.copy(invite = others.map { it.uid }.toSet())) }) { Text(t.everyone, fontWeight = FontWeight.Bold) }
        }
        for (member in others) {
            val on = member.uid in invited
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 52.dp)
                    .toggleable(on, role = Role.Checkbox) { onChange(draft.copy(invite = if (it) invited + member.uid else invited - member.uid)) },
            ) {
                Avatar(member.displayName, member.colorHex, uiState.avatars[member.uid], 36.dp)
                Text(member.displayName, fontSize = 16.sp, color = AlpineInk, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                Checkbox(on, onCheckedChange = null)
            }
        }
        Button(
            onClick = onSend,
            enabled = invited.isNotEmpty() && !passed,
            colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth().heightIn(min = 54.dp),
        ) { Text(if (draft.id == null) t.send else t.save, fontSize = 17.sp, fontWeight = FontWeight.Bold) }
        Text(t.reminders, fontSize = 14.sp, color = AlpineMuted)
    }

    if (pickingTime) {
        val picker = rememberTimePickerState(at.hour, at.minute, is24Hour = true)
        AlertDialog(
            onDismissRequest = { pickingTime = false },
            text = { TimePicker(picker) },
            confirmButton = {
                TextButton(
                    onClick = {
                        pickingTime = false
                        setTime(at.toLocalDate(), LocalTime.of(picker.hour, picker.minute))
                    },
                ) { Text("OK", fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { pickingTime = false }) { Text(t.close) } },
        )
    }
}

@Composable
private fun Label(text: String, modifier: Modifier = Modifier) = Text(text, modifier, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = AlpineMuted)

@Composable
private fun Chip(selected: Boolean, label: String, onClick: () -> Unit) = FilterChip(
    selected = selected,
    onClick = onClick,
    label = { Text(label, fontSize = 15.sp, fontWeight = FontWeight.SemiBold) },
    modifier = Modifier.heightIn(min = 44.dp),
)

/** Moves on by itself, so that an open window does not offer a time that has passed. */
@Composable
private fun rememberNow(): Long {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(20_000)
            now = System.currentTimeMillis()
        }
    }
    return now
}
