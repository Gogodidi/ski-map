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
