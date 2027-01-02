package app.skiresort3d

import app.skiresort3d.data.model.PrefectureGroup
import app.skiresort3d.data.model.PrefectureItem
import app.skiresort3d.data.model.RecentResorts
import app.skiresort3d.data.model.ResortItem
import app.skiresort3d.data.model.ResortSortMode
import app.skiresort3d.data.model.SortedResortSection.Kind
import app.skiresort3d.data.model.sortResorts
import app.skiresort3d.ui.resorts.resortSortStringsFor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ResortSortTest {
    private fun resort(id: String, region: String, bottom: Double, top: Double, offline: Boolean = false) = ResortItem(
        id = id, nameZh = id, nameJa = id, nameEn = id, regionName = region, imagePath = "", routeCount = 0,
        packUrl = "", packBundled = offline, lat = 0.0, lon = 0.0, botEle = bottom, midEle = 0.0, topEle = top,
    )

    private fun group(region: String, order: Int, vararg resorts: ResortItem) =
        PrefectureGroup(PrefectureItem(region, region, region, "", "", "", order), resorts.toList())

    private val groups = listOf(
        group("A", 0, resort("rusutsu", "A", 400.0, 994.0), resort("Niseko", "A", 250.0, 1200.0, offline = true)),
        group("B", 1, resort("hakuba", "B", 760.0, 1831.0), resort("appi", "B", 500.0, 1094.0, offline = true)),
    )

    private fun order(
        mode: ResortSortMode,
        recent: List<String> = emptyList(),
        distances: Map<String, Double> = emptyMap(),
    ) = sortResorts(groups, mode, recent, distances, "en").map { s -> s.kind to s.resorts.map { it.resort.id } }

    @Test
    fun recentComesFirstNewestFirstAndOthersKeepRegionOrder() {
        assertEquals(
            listOf(Kind.RECENT to listOf("hakuba", "rusutsu"), Kind.OTHERS to listOf("Niseko", "appi")),
            order(ResortSortMode.RECENT, recent = listOf("hakuba", "removed-resort", "rusutsu")),
        )
        assertEquals(listOf(Kind.OTHERS), order(ResortSortMode.RECENT).map { it.first })
    }

    @Test
    fun otherOrders() {
        assertEquals(
            listOf(Kind.DOWNLOADED to listOf("Niseko", "appi"), Kind.NOT_DOWNLOADED to listOf("rusutsu", "hakuba")),
            order(ResortSortMode.DOWNLOADED),
        )
        assertEquals(listOf(Kind.ALL to listOf("appi", "hakuba", "Niseko", "rusutsu")), order(ResortSortMode.NAME))
        // rusutsu and appi both drop 594 m and keep the region order.
        assertEquals(
            listOf(Kind.ALL to listOf("hakuba", "Niseko", "rusutsu", "appi")),
            order(ResortSortMode.VERTICAL_DROP),
        )
        val distances = mapOf("rusutsu" to 30.0, "Niseko" to 5.0, "hakuba" to 900.0, "appi" to 200.0)
        assertEquals(
            listOf(Kind.ALL to listOf("Niseko", "rusutsu", "appi", "hakuba")),
            order(ResortSortMode.NEAREST, distances = distances),
        )
        assertEquals(
            listOf(Kind.ALL to listOf("rusutsu", "Niseko", "hakuba", "appi")),
            order(ResortSortMode.NEAREST),
        )
    }

    @Test
    fun recentListMovesRepeatsToTheFrontAndIsCapped() {
        assertEquals(listOf("b", "a", "c"), RecentResorts.add(listOf("a", "b", "c"), "b"))
        val full = (1..RecentResorts.LIMIT).map { "r$it" }
        assertEquals(listOf("new") + full.dropLast(1), RecentResorts.add(full, "new"))
        assertEquals(listOf("b", "a"), RecentResorts.decode(RecentResorts.encode(listOf("b", "a"))))
        assertTrue(RecentResorts.decode(null).isEmpty())
        assertTrue(RecentResorts.decode("").isEmpty())
    }

    @Test
    fun savedModesRoundTripAndUnknownFallsBackToRegion() {
        ResortSortMode.entries.forEach { assertEquals(it, ResortSortMode.fromStorage(it.storageValue)) }
        assertEquals(ResortSortMode.REGION, ResortSortMode.fromStorage(null))
        assertEquals(ResortSortMode.REGION, ResortSortMode.fromStorage("future"))
    }

    @Test
    fun everyLanguageNamesEveryModeAndSection() {
        listOf("zh-TW", "ja", "en", "fr").forEach { locale ->
            val strings = resortSortStringsFor(locale)
            assertEquals(ResortSortMode.entries.toSet(), strings.modes.keys)
            assertEquals(Kind.entries.toSet(), strings.sections.keys)
        }
    }
}
