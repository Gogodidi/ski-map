package app.skiresort3d.ui.common

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.input.ImeAction
import kotlin.math.abs

/** When the last finger came down inside a text field, in event time. Touches arrive one at a time. */
private var lastFieldDownMs = -1L

/** Shows Done on the keyboard of a text field. Use it with [doneKeyboardActions]. */
val DoneKeyboardOptions = KeyboardOptions(imeAction = ImeAction.Done)

/** Closes the keyboard and leaves the field when the person presses Done. */
@Composable
fun doneKeyboardActions(): KeyboardActions {
    val focusManager = LocalFocusManager.current
    return remember(focusManager) { KeyboardActions(onDone = { focusManager.clearFocus() }) }
}

/** Marks a text field, so that a tap on it doesn't count as a tap outside for [dismissKeyboardOnTouch]. */
fun Modifier.keyboardField(): Modifier = pointerInput(Unit) {
    awaitEachGesture {
        lastFieldDownMs = awaitFirstDown(requireUnconsumed = false).uptimeMillis
    }
}

/**
 * For a text field, or what holds it and the button that goes with it: while the field is in use, all of it is
 * scrolled clear of the keyboard, also when that grows. By itself the page only follows the first time.
 */
@OptIn(ExperimentalFoundationApi::class)
fun Modifier.keepAboveKeyboard(): Modifier = composed {
    val requester = remember { BringIntoViewRequester() }
    var inUse by remember { mutableStateOf(false) }
    val keyboard = WindowInsets.ime.getBottom(LocalDensity.current)
    // Starts again with every step of the keyboard, so the last one counts.
    LaunchedEffect(inUse, keyboard) {
        if (!inUse || keyboard == 0) return@LaunchedEffect
        // The page gets its new height later in this frame. A switch to a taller keyboard is a single step.
        withFrameNanos {}
        requester.bringIntoView()
    }
    bringIntoViewRequester(requester).onFocusChanged { inUse = it.hasFocus }
}

/**
 * Closes the keyboard when the person taps outside a text field or drags the page up or down.
 * It only watches: the button or list under the finger still gets the touch, and gets it first.
 */
fun Modifier.dismissKeyboardOnTouch(): Modifier = composed {
    val focusManager = LocalFocusManager.current
    pointerInput(focusManager) {
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Final)
            val inField = down.uptimeMillis == lastFieldDownMs
            while (true) {
                val change = awaitPointerEvent(PointerEventPass.Final).changes
                    .firstOrNull { it.id == down.id } ?: break
                val moved = change.position - down.position
                val isDrag = abs(moved.y) > viewConfiguration.touchSlop && abs(moved.y) > abs(moved.x)
                if (isDrag) {
                    // A long press in a field selects text, and the drag after it extends the selection.
                    val selecting = inField &&
                        change.uptimeMillis - down.uptimeMillis >= viewConfiguration.longPressTimeoutMillis
                    if (!selecting) focusManager.clearFocus()
                    break
                }
                if (!change.pressed) {
                    if (!inField) focusManager.clearFocus()
                    break
                }
            }
        }
    }
}
