package app.skiresort3d.ui.common

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.displayCutoutPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AlertDialogDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import app.skiresort3d.ui.theme.AlpineInk

/**
 * A dialog to type in. On a phone held sideways the keyboard leaves too little for a dialog's title, field and
 * buttons, so there it is a whole page that scrolls with everything on it, and the field always fits.
 */
@Composable
fun FormDialog(
    title: String,
    cancel: String,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    confirm: @Composable () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    if (LocalConfiguration.current.screenHeightDp >= 480) {
        AlertDialog(
            onDismissRequest = onDismiss,
            modifier = modifier.imePadding(),
            properties = DialogProperties(decorFitsSystemWindows = false),
            title = { Text(title, fontWeight = FontWeight.Bold) },
            text = { Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp), content = content) },
            confirmButton = confirm,
            dismissButton = { TextButton(onClick = onDismiss) { Text(cancel) } },
        )
        return
    }
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        Surface(color = AlertDialogDefaults.containerColor, modifier = modifier.fillMaxSize()) {
            Column(Modifier.systemBarsPadding().displayCutoutPadding().imePadding().verticalScroll(rememberScrollState())) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = onDismiss) { Text(cancel) }
                    Text(title, fontSize = 17.sp, fontWeight = FontWeight.Bold, color = AlpineInk, textAlign = TextAlign.Center, modifier = Modifier.weight(1f))
                    confirm()
                }
                Column(
                    Modifier.fillMaxWidth().padding(start = 20.dp, end = 20.dp, bottom = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    content = content,
                )
            }
        }
    }
}
