package app.skiresort3d.ui.dayroute

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Route
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.repository.LiveDayRoute
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineBorder
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import kotlinx.coroutines.delay

/**
 * The "today's route" shortcut above the tabs: one tap opens the map with the rider's position and
 * the route. The bars around it draw the background. Gone when no route is being skied or its day is over.
 */
@Composable
fun TodayRouteBar(live: LiveDayRoute?, localeCode: String, onOpen: (LiveDayRoute) -> Unit) {
    if (live == null) return
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(live) {
        while (true) {
            nowMs = System.currentTimeMillis()
            delay(60_000)
        }
    }
    if (nowMs >= live.untilMs) return
    val (title, hint) = when (localeCode.take(2)) {
        "zh" -> "今日路線" to "在地圖上看現在位置和路線"
        "ja" -> "今日のルート" to "地図で現在地とルートを見る"
        "fr" -> "Itinéraire du jour" to "Afficher votre position et l’itinéraire sur la carte"
        else -> "Today's route" to "Show your position and route on the map"
    }
    Column {
        HorizontalDivider(color = AlpineBorder)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClickLabel = hint, role = Role.Button) { onOpen(live) }
                .heightIn(min = 56.dp)
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(Icons.Rounded.Route, contentDescription = null, tint = AlpineBlue)
            Column(Modifier.weight(1f)) {
                Text(title, color = AlpineInk, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                Text(live.line, color = AlpineMuted, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Icon(Icons.Rounded.ChevronRight, contentDescription = null, tint = AlpineMuted)
        }
        HorizontalDivider(color = AlpineBorder)
    }
}
