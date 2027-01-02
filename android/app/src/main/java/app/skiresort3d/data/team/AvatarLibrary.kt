package app.skiresort3d.data.team

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.util.LruCache
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** The pictures in /avatars/library, shared with the iPhone app. Bundled, so they work without a connection. */
@Serializable
class AvatarLibrary(
    val backgrounds: List<String>,
    val categories: List<Category>,
    val pictures: List<Picture>,
) {
    @Serializable
    class Category(val id: String, val zh: String, val ja: String, val en: String, val fr: String, val pictures: List<String>) {
        fun title(localeCode: String) = pick(localeCode, zh, ja, en, fr)
    }

    /** [k] holds more search words, in all four languages. */
    @Serializable
    class Picture(val id: String, val zh: String, val ja: String, val en: String, val fr: String, val k: String) {
        fun name(localeCode: String) = pick(localeCode, zh, ja, en, fr)

        internal val haystack: String get() = " $zh $ja $en $fr $k".lowercase().replace('-', ' ')
    }

    private val byId by lazy { pictures.associateBy { it.id } }

    fun name(id: String, localeCode: String): String = byId[id]?.name(localeCode) ?: id

    /** Every word must match: Latin words from their start, others anywhere. */
    fun search(text: String): List<Picture> {
        val words = text.lowercase().split(Regex("[\\s\\-]+")).filter { it.isNotEmpty() }
        if (words.isEmpty()) return emptyList()
        return pictures.filter { picture ->
            val haystack = picture.haystack
            words.all { word -> haystack.contains(if (word.all { it.code < 128 }) " $word" else word) }
        }
    }

    /** Soft colors only: the last ones in the list are strong, and for people who choose them. */
    fun suggestedBackground(id: String): String = backgrounds.take(8).let { soft -> soft[id.sumOf { it.code } % soft.size] }

    /** Something friendly to start with, so that nobody is left without a picture. */
    fun randomPicture(): String? = categories.firstOrNull { it.id == "animals" }?.pictures?.take(24)?.randomOrNull()

    companion object {
        private const val FOLDER = "avatars"
        private val json = Json { ignoreUnknownKeys = true }
        private val images = LruCache<String, Bitmap>(160)

        @Volatile private var loaded: AvatarLibrary? = null

        fun parse(text: String): AvatarLibrary = json.decodeFromString(serializer(), text)

        fun get(context: Context): AvatarLibrary = loaded ?: runCatching {
            context.assets.open("$FOLDER/index.json").bufferedReader().use { parse(it.readText()) }
        }.getOrElse { AvatarLibrary(listOf("#BDE0FE"), emptyList(), emptyList()) }.also { loaded = it }

        fun cachedImage(id: String): Bitmap? = images.get(id)

        fun image(context: Context, id: String): Bitmap? = images.get(id) ?: runCatching {
            context.assets.open("$FOLDER/$id.webp").use(BitmapFactory::decodeStream)
        }.getOrNull()?.also { images.put(id, it) }

        private fun pick(localeCode: String, zh: String, ja: String, en: String, fr: String) = when {
            localeCode.startsWith("zh") -> zh
            localeCode.startsWith("ja") -> ja
            localeCode.startsWith("fr") -> fr
            else -> en
        }
    }
}

/** Drawn as a photo: teammates with an older version, the map and the service need nothing new. */
fun TeamProfile.withPicture(context: Context, id: String, background: String? = null): TeamProfile {
    val color = background ?: AvatarLibrary.get(context).suggestedBackground(id)
    val image = AvatarLibrary.image(context, id) ?: return this
    val drawn = TeamPhoto.encode(image, background = Color.parseColor(color)) ?: return this
    return TeamProfile(name, "", drawn, id, color)
}
