package app.skiresort3d.data.team

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.security.SecureRandom

@Serializable
data class MeetPlace(val name: String, val lat: Double, val lon: Double)

/** A place and a time to meet, as the service describes it in every team answer. */
@Serializable
data class Meetup(
    val id: String,
    /** Member id of the person who asked. */
    val by: String,
    val at: Long,
    val resort: String,
    val place: MeetPlace,
    /** Goes up with each new time or place, and when it is cancelled. */
    val rev: Int = 0,
    val cancelled: Boolean = false,
    val people: List<Person> = emptyList(),
) {
    /** [answer] is "", "yes" or "no". [seen] is the newest [rev] that reached their phone. */
    @Serializable
    data class Person(val id: String, val answer: String = "", val seen: Int = 0)

    fun person(id: String) = people.firstOrNull { it.id == id }

    /** I asked for it, or said yes: then it is on my map and I am reminded. */
    fun concerns(me: String) = !cancelled && (by == me || person(me)?.answer == YES)
    fun awaitsAnswerOf(me: String) = !cancelled && person(me)?.answer == ""

    companion object {
        const val YES = "yes"
        const val NO = "no"
    }
}

/** What a teammate should hear about right away. Names are looked up when it is written down. */
sealed interface MeetupNews {
    val meetup: Meetup

    data class Invited(override val meetup: Meetup) : MeetupNews
    data class Changed(override val meetup: Meetup) : MeetupNews
    data class Cancelled(override val meetup: Meetup) : MeetupNews
    data class Answered(override val meetup: Meetup, val who: String, val yes: Boolean) : MeetupNews
}

/** Something done on this phone that the service has not confirmed yet. */
@Serializable
data class MeetupOp(
    val kind: Kind,
    val id: String,
    val meetup: Meetup? = null,
    val rev: Int = 0,
    val answer: String? = null,
) {
    @Serializable
    enum class Kind { SAVE, CANCEL, ANSWER }
}

@Serializable
data class MeetupState(
    val me: String = "",
    /** As last heard from the service. */
    val known: List<Meetup> = emptyList(),
    val waiting: List<MeetupOp> = emptyList(),
    val names: Map<String, String> = emptyMap(),
    /** Push was set up with the service, for this address. */
    val pushKey: String = "",
    val pushAt: Long = 0,
    val pushWorks: Boolean = false,
) {
    /** What the person sees: what the service knows, with what they did since then on top. */
    val shown: List<Meetup>
        get() = waiting.fold(known) { list, op ->
            when (op.kind) {
                MeetupOp.Kind.SAVE -> list.filterNot { it.id == op.id } + op.meetup!!.copy(by = me)
                MeetupOp.Kind.CANCEL -> list.map { if (it.id == op.id) it.copy(cancelled = true) else it }
                MeetupOp.Kind.ANSWER -> if (op.answer == null) list else list.map { m ->
                    if (m.id != op.id) m else m.copy(people = m.people.map { if (it.id == me) it.copy(answer = op.answer) else it })
                }
            }
        }.sortedBy { it.at }

    fun isWaiting(id: String) = waiting.any { it.id == id && !(it.kind == MeetupOp.Kind.ANSWER && it.answer == null) }
}

interface MeetupStorage {
    fun read(): MeetupState
    fun write(state: MeetupState)
}

/** App-private and left out of backups, like the membership it belongs to. */
class DeviceMeetupStorage(context: Context) : MeetupStorage {
    private val prefs = context.applicationContext.getSharedPreferences("team_meetups_v1", Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true }

    override fun read() = prefs.getString("state", null)
        ?.let { runCatching { json.decodeFromString<MeetupState>(it) }.getOrNull() } ?: MeetupState()

    override fun write(state: MeetupState) = prefs.edit().putString("state", json.encodeToString(state)).apply()
}

/** Where push messages for this phone go. */
data class PushAddress(val token: String, val lang: String, val tz: String)

/**
 * The meeting points of the team. Everything done here counts at once on this phone and goes to the
 * service when there is a connection. Reminders are alarms of this phone, so they need none.
 *
 * [AzureTeamBackend] calls [send] and [received] with its own lock held, and nobody else does.
 */
class MeetupCenter(
    private val storage: MeetupStorage,
    private val clock: () -> Long = System::currentTimeMillis,
    /** Sets the reminders again. */
    private val onReminders: (MeetupState) -> Unit = {},
    private val onNews: (MeetupNews, MeetupState) -> Unit = { _, _ -> },
    private val pushAddress: () -> PushAddress? = { null },
) {
    private val lock = Any()
    private val _state = MutableStateFlow(storage.read())
    val state: StateFlow<MeetupState> = _state.asStateFlow()

    /** The service did not accept something, such as a change to a meeting point that is gone. */
    private val _refused = MutableStateFlow(false)
    val refused: StateFlow<Boolean> = _refused.asStateFlow()

    /** Set by the backend: there is something to send. */
    @Volatile var onWaiting: () -> Unit = {}

    val hasWaiting: Boolean get() = _state.value.waiting.isNotEmpty()

    fun refusedShown() {
        _refused.value = false
    }

    private fun update(change: (MeetupState) -> MeetupState) {
        synchronized(lock) {
            val next = change(_state.value)
            if (next == _state.value) return
            _state.value = next
            storage.write(next)
        }
        onReminders(_state.value)
    }

    /** One of a kind per meeting point: the newest wish counts. */
    private fun enqueue(op: MeetupOp) {
        update { s -> s.copy(waiting = s.waiting.filterNot { it.id == op.id && it.kind == op.kind } + op) }
        onWaiting()
    }

    fun plan(at: Long, resort: String, place: MeetPlace, invite: List<String>): String {
        val id = ByteArray(8).also(SecureRandom()::nextBytes).joinToString("") { "%02x".format(it) }
        enqueue(MeetupOp(MeetupOp.Kind.SAVE, id, Meetup(id, _state.value.me, at, resort, place, people = invite.map { Meetup.Person(it) })))
        return id
    }

    /** The answers so far stay, as they do on the service. */
    fun change(id: String, at: Long, resort: String, place: MeetPlace, invite: List<String>) {
        val old = _state.value.shown.firstOrNull { it.id == id } ?: return
        val people = invite.map { old.person(it) ?: Meetup.Person(it) }
        enqueue(MeetupOp(MeetupOp.Kind.SAVE, id, old.copy(at = at, resort = resort, place = place, people = people)))
    }

    fun cancel(id: String) {
        // Never sent: then nobody has to hear that it is off. A half-finished send is cleared up by the cancel.
        update { s -> s.copy(waiting = s.waiting.filterNot { it.id == id && it.kind == MeetupOp.Kind.SAVE }) }
        enqueue(MeetupOp(MeetupOp.Kind.CANCEL, id))
    }

    fun answer(id: String, yes: Boolean) {
        val meetup = _state.value.known.firstOrNull { it.id == id } ?: return
        enqueue(MeetupOp(MeetupOp.Kind.ANSWER, id, rev = meetup.rev, answer = if (yes) Meetup.YES else Meetup.NO))
    }

    /** Sends what waits, oldest first. Without a connection it throws, and everything stays for the next time. */
    suspend fun send(api: TeamApi, m: TeamMembership): TeamSnapshot? {
        registerPush(api, m)
        var latest: TeamSnapshot? = null
        while (true) {
            val op = _state.value.waiting.firstOrNull() ?: return latest
            try {
                val snapshot = when (op.kind) {
                    MeetupOp.Kind.SAVE -> api.saveMeetup(m, op.meetup!!)
                    MeetupOp.Kind.CANCEL -> api.cancelMeetup(m, op.id)
                    MeetupOp.Kind.ANSWER -> api.answerMeetup(m, op.id, op.rev, op.answer)
                }
                latest = snapshot
                // What the service now knows comes first: otherwise it would vanish from the screen for a moment.
                received(snapshot)
                update { s -> s.copy(waiting = s.waiting.filterNot { it == op }) }
            } catch (e: TeamApiException) {
                if (e.problem != TeamProblem.FAILED) throw e
                // Refused for good. Only worth a word when the person did it themselves and it was not already over.
                if (op.kind == MeetupOp.Kind.SAVE || op.answer != null) _refused.value = true
                update { s -> s.copy(waiting = s.waiting.filterNot { it == op }) }
            }
        }
    }

    private suspend fun registerPush(api: TeamApi, m: TeamMembership) {
        val address = pushAddress() ?: return
        val key = "${m.code}/${m.memberId}/${address.lang}/${address.tz}/${address.token}".hashCode().toString()
        val s = _state.value
        if (s.pushKey == key && clock() - s.pushAt < PUSH_AGAIN_MS) return
        val works = try {
            api.registerPush(m, address)
        } catch (e: TeamApiException) {
            when (e.problem) {
                TeamProblem.NOT_MEMBER -> throw e
                TeamProblem.FAILED -> false // A service from before push messages.
                else -> return // Next time. It must not hold up the positions.
            }
        }
        update { it.copy(pushKey = key, pushAt = clock(), pushWorks = works) }
    }

    /** Takes over what the service says and tells what is new since the last time, also if the app was closed since. */
    fun received(snapshot: TeamSnapshot) {
        val before = _state.value
        val me = snapshot.me
        val old = if (before.me == me) before.known.associateBy { it.id } else emptyMap()
        val now = snapshot.now
        val news = buildList {
            for (m in snapshot.meetups) {
                val known = old[m.id]
                if (m.by == me) {
                    if (known == null || m.cancelled) continue
                    for (p in m.people) {
                        val was = known.person(p.id)?.answer.orEmpty()
                        if (p.answer.isNotEmpty() && p.answer != was) add(MeetupNews.Answered(m, p.id, p.answer == Meetup.YES))
                    }
                    continue
                }
                val mine = m.person(me) ?: continue
                when {
                    m.cancelled -> if (known != null && !known.cancelled && mine.answer != Meetup.NO) add(MeetupNews.Cancelled(m))
                    known == null -> if (mine.answer.isEmpty()) add(MeetupNews.Invited(m))
                    m.rev > known.rev && mine.answer != Meetup.NO -> add(MeetupNews.Changed(m))
                }
            }
            // No longer asked, or the team removed it: for this phone that is the same as cancelled.
            val still = snapshot.meetups.map { it.id }.toSet()
            for (m in old.values) {
                if (m.id !in still && m.by != me && !m.cancelled && now < m.at && m.person(me)?.answer != Meetup.NO) {
                    add(MeetupNews.Cancelled(m.copy(cancelled = true)))
                }
            }
        }
        update { s ->
            val arrived = snapshot.meetups.filter { m -> m.by != me && (m.person(me)?.seen ?: m.rev) < m.rev }
                .filter { m -> s.waiting.none { it.id == m.id && it.kind == MeetupOp.Kind.ANSWER && it.rev >= m.rev } }
                .map { MeetupOp(MeetupOp.Kind.ANSWER, it.id, rev = it.rev) }
            val waiting = (if (s.me == me || s.me.isEmpty()) s.waiting else emptyList())
                // An answer that waits also tells that it has arrived, so it takes over the newer version.
                .map { op ->
                    val rev = snapshot.meetups.firstOrNull { it.id == op.id }?.rev ?: op.rev
                    if (op.kind == MeetupOp.Kind.ANSWER && op.answer == null) op.copy(rev = rev) else op
                }
            s.copy(
                me = me,
                known = snapshot.meetups,
                waiting = waiting + arrived.filter { a -> waiting.none { it.id == a.id && it.kind == a.kind } },
                names = snapshot.members.associate { it.id to it.name },
            )
        }
        val state = _state.value
        news.forEach { onNews(it, state) }
    }

    /** Out of the team: nothing is left to go to. */
    fun clear() = update { MeetupState() }

    /** For what has changed on the phone itself, such as a restart that dropped the alarms. */
    fun remindAgain() = onReminders(_state.value)

    companion object {
        /** How long before the time the first reminder rings. */
        const val REMIND_BEFORE_MS = 15 * 60_000L

        /** The service forgets addresses that never come back. */
        private const val PUSH_AGAIN_MS = 7 * 24 * 60 * 60_000L
    }
}
