package app.skiresort3d.ui.resorts

import app.skiresort3d.data.model.ResortSortMode
import app.skiresort3d.data.model.SortedResortSection

data class ResortSortStrings(
    val sortBy: String,
    val modes: Map<ResortSortMode, String>,
    val sections: Map<SortedResortSection.Kind, String>,
    val verticalDrop: (String) -> String,
    val recentEmpty: String,
    val locationNeeded: String,
    val useLocation: String,
)

fun resortSortStringsFor(localeCode: String): ResortSortStrings = when {
    localeCode.startsWith("ja") -> ResortSortStrings(
        sortBy = "並べ替え",
        modes = mapOf(
            ResortSortMode.REGION to "エリア",
            ResortSortMode.RECENT to "最近見た順",
            ResortSortMode.NEAREST to "近い順",
            ResortSortMode.DOWNLOADED to "ダウンロード済み優先",
            ResortSortMode.NAME to "名前",
            ResortSortMode.VERTICAL_DROP to "標高差が大きい順",
        ),
        sections = mapOf(
            SortedResortSection.Kind.RECENT to "最近見たスキー場",
            SortedResortSection.Kind.OTHERS to "その他のスキー場",
            SortedResortSection.Kind.DOWNLOADED to "ダウンロード済み",
            SortedResortSection.Kind.NOT_DOWNLOADED to "未ダウンロード",
            SortedResortSection.Kind.ALL to "すべてのスキー場",
        ),
        verticalDrop = { "標高差 $it" },
        recentEmpty = "3Dマップを開いたスキー場がここに並びます。",
        locationNeeded = "近い順に並べるには現在地が必要です。",
        useLocation = "現在地を取得",
    )
    localeCode.startsWith("fr") -> ResortSortStrings(
        sortBy = "Trier par",
        modes = mapOf(
            ResortSortMode.REGION to "Région",
            ResortSortMode.RECENT to "Vues récemment",
            ResortSortMode.NEAREST to "Les plus proches",
            ResortSortMode.DOWNLOADED to "Téléchargées d’abord",
            ResortSortMode.NAME to "Nom",
            ResortSortMode.VERTICAL_DROP to "Plus grand dénivelé",
        ),
        sections = mapOf(
            SortedResortSection.Kind.RECENT to "Vues récemment",
            SortedResortSection.Kind.OTHERS to "Autres stations",
            SortedResortSection.Kind.DOWNLOADED to "Téléchargées",
            SortedResortSection.Kind.NOT_DOWNLOADED to "Non téléchargées",
            SortedResortSection.Kind.ALL to "Toutes les stations",
        ),
        verticalDrop = { "Dénivelé $it" },
        recentEmpty = "Les stations dont vous ouvrez la carte 3D apparaîtront ici.",
        locationNeeded = "Votre position est nécessaire pour trier par distance.",
        useLocation = "Utiliser ma position",
    )
    localeCode.startsWith("en") -> ResortSortStrings(
        sortBy = "Sort by",
        modes = mapOf(
            ResortSortMode.REGION to "Region",
            ResortSortMode.RECENT to "Recently viewed",
            ResortSortMode.NEAREST to "Nearest",
            ResortSortMode.DOWNLOADED to "Downloaded first",
            ResortSortMode.NAME to "Name",
            ResortSortMode.VERTICAL_DROP to "Biggest vertical drop",
        ),
        sections = mapOf(
            SortedResortSection.Kind.RECENT to "Recently viewed",
            SortedResortSection.Kind.OTHERS to "Other resorts",
            SortedResortSection.Kind.DOWNLOADED to "Downloaded",
            SortedResortSection.Kind.NOT_DOWNLOADED to "Not downloaded",
            SortedResortSection.Kind.ALL to "All resorts",
        ),
        verticalDrop = { "$it drop" },
        recentEmpty = "Resorts whose 3D map you open will show up here.",
        locationNeeded = "Your location is needed to sort by distance.",
        useLocation = "Use my location",
    )
    else -> ResortSortStrings(
        sortBy = "排序方式",
        modes = mapOf(
            ResortSortMode.REGION to "地區",
            ResortSortMode.RECENT to "近期看過",
            ResortSortMode.NEAREST to "離我最近",
            ResortSortMode.DOWNLOADED to "已下載優先",
            ResortSortMode.NAME to "名稱",
            ResortSortMode.VERTICAL_DROP to "落差最大",
        ),
        sections = mapOf(
            SortedResortSection.Kind.RECENT to "近期看過",
            SortedResortSection.Kind.OTHERS to "其他雪場",
            SortedResortSection.Kind.DOWNLOADED to "已下載",
            SortedResortSection.Kind.NOT_DOWNLOADED to "未下載",
            SortedResortSection.Kind.ALL to "全部雪場",
        ),
        verticalDrop = { "落差 $it" },
        recentEmpty = "打開過 3D 地圖的雪場會排在這裡。",
        locationNeeded = "需要你的位置，才能依距離排序。",
        useLocation = "取得位置",
    )
}
