package app.skiresort3d.data.team

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.media.ExifInterface
import android.net.Uri
import android.util.Base64
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.ByteArrayOutputStream

/** What the person shows to teammates. Stays on this phone until they create or join a team. */
class TeamProfile(
    val name: String = "",
    /** One emoji, used when there is no photo. */
    val emoji: String = "",
    /** Square JPEG made by [TeamPhoto.prepare]. */
    val photo: ByteArray? = null,
    /** The library picture that [photo] was drawn from, to show it as chosen. */
    val picture: String? = null,
    val pictureBackground: String? = null,
) {
    val hasAvatar: Boolean get() = photo != null || emoji.isNotEmpty()

    fun withName(name: String) = TeamProfile(name, emoji, photo, picture, pictureBackground)

    override fun equals(other: Any?): Boolean =
        other is TeamProfile && name == other.name && emoji == other.emoji && photo.contentEquals(other.photo) &&
            picture == other.picture && pictureBackground == other.pictureBackground

    override fun hashCode(): Int = (name.hashCode() * 31 + emoji.hashCode()) * 31 + photo.contentHashCode()

    companion object {
        const val MAX_NAME_LENGTH = 24
    }
}

/** A teammate's emoji or photo. */
class TeamAvatar(val emoji: String, val photo: ByteArray?) {
    /** What the map draws: a JPEG data URL, an emoji, or null for a plain dot. */
    val forMap: String? by lazy {
        photo?.let { "data:image/jpeg;base64," + java.util.Base64.getEncoder().encodeToString(it) }
            ?: emoji.ifBlank { null }
    }
}

object TeamPhoto {
    private const val SIDE = 192
    private const val MAX_BYTES = 48 * 1024

    /** Square, small, and redrawn: the original's metadata, such as where it was taken, is not kept. */
    fun prepare(context: Context, uri: Uri): ByteArray? = runCatching {
        val resolver = context.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        val shortSide = minOf(bounds.outWidth, bounds.outHeight)
        if (shortSide <= 0) return null
        val options = BitmapFactory.Options().apply {
            inSampleSize = Integer.highestOneBit((shortSide / SIDE).coerceAtLeast(1))
        }
        val source = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) } ?: return null
        val degrees = resolver.openInputStream(uri)?.use {
            when (ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                else -> 0f
            }
        } ?: 0f
        encode(source, degrees)
    }.getOrNull()

    fun encode(source: Bitmap, degrees: Float = 0f, background: Int = Color.WHITE): ByteArray? {
        val square = Bitmap.createBitmap(SIDE, SIDE, Bitmap.Config.ARGB_8888)
        val scale = SIDE.toFloat() / minOf(source.width, source.height)
        val matrix = Matrix().apply {
            postTranslate(-source.width / 2f, -source.height / 2f)
            postRotate(degrees)
            postScale(scale, scale)
            postTranslate(SIDE / 2f, SIDE / 2f)
        }
        Canvas(square).apply {
            drawColor(background)
            drawBitmap(source, matrix, Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG))
        }
        for (quality in listOf(80, 60, 40, 20)) {
            val out = ByteArrayOutputStream()
            square.compress(Bitmap.CompressFormat.JPEG, quality, out)
            if (out.size() <= MAX_BYTES) return out.toByteArray()
        }
        return null
    }
}

/**
 * This phone's place in a team. The token is the only proof of membership.
 * [code] is the team's address on the service: the invite code can change later, this does not.
 */
data class TeamMembership(val code: String, val memberId: String, val token: String)

interface TeamStorage {
    var membership: TeamMembership?

    /** The code to invite others with, as last seen. */
    var inviteCode: String
    var profile: TeamProfile

    /** My last position may be on the service and must be deleted once sharing is off. */
    var positionSent: Boolean

    /** The person's own switch: off means that recording shares nothing. */
    var sharesWhileRecording: Boolean

    /** My call for help ends by itself at this time. 0 without one. */
    var sosUntilMs: Long

    /** The teammates' calls for help that this phone has alerted about, and when each began. */
    var toldCalls: Map<String, Long>
    var rope: TeamRope?
}

/** App-private and left out of backups (see backup_rules.xml), so another phone never acts as this one. */
class DeviceTeamStorage(context: Context) : TeamStorage {
    private val prefs = context.applicationContext.getSharedPreferences("team_v1", Context.MODE_PRIVATE)

    override var membership: TeamMembership?
        get() {
            val code = prefs.getString("code", null) ?: return null
            val id = prefs.getString("memberId", null) ?: return null
            val token = prefs.getString("token", null) ?: return null
            return TeamMembership(code, id, token)
        }
        set(value) = prefs.edit()
            .putString("code", value?.code)
            .putString("memberId", value?.memberId)
            .putString("token", value?.token)
            .apply()

    override var inviteCode: String
        get() = prefs.getString("inviteCode", "").orEmpty()
        set(value) = prefs.edit().putString("inviteCode", value).apply()

    override var profile: TeamProfile
        get() = TeamProfile(
            name = prefs.getString("name", "").orEmpty(),
            emoji = prefs.getString("emoji", "").orEmpty(),
            photo = prefs.getString("photo", null)?.let { Base64.decode(it, Base64.NO_WRAP) },
            picture = prefs.getString("picture", null),
            pictureBackground = prefs.getString("pictureBackground", null),
        )
        set(value) = prefs.edit()
            .putString("name", value.name)
            .putString("emoji", value.emoji)
            .putString("photo", value.photo?.let { Base64.encodeToString(it, Base64.NO_WRAP) })
            .putString("picture", value.picture)
            .putString("pictureBackground", value.pictureBackground)
            .apply()

    override var positionSent: Boolean
        get() = prefs.getBoolean("positionSent", false)
        set(value) = prefs.edit().putBoolean("positionSent", value).apply()

    override var sharesWhileRecording: Boolean
        get() = prefs.getBoolean("sharesWhileRecording", true)
        set(value) = prefs.edit().putBoolean("sharesWhileRecording", value).apply()

    override var sosUntilMs: Long
        get() = prefs.getLong("sosUntil", 0L)
        set(value) = prefs.edit().putLong("sosUntil", value).apply()

    override var toldCalls: Map<String, Long>
        get() = prefs.getString("toldCalls", null)?.let { runCatching { Json.decodeFromString<Map<String, Long>>(it) }.getOrNull() }.orEmpty()
        set(value) = prefs.edit().putString("toldCalls", Json.encodeToString(value)).apply()

    override var rope: TeamRope?
        get() = prefs.getString("rope", null)?.let { runCatching { Json.decodeFromString<TeamRope>(it) }.getOrNull() }
        set(value) = prefs.edit().putString("rope", value?.let { Json.encodeToString(it) }).apply()
}
