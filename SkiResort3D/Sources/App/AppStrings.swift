import Foundation

enum AppLanguage: String, CaseIterable, Codable, Identifiable {
    case system
    case zhTW = "zh-TW"
    case ja
    case en

    var id: String { rawValue }

    var resolvedCode: String {
        switch self {
        case .zhTW: return "zh-TW"
        case .ja: return "ja"
        case .en: return "en"
        case .system:
            let preferred = Locale.preferredLanguages.first?.lowercased() ?? "en"
            if preferred.hasPrefix("zh") { return "zh-TW" }
            if preferred.hasPrefix("ja") { return "ja" }
            return "en"
        }
    }

    var displayName: String {
        switch self {
        case .system: return "System"
        case .zhTW: return "繁體中文"
        case .ja: return "日本語"
        case .en: return "English"
        }
    }
}

enum UnitSystem: String, CaseIterable, Codable, Identifiable {
    case metric
    case imperial

    var id: String { rawValue }
}

struct AppStrings {
    let languageCode: String

    init(language: AppLanguage) {
        self.languageCode = language.resolvedCode
    }

    init(code: String) {
        self.languageCode = code
    }

    private func t(_ zh: String, _ ja: String, _ en: String) -> String {
        switch languageCode {
        case "zh-TW": return zh
        case "ja": return ja
        default: return en
        }
    }

    // Tabs
    var tabResorts: String { t("雪場 3D", "ゲレンデ3D", "Resorts 3D") }
    var tabExplore: String { t("探索規劃", "探索・計画", "Explore") }
    var tabRecords: String { t("紀錄", "記録", "Records") }
    var tabTeam: String { t("團隊", "チーム", "Team") }

    // Resorts list
    var searchPlaceholder: String { t("搜尋雪場、地區或 BC 區域", "スキー場・エリア・BCを検索", "Search resorts, areas, or BC zones") }
    var nearestResort: String { t("最近雪場", "最寄りのスキー場", "Nearest Resort") }
    var backcountryBadge: String { "BC" }
    var offlineReady: String { t("已離線", "オフライン可", "Offline") }
    var downloadable: String { t("可下載", "DL可", "Download") }
    var updateAvailable: String { t("可更新", "更新あり", "Update") }
    var deletePack: String { t("刪除圖資", "削除", "Delete") }
    var confirmDeletePack: String { t("確定要刪除此雪場的離線圖資以釋放空間？", "このオフラインマップを削除しますか？", "Delete this offline resort pack to free storage?") }
    var cancel: String { t("取消", "キャンセル", "Cancel") }
    var confirm: String { t("確定", "OK", "OK") }
    var close: String { t("關閉", "閉じる", "Close") }
    var retry: String { t("重試", "再試行", "Retry") }
    var open3D: String { t("開啟 3D 地圖", "3Dマップを開く", "Open 3D Map") }
    var downloadAndOpen: String { t("下載並開啟", "DLして開く", "Download & Open") }
    var updatePack: String { t("更新圖資", "マップを更新", "Update Pack") }
    var downloading: String { t("下載中...", "ダウンロード中...", "Downloading...") }
    var extracting: String { t("解壓縮中...", "展開中...", "Extracting...") }
    var packDownloadTitle: String { t("下載離線 3D 圖資", "オフライン3Dマップ", "Offline 3D Map Pack") }
    var noResults: String { t("找不到符合的雪場", "該当するスキー場がありません", "No matching resorts") }
    var resortCountSuffix: String { t("座雪場", "件", "resorts") }

    // Explore / 3D Viewer
    var back: String { t("返回", "戻る", "Back") }
    var gpsActive: String { t("GPS 定位中", "GPS測位中", "GPS Active") }
    var gpsWaiting: String { t("等待 GPS", "GPS待機中", "Waiting GPS") }
    var replayTitle: String { t("3D 軌跡重播", "3Dリプレイ", "3D Replay") }

    // Recording & Records
    var skiMode: String { t("滑雪", "スキー", "Ski") }
    var hikeMode: String { t("登山", "登山", "Hike") }
    var startRecording: String { t("開始紀錄", "記録開始", "Start") }
    var pauseRecording: String { t("暫停", "一時停止", "Pause") }
    var resumeRecording: String { t("繼續", "再開", "Resume") }
    var stopRecording: String { t("結束並儲存", "停止・保存", "Stop & Save") }
    var recordingActive: String { t("紀錄中", "記録中", "Recording") }
    var recordingPaused: String { t("已暫停", "一時停止中", "Paused") }
    var savedTracks: String { t("已儲存軌跡", "保存済みトラック", "Saved Tracks") }
    var noTracks: String { t("尚未有任何 GPS 紀錄", "保存された記録はありません", "No recorded tracks yet") }
    var exportGpx: String { t("匯出 GPX", "GPX出力", "Export GPX") }
    var deleteTrack: String { t("刪除軌跡", "削除", "Delete Track") }
    var play3DReplay: String { t("3D 重播", "3D再生", "3D Replay") }
    var distance: String { t("距離", "距離", "Distance") }
    var verticalDrop: String { t("滑行落差", "滑走標高差", "Vertical Drop") }
    var runs: String { t("趟數", "本数", "Runs") }
    var maxSpeed: String { t("最高速度", "最高速度", "Max Speed") }
    var avgSpeed: String { t("平均速度", "平均速度", "Avg Speed") }
    var duration: String { t("時間", "時間", "Duration") }
    var ascent: String { t("爬升", "累積上昇", "Ascent") }
    var descent: String { t("下降", "累積下降", "Descent") }
    var elevationRange: String { t("海拔範圍", "標高範囲", "Elevation") }
    var segments: String { t("分段明細", "セグメント", "Segments") }

    // Segment labels
    func segmentLabel(_ kind: String) -> String {
        switch kind {
        case "run": return t("滑行", "滑走", "Run")
        case "lift": return t("纜車", "リフト", "Lift")
        case "walk": return t("步行", "歩行", "Walk")
        case "moving": return t("行進", "移動", "Moving")
        case "rest": return t("休息", "休憩", "Rest")
        default: return t("停留", "待機", "Idle")
        }
    }

    // Team placeholder
    var teamPhase2Title: String { t("團隊功能（Phase 2 開發中）", "チーム機能（Phase 2）", "Team Features (Phase 2)") }
    var teamPhase2Body: String {
        t(
            "Phase 1 已完成 81 座離線 3D 雪場、MapLibre 探索、GPS/氣壓計雙模式紀錄、DEM 高程修正與 3D 軌跡重播。團隊即時位置、QR 加入、AR 山峰識別、BLE 安全繩與 SOS 將於 Phase 2 陸續移植。",
            "Phase 1 では81スキー場の3Dオフラインマップ、探索、GPS/気圧計記録、DEM補正、3D再生に対応しています。チーム共有・AR・BLE・SOSはPhase 2で実装予定です。",
            "Phase 1 includes all 81 offline 3D ski resorts, Explore MapLibre planning, dual-mode GPS/barometer recording, DEM correction, and 3D replay. Team sharing, QR join, AR peak finder, BLE safety rope, and SOS are scheduled for Phase 2."
        )
    }

    // Settings & Updates
    var settings: String { t("設定", "設定", "Settings") }
    var language: String { t("語言", "言語", "Language") }
    var units: String { t("單位", "単位", "Units") }
    var metric: String { t("公制 (m / km)", "メートル法 (m / km)", "Metric (m / km)") }
    var imperial: String { t("英制 (ft / mi)", "ヤード・ポンド法 (ft / mi)", "Imperial (ft / mi)") }
    var powerMode: String { t("GPS 省電模式", "GPS省電力モード", "GPS Power Mode") }
    var powerStandard: String { t("標準 (高精準)", "標準（高精度）", "Standard (High Accuracy)") }
    var powerSaver: String { t("省電 (延長續航)", "省電力", "Battery Saver") }
    var offlineStorage: String { t("離線圖資空間", "オフライン容量", "Offline Storage") }
    var appVersion: String { t("版本資訊", "バージョン", "Version") }
    var checkUpdate: String { t("檢查更新", "更新を確認", "Check for Updates") }
    var upToDate: String { t("目前已是最新版本", "最新バージョンです", "You're up to date") }
    var updateFoundTitle: String { t("發現新版本", "新しいバージョン", "Update Available") }
    var openReleasePage: String { t("前往下載", "ダウンロードを開く", "Open Release") }
    var skipVersion: String { t("略過此版本", "スキップ", "Skip") }
    var later: String { t("稍後", "あとで", "Later") }
}

enum UnitFormatter {
    static func formatDistance(_ meters: Double, units: UnitSystem) -> String {
        switch units {
        case .metric:
            if meters >= 1000 {
                return String(format: "%.2f km", meters / 1000.0)
            }
            return String(format: "%.0f m", meters)
        case .imperial:
            let miles = meters / 1609.344
            if miles >= 0.25 {
                return String(format: "%.2f mi", miles)
            }
            return String(format: "%.0f ft", meters * 3.28084)
        }
    }

    static func formatElevation(_ meters: Double, units: UnitSystem) -> String {
        switch units {
        case .metric:
            return String(format: "%.0f m", meters)
        case .imperial:
            return String(format: "%.0f ft", meters * 3.28084)
        }
    }

    static func formatSpeed(_ kmh: Double, units: UnitSystem) -> String {
        switch units {
        case .metric:
            return String(format: "%.1f km/h", kmh)
        case .imperial:
            return String(format: "%.1f mph", kmh * 0.621371)
        }
    }

    static func formatDuration(_ seconds: Int64) -> String {
        let clamped = max(0, seconds)
        let h = clamped / 3600
        let m = (clamped % 3600) / 60
        let s = clamped % 60
        if h > 0 {
            return String(format: "%d:%02d:%02d", h, m, s)
        }
        return String(format: "%02d:%02d", m, s)
    }

    static func formatBytes(_ bytes: Int64) -> String {
        let mb = Double(bytes) / (1024.0 * 1024.0)
        if mb >= 1024.0 {
            return String(format: "%.2f GB", mb / 1024.0)
        }
        return String(format: "%.1f MB", mb)
    }
}
