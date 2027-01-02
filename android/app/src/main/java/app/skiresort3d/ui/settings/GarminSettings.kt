package app.skiresort3d.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.garmin.GarminConnect
import app.skiresort3d.data.garmin.GarminProblem
import app.skiresort3d.data.garmin.GarminResult
import app.skiresort3d.data.garmin.GarminState
import app.skiresort3d.ui.common.doneKeyboardActions
import app.skiresort3d.ui.common.keyboardField
import app.skiresort3d.ui.help.HelpButton
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import java.text.DateFormat
import java.util.Date

/** One line in the settings that opens to connect the person's own Garmin Connect account. */
@Composable
fun GarminSettings(
    state: GarminState,
    strings: GarminStrings,
    localeCode: String,
    onConnect: (String) -> Unit,
    onSync: () -> Unit,
    onDisconnect: () -> Unit,
) {
    var open by rememberSaveable { mutableStateOf(false) }
    val needsKey = !state.isConnected || state.problem == GarminProblem.BAD_KEY

    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(strings.title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk)
            HelpButton("garmin", localeCode)
            Spacer(Modifier.weight(1f))
            TextButton(onClick = { open = !open }) {
                Text(
                    when {
                        !state.isConnected -> strings.off
                        needsKey -> strings.needsKey
                        else -> strings.on
                    } + if (open) " ▴" else " ▾",
                    fontWeight = FontWeight.Bold,
                )
            }
        }
        if (open) {
            Note(strings.intro)
            if (state.isConnected) Connected(state, strings, onSync)
            if (needsKey) KeyForm(state, strings, onConnect)
            Note(strings.rules)
            if (state.isConnected) {
                TextButton(onClick = onDisconnect) {
                    Text(strings.disconnect, color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                }
                Note(strings.disconnectNote)
            }
        }
    }
}

@Composable
private fun Connected(state: GarminState, strings: GarminStrings, onSync: () -> Unit) {
    if (state.lastSyncMs > 0) {
        val time = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(state.lastSyncMs))
        Note("${strings.lastSync}  $time")
    }
    Button(onClick = onSync, enabled = !state.isSyncing) { Text(if (state.isSyncing) strings.syncing else strings.syncNow) }
    state.problem?.let { Warning(strings.problem(it)) }
    state.lastResult?.takeIf { state.problem == null || it.added + it.filledIn > 0 }?.let { Note(strings.result(it)) }
}

@Composable
private fun KeyForm(state: GarminState, strings: GarminStrings, onConnect: (String) -> Unit) {
    val uriHandler = LocalUriHandler.current
    // Not saved with the screen: it is a secret.
    var key by remember { mutableStateOf("") }
    LaunchedEffect(state.isConnected) { if (state.isConnected) key = "" }

    Text(strings.stepsTitle, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = AlpineMuted)
    listOf(strings.step1, strings.step2, strings.step3).forEachIndexed { i, step -> Note("${i + 1}. $step") }
    TextButton(onClick = { runCatching { uriHandler.openUri(GarminConnect.KEY_PAGE) } }) {
        Text(strings.openPage, fontWeight = FontWeight.Bold)
    }
    OutlinedTextField(
        value = key,
        onValueChange = { key = it },
        label = { Text(strings.keyField) },
        singleLine = true,
        visualTransformation = PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false, imeAction = ImeAction.Done),
        keyboardActions = doneKeyboardActions(),
        modifier = Modifier.fillMaxWidth().keyboardField(),
    )
    Button(
        onClick = { onConnect(key) },
        enabled = key.isNotBlank() && !state.isSyncing,
        modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
    ) { Text(if (state.isSyncing) strings.syncing else strings.connect) }
    if (!state.isConnected) state.problem?.let { Warning(strings.problem(it)) }
    Note(strings.keyNote)
}

@Composable
private fun Note(text: String) = Text(text, fontSize = 12.sp, lineHeight = 17.sp, color = AlpineMuted)

@Composable
private fun Warning(text: String) = Text(text, fontSize = 12.sp, lineHeight = 17.sp, color = MaterialTheme.colorScheme.error)

internal fun GarminStrings.problem(problem: GarminProblem): String = when (problem) {
    GarminProblem.BAD_KEY -> badKey
    GarminProblem.TOO_MANY_REQUESTS -> tooMany
    GarminProblem.OFFLINE -> offline
    GarminProblem.UNEXPECTED -> unexpected
}

internal fun GarminStrings.result(result: GarminResult): String = listOfNotNull(
    result.added.takeIf { it > 0 }?.let(added),
    result.filledIn.takeIf { it > 0 }?.let(filledIn),
    result.alreadyRecorded.takeIf { it > 0 }?.let(alreadyRecorded),
    result.waiting.takeIf { it > 0 }?.let(waiting),
    result.unreadable.takeIf { it > 0 }?.let(unreadable),
).joinToString("\n").ifEmpty { nothingNew }
