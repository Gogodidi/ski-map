package app.skiresort3d.ui.safety

/** Wording for a safety watch that only reminds its owner: without Firebase no position leaves the phone. */
data class WatchTimerStrings(
    val title: String,
    val subtitle: String,
    val start: String,
    val started: String,
    val active: String,
    val finished: String,
    val delete: String,
)

fun watchTimerStringsFor(localeCode: String): WatchTimerStrings = when {
    localeCode.startsWith("ja") -> WatchTimerStrings(
        title = "見守りタイマー",
        subtitle = "下山予定の15分前にこのスマートフォンでお知らせします。家族に位置は送られません。",
        start = "タイマーを開始",
        started = "見守りタイマーを開始しました",
        active = "タイマー作動中",
        finished = "無事に下山しました。タイマーを終了しました",
        delete = "タイマーを取り消す",
    )
    localeCode.startsWith("en") -> WatchTimerStrings(
        title = "Safety timer",
        subtitle = "This phone reminds you 15 minutes before your planned return. Your family is not sent your location.",
        start = "Start timer",
        started = "Safety timer started",
        active = "Timer running",
        finished = "Marked as safely back. Timer ended",
        delete = "Cancel timer",
    )
    else -> WatchTimerStrings(
        title = "留守計時",
        subtitle = "預計收工前 15 分鐘，這支手機會提醒你。不會把位置傳給家人。",
        start = "開始計時",
        started = "已開始留守計時",
        active = "計時中",
        finished = "已標記為平安下山，計時結束",
        delete = "取消計時",
    )
}
