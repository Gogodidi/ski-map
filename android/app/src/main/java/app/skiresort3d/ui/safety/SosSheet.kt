package app.skiresort3d.ui.safety

import app.skiresort3d.ui.team.ropeStringsFor
import app.skiresort3d.ui.team.sosProgress
import app.skiresort3d.data.team.SosDelivery
import androidx.compose.material3.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.BatteryManager
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Sms
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import kotlinx.coroutines.delay
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.geo.UserLocation
import app.skiresort3d.data.safety.ResortEmergencyDirectory
import app.skiresort3d.data.safety.SosMessageBuilder
import app.skiresort3d.ui.help.HelpButton
import app.skiresort3d.ui.i18n.AppStrings
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted

val SosRed = Color(0xFFDC2626)
private val SosRedBg = Color(0xFFFEF2F2)
private val SosRedBorder = Color(0xFFFECACA)

fun readDeviceBatteryPct(context: Context): Int? {
    val bm = context.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager ?: return null
    val level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
    return if (level in 0..100) level else null
}

private class SosLocationText(val locating: String, val allowFirst: String, val allow: String, val age: (Long) -> String)

private fun sosLocationTextFor(localeCode: String): SosLocationText = when (localeCode) {
    "ja" -> SosLocationText("現在地を取得しています…", "位置情報が許可されていません。", "位置情報を許可") { "$it 分前の位置です" }
    "en" -> SosLocationText("Getting your position…", "Location is not allowed yet.", "Allow location") { "This position is $it min old" }
    "fr" -> SosLocationText("Recherche de votre position…", "La localisation n’est pas encore autorisée.", "Autoriser la localisation") { "Cette position date de $it min" }
    else -> SosLocationText("正在取得你的位置…", "還沒有允許使用位置。", "允許使用位置") { "這是 $it 分鐘前的位置" }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SosSheet(
    resortId: String?,
    resortName: String?,
    location: UserLocation?,
    locating: Boolean = false,
    onAllowLocation: (() -> Unit)? = null,
    localeCode: String,
    strings: AppStrings,
    activeWatchShareUrl: String? = null,
    onMarkWatchSos: (() -> Unit)? = null,
    /** Whether I call my team for help. null without a team. */
    teamSos: Boolean? = null,
    teamSosDelivery: SosDelivery = SosDelivery.SENDING,
    onSetTeamSos: (Boolean) -> Unit = {},
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val emergencyInfo = remember(resortId) { ResortEmergencyDirectory.lookup(resortId) }
    val batteryPct = remember { readDeviceBatteryPct(context) }
    val nowMs = remember { System.currentTimeMillis() }
    val clockMs by produceState(nowMs) {
        while (true) {
            delay(15_000L)
            value = System.currentTimeMillis()
        }
    }
    val sosText = sosLocationTextFor(localeCode)
    val ropeStrings = remember(localeCode) { ropeStringsFor(localeCode) }
    var copiedNotice by remember { mutableStateOf(false) }
    var watchSosMarked by remember { mutableStateOf(false) }
    var confirmTeamSos by remember { mutableStateOf(false) }
    var endedTeamSos by remember { mutableStateOf(false) }

    val sosMessage = remember(resortName, location, batteryPct, nowMs, localeCode, activeWatchShareUrl) {
        SosMessageBuilder.buildSosMessage(
            resortName = resortName,
            lat = location?.lat,
            lon = location?.lon,
            elevationM = location?.ele,
            accuracyM = location?.accuracy,
            batteryPct = batteryPct,
            // When the position was taken, which rescuers need if it is not fresh
            timestampMs = location?.timestampMs ?: nowMs,
            localeCode = localeCode,
            watchShareUrl = activeWatchShareUrl,
        )
    }

    if (confirmTeamSos) {
        AlertDialog(
            onDismissRequest = { confirmTeamSos = false },
            title = { Text(ropeStrings.sosSend, fontWeight = FontWeight.Bold) },
            text = { Text(ropeStrings.sosConfirm) },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmTeamSos = false
                        endedTeamSos = false
                        onSetTeamSos(true)
                    },
                ) { Text(ropeStrings.sosButton, color = SosRed, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { confirmTeamSos = false }) { Text(strings.cancelBtn) } },
        )
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        // Half open, the buttons and what became of the SOS would be off the screen.
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = Color.White,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Surface(
                    color = SosRedBg,
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Warning,
                        contentDescription = null,
                        tint = SosRed,
                        modifier = Modifier.padding(8.dp).size(24.dp),
                    )
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = strings.sosSheetTitle,
                        fontSize = 19.sp,
                        fontWeight = FontWeight.ExtraBold,
                        color = SosRed,
                    )
                    Text(
                        text = strings.sosDialHint,
                        fontSize = 12.sp,
                        color = AlpineMuted,
                    )
                }
                HelpButton("sos", strings.localeCode)
            }

            val teamSosNotice = when {
                teamSos == true -> ropeStrings.sosOn to ropeStrings.sosProgress(teamSosDelivery)
                teamSos == false && endedTeamSos && teamSosDelivery == SosDelivery.ENDED ->
                    ropeStrings.sosEndedByMe to ropeStrings.sosEndedByMeBody
                teamSos == false && endedTeamSos -> ropeStrings.sosEnding to ropeStrings.sosEndingBody
                else -> null
            }
            // Only the short line stays above the part that scrolls: with the largest text the rest would push
            // the emergency numbers off the screen.
            teamSosNotice?.let { (title, _) ->
                Text(
                    title,
                    color = SosRed,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.ExtraBold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            // The button is at the bottom, and what became of the SOS is said at the top.
            val scroll = rememberScrollState()
            LaunchedEffect(teamSos) { scroll.animateScrollTo(0) }
            Column(
                modifier = Modifier.weight(1f, fill = false).verticalScroll(scroll),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                teamSosNotice?.let { (_, body) ->
                    Surface(
                        color = SosRedBg,
                        border = BorderStroke(1.5.dp, SosRed),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite },
                    ) {
                        Text(body, color = AlpineInk, fontSize = 13.sp, modifier = Modifier.padding(12.dp))
                    }
                }

                // High-contrast coordinate card (works 100% offline)
                Surface(
                    color = SosRedBg,
                    border = BorderStroke(1.5.dp, SosRedBorder),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        if (!resortName.isNullOrBlank()) {
                            Text(
                                text = resortName,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = AlpineInk,
                            )
                        }
                        if (location != null) {
                            Text(
                                text = SosMessageBuilder.formatDecimal(location.lat, location.lon),
                                fontSize = 22.sp,
                                fontWeight = FontWeight.ExtraBold,
                                fontFamily = FontFamily.Monospace,
                                color = Color(0xFF7F1D1D),
                            )
                            Text(
                                text = "${SosMessageBuilder.formatDms(location.lat, true)}  ${SosMessageBuilder.formatDms(location.lon, false)}",
                                fontSize = 13.sp,
                                fontFamily = FontFamily.Monospace,
                                color = Color(0xFF991B1B),
                            )
                            val ageMin = (clockMs - location.timestampMs) / 60_000L
                            if (ageMin >= 2) {
                                Text(
                                    text = sosText.age(ageMin),
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = Color(0xFF991B1B),
                                )
                            }
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                modifier = Modifier.padding(top = 2.dp),
                            ) {
                                location.ele?.let {
                                    Text(
                                        text = "${strings.sosElevationLabel}: ${it.toInt()} m",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = AlpineInk,
                                    )
                                }
                                location.accuracy?.let {
                                    Text(
                                        text = "±${it.toInt()} m",
                                        fontSize = 12.sp,
                                        color = AlpineMuted,
                                    )
                                }
                                batteryPct?.let {
                                    Text(
                                        text = "${strings.sosBatteryLabel}: $it%",
                                        fontSize = 12.sp,
                                        color = AlpineMuted,
                                    )
                                }
                            }
                        } else {
                            Text(
                                text = when {
                                    onAllowLocation != null -> sosText.allowFirst
                                    locating -> sosText.locating
                                    else -> strings.sosNoGpsFix
                                },
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF991B1B),
                            )
                            onAllowLocation?.let { allow ->
                                OutlinedButton(
                                    onClick = allow,
                                    border = BorderStroke(1.dp, SosRedBorder),
                                    shape = RoundedCornerShape(10.dp),
                                    modifier = Modifier.fillMaxWidth(),
                                ) { Text(sosText.allow, color = SosRed, fontWeight = FontWeight.Bold, fontSize = 13.sp) }
                            }
                        }
                        Spacer(Modifier.height(2.dp))
                        OutlinedButton(
                            onClick = {
                                val cb = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                cb?.setPrimaryClip(ClipData.newPlainText("SOS Coordinates", sosMessage))
                                copiedNotice = true
                            },
                            border = BorderStroke(1.dp, SosRedBorder),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.ContentCopy,
                                contentDescription = null,
                                tint = SosRed,
                                modifier = Modifier.size(16.dp),
                            )
                            Spacer(Modifier.size(6.dp))
                            Text(
                                text = if (copiedNotice) strings.sosCopiedToast else strings.sosCopyCoordsBtn,
                                color = SosRed,
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp,
                            )
                        }
                    }
                }

                // Dial buttons (ACTION_DIAL — safe, no CALL_PHONE permission needed)
                if (emergencyInfo.patrolPhone != null) {
                    Button(
                        onClick = {
                            runCatching {
                                context.startActivity(
                                    Intent(Intent.ACTION_DIAL, Uri.parse("tel:${emergencyInfo.patrolPhone}")),
                                )
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = SosRed),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp),
                    ) {
                        Icon(Icons.Rounded.Call, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.size(8.dp))
                        Text(
                            text = "${emergencyInfo.patrolLabel ?: strings.sosPatrolLabel} (${emergencyInfo.patrolPhone})",
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 14.sp,
                        )
                    }
                }

                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Button(
                        onClick = {
                            runCatching {
                                context.startActivity(
                                    Intent(Intent.ACTION_DIAL, Uri.parse("tel:${emergencyInfo.emergencyPhone}")),
                                )
                            }
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (emergencyInfo.patrolPhone == null) SosRed else Color(0xFF991B1B),
                        ),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.weight(1f).heightIn(min = 48.dp),
                    ) {
                        Icon(Icons.Rounded.Call, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.size(6.dp))
                        Text(
                            text = strings.sosCallBtn(emergencyInfo.emergencyPhone),
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 14.sp,
                        )
                    }
                    emergencyInfo.policePhone?.let { policePhone ->
                        OutlinedButton(
                            onClick = {
                                runCatching {
                                    context.startActivity(
                                        Intent(Intent.ACTION_DIAL, Uri.parse("tel:$policePhone")),
                                    )
                                }
                            },
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Text(
                                text = policePhone,
                                fontWeight = FontWeight.Bold,
                                color = AlpineInk,
                            )
                        }
                    }
                }

                emergencyInfo.otherContacts.forEach { (label, phone) ->
                    OutlinedButton(
                        onClick = {
                            runCatching {
                                context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone")))
                            }
                        },
                        border = BorderStroke(1.dp, SosRedBorder),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Icon(Icons.Rounded.Call, contentDescription = null, tint = SosRed, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.size(6.dp))
                        Text("$label ($phone)", fontWeight = FontWeight.Bold, color = SosRed, fontSize = 14.sp)
                    }
                }

                // One-tap SMS & Share
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    OutlinedButton(
                        onClick = {
                            runCatching {
                                val smsIntent = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:")).apply {
                                    putExtra("sms_body", sosMessage)
                                }
                                context.startActivity(smsIntent)
                            }
                        },
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(8.dp),
                        modifier = Modifier.weight(1f).heightIn(min = 46.dp),
                    ) {
                        Icon(Icons.Rounded.Sms, contentDescription = null, tint = AlpineBlue, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.size(6.dp))
                        Text(strings.sosSmsBtn, fontWeight = FontWeight.Bold, color = AlpineBlue, fontSize = 13.sp, textAlign = TextAlign.Center)
                    }
                    OutlinedButton(
                        onClick = {
                            runCatching {
                                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_TEXT, sosMessage)
                                }
                                context.startActivity(Intent.createChooser(shareIntent, strings.sosShareBtn))
                            }
                        },
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(8.dp),
                        modifier = Modifier.weight(1f).heightIn(min = 46.dp),
                    ) {
                        Icon(Icons.Rounded.Share, contentDescription = null, tint = AlpineBlue, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.size(6.dp))
                        Text(strings.sosShareBtn, fontWeight = FontWeight.Bold, color = AlpineBlue, fontSize = 13.sp, textAlign = TextAlign.Center)
                    }
                }

                if (teamSos != null) {
                    OutlinedButton(
                        onClick = {
                            if (teamSos) {
                                endedTeamSos = true
                                onSetTeamSos(false)
                            } else {
                                confirmTeamSos = true
                            }
                        },
                        border = BorderStroke(1.dp, SosRedBorder),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Text(
                            text = if (teamSos) ropeStrings.sosEnd else ropeStrings.sosSend,
                            fontWeight = FontWeight.Bold,
                            color = SosRed,
                            fontSize = 14.sp,
                        )
                    }
                }

                // Optional Watch Session SOS escalation (Phase B hook)
                if (onMarkWatchSos != null) {
                    Surface(
                        onClick = {
                            if (!watchSosMarked) {
                                watchSosMarked = true
                                onMarkWatchSos()
                            }
                        },
                        color = if (watchSosMarked) Color(0xFFDCFCE7) else Color(0xFFFFF7ED),
                        border = BorderStroke(1.dp, if (watchSosMarked) Color(0xFF86EFAC) else Color(0xFFFED7AA)),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = if (watchSosMarked) strings.sosWatchMarkedToast else strings.sosMarkWatchBtn,
                            color = if (watchSosMarked) Color(0xFF166534) else Color(0xFF9A3412),
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                        )
                    }
                }

                TextButton(
                    onClick = onDismiss,
                    modifier = Modifier.align(Alignment.End),
                ) {
                    Text(strings.settingsClose, color = AlpineMuted)
                }
            }
        }
    }
}
