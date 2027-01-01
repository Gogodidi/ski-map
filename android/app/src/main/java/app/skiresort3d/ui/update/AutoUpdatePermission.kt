package app.skiresort3d.ui.update

import android.content.Context
import android.os.Build
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import app.skiresort3d.data.repository.AppUpdateManager
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import app.skiresort3d.update.AppUpdateState

private fun openInstallPermission(context: Context) {
    runCatching { context.startActivity(AppUpdateManager(context).buildUnknownSourcesSettingsIntent()) }
}

/** Asks once. Without this permission, Android won't let the app update itself. */
@Composable
fun AutoUpdatePermissionPrompt(localeCode: String) {
    val context = LocalContext.current
    val state = remember { AppUpdateState(context) }
    var visible by remember {
        mutableStateOf(!state.askedForPermission && !context.packageManager.canRequestPackageInstalls())
    }
    if (!visible) return
    val s = updateStringsFor(localeCode)
    val close = {
        state.askedForPermission = true
        visible = false
    }
    AlertDialog(
        containerColor = Color.White,
        onDismissRequest = close,
        title = { Text(s.promptTitle, fontWeight = FontWeight.Bold, fontSize = 18.sp, color = AlpineInk) },
        text = { Text(s.promptBody, fontSize = 14.sp, lineHeight = 21.sp, color = AlpineInk) },
        confirmButton = {
            Button(
                onClick = {
                    close()
                    openInstallPermission(context)
                },
                colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
            ) { Text(s.promptAllow, fontWeight = FontWeight.Bold) }
        },
        dismissButton = { TextButton(onClick = close) { Text(s.promptLater) } },
    )
}

@Composable
fun AutoUpdateSettingsRow(localeCode: String) {
    val context = LocalContext.current
    var allowed by remember { mutableStateOf(context.packageManager.canRequestPackageInstalls()) }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        allowed = context.packageManager.canRequestPackageInstalls()
    }
    val s = updateStringsFor(localeCode)
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
    ) {
        Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
            Text(s.settingTitle, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk)
            Text(
                text = when {
                    !allowed -> s.settingOff
                    Build.VERSION.SDK_INT >= 31 -> s.settingOn
                    else -> s.settingNeedsConfirm
                },
                fontSize = 12.sp,
                color = AlpineMuted,
            )
        }
        if (!allowed) {
            TextButton(onClick = { openInstallPermission(context) }) {
                Text(s.promptAllow, fontWeight = FontWeight.Bold)
            }
        }
    }
}
