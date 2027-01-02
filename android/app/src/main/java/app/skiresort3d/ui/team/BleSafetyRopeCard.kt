package app.skiresort3d.ui.team

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Bluetooth
import androidx.compose.material.icons.rounded.BluetoothConnected
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.skiresort3d.data.ble.RopeDistanceBand
import app.skiresort3d.data.ble.RopePeer
import app.skiresort3d.data.geo.GeoUtils
import app.skiresort3d.data.geo.UserLocation
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.data.team.TeamInfo
import app.skiresort3d.service.BleSafetyRopeBridge
import app.skiresort3d.service.BleSafetyRopeService
import app.skiresort3d.service.TeamLink
import app.skiresort3d.ui.help.HelpButton
import app.skiresort3d.ui.i18n.AppStrings
import app.skiresort3d.ui.safety.SosRed
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineBorder
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import app.skiresort3d.ui.theme.OfflineGreen

private val Warning = Color(0xFFB45309)

/** Teammates nearby without a signal. Nothing to set up: it runs by itself while positions are shared. */
@Composable
fun BleSafetyRopeCard(
    sharing: Boolean,
    team: TeamInfo,
    userLocation: UserLocation?,
    unitSystem: UnitSystem,
    strings: AppStrings,
) {
    val context = LocalContext.current
    val s = remember(strings) { TeamLink.strings }
    val rope by BleSafetyRopeBridge.state.collectAsStateWithLifecycle()
    val alertsWhenLost by TeamLink.alertsWhenLost.collectAsStateWithLifecycle()
    var allowed by remember { mutableStateOf(BleSafetyRopeBridge.hasBlePermissions(context)) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { allowed = BleSafetyRopeBridge.hasBlePermissions(context) }
    val askPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        allowed = BleSafetyRopeBridge.hasBlePermissions(context)
        TeamLink.refresh()
    }

    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(1.dp, if (rope.isActive) OfflineGreen else AlpineBorder),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Icon(
                    imageVector = if (rope.isActive) Icons.Rounded.BluetoothConnected else Icons.Rounded.Bluetooth,
                    contentDescription = null,
                    tint = if (rope.isActive) OfflineGreen else AlpineBlue,
                    modifier = Modifier.size(20.dp),
                )
                Text(s.title, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = AlpineInk, modifier = Modifier.weight(1f))
                HelpButton("rope-android", strings.localeCode)
                Text(
                    text = if (!rope.isActive) s.off else if (rope.bluetoothOff) s.bluetoothOff else s.searching,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (!rope.isActive) AlpineMuted else if (rope.bluetoothOff) SosRed else OfflineGreen,
                )
            }
            Text(s.automatic, fontSize = 13.sp, lineHeight = 19.sp, color = AlpineMuted)

            if (!allowed) {
                Text(s.needsPermission, fontSize = 13.sp, lineHeight = 19.sp, color = Warning)
                Button(
                    onClick = { askPermission.launch(BleSafetyRopeBridge.requiredPermissions()) },
                    colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                ) { Text(s.allow, fontWeight = FontWeight.Bold) }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth().toggleable(alertsWhenLost, role = Role.Switch) { TeamLink.setAlertsWhenLost(context, it) },
            ) {
                Column(Modifier.weight(1f)) {
                    Text(s.lostSwitch, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
                    Text(s.lostSwitchBody, fontSize = 13.sp, lineHeight = 19.sp, color = AlpineMuted)
                }
                Switch(checked = alertsWhenLost, onCheckedChange = null)
            }

            if (sharing && rope.isActive) {
                if (rope.listenOnly) Text(s.listenOnly, fontSize = 13.sp, lineHeight = 19.sp, color = Warning)
                OutlinedButton(
                    onClick = { BleSafetyRopeService.setWaitForMe(context, !rope.waitForMe) },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                ) {
                    Text(
                        text = if (rope.waitForMe) s.waitOn else s.wait,
                        fontWeight = FontWeight.Bold,
                        color = if (rope.waitForMe) Warning else AlpineInk,
                    )
                }
                if (rope.peers.isEmpty()) {
                    Text(s.noPeers, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
                    Text(s.noPeersHint, fontSize = 13.sp, lineHeight = 19.sp, color = AlpineMuted)
                }
                rope.peers.forEachIndexed { index, peer ->
                    if (index > 0) HorizontalDivider(color = AlpineBorder)
                    PeerRow(peer, team, userLocation, unitSystem, s)
                }
            }
            s.limits.forEach { Text("• $it", fontSize = 13.sp, lineHeight = 19.sp, color = AlpineMuted) }
        }
    }
}

@Composable
private fun PeerRow(peer: RopePeer, team: TeamInfo, userLocation: UserLocation?, unitSystem: UnitSystem, s: RopeStrings) {
    val name = team.members.firstOrNull { it.slot == peer.slot }?.displayName ?: "#${peer.slot}"
    // A position older than this says too little about where a skier is now.
    val position = peer.position?.takeIf { peer.lastSeenMs - it.atMs < 120_000L }
    val distance = if (position != null && userLocation != null) {
        GeoUtils.formatDistance(
            GeoUtils.haversineDistanceKm(userLocation.lat, userLocation.lon, position.lat, position.lon),
            unitSystem,
        )
    } else {
        null
    }
    val (band, color) = when (peer.band) {
        RopeDistanceBand.NEAR -> s.near to OfflineGreen
        RopeDistanceBand.MID -> s.mid to Warning
        RopeDistanceBand.FAR -> s.far to Warning
        RopeDistanceBand.LOST -> s.lost to SosRed
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxWidth().heightIn(min = 40.dp),
    ) {
        Column(Modifier.weight(1f)) {
            Text(name, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
            if (peer.isSos) Text("SOS", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = SosRed)
            else if (peer.isWaitForMe) Text(s.wait, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Warning)
        }
        Text(listOfNotNull(distance, band).joinToString(" · "), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = color)
    }
}
