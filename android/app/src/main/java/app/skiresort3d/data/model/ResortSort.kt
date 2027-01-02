package app.skiresort3d.data.model

import java.text.Collator
import java.util.Locale

/** How the resorts list is ordered. Storage values are shared with iOS. */
enum class ResortSortMode(val storageValue: String) {
    REGION("region"),
    RECENT("recent"),
    NEAREST("nearest"),
    DOWNLOADED("downloaded"),
    NAME("name"),
    VERTICAL_DROP("verticalDrop");

    companion object {
        fun fromStorage(value: String?): ResortSortMode =
            entries.firstOrNull { it.storageValue == value } ?: REGION
    }
}

/** The resorts whose map was opened, newest first. */
object RecentResorts {
    const val LIMIT = 20

    fun add(ids: List<String>, id: String): List<String> = (listOf(id) + (ids - id)).take(LIMIT)

    fun encode(ids: List<String>): String = ids.joinToString(",")

    fun decode(value: String?): List<String> = value.orEmpty().split(',').filter { it.isNotBlank() }.distinct()
}

data class SortedResort(
    val resort: ResortItem,
    val prefecture: PrefectureItem,
)

data class SortedResortSection(
    val kind: Kind,
    val resorts: List<SortedResort>,
) {
    enum class Kind { RECENT, OTHERS, DOWNLOADED, NOT_DOWNLOADED, ALL }
}

val ResortItem.verticalDropM: Double get() = topEle - botEle

/**
 * Orders the resorts for every mode except [ResortSortMode.REGION], which keeps the region groups.
 * [groups] is in region order, and ties keep that order. Empty sections are left out.
 */
fun sortResorts(
    groups: List<PrefectureGroup>,
    mode: ResortSortMode,
    recentIds: List<String>,
    distanceByResortId: Map<String, Double>,
    localeCode: String,
): List<SortedResortSection> {
    val all = groups.flatMap { group -> group.resorts.map { SortedResort(it, group.prefecture) } }
    val sections = when (mode) {
        ResortSortMode.RECENT -> {
            val rank = recentIds.withIndex().associate { (index, id) -> id to index }
            val (recent, others) = all.partition { it.resort.id in rank }
            listOf(
                SortedResortSection(SortedResortSection.Kind.RECENT, recent.sortedBy { rank.getValue(it.resort.id) }),
                SortedResortSection(SortedResortSection.Kind.OTHERS, others),
            )
        }
        ResortSortMode.DOWNLOADED -> {
            val (downloaded, others) = all.partition { it.resort.packBundled }
            listOf(
                SortedResortSection(SortedResortSection.Kind.DOWNLOADED, downloaded),
                SortedResortSection(SortedResortSection.Kind.NOT_DOWNLOADED, others),
            )
        }
        ResortSortMode.NEAREST -> listOf(
            SortedResortSection(
                SortedResortSection.Kind.ALL,
                all.sortedBy { distanceByResortId[it.resort.id] ?: Double.MAX_VALUE },
            ),
        )
        ResortSortMode.NAME -> {
            val collator = Collator.getInstance(Locale.forLanguageTag(localeCode))
            listOf(
                SortedResortSection(
                    SortedResortSection.Kind.ALL,
                    all.sortedWith { a, b ->
                        collator.compare(a.resort.displayName(localeCode), b.resort.displayName(localeCode))
                    },
                ),
            )
        }
        ResortSortMode.VERTICAL_DROP -> listOf(
            SortedResortSection(SortedResortSection.Kind.ALL, all.sortedByDescending { it.resort.verticalDropM }),
        )
        ResortSortMode.REGION -> listOf(SortedResortSection(SortedResortSection.Kind.ALL, all))
    }
    return sections.filter { it.resorts.isNotEmpty() }
}
