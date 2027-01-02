package app.skiresort3d.ui.safety

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.safety.FamilySendState
import app.skiresort3d.data.safety.WatchSession
import app.skiresort3d.data.team.TeamQrHelper
import app.skiresort3d.ui.common.DoneKeyboardOptions
import app.skiresort3d.ui.common.dismissKeyboardOnTouch
import app.skiresort3d.ui.common.doneKeyboardActions
import app.skiresort3d.ui.common.keyboardField
import app.skiresort3d.ui.i18n.AppStrings
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import app.skiresort3d.ui.theme.OfflineGreen
import app.skiresort3d.ui.theme.OfflineGreenBg
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

private fun computeExpectedReturnMs(presetKey: String): Long {
    val cal = Calendar.getInstance()
    return when (presetKey) {
        "2h" -> System.currentTimeMillis() + 2L * 60L * 60L * 1000L
        "4h" -> System.currentTimeMillis() + 4L * 60L * 60L * 1000L
        "1630" -> {
            cal.set(Calendar.HOUR_OF_DAY, 16)
            cal.set(Calendar.MINUTE, 30)
            cal.set(Calendar.SECOND, 0)
            if (cal.timeInMillis <= System.currentTimeMillis()) cal.add(Calendar.DAY_OF_YEAR, 1)
            cal.timeInMillis
        }
        "1730" -> {
            cal.set(Calendar.HOUR_OF_DAY, 17)
            cal.set(Calendar.MINUTE, 30)
            cal.set(Calendar.SECOND, 0)
            if (cal.timeInMillis <= System.currentTimeMillis()) cal.add(Calendar.DAY_OF_YEAR, 1)
            cal.timeInMillis
        }
        else -> System.currentTimeMillis() + 4L * 60L * 60L * 1000L
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WatchSessionSheet(
    activeSession: WatchSession?,
    /** False in builds without the service: the sheet is then only a timer. */
    canShare: Boolean,
    shareUrl: String?,
    family: FamilySendState,
    defaultSkierName: String,
    resortName: String?,
    errorText: String?,
    strings: AppStrings,
    familyStrings: FamilyStrings,
    onStartSession: (skierName: String, expectedReturnAtMs: Long, bufferMinutes: Int, note: String, share: Boolean) -> Unit,
    onStartSharing: () -> Unit,
    onStopSharing: () -> Unit,
    onClearSos: () -> Unit,
    onExtendReturn: (addMinutes: Int) -> Unit = {},
    onMarkSafeReturned: () -> Unit,
    onDeleteSession: () -> Unit,
    onDismiss: () -> Unit,
) {
    var skierName by remember(defaultSkierName) { mutableStateOf(defaultSkierName.ifBlank { "Skier" }) }
    var preset by remember { mutableStateOf("4h") }
    var bufferMinutes by remember { mutableIntStateOf(30) }
    var note by remember { mutableStateOf("") }

    val timeFmt = remember { SimpleDateFormat("HH:mm", Locale.getDefault()) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        // Half open, the lower fields sit off screen and the keyboard hides them
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = Color.White,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .dismissKeyboardOnTouch()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Surface(
                    color = if (activeSession?.status == WatchSession.STATUS_SOS) Color(0xFFFEF2F2) else OfflineGreenBg,
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Visibility,
                        contentDescription = null,
                        tint = if (activeSession?.status == WatchSession.STATUS_SOS) SosRed else OfflineGreen,
                        modifier = Modifier.padding(8.dp).size(22.dp),
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = familyStrings.title,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = AlpineInk,
                    )
                }
            }

            if (family.safeUntold) Hint(familyStrings.safeUntold) else if (family.removing) Hint(familyStrings.removing)

            if (activeSession == null) {
                Intro(familyStrings, canShare)
                // Setup form (30-second flow)
                if (!resortName.isNullOrBlank()) {
                    Surface(
                        color = Color(0xFFF1F5F9),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = resortName,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            color = AlpineInk,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        )
                    }
                }

                OutlinedTextField(
                    value = skierName,
                    onValueChange = { skierName = it.take(32) },
                    label = { Text(strings.watchSkierNameLabel) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().keyboardField(),
                    keyboardOptions = DoneKeyboardOptions,
                    keyboardActions = doneKeyboardActions(),
                )

                Text(
                    text = strings.watchReturnTimeLabel,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = AlpineInk,
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    listOf("2h" to "+2h", "4h" to "+4h", "1630" to "16:30", "1730" to "17:30").forEach { (k, label) ->
                        FilterChip(
                            selected = preset == k,
                            onClick = { preset = k },
                            label = { Text(label, fontSize = 12.sp) },
                        )
                    }
                }

                Text(
                    text = "${strings.watchBufferLabel}: ${bufferMinutes}m",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = AlpineInk,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(15, 30, 60).forEach { mins ->
                        FilterChip(
                            selected = bufferMinutes == mins,
                            onClick = { bufferMinutes = mins },
                            label = { Text("${mins}m", fontSize = 12.sp) },
                        )
                    }
                }

                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it.take(200) },
                    label = { Text(strings.watchNoteLabel) },
                    placeholder = { Text(strings.watchNotePlaceholder, fontSize = 12.sp) },
                    maxLines = 2,
                    modifier = Modifier.fillMaxWidth().keyboardField(),
                    keyboardOptions = DoneKeyboardOptions,
                    keyboardActions = doneKeyboardActions(),
                )

                if (!errorText.isNullOrBlank()) {
                    ErrorText(errorText)
                }

                val start = { share: Boolean ->
                    onStartSession(skierName, computeExpectedReturnMs(preset), bufferMinutes, note, share)
                }
                if (canShare) {
                    Button(
                        onClick = { start(true) },
                            colors = ButtonDefaults.buttonColors(containerColor = OfflineGreen),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Text(familyStrings.startShared, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                    }
                    Hint(familyStrings.startSharedHint)
                }
                OutlinedButton(
                    onClick = { start(false) },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                ) {
                    Text(familyStrings.startTimer, color = OfflineGreen, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                }
                Hint(familyStrings.timerOnly)
            } else {
                // Active session panel
                val isSos = activeSession.status == WatchSession.STATUS_SOS
                Surface(
                    color = if (isSos) Color(0xFFFEF2F2) else OfflineGreenBg,
                    border = BorderStroke(1.dp, if (isSos) Color(0xFFFECACA) else Color(0xFFBBF7D0)),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(
                            text = if (isSos) strings.watchStatusSos else familyStrings.active,
                            color = if (isSos) SosRed else OfflineGreen,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.ExtraBold,
                        )
                        Text(
                            text = listOf(activeSession.skierName, activeSession.resortName).filter { it.isNotBlank() }.joinToString(" · "),
                            color = AlpineInk,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = "${strings.watchReturnTimeLabel}: ${timeFmt.format(Date(activeSession.expectedReturnAtMs))} (+${activeSession.bufferMinutes}m)",
                            color = AlpineMuted,
                            fontSize = 12.sp,
                        )
                        if (activeSession.note.isNotBlank()) {
                            Text(
                                text = activeSession.note,
                                color = AlpineInk,
                                fontSize = 12.sp,
                            )
                        }
                    }
                }

                // Quick extend expected return (+1h / +2h)
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = strings.watchExtendLabel,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = AlpineMuted,
                    )
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        OutlinedButton(
                            onClick = { onExtendReturn(60) },
                                    shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.weight(1f).height(42.dp),
                        ) {
                            Text(strings.watchExtend1hBtn, color = AlpineBlue, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        }
                        OutlinedButton(
                            onClick = { onExtendReturn(120) },
                                    shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.weight(1f).height(42.dp),
                        ) {
                            Text(strings.watchExtend2hBtn, color = AlpineBlue, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        }
                    }
                }

                if (activeSession.isSos) {
                    OutlinedButton(
                        onClick = onClearSos,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 46.dp),
                    ) {
                        Text(familyStrings.clearSos, color = SosRed, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    }
                }

                if (shareUrl != null) {
                    FamilyLinkPanel(shareUrl, activeSession.skierName, family, strings, familyStrings, onStopSharing)
                } else if (canShare) {
                    SectionTitle(familyStrings.share)
                    if (family.ended) Hint(familyStrings.ended)
                    if (!errorText.isNullOrBlank()) ErrorText(errorText)
                    OutlinedButton(
                        onClick = onStartSharing,
                            shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 46.dp),
                    ) {
                        Text(familyStrings.startSharing, color = AlpineBlue, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    }
                    Hint(familyStrings.startSharedHint)
                }

                Button(
                    onClick = onMarkSafeReturned,
                    colors = ButtonDefaults.buttonColors(containerColor = OfflineGreen),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                ) {
                    Icon(Icons.Rounded.CheckCircle, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.size(6.dp))
                    Text(strings.watchSafeReturnBtn, fontWeight = FontWeight.ExtraBold, fontSize = 14.sp)
                }

                Row(
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    TextButton(onClick = onDeleteSession) {
                        Text(familyStrings.cancelTimer, color = SosRed, fontSize = 12.sp)
                    }
                    TextButton(onClick = onDismiss) {
                        Text(strings.settingsClose, color = AlpineMuted)
                    }
                }
            }
        }
    }
}

/** The link, and what family can see with it right now. */
@Composable
private fun FamilyLinkPanel(
    url: String,
    name: String,
    state: FamilySendState,
    strings: AppStrings,
    familyStrings: FamilyStrings,
    onStopSharing: () -> Unit,
) {
    val context = LocalContext.current
    var copied by remember(url) { mutableStateOf(false) }
    val timeFmt = remember { SimpleDateFormat("HH:mm", Locale.getDefault()) }
    val position = state.positionAtMs?.let { timeFmt.format(Date(it)) }
    val message = familyStrings.message(name, url)

    SectionTitle(familyStrings.linkTitle)
    val status = when {
        state.stalled -> familyStrings.stalled
        position != null && state.failing -> familyStrings.notSent(position)
        position != null -> familyStrings.seen(position)
        state.sentAtMs != null && !state.failing -> familyStrings.waitingGps
        else -> familyStrings.waitingFirst
    }
    Text(
        text = status,
        color = if (position != null && !state.failing && !state.stalled) OfflineGreen else Color(0xFF9A3412),
        fontSize = 13.sp,
        lineHeight = 18.sp,
        fontWeight = FontWeight.Bold,
    )
    if (state.planUnsent) Hint(familyStrings.planUnsent)
    val qr = remember(url) { runCatching { TeamQrHelper.generateQrBitmap(url, 360) }.getOrNull() }
    if (qr != null) {
        Image(
            bitmap = qr.asImageBitmap(),
            contentDescription = familyStrings.linkTitle,
            modifier = Modifier.fillMaxWidth().height(168.dp),
        )
    }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
        Button(
            onClick = {
                runCatching {
                    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, message)
                    context.startActivity(Intent.createChooser(send, familyStrings.sendLink))
                }
            },
            colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.weight(1f).heightIn(min = 46.dp),
        ) {
            Icon(Icons.Rounded.Share, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.size(6.dp))
            Text(familyStrings.sendLink, fontWeight = FontWeight.Bold, fontSize = 13.sp)
        }
        OutlinedButton(
            onClick = {
                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                clipboard?.setPrimaryClip(ClipData.newPlainText(familyStrings.linkTitle, url))
                copied = true
            },
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.heightIn(min = 46.dp),
        ) {
            Icon(Icons.Rounded.ContentCopy, contentDescription = null, tint = AlpineBlue, modifier = Modifier.size(16.dp))
            Spacer(Modifier.size(4.dp))
            Text(
                text = if (copied) strings.watchCopiedToast else strings.watchCopyLinkBtn,
                color = AlpineBlue,
                fontWeight = FontWeight.Bold,
                fontSize = 13.sp,
            )
        }
    }
    Hint(familyStrings.linkHint)
    OutlinedButton(
        onClick = onStopSharing,
        shape = RoundedCornerShape(12.dp),
        modifier = Modifier.fillMaxWidth().heightIn(min = 46.dp),
    ) {
        Text(familyStrings.stopSharing, color = SosRed, fontWeight = FontWeight.Bold, fontSize = 13.sp)
    }
}

@Composable
private fun SectionTitle(text: String) =
    Text(text = text, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = AlpineInk)

/** What this is for: open the first time, and one tap away after that. */
@Composable
private fun Intro(strings: FamilyStrings, canShare: Boolean) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("watch_intro", Context.MODE_PRIVATE) }
    var open by remember { mutableStateOf(!prefs.getBoolean("seen", false)) }
    LaunchedEffect(Unit) { prefs.edit().putBoolean("seen", true).apply() }
    Surface(color = Color(0xFFF1F5F9), shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
        Column {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(role = Role.Button) { open = !open }
                    .heightIn(min = 48.dp)
                    .padding(horizontal = 12.dp),
            ) {
                Text(strings.introTitle, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = AlpineInk, modifier = Modifier.weight(1f))
                Icon(if (open) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore, contentDescription = null, tint = AlpineMuted)
            }
            if (open) {
                Column(
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.padding(start = 12.dp, end = 12.dp, bottom = 12.dp),
                ) {
                    Text(strings.introAlone, fontSize = 14.sp, lineHeight = 20.sp, color = AlpineInk)
                    if (canShare) Text(strings.introFamily, fontSize = 14.sp, lineHeight = 20.sp, color = AlpineInk)
                    Text(strings.introLimits, fontSize = 14.sp, lineHeight = 20.sp, color = AlpineInk)
                }
            }
        }
    }
}

@Composable
private fun Hint(text: String) = Text(text = text, fontSize = 13.sp, lineHeight = 18.sp, color = AlpineMuted)

@Composable
private fun ErrorText(text: String) =
    Text(text = text, color = SosRed, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
