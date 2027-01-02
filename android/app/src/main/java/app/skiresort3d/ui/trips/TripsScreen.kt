package app.skiresort3d.ui.trips

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Hiking
import androidx.compose.material.icons.rounded.Hotel
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Route
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.skiresort3d.data.model.ResortItem
import app.skiresort3d.data.trips.SavedTrip
import app.skiresort3d.data.trips.TripPlace
import app.skiresort3d.data.trips.TripRoute
import app.skiresort3d.data.trips.inOrder
import app.skiresort3d.data.trips.title
import app.skiresort3d.ui.help.HelpButton
import app.skiresort3d.ui.theme.AlpineBlue
import app.skiresort3d.ui.theme.AlpineIce
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import coil.compose.AsyncImage
import java.time.LocalDate

/** The second tab: ski trips first, the mountain planner below them. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TripsScreen(
    trips: List<SavedTrip>,
    resorts: Map<String, ResortItem>,
    photos: Map<String, ByteArray>,
    available: Boolean,
    busy: Boolean,
    today: LocalDate,
    /** Where the person plans without a trip. */
    planResort: ResortItem?,
    ownStay: TripPlace?,
    routes: List<TripRoute>,
    localeCode: String,
    t: TripStrings,
    onOpen: (SavedTrip) -> Unit,
    onCreate: () -> Unit,
    onJoin: () -> Unit,
    onChooseStay: () -> Unit,
    onShowRoute: (TripRoute) -> Unit,
    onNewRoute: () -> Unit,
    onOpenPlanner: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val (past, ahead) = trips.inOrder(today).partition { it.isOver(today) }
    Column(modifier.fillMaxSize().background(AlpineIce)) {
        TopAppBar(
            windowInsets = WindowInsets(0),
            colors = TopAppBarDefaults.topAppBarColors(containerColor = AlpineIce, titleContentColor = AlpineInk),
            title = { Text(t.tab, fontWeight = FontWeight.Bold, fontSize = 24.sp) },
            actions = {
                if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                HelpButton("trips", localeCode)
            },
        )
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 4.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            items(ahead, key = { it.id }) { trip -> TripCard(trip, resorts[trip.resortId], photos, today, localeCode, t) { onOpen(trip) } }
            if (available) item(key = "new") { NewTripPanel(first = trips.isEmpty(), enabled = !busy, t, onCreate, onJoin) }
            if (planResort != null) item(key = "plans") {
                TripPanel(t.myPlans) {
                    // In a trip, where I stay is part of the trip.
                    if (ahead.none { it.resortId == planResort.id }) {
                        DayLine(Icons.Rounded.Hotel, ownStay?.name ?: t.noLodging, detail = t.stayAt(planResort.displayName(localeCode)), onClick = onChooseStay)
                    }
                    routes.forEach { route ->
                        val place = resorts[route.resortId]?.displayName(localeCode)
                        DayLine(Icons.Rounded.Route, route.title, detail = place, onClick = { onShowRoute(route) })
                    }
                    DayLine(Icons.Rounded.Add, t.newRoute, detail = planResort.displayName(localeCode), onClick = onNewRoute)
                }
            }
            item(key = "planner") { LinkRow(Icons.Rounded.Hiking, t.planner, t.plannerBody, onOpenPlanner) }
            if (past.isNotEmpty()) {
                item(key = "past") {
                    Text(t.past, fontSize = 17.sp, fontWeight = FontWeight.Bold, color = AlpineInk, modifier = Modifier.padding(start = 4.dp, top = 8.dp))
                }
                items(past, key = { it.id }) { trip -> TripCard(trip, resorts[trip.resortId], photos, today, localeCode, t) { onOpen(trip) } }
            }
        }
    }
}

@Composable
private fun NewTripPanel(first: Boolean, enabled: Boolean, t: TripStrings, onCreate: () -> Unit, onJoin: () -> Unit) {
    TripPanel {
        if (first) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(t.emptyTitle, fontSize = 20.sp, fontWeight = FontWeight.Bold, color = AlpineInk)
                Text(t.emptyBody, fontSize = 15.sp, lineHeight = 21.sp, color = AlpineMuted)
            }
        }
        Button(
            onClick = onCreate,
            enabled = enabled,
            colors = ButtonDefaults.buttonColors(containerColor = AlpineBlue),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) { IconLabel(Icons.Rounded.Add, t.create) }
        OutlinedButton(
            onClick = onJoin,
            enabled = enabled,
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) { IconLabel(Icons.Rounded.QrCodeScanner, t.join) }
    }
}

@Composable
internal fun IconLabel(icon: ImageVector, text: String) {
    Icon(icon, contentDescription = null, modifier = Modifier.size(20.dp))
    Spacer(Modifier.width(8.dp))
    Text(text, fontWeight = FontWeight.Bold, fontSize = 15.sp)
}

@Composable
internal fun LinkRow(icon: ImageVector, title: String, body: String, onClick: () -> Unit) {
    Card(
        onClick = onClick,
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
    ) {
        Row(
            Modifier.fillMaxWidth().padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Icon(icon, contentDescription = null, tint = AlpineMuted)
            Column(Modifier.weight(1f)) {
                Text(title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk)
                Text(body, fontSize = 13.sp, color = AlpineMuted)
            }
            Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, contentDescription = null, tint = AlpineMuted)
        }
    }
}

@Composable
internal fun ResortPhoto(resort: ResortItem?, modifier: Modifier = Modifier) {
    AsyncImage(
        model = resort?.let { "file:///android_asset/${it.imagePath}" },
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = modifier.fillMaxWidth().background(Color(0xFFDCE9F3)),
    )
}

@Composable
private fun TripCard(
    trip: SavedTrip,
    resort: ResortItem?,
    photos: Map<String, ByteArray>,
    today: LocalDate,
    localeCode: String,
    t: TripStrings,
    onClick: () -> Unit,
) {
    val over = trip.isOver(today)
    Card(
        onClick = onClick,
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
    ) {
        if (!over) ResortPhoto(resort, Modifier.aspectRatio(16f / 9f))
        Column(Modifier.padding(horizontal = 16.dp, vertical = 14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            if (!over) Text(trip.status(today, t), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = AlpineBlue)
            Text(
                trip.name,
                fontSize = if (over) 17.sp else 22.sp,
                lineHeight = if (over) 23.sp else 28.sp,
                fontWeight = FontWeight.Bold,
                color = AlpineInk,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                "${resort?.displayName(localeCode) ?: trip.resortId}  ·  ${datesLabel(trip.start, trip.end, localeCode).datesWhole()}",
                fontSize = 15.sp,
                color = AlpineMuted,
            )
            Row(
                Modifier.padding(top = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                AvatarStack(trip.members, photos)
                Text(t.people(trip.members.size), fontSize = 13.sp, color = AlpineMuted)
            }
        }
    }
}
