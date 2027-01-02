package app.skiresort3d.ui.team

import android.graphics.BitmapFactory
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.QrCode2
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.AlertDialog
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
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.DialogProperties
import app.skiresort3d.data.geo.GeoUtils
import app.skiresort3d.data.geo.UserLocation
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.data.team.LiveMemberLocation
import app.skiresort3d.data.team.TeamAvatar
import app.skiresort3d.data.team.TeamConnection
import app.skiresort3d.data.team.TeamInfo
import app.skiresort3d.data.team.TeamMember
import app.skiresort3d.data.team.TeamPhoto
import app.skiresort3d.data.team.TeamProfile
import app.skiresort3d.data.team.TeamQrHelper
import app.skiresort3d.data.team.TeamRules
import app.skiresort3d.service.RecordingStatus
import app.skiresort3d.service.TeamLink
import app.skiresort3d.ui.common.DoneKeyboardOptions
import app.skiresort3d.ui.common.dismissKeyboardOnTouch
import app.skiresort3d.ui.common.doneKeyboardActions
import app.skiresort3d.ui.common.keyboardField
import app.skiresort3d.ui.i18n.AppStrings
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineBorder
import app.skiresort3d.ui.theme.AlpineIce
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import app.skiresort3d.ui.theme.OfflineGreen
import app.skiresort3d.ui.theme.OfflineGreenBg
import app.skiresort3d.ui.theme.OnlineBlueBg
import app.skiresort3d.ui.trips.TripStrings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val AVATAR_EMOJIS = listOf(
    "⛷️", "🏂", "🎿", "🦊", "🐻", "🐼", "🐧", "🐰", "🐯", "🦁", "🐸", "🦄", "🐺", "🦉", "🐳", "🔥", "⭐️", "🍜",
)
private val DangerRed = Color(0xFFDC2626)

/** The Team tab when the app is connected to the team location service. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LiveTeamScreen(
    uiState: TeamUiState,
    userLocation: UserLocation?,
    unitSystem: UnitSystem,
    strings: AppStrings,
    teamStrings: TeamStrings,
    /** From an invite link; joins only after the person says yes. */
    invitedCode: String?,
    onInviteHandled: () -> Unit,
    /** These are the people of a ski trip, which goes on when sharing with them ends. */
    isTrip: Boolean,
    tripStrings: TripStrings,
    /** A typed or scanned code, which can also be for a trip. */
    onUseCode: (String) -> Unit,
    onStopTrip: () -> Unit,
    onSaveProfile: (TeamProfile) -> Unit,
    onCreateTeam: (String) -> Unit,
    onJoinTeam: (String) -> Unit,
    onScanQr: () -> Unit,
    onShareInvite: () -> Unit,
    recordingStatus: RecordingStatus,
    onStartRecording: () -> Unit,
    onSetSharesWhileRecording: (Boolean) -> Unit,
    onEndSos: () -> Unit,
    onMakeCaptain: (String) -> Unit,
    onRemoveMember: (String) -> Unit,
    onLeaveTeam: () -> Unit,
    onDisbandTeam: () -> Unit,
    onMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val t = teamStrings
    var editingProfile by rememberSaveable { mutableStateOf(false) }
    // What the person wanted to do when it turned out that they have no name yet.
    var afterProfile by remember { mutableStateOf<(() -> Unit)?>(null) }
    val withProfile: (() -> Unit) -> Unit = { action ->
        if (uiState.profile.name.isBlank()) {
            afterProfile = action
            editingProfile = true
        } else {
            action()
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AlpineIce)
            .dismissKeyboardOnTouch(),
    ) {
        TopAppBar(
            windowInsets = WindowInsets(0),
            colors = TopAppBarDefaults.topAppBarColors(containerColor = AlpineIce, titleContentColor = AlpineInk),
            title = {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(strings.teamTitle, fontWeight = FontWeight.ExtraBold, fontSize = 19.sp)
                    if (uiState.team != null) ConnectionChip(uiState.connection, t)
                }
            },
            actions = {
                if (uiState.isBusy) {
                    CircularProgressIndicator(Modifier.padding(end = 16.dp).size(18.dp), strokeWidth = 2.dp)
                }
            },
        )
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 4.dp, bottom = 20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val team = uiState.team
            if (team == null) {
                item { ProfileCard(uiState, t) { editingProfile = true } }
                item { Text(t.inviteBody, fontSize = 14.sp, color = AlpineMuted, modifier = Modifier.padding(horizontal = 4.dp)) }
                item { CreateCard(uiState, strings, t) { name -> withProfile { onCreateTeam(name) } } }
                item { JoinCard(uiState.isBusy, strings, { code -> onUseCode(TeamRules.normalizeInviteCode(code)) }, onScanQr) }
            } else {
                item { TeamCard(team, strings, t, onShareInvite) }
                item { SharingCard(uiState, recordingStatus, strings, t, onStartRecording, onSetSharesWhileRecording, onEndSos) }
                item { MembersCard(uiState, team, userLocation, unitSystem, strings, t, onMakeCaptain, onRemoveMember) }
                item { ProfileCard(uiState, t) { editingProfile = true } }
            }
            if (team != null) {
                item { BleSafetyRopeCard(uiState.isSharingWithTeam, team, userLocation, unitSystem, strings) }
                item {
                    if (isTrip) StopTripRow(uiState.isBusy, strings, tripStrings, onStopTrip)
                    else LeaveRow(uiState.isCaptain, uiState.isBusy, strings, t, onLeaveTeam, onDisbandTeam)
                }
            }
        }
    }

    if (invitedCode != null && !editingProfile) {
        AlertDialog(
            onDismissRequest = onInviteHandled,
            title = { Text(t.inviteTitle(invitedCode), fontWeight = FontWeight.Bold) },
            text = { Text(t.inviteBody) },
            confirmButton = {
                TextButton(
                    onClick = {
                        onInviteHandled()
                        withProfile { onJoinTeam(invitedCode) }
                    },
                ) { Text(strings.teamJoinBtn, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = onInviteHandled) { Text(strings.cancelBtn) } },
        )
    }

    if (editingProfile) {
        ProfileDialog(
            profile = uiState.profile,
            strings = strings,
            t = t,
            onDismiss = {
                editingProfile = false
                afterProfile = null
            },
            onSave = {
                editingProfile = false
                onSaveProfile(it)
                afterProfile?.invoke()
                afterProfile = null
            },
        )
    }
}

@Composable
private fun TeamPanel(content: @Composable ColumnScope.() -> Unit) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(1.dp, AlpineBorder),
    ) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp), content = content)
    }
}

@Composable
private fun ConnectionChip(connection: TeamConnection, t: TeamStrings) {
    val online = connection == TeamConnection.ONLINE
    Surface(color = if (online) OfflineGreenBg else AlpineBorder, shape = RoundedCornerShape(999.dp)) {
        Text(
            text = when (connection) {
                TeamConnection.ONLINE -> t.online
                TeamConnection.CONNECTING -> t.connecting
                TeamConnection.OFFLINE -> t.offline
            },
            color = if (online) OfflineGreen else AlpineMuted,
            fontSize = 13.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
        )
    }
}

/** Round photo, emoji or initial on the member's color. Decorative: the name always stands next to it. */
@Composable
internal fun Avatar(name: String, colorHex: String, avatar: TeamAvatar?, size: Dp) {
    val color = remember(colorHex) {
        runCatching { Color(android.graphics.Color.parseColor(colorHex)) }.getOrDefault(AlpineBlue)
    }
    val photo = remember(avatar?.photo) {
        avatar?.photo?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size)?.asImageBitmap() }.getOrNull() }
    }
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(size)
            .clip(CircleShape)
            .background(if (avatar?.emoji.isNullOrEmpty()) color else color.copy(alpha = 0.18f))
            .border(2.dp, color, CircleShape)
            .clearAndSetSemantics { },
    ) {
        when {
            photo != null -> Image(photo, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            !avatar?.emoji.isNullOrEmpty() -> Text(avatar!!.emoji, fontSize = (size.value * 0.5f).sp)
            else -> Text(
                text = name.trim().take(1).uppercase().ifEmpty { "?" },
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = (size.value * 0.42f).sp,
            )
        }
    }
}

@Composable
private fun ProfileCard(uiState: TeamUiState, t: TeamStrings, onEdit: () -> Unit) {
    val profile = uiState.profile
    val color = uiState.team?.members?.firstOrNull { it.uid == uiState.user?.uid }?.colorHex ?: TeamRules.MEMBER_COLORS[0]
    Card(
        onClick = onEdit,
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(1.dp, AlpineBorder),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Avatar(profile.name, color, TeamAvatar(profile.emoji, profile.photo), 44.dp)
            Column(Modifier.weight(1f)) {
                Text(
                    text = profile.name.ifBlank { t.profileSet },
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp,
                    color = AlpineInk,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(if (profile.name.isBlank()) t.namePlaceholder else t.profileTitle, fontSize = 13.sp, color = AlpineMuted)
            }
            Icon(Icons.Rounded.Edit, contentDescription = t.edit, tint = AlpineBlue, modifier = Modifier.size(20.dp))
        }
    }
}

@Composable
private fun CreateCard(uiState: TeamUiState, strings: AppStrings, t: TeamStrings, onCreate: (String) -> Unit) {
    var typed by rememberSaveable { mutableStateOf<String?>(null) }
    val suggested = uiState.profile.name.ifBlank { null }?.let { t.defaultTeamName(it).take(32) }.orEmpty()
    val name = typed ?: suggested
    TeamPanel {
        Text(strings.teamCreateBtn, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, color = AlpineInk)
        OutlinedTextField(
            value = name,
            onValueChange = { typed = it.take(32) },
            label = { Text(strings.teamNameLabel) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().keyboardField(),
            keyboardOptions = DoneKeyboardOptions,
            keyboardActions = doneKeyboardActions(),
        )
        Button(
            onClick = { onCreate(name) },
            enabled = name.isNotBlank() && !uiState.isBusy,
            colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
            shape = RoundedCornerShape(10.dp),
            modifier = Modifier.fillMaxWidth(),
        ) { Text(strings.teamCreateBtn, fontWeight = FontWeight.Bold) }
    }
}

@Composable
private fun JoinCard(isBusy: Boolean, strings: AppStrings, onJoin: (String) -> Unit, onScan: () -> Unit) {
    var code by rememberSaveable { mutableStateOf("") }
    TeamPanel {
        Text(strings.teamJoinBtn, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp, color = AlpineInk)
        OutlinedTextField(
            value = code,
            // A pasted invite message becomes its code.
            onValueChange = { code = if (TeamRules.isInviteLink(it)) TeamRules.normalizeInviteCode(it) else it.uppercase().take(32) },
            label = { Text(strings.teamInviteCodeLabel) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().keyboardField(),
            keyboardOptions = DoneKeyboardOptions,
            keyboardActions = doneKeyboardActions(),
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = onScan, enabled = !isBusy, shape = RoundedCornerShape(10.dp), modifier = Modifier.weight(1f)) {
                Icon(Icons.Rounded.QrCodeScanner, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("QR Code", fontWeight = FontWeight.Bold)
            }
            Button(
                onClick = { onJoin(code) },
                enabled = TeamRules.normalizeInviteCode(code).length == 6 && !isBusy,
                colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.weight(1f),
            ) { Text(strings.teamJoinBtn, fontWeight = FontWeight.Bold) }
        }
    }
}

@Composable
private fun TeamCard(team: TeamInfo, strings: AppStrings, t: TeamStrings, onShareInvite: () -> Unit) {
    var showQr by rememberSaveable { mutableStateOf(false) }
    TeamPanel {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                if (team.name.isNotEmpty()) {
                    Text(team.name, fontSize = 18.sp, fontWeight = FontWeight.ExtraBold, color = AlpineInk)
                }
                Text(t.inviteCode, fontSize = 13.sp, color = AlpineMuted)
                Text(team.inviteCode, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, color = AlpineBlue, letterSpacing = 3.sp)
            }
            IconButton(onClick = { showQr = true }) {
                Icon(Icons.Rounded.QrCode2, contentDescription = strings.teamShowQrBtn, tint = AlpineBlue)
            }
            IconButton(onClick = onShareInvite) {
                Icon(Icons.Rounded.Share, contentDescription = strings.teamShareInviteBtn, tint = AlpineBlue)
            }
        }
    }
    if (showQr) {
        val qr = remember(team.inviteCode) {
            TeamQrHelper.generateQrBitmap(TeamRules.buildInviteLink(team.inviteCode), 512).asImageBitmap()
        }
        AlertDialog(
            onDismissRequest = { showQr = false },
            title = { Text(strings.teamQrDialogTitle, fontWeight = FontWeight.Bold) },
            text = {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Image(qr, contentDescription = strings.teamQrDialogTitle, modifier = Modifier.size(220.dp))
                    Text(team.inviteCode, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, color = AlpineBlue, letterSpacing = 3.sp)
                    Text(strings.teamQrDialogHint, fontSize = 13.sp, color = AlpineMuted)
                }
            },
            confirmButton = {
                TextButton(onClick = { showQr = false; onShareInvite() }) {
                    Text(strings.teamShareInviteBtn, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = { TextButton(onClick = { showQr = false }) { Text(strings.cancelBtn) } },
        )
    }
}

@Composable
private fun SharingCard(
    uiState: TeamUiState,
    recording: RecordingStatus,
    strings: AppStrings,
    t: TeamStrings,
    onStartRecording: () -> Unit,
    onSetSharesWhileRecording: (Boolean) -> Unit,
    onEndSos: () -> Unit,
) {
    val shares = uiState.sharesWhileRecording
    TeamPanel {
        if (uiState.isSos) {
            Text(TeamLink.strings.sosOn, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = DangerRed)
            OutlinedButton(onClick = onEndSos, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                Text(TeamLink.strings.sosEnd, fontWeight = FontWeight.Bold, color = AlpineInk)
            }
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.fillMaxWidth().toggleable(shares, role = Role.Switch, onValueChange = onSetSharesWhileRecording),
        ) {
            Icon(
                Icons.Rounded.LocationOn,
                contentDescription = null,
                tint = if (uiState.isSharingWithTeam) OfflineGreen else AlpineMuted,
            )
            Column(Modifier.weight(1f)) {
                Text(t.shareMine, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = AlpineInk)
                Text(
                    text = when {
                        uiState.isSos -> t.shareSos
                        uiState.isSharingWithTeam -> t.shareOn
                        uiState.isRemovingPosition -> t.shareRemoving
                        !shares -> t.shareOff
                        recording == RecordingStatus.PAUSED -> t.sharePaused
                        else -> t.shareWaiting
                    },
                    fontSize = 13.sp,
                    color = AlpineMuted,
                )
            }
            Switch(checked = shares, onCheckedChange = null)
        }
        if (recording == RecordingStatus.IDLE && shares) {
            Button(
                onClick = onStartRecording,
                colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) { Text(strings.startRecordingBtn, fontWeight = FontWeight.Bold) }
        }
    }
}

@Composable
private fun MembersCard(
    uiState: TeamUiState,
    team: TeamInfo,
    userLocation: UserLocation?,
    unitSystem: UnitSystem,
    strings: AppStrings,
    t: TeamStrings,
    onMakeCaptain: (String) -> Unit,
    onRemoveMember: (String) -> Unit,
) {
    val now by produceState(System.currentTimeMillis()) {
        while (true) {
            delay(10_000L)
            value = System.currentTimeMillis()
        }
    }
    var removing by remember { mutableStateOf<TeamMember?>(null) }
    val locations = uiState.liveLocations.associateBy { it.uid }
    // While sharing, this phone knows where it is even if the map was never asked to find it.
    val origin = locations[uiState.user?.uid]?.let { UserLocation(it.lat, it.lon) } ?: userLocation
    TeamPanel {
        Text("${t.members} ${team.members.size} / ${TeamRules.MAX_MEMBERS}", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = AlpineInk)
        if (uiState.connection == TeamConnection.OFFLINE) {
            Text(t.offlineHint, fontSize = 13.sp, color = AlpineMuted)
        }
        team.members.forEachIndexed { index, member ->
            if (index > 0) HorizontalDivider(color = AlpineBorder)
            val isMe = member.uid == uiState.user?.uid
            MemberRow(
                member = member,
                avatar = uiState.avatars[member.uid],
                location = locations[member.uid],
                isMe = isMe,
                sharing = uiState.isSharingWithTeam,
                canManage = uiState.isCaptain && !isMe && !uiState.isBusy,
                now = now,
                userLocation = origin,
                unitSystem = unitSystem,
                strings = strings,
                t = t,
                onMakeCaptain = { onMakeCaptain(member.uid) },
                onRemove = { removing = member },
            )
        }
    }
    removing?.let { member ->
        ConfirmDialog(t.removeConfirm(member.displayName), t.removeMember, strings, { removing = null }) { onRemoveMember(member.uid) }
    }
}

@Composable
private fun MemberRow(
    member: TeamMember,
    avatar: TeamAvatar?,
    location: LiveMemberLocation?,
    isMe: Boolean,
    sharing: Boolean,
    canManage: Boolean,
    now: Long,
    userLocation: UserLocation?,
    unitSystem: UnitSystem,
    strings: AppStrings,
    t: TeamStrings,
    onMakeCaptain: () -> Unit,
    onRemove: () -> Unit,
) {
    var menu by remember { mutableStateOf(false) }
    val minutes = location?.let { ((now - it.updatedAtMs) / 60_000L).coerceAtLeast(0L).toInt() }
    val age = when {
        minutes == null -> if (isMe && sharing) t.locating else t.notSharing
        minutes < 1 -> t.now
        minutes < 60 -> t.minutesAgo(minutes)
        else -> t.hoursAgo(minutes / 60)
    }
    val distance = if (location != null && userLocation != null && !isMe) {
        GeoUtils.formatDistance(
            GeoUtils.haversineDistanceKm(userLocation.lat, userLocation.lon, location.lat, location.lon),
            unitSystem,
        )
    } else {
        null
    }
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Avatar(member.displayName, member.colorHex, avatar, 40.dp)
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = if (isMe) t.you(member.displayName) else member.displayName,
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp,
                    color = AlpineInk,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false),
                )
                if (member.isCaptain) {
                    Surface(color = OnlineBlueBg, shape = RoundedCornerShape(6.dp)) {
                        Text(
                            text = strings.teamCaptainBadge,
                            color = AlpineBlue,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp),
                        )
                    }
                }
            }
            val fresh = minutes == 0
            Text(
                text = listOfNotNull(
                    "SOS".takeIf { member.isSos },
                    age,
                    t.nearby.takeIf { location?.isNearby == true },
                    distance,
                ).joinToString(" · "),
                fontSize = 13.sp,
                color = if (member.isSos) DangerRed else if (fresh) OfflineGreen else AlpineMuted,
                fontWeight = if (fresh || member.isSos) FontWeight.SemiBold else FontWeight.Normal,
            )
        }
        if (canManage) {
            Box {
                IconButton(onClick = { menu = true }) {
                    Icon(Icons.Rounded.MoreVert, contentDescription = t.memberActions(member.displayName), tint = AlpineMuted)
                }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    DropdownMenuItem(text = { Text(t.makeLeader) }, onClick = { menu = false; onMakeCaptain() })
                    DropdownMenuItem(text = { Text(t.removeMember, color = DangerRed) }, onClick = { menu = false; onRemove() })
                }
            }
        }
    }
}

@Composable
private fun StopTripRow(isBusy: Boolean, strings: AppStrings, t: TripStrings, onStop: () -> Unit) {
    var asking by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(t.tripTeamNote, fontSize = 13.sp, color = AlpineMuted, modifier = Modifier.padding(horizontal = 4.dp))
        OutlinedButton(onClick = { asking = true }, enabled = !isBusy, shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
            Text(t.stopUsing, fontWeight = FontWeight.Bold)
        }
    }
    if (asking) ConfirmDialog(t.stopUsingConfirm, t.stopUsing, strings, { asking = false }, onStop)
}

@Composable
private fun LeaveRow(
    isCaptain: Boolean,
    isBusy: Boolean,
    strings: AppStrings,
    t: TeamStrings,
    onLeave: () -> Unit,
    onDisband: () -> Unit,
) {
    var leaving by remember { mutableStateOf(false) }
    var disbanding by remember { mutableStateOf(false) }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
        OutlinedButton(onClick = { leaving = true }, enabled = !isBusy, shape = RoundedCornerShape(10.dp), modifier = Modifier.weight(1f)) {
            Text(strings.teamLeaveBtn, fontWeight = FontWeight.Bold)
        }
        if (isCaptain) {
            OutlinedButton(onClick = { disbanding = true }, enabled = !isBusy, shape = RoundedCornerShape(10.dp), modifier = Modifier.weight(1f)) {
                Text(strings.teamDisbandBtn, color = DangerRed, fontWeight = FontWeight.Bold)
            }
        }
    }
    if (leaving) ConfirmDialog(t.leaveConfirm, strings.teamLeaveBtn, strings, { leaving = false }, onLeave)
    if (disbanding) ConfirmDialog(t.disbandConfirm, strings.teamDisbandBtn, strings, { disbanding = false }, onDisband)
}

@Composable
internal fun ConfirmDialog(question: String, action: String, strings: AppStrings, onDismiss: () -> Unit, onConfirm: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        text = { Text(question, fontSize = 16.sp, color = AlpineInk) },
        confirmButton = {
            TextButton(onClick = { onDismiss(); onConfirm() }) { Text(action, color = DangerRed, fontWeight = FontWeight.Bold) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(strings.cancelBtn) } },
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ProfileDialog(
    profile: TeamProfile,
    strings: AppStrings,
    t: TeamStrings,
    onDismiss: () -> Unit,
    onSave: (TeamProfile) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var name by rememberSaveable { mutableStateOf(profile.name) }
    var emoji by rememberSaveable { mutableStateOf(profile.emoji) }
    var photo by rememberSaveable { mutableStateOf(profile.photo) }
    var photoFailed by remember { mutableStateOf(false) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) {
            scope.launch {
                val made = withContext(Dispatchers.IO) { TeamPhoto.prepare(context, uri) }
                if (made != null) photo = made
                photoFailed = made == null
            }
        }
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        // Shrinks above the keyboard, so Save stays in reach while typing the name
        modifier = Modifier.imePadding(),
        properties = DialogProperties(decorFitsSystemWindows = false),
        title = { Text(t.profileTitle, fontWeight = FontWeight.Bold) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Avatar(name, TeamRules.MEMBER_COLORS[0], TeamAvatar(emoji, photo), 72.dp)
                    Column {
                        TextButton(
                            onClick = {
                                picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                            },
                        ) { Text(t.choosePhoto, fontWeight = FontWeight.Bold) }
                        if (photo != null) {
                            TextButton(onClick = { photo = null }) { Text(t.removePhoto, color = DangerRed) }
                        }
                    }
                }
                if (photoFailed) Text(t.photoFailed, color = DangerRed, fontSize = 13.sp)
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it.take(TeamProfile.MAX_NAME_LENGTH) },
                    label = { Text(t.name) },
                    placeholder = { Text(t.namePlaceholder) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    keyboardOptions = DoneKeyboardOptions,
                    keyboardActions = doneKeyboardActions(),
                )
                Text(t.pickEmoji, fontSize = 13.sp, color = AlpineMuted)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    AVATAR_EMOJIS.forEach { choice ->
                        val selected = photo == null && emoji == choice
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(44.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (selected) OnlineBlueBg else Color.Transparent)
                                .border(if (selected) 2.dp else 0.dp, if (selected) AlpineBlue else Color.Transparent, RoundedCornerShape(10.dp))
                                .toggleable(selected, role = Role.Checkbox) {
                                    emoji = if (selected) "" else choice
                                    photo = null
                                },
                        ) { Text(choice, fontSize = 24.sp) }
                    }
                }
                Text(t.profileFooter, fontSize = 13.sp, color = AlpineMuted)
            }
        },
        confirmButton = {
            TextButton(onClick = { onSave(TeamProfile(name, emoji, photo)) }, enabled = name.isNotBlank()) {
                Text(t.save, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(strings.cancelBtn) } },
    )
}
