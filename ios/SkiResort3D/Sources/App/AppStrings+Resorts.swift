import Foundation

// Strings for the resorts list, download sheet, settings, tab bar and recording banner
// (design/STRINGS.md, R2 2027-01-01). Format strings use String(format:) with the
// placeholders listed in STRINGS.md; numbers and sizes are formatted before substitution.
extension AppStrings {
    // MARK: Tab bar

    /// tab.resorts. Named `tabResortsTitle` because `tabResorts` already exists with the old text ("雪場 3D").
    var tabResortsTitle: String { t("雪場", "スキー場", "Resorts") }

    // MARK: Resorts list

    var listTitle: String { t("雪場", "スキー場", "Resorts") }
    var listSearchPrompt: String { t("搜尋雪場或地區", "スキー場・エリアを検索", "Search resorts or regions") }
    var listSectionTrip: String { t("本次行程", "今回の旅行", "This Trip") }
    /// %d total, %d downloaded.
    var listFooterCount: String { t("共 %d 個雪場・已下載 %d 個", "全%d件・ダウンロード済み%d件", "%d resorts · %d downloaded") }
    var listOfflineReady: String { t("可離線使用", "オフラインで使用可", "Offline ready") }
    /// %@ size.
    var listUpdateStatus: String { t("有新版・%@", "更新あり・%@", "Update available · %@") }
    var listUpdateButton: String { t("更新", "更新", "Update") }
    /// %@ size.
    var listDownloadSize: String { t("下載 %@", "ダウンロード %@", "Download %@") }
    /// %d percent.
    var listDownloadingPercent: String { t("下載中 %d%%", "ダウンロード中 %d%%", "Downloading %d%%") }
    var listExtracting: String { t("解壓縮中…", "展開中…", "Extracting…") }
    var listDownloadFailed: String { t("下載失敗", "ダウンロードに失敗しました", "Download failed") }
    /// %@ distance.
    var listDistanceAway: String { t("距離 %@", "現在地から %@", "%@ away") }
    /// %@ resort name.
    var listDeleteConfirm: String {
        t("刪除「%@」的離線圖資以釋放空間？", "「%@」のオフラインマップを削除しますか？", "Delete the offline map for %@ to free up storage?")
    }
    var listNoResultsHint: String { t("試試雪場英文名或地區名。", "英語名やエリア名でもお試しください。", "Try the English name or a region.") }
    var listClearSearch: String { t("清除搜尋", "検索をクリア", "Clear Search") }

    // MARK: Resorts list order

    var sortTitle: String { t("排序方式", "並べ替え", "Sort By") }

    func sortModeName(_ mode: ResortSortMode) -> String {
        switch mode {
        case .region: return t("地區", "エリア", "Region")
        case .recent: return t("近期看過", "最近見た順", "Recently Viewed")
        case .nearest: return t("離我最近", "近い順", "Nearest")
        case .downloaded: return t("已下載優先", "ダウンロード済み優先", "Downloaded First")
        case .name: return t("名稱", "名前", "Name")
        case .verticalDrop: return t("落差最大", "標高差が大きい順", "Biggest Vertical Drop")
        }
    }

    var sortSectionRecent: String { t("近期看過", "最近見たスキー場", "Recently Viewed") }
    var sortSectionOthers: String { t("其他雪場", "その他のスキー場", "Other Resorts") }
    var sortSectionDownloaded: String { t("已下載", "ダウンロード済み", "Downloaded") }
    var sortSectionNotDownloaded: String { t("未下載", "未ダウンロード", "Not Downloaded") }
    /// %@ elevation difference.
    var sortVerticalDrop: String { t("落差 %@", "標高差 %@", "%@ drop") }
    var sortRecentEmpty: String {
        t("打開過 3D 地圖的雪場會排在這裡。", "3Dマップを開いたスキー場がここに並びます。", "Resorts whose 3D map you open will show up here.")
    }
    var sortLocationNeeded: String {
        t(
            "需要你的位置，才能依距離排序。請在「設定」允許使用位置。",
            "近い順に並べるには現在地が必要です。「設定」で位置情報を許可してください。",
            "Your location is needed to sort by distance. Allow location access in Settings."
        )
    }
    var sortLocating: String { t("正在取得你的位置…", "現在地を取得中…", "Getting your location…") }
    var sortOpenSettings: String { t("開啟設定", "設定を開く", "Open Settings") }

    // MARK: Hero card and download sheet

    /// %@ size.
    var heroDownloadAndOpen: String { t("下載並開啟（%@）", "ダウンロードして開く（%@）", "Download & Open (%@)") }
    var downloadNote: String {
        t("下載後沒有網路也能開啟 3D 地圖。", "ダウンロードすると、電波がなくても3Dマップを開けます。", "Once downloaded, the 3D map opens without a connection.")
    }
    func packDownloadError(_ error: Error) -> String {
        if let error = error as? PackDownloadError {
            switch error {
            case .checksumMismatch:
                return t("下載的檔案不完整，或雪場圖資正在更新。請稍後再試。",
                         "ファイルが不完全か、マップが更新中です。しばらくしてからもう一度お試しください。",
                         "The file is incomplete, or this map is being updated. Try again later.")
            case .notInManifest, .invalidRequest:
                return t("目前沒有這個雪場的離線圖資。",
                         "このスキー場のオフラインマップは現在ありません。",
                         "There is no offline map for this resort right now.")
            case .http:
                return t("圖資伺服器暫時無法使用。請稍後再試。",
                         "マップのサーバーを利用できません。しばらくしてからもう一度お試しください。",
                         "The map server is unavailable. Try again later.")
            }
        }
        if error is URLError {
            return t("網路連線中斷。請確認網路後再試。",
                     "接続が切れました。通信環境を確認して、もう一度お試しください。",
                     "The connection was lost. Check your network and try again.")
        }
        if (error as? CocoaError)?.code == .fileWriteOutOfSpace {
            return t("iPhone 儲存空間不足。請清出空間後再試。",
                     "iPhoneの空き容量が足りません。空きを作ってからもう一度お試しください。",
                     "Your iPhone is out of storage. Free up some space and try again.")
        }
        return t("無法儲存圖資。請再試一次。",
                 "マップを保存できませんでした。もう一度お試しください。",
                 "The map couldn't be saved. Try again.")
    }
    /// %@ downloaded, %@ total, %d percent.
    var downloadProgress: String { t("下載中 %@ / %@（%d%%）", "ダウンロード中 %@ / %@（%d%%）", "Downloading %@ of %@ (%d%%)") }

    // MARK: Settings

    var settingsGeneral: String { t("一般", "一般", "General") }
    var settingsLanguageSystem: String { t("跟隨系統", "システムに従う", "System Default") }
    var settingsMetric: String { t("公制（m、km）", "メートル法（m・km）", "Metric (m, km)") }
    var settingsImperial: String { t("英制（ft、mi）", "ヤード・ポンド法（ft・mi）", "Imperial (ft, mi)") }
    var settingsPowerStandard: String { t("標準", "標準", "Standard") }
    var settingsPowerStandardNote: String { t("定位最準，較耗電", "高精度、電池消費は多め", "Most accurate, uses more battery") }
    var settingsPowerSaver: String { t("省電", "省電力", "Battery Saver") }
    var settingsPowerSaverNote: String { t("延長續航，軌跡較粗略", "電池が長持ち、軌跡は粗め", "Longer battery life, less detailed track") }
    var settingsPacksCount: String { t("已下載雪場", "ダウンロード済み", "Downloaded Resorts") }
    var settingsAdvanced: String { t("進階", "詳細設定", "Advanced") }
    var settingsTeamServer: String { t("團隊伺服器", "チームサーバー", "Team Server") }
    var settingsServerURL: String { t("資料庫網址", "データベースURL", "Database URL") }
    var settingsServerToken: String { t("驗證權杖（選填）", "認証トークン（任意）", "Auth Token (optional)") }
    var settingsServerFooter: String {
        t(
            "跨平台隊伍共享用的 Firebase Realtime Database。不清楚請保持空白。",
            "チーム共有用の Firebase Realtime Database です。不明な場合は空欄のままにしてください。",
            "Firebase Realtime Database for cross-platform team sharing. Leave blank if unsure."
        )
    }
    /// %@ version, %@ build.
    var updateBuild: String { t("版本 %@（組建 %@）", "バージョン %@（ビルド %@）", "Version %@ (build %@)") }

    // MARK: VoiceOver

    var a11ySettings: String { t("設定", "設定", "Settings") }
    var a11yBackcountry: String { t("野雪區", "バックカントリー", "Backcountry") }
    /// %@ card summary.
    var a11yTripCard: String { t("本次行程，%@", "今回の旅行、%@", "This trip, %@") }
    /// %@ resort name, %@ size.
    var a11yDownloadResort: String { t("下載 %@，%@", "%@をダウンロード、%@", "Download %@, %@") }
    /// %@ resort name.
    var a11yCancelDownload: String { t("取消下載 %@", "%@のダウンロードを中止", "Cancel download of %@") }
    /// %@ resort name.
    var a11yRetryDownload: String { t("重新下載 %@", "%@を再ダウンロード", "Retry download of %@") }
    /// %@ resort name.
    var a11yDownloadDone: String { t("%@ 下載完成", "%@のダウンロードが完了しました", "%@ downloaded") }
    /// %@ resort name.
    var a11yDownloadFailed: String { t("%@ 下載失敗", "%@のダウンロードに失敗しました", "%@ download failed") }
    var a11yOpenRecords: String { t("前往紀錄", "記録を開く", "Opens Records") }
}
