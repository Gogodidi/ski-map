package app.skiresort3d.data.safety

import app.skiresort3d.data.geo.GeoUtils
import app.skiresort3d.data.model.ResortItem

data class ResortEmergencyInfo(
    val resortId: String?,
    val patrolLabel: String?,
    val patrolPhone: String?,
    val emergencyPhone: String = "119",
    /** Null where one number reaches every service, as 112 does in France. */
    val policePhone: String? = "110",
    /** Further numbers to offer, as label to phone. */
    val otherContacts: List<Pair<String, String>> = emptyList(),
)

/**
 * Curated ski patrol / rescue directory for major Japanese ski resorts and the French ones.
 * Japanese resorts always fall back to the national emergency numbers (119 / 110)
 * when no resort-specific patrol phone number is available.
 *
 * NOTE: Verify patrol numbers with local resort announcements each season.
 */
object ResortEmergencyDirectory {
    private val patrolByResortId: Map<String, Pair<String, String>> = mapOf(
        "niseko-united" to ("Niseko Patrol (Grand Hirafu)" to "+81-136-22-0109"),
        "rusutsu" to ("Rusutsu Ski Patrol" to "+81-136-46-3331"),
        "furano" to ("Furano Ski Patrol" to "+81-167-22-1111"),
        "kiroro" to ("Kiroro Ski Patrol" to "+81-135-34-7111"),
        "hoshino-tomamu" to ("Tomamu Resort Patrol" to "+81-167-58-1111"),
        "sapporo-teine" to ("Sapporo Teine Patrol" to "+81-11-682-6000"),
        "sapporo-kokusai" to ("Sapporo Kokusai Patrol" to "+81-11-598-4511"),
        "kamui-ski-links" to ("Kamui Ski Links" to "+81-166-72-2311"),
        "sahoro" to ("Sahoro Resort Patrol" to "+81-156-64-4121"),
        "hakuba-happo-one" to ("Happo-One Patrol" to "+81-261-72-3280"),
        "hakuba-goryu-47" to ("Hakuba Goryu / 47 Patrol" to "+81-261-75-2101"),
        "tsugaike" to ("Tsugaike Kogen Patrol" to "+81-261-83-2255"),
        "hakuba-iwatake" to ("Hakuba Iwatake Patrol" to "+81-261-72-2474"),
        "hakuba-cortina" to ("Hakuba Cortina Patrol" to "+81-261-82-2236"),
        "hakuba-norikura" to ("Hakuba Norikura Patrol" to "+81-261-82-2821"),
        "nozawa-onsen" to ("Nozawa Onsen Patrol" to "+81-269-85-3166"),
        "shiga-kogen" to ("Shiga Kogen Rescue" to "+81-269-34-2404"),
        "shiga-yokoteyama" to ("Yokoteyama Ski Patrol" to "+81-269-34-2600"),
        "myoko" to ("Myoko Akakura / Suginohara" to "+81-255-87-2125"),
        "madarao" to ("Madarao Kogen Patrol" to "+81-269-64-3214"),
        "karuizawa-prince" to ("Karuizawa Prince Patrol" to "+81-267-42-5588"),
        "naeba" to ("Naeba Ski Patrol" to "+81-25-789-4117"),
        "yuzawa-snow-link" to ("GALA / Ishiuchi Patrol" to "+81-25-785-6543"),
        "zao-onsen" to ("Zao Onsen Patrol" to "+81-23-694-9328"),
        "appi-kogen" to ("Appi Kogen Patrol" to "+81-195-73-5111"),
        "geto-kogen" to ("Geto Kogen Patrol" to "+81-197-65-9000"),
        "lotte-arai" to ("Lotte Arai Patrol" to "+81-255-75-1100"),
        "nekoma-mountain" to ("Nekoma Mountain Patrol" to "+81-242-74-5000"),
    )

    /**
     * France, and the Swiss side of Portes du Soleil: 112 reaches every rescue service. The further
     * numbers are the ones the lift companies publish, each for its own side. Every French resort
     * belongs here, also without a number of its own, or it would show the Japanese ones.
     */
    private val frenchPatrols: Map<String, List<Pair<String, String>>> = mapOf(
        "paradiski" to listOf(
            "Les Arcs / Peisey-Vallandry" to "+33479078566",
            "La Plagne" to "+33479096760",
        ),
        "trois-vallees" to listOf(
            "Courchevel" to "+33479089900",
            "Méribel" to "+33479086532",
            "Les Menuires / Saint-Martin" to "+33479006447",
            "Val Thorens" to "+33479000180",
        ),
        "tignes-val-disere" to listOf(
            "Tignes" to "+33479063200",
            "Val d'Isère" to "+33479060210",
        ),
        "portes-du-soleil" to listOf(
            "Avoriaz" to "+33450741113",
            "Morzine" to "+33450798455",
            "Les Gets" to "+33450797222",
            "Châtel" to "+33450733599",
        ),
        "chamonix" to emptyList(),
        "grand-massif" to listOf(
            "Flaine" to "+33450908058",
            "Les Carroz" to "+33450900042",
            "Morillon / Samoëns / Sixt" to "+33450344205",
        ),
        "alpe-dhuez" to listOf("Alpe d'Huez" to "+33476803738"),
        "les-2-alpes" to listOf("Les 2 Alpes" to "+33476797502"),
        "serre-chevalier" to listOf("Serre Chevalier" to "+33492255565"),
    )

    /**
     * Whose numbers to show. Where the phone is wins over the map that happens to be open: someone in
     * Hokkaido who is looking at Les Arcs needs 119, not 112.
     */
    fun resortIdFor(location: Pair<Double, Double>?, openResortId: String?, resorts: List<ResortItem>): String? =
        location?.let { (lat, lon) ->
            GeoUtils.findNearestResorts(lat, lon, resorts, limit = 1).firstOrNull()?.takeIf { it.distanceKm <= NEAR_RESORT_KM }
        }?.resort?.id ?: openResortId

    private const val NEAR_RESORT_KM = 100.0

    fun lookup(resortId: String?): ResortEmergencyInfo {
        val id = resortId?.trim()?.lowercase()
        frenchPatrols[id]?.let { patrols ->
            return ResortEmergencyInfo(
                resortId = id,
                patrolLabel = patrols.firstOrNull()?.first,
                patrolPhone = patrols.firstOrNull()?.second,
                emergencyPhone = "112",
                policePhone = null,
                otherContacts = patrols.drop(1),
            )
        }
        val entry = id?.let { patrolByResortId[it] }
        return ResortEmergencyInfo(
            resortId = resortId,
            patrolLabel = entry?.first,
            patrolPhone = entry?.second,
            emergencyPhone = "119",
            policePhone = "110",
            // No resort and no position: the rider may be in either country, so offer both
            otherContacts = if (resortId.isNullOrBlank()) listOf("France / EU" to "112") else emptyList(),
        )
    }

    fun allPatrolResortIds(): Set<String> = patrolByResortId.keys
}
