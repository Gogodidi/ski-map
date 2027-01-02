package app.skiresort3d.ui.trips

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import app.skiresort3d.data.db.TrackEntity
import app.skiresort3d.data.model.ResortItem
import app.skiresort3d.data.model.UnitSystem
import app.skiresort3d.data.team.TeamProfile
import app.skiresort3d.data.team.TeamQrHelper
import app.skiresort3d.data.trips.SavedTrip
import app.skiresort3d.data.trips.TripPlace
import app.skiresort3d.data.trips.TripRoute
import app.skiresort3d.data.trips.TripSnapshot
import app.skiresort3d.data.trips.inOrder
import app.skiresort3d.ui.i18n.AppStrings
import app.skiresort3d.ui.team.ProfileDialog
import app.skiresort3d.ui.team.TeamStrings
import app.skiresort3d.ui.theme.AlpineIce
import app.skiresort3d.ui.theme.AlpineInk
import app.skiresort3d.ui.theme.AlpineMuted
import kotlinx.coroutines.delay
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.put
import java.time.LocalDate

/** Choosing on the map where I stay: during a trip, with a date only for that night, or without a trip. */
data class LodgingPick(val tripId: String?, val resortId: String, val date: String?, val mapOpened: Boolean = false)

private const val DEFAULT_RESORT_ID = "paradiski"
private val placeJson = Json { ignoreUnknownKeys = true }

internal fun parsePlace(json: String?): TripPlace? =
    json?.takeIf { it.isNotBlank() }?.let { runCatching { placeJson.decodeFromString(TripPlace.serializer(), it) }.getOrNull() }

/** What the map marks as lodging in this resort. `[]` leaves it to the stay saved on this phone. */
internal fun staysForMap(resortId: String?, trips: List<SavedTrip>, ownStays: Map<String, TripPlace>, today: LocalDate): String {
    val trip = trips.inOrder(today).firstOrNull { it.resortId == resortId && !it.isOver(today) } ?: return "[]"
    val day = maxOf(today, trip.start)
    val stays = trip.members.mapNotNull { member ->
        val mine = member.id == trip.memberId
        val place = member.stayOn(day) ?: ownStays[trip.resortId].takeIf { mine }
        place?.let { Triple(it, member.name, mine) }
    }
    if (stays.none { !it.third } && trip.me?.stayOn(day) == null) return "[]"
    return buildJsonArray {
        stays.forEach { (place, who, mine) ->
            addJsonObject {
                place.id?.let { put("id", it) }
                put("name", place.name)
                put("lat", place.lat)
                put("lon", place.lon)
                put("who", who)
                put("mine", mine)
            }
        }
    }.toString()
}

/** Above the mountain planner, which has no way back of its own. */
@Composable
internal fun PlannerHeader(t: TripStrings, onBack: () -> Unit) {
    Row(Modifier.fillMaxWidth().background(AlpineIce), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = onBack) {
            Icon(Icons.AutoMirrored.Rounded.ArrowBack, contentDescription = t.backToTrips, tint = AlpineMuted, modifier = Modifier.size(22.dp))
        }
        Text(t.planner, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = AlpineInk)
    }
}

@Composable
fun TripsTab(
    viewModel: TripsViewModel,
    resorts: List<ResortItem>,
    suggestedResortId: String?,
    tracks: List<TrackEntity>,
    profile: TeamProfile,
    /** The team that positions are shared with. */
    teamId: String?,
    unitSystem: UnitSystem,
    localeCode: String,
    strings: AppStrings,
    teamStrings: TeamStrings,
    t: TripStrings,
    onSaveProfile: (TeamProfile) -> Unit,
    onUseCode: (String) -> Unit,
    onOpenMap: (String) -> Unit,
    onPickLodging: (LodgingPick) -> Unit,
    onShowRoute: (TripRoute) -> Unit,
    onNewRoute: (String) -> Unit,
    /** Resort, and what the map shows. */
    onShowSkied: (String, String) -> Unit,
    onOpenTrack: (TrackEntity) -> Unit,
    onOpenTeam: () -> Unit,
    onOpenPlanner: () -> Unit,
    onMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val trips by viewModel.trips.collectAsStateWithLifecycle()
    val openId by viewModel.openId.collectAsStateWithLifecycle()
    val busy by viewModel.busy.collectAsStateWithLifecycle()
    val offline by viewModel.offline.collectAsStateWithLifecycle()
    val photos by viewModel.photos.collectAsStateWithLifecycle()
    val invitation by viewModel.invitation.collectAsStateWithLifecycle()
    val ownStays by viewModel.ownStays.collectAsStateWithLifecycle()
    val added by viewModel.added.collectAsStateWithLifecycle()
    val routes by viewModel.routes.collectAsStateWithLifecycle()
    val resortsById = remember(resorts) { resorts.associateBy { it.id } }
    val today = LocalDate.now()
    val trip = trips.firstOrNull { it.id == openId }

    var creating by rememberSaveable { mutableStateOf(false) }
    var joining by rememberSaveable { mutableStateOf(false) }
    var inviting by rememberSaveable { mutableStateOf(false) }
    var editing by rememberSaveable { mutableStateOf(false) }
    var editingDay by rememberSaveable { mutableStateOf<String?>(null) }
    var editingProfile by rememberSaveable { mutableStateOf(false) }
    // What the person wanted to do when it turned out that they have no name yet.
    var afterProfile by remember { mutableStateOf<(() -> Unit)?>(null) }
    val withProfile: (() -> Unit) -> Unit = { action ->
        if (profile.name.isBlank()) {
            afterProfile = action
            editingProfile = true
        } else {
            action()
        }
    }

    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                viewModel.refresh()
                delay(30_000L)
            }
        }
    }

    if (trip == null) {
        val next = trips.inOrder(today).firstOrNull { !it.isOver(today) }?.resortId
        val planResort = resortsById[next ?: suggestedResortId] ?: resortsById[DEFAULT_RESORT_ID]
        TripsScreen(
            trips = trips,
            resorts = resortsById,
            photos = photos,
            available = viewModel.available,
            busy = busy,
            today = today,
            planResort = planResort,
            ownStay = ownStays[planResort?.id],
            routes = routes,
            localeCode = localeCode,
            t = t,
            onOpen = { viewModel.open(it.id) },
            onCreate = { creating = true },
            onJoin = { joining = true },
            onChooseStay = { planResort?.let { onPickLodging(LodgingPick(null, it.id, null)) } },
            onShowRoute = onShowRoute,
            onNewRoute = { planResort?.let { onNewRoute(it.id) } },
            onOpenPlanner = onOpenPlanner,
            modifier = modifier,
        )
    } else {
        BackHandler { viewModel.open(null) }
        TripScreen(
            trip = trip,
            resort = resortsById[trip.resortId],
            tracks = tracks,
            added = added,
            photos = photos,
            busy = busy,
            offline = offline,
            isTeam = teamId == trip.id,
            today = today,
            unitSystem = unitSystem,
            localeCode = localeCode,
            t = t,
            actions = object : TripActions {
                override fun back() = viewModel.open(null)
                override fun openMap() = onOpenMap(trip.resortId)
                override fun invite() { inviting = true }
                override fun editTrip() { editing = true }
                override fun editDay(date: LocalDate) { editingDay = date.toString() }
                override fun chooseLodging(date: LocalDate?) = onPickLodging(LodgingPick(trip.id, trip.resortId, date?.toString()))
                override fun clearLodging(date: LocalDate?) { viewModel.saveLodging(trip.id, null, date?.toString()) }
                override fun showRoute(route: TripRoute, date: LocalDate) {
                    // It starts and ends where each of us stays.
                    val stay = trip.me?.stayOn(date) ?: ownStays[trip.resortId]
                    onShowRoute(route.copy(start = stay, end = stay))
                }
                override fun showSkied(date: LocalDate?, records: Collection<DayRecord>) {
                    val title = date?.let { "${t.day(trip.dates.indexOf(it) + 1)} · ${dayLabel(it, localeCode)}" } ?: trip.name
                    viewModel.showSkied(trip, date, title, records) { onShowSkied(trip.resortId, it) }
                }
                override fun openTrack(track: TrackEntity) = onOpenTrack(track)
                override fun shareLocation() {
                    if (teamId == trip.id) onOpenTeam() else viewModel.shareLocationWith(trip, onOpenTeam)
                }
                override fun removeMember(member: TripSnapshot.Member) { viewModel.removeMember(trip.id, member.id) }
                override fun leave(delete: Boolean) { viewModel.leave(trip.id, delete) }
            },
            modifier = modifier,
        )
        if (inviting) InviteDialog(trip, t, { inviting = false }) { shareTrip(context, trip, localeCode, t) }
        if (editing) {
            TripForm(trip, resorts, trip.resortId, today, localeCode, t, { editing = false }) { name, dates ->
                editing = false
                viewModel.change(trip.id, name, dates)
            }
        }
        editingDay?.let(LocalDate::parse)?.takeIf { it in trip.dates }?.let { date ->
            DayDialog(
                trip = trip,
                date = date,
                savedRoutes = routes.filter { it.resortId == trip.resortId },
                busy = busy,
                localeCode = localeCode,
                t = t,
                onDismiss = { editingDay = null },
                onLodging = {
                    editingDay = null
                    onPickLodging(LodgingPick(trip.id, trip.resortId, date.toString()))
                },
                onClearLodging = { viewModel.saveLodging(trip.id, null, date.toString()) },
                onSave = { day -> viewModel.saveDay(trip.id, date.toString(), day) { editingDay = null } },
            )
        }
    }

    if (creating) {
        TripForm(null, resorts, suggestedResortId, today, localeCode, t, { creating = false }) { name, dates ->
            creating = false
            withProfile {
                // The next step is always to get the others in.
                viewModel.create(name, dates) { inviting = true }
            }
        }
    }
    if (joining) {
        JoinByCodeDialog(
            t = t,
            onDismiss = { joining = false },
            onScan = {
                TeamQrHelper.scanInviteQrCode(
                    context = context,
                    onCodeScanned = {
                        joining = false
                        onUseCode(it)
                    },
                    onError = { onMessage(t.scanFailed) },
                )
            },
            onCode = {
                joining = false
                onUseCode(it)
            },
        )
    }
    invitation?.takeIf { !editingProfile }?.let { invited ->
        InvitationDialog(invited, resortsById[invited.invite.trip?.resort], localeCode, t, viewModel::dismissInvitation) {
            viewModel.dismissInvitation()
            withProfile { viewModel.join(invited.code) }
        }
    }
    if (editingProfile) {
        ProfileDialog(
            profile = profile,
            strings = strings,
            t = teamStrings,
            onDismiss = {
                editingProfile = false
                afterProfile = null
            },
            onSave = {
                editingProfile = false
                onSaveProfile(it)
                afterProfile?.invoke()
                afterProfile = null
            },
        )
    }
}
