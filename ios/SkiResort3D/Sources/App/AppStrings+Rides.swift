import Foundation

// Run-by-run analysis of a ski day. Same words as Android's ui/i18n/RideStrings.kt.
extension AppStrings {
    private var usesLatinText: Bool { languageCode != "zh-TW" && languageCode != "ja" }

    var rideRunsTitle: String { t("每一趟", "1本ごとの記録", "Run by run", "Toutes les descentes") }
    func rideRunName(_ n: Int) -> String { String(format: t("第 %d 趟", "%d本目", "Run %d", "Descente %d"), n) }
    func rideDayDrop(_ value: String) -> String { String(format: t("落差 %@", "標高差 %@", "%@ drop", "Dénivelé %@"), value) }
    func rideDayTopSpeed(_ value: String) -> String { String(format: t("最快 %@", "最速 %@", "top %@", "max %@"), value) }
    var rideTimelineTitle: String { t("一天的起伏", "1日の標高", "Your day", "Votre journée") }
    var rideTimelineHint: String {
        t("點一下彩色線段，看那一趟", "色の付いた線をタップすると、その1本を表示", "Tap a colored stretch to open that run", "Touchez une partie colorée pour ouvrir cette descente")
    }
    var rideLift: String { t("纜車", "リフト", "Lift", "Remontée") }
    func rideRest(minutes: Int64) -> String {
        String(format: t("休息 %lld 分鐘", "休憩 %lld分", "Break, %lld min", "Pause, %lld min"), minutes)
    }
    var rideFastest: String { t("最快", "最速", "Fastest", "La plus rapide") }
    var rideLongest: String { t("最長", "最長", "Longest", "La plus longue") }
    var rideBiggestDrop: String { t("落差最大", "標高差最大", "Biggest drop", "Plus grand dénivelé") }
    var rideReplayRun: String { t("重播這一趟", "この1本を再生", "Replay this run", "Revoir cette descente") }
    var rideReplayDay: String { t("重播整天", "1日を再生", "Replay the day", "Revoir la journée") }
    var rideRouteTitle: String { t("路線和速度", "ルートと速度", "Route and speed", "Tracé et vitesse") }
    var rideSlow: String { t("慢", "遅い", "Slow", "Lent") }
    var rideDrop: String { t("落差", "標高差", "Drop", "Dénivelé") }
    var rideMoving: String { t("滑行", "滑走", "Moving", "En mouvement") }
    var rideStopped: String { t("停留", "停止", "Stopped", "À l’arrêt") }
    var rideAvgSlope: String { t("平均坡度", "平均斜度", "Avg slope", "Pente moy.") }
    var rideMaxSlope: String { t("最陡", "最大斜度", "Steepest", "Pente max") }
    var rideStartElevation: String { t("起點海拔", "スタート標高", "Start elevation", "Altitude de départ") }
    var rideEndElevation: String { t("終點海拔", "ゴール標高", "End elevation", "Altitude d’arrivée") }
    var rideSkiTime: String { t("滑行時間", "滑走時間", "Ski time", "Temps de ski") }
    var rideLiftTime: String { t("纜車時間", "リフト時間", "Lift time", "Temps de remontée") }
    var ridePistesTitle: String { t("滑過的雪道", "滑ったコース", "Pistes", "Pistes") }
    var rideOtherGround: String { t("雪道外或未命名", "コース外・名称なし", "Off piste or unnamed", "Hors-piste ou sans nom") }
    var rideTurnsTitle: String { t("轉彎", "ターン", "Turns", "Virages") }
    var rideLeftTurns: String { t("左彎", "左ターン", "Left", "À gauche") }
    var rideRightTurns: String { t("右彎", "右ターン", "Right", "À droite") }
    func rideTurnCount(_ n: Int) -> String {
        String(format: t("%d 次", "%d回", n == 1 ? "%d turn" : "%d turns", n < 2 ? "%d virage" : "%d virages"), n)
    }
    /// Seconds per turn and degrees turned, both averages.
    func rideTurnAverage(_ seconds: String, _ degrees: Int) -> String {
        String(format: t("平均 %@ 秒，轉 %d°", "平均 %@秒、%d°", "%@ s and %d° on average", "%@ s et %d° en moyenne"), seconds, degrees)
    }
    func rideTurnRhythm(_ seconds: String) -> String {
        String(format: t("平均每 %@ 秒轉一個彎", "平均 %@秒に1ターン", "One turn every %@ s on average", "Un virage toutes les %@ s en moyenne"), seconds)
    }
    var rideTurnsNote: String {
        t(
            "由手機的動作推算，還沒有用實際滑雪校正，請當參考。",
            "スマホの動きからの推定です。実際の滑走での調整はまだなので、目安としてご覧ください。",
            "Estimated from the movement of your phone and not yet checked against real skiing. Take it as a guide.",
            "Estimé d’après les mouvements du téléphone, pas encore vérifié en conditions réelles. C’est une indication."
        )
    }
    var rideExportMotion: String { t("匯出感測器資料", "センサーデータを書き出す", "Export sensor data", "Exporter les données des capteurs") }
    var rideOffPiste: String { t("雪道外", "コース外", "Off piste", "Hors-piste") }
    func rideUnnamed(_ color: String) -> String {
        String(format: t("未命名的%@", "名称なし（%@）", "Unnamed %@", "%@ sans nom"), color)
    }
    var ridePrevious: String { t("上一趟", "前の1本", "Previous run", "Descente précédente") }
    var rideNext: String { t("下一趟", "次の1本", "Next run", "Descente suivante") }
    var rideAnalyzing: String { t("正在分析每一趟…", "1本ごとに分析中…", "Analyzing each run…", "Analyse de chaque descente…") }
    var rideNoRuns: String {
        t("這筆紀錄沒有找到滑行。", "この記録に滑走は見つかりませんでした。", "No runs found in this recording.", "Aucune descente trouvée dans cet enregistrement.")
    }

    /// Name of a piste color: "藍線" / "ブルー" / "blue piste".
    func ridePisteColor(_ difficulty: String?) -> String {
        switch PisteTone(difficulty) {
        case .green: return t("綠線", "グリーン", "green piste", "piste verte")
        case .blue: return t("藍線", "ブルー", "blue piste", "piste bleue")
        case .red: return t("紅線", "レッド", "red piste", "piste rouge")
        case .black: return t("黑線", "ブラック", "black piste", "piste noire")
        case .other: return t("雪道", "コース", "piste", "piste")
        }
    }

    /// Piste names, or the piste color when the map has no name for it.
    func ridePlace(_ run: RideLeg) -> String {
        if !run.pisteNames.isEmpty { return run.pisteNames.joined(separator: usesLatinText ? " · " : "・") }
        return run.pistes.isEmpty ? rideOffPiste : rideUnnamed(ridePisteColor(run.mainDifficulty))
    }

    /// What stands out about this run on this day; nothing when there is only one.
    func rideMarks(_ run: RideLeg, in analysis: RideAnalysis) -> [String] {
        guard analysis.runs.count > 1 else { return [] }
        var marks: [String] = []
        if analysis.fastest == run { marks.append(rideFastest) }
        if analysis.biggestDrop == run { marks.append(rideBiggestDrop) }
        if analysis.longest == run { marks.append(rideLongest) }
        return marks
    }
}

/// The four piste colors used in Europe, from the difficulty in the map data.
enum PisteTone {
    case green, blue, red, black, other

    init(_ difficulty: String?) {
        switch difficulty {
        case "novice", "green", "easy": self = .green
        case "blue": self = .blue
        case "intermediate", "red": self = .red
        case "advanced", "expert", "extreme", "black": self = .black
        default: self = .other
        }
    }
}
