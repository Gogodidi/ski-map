import Foundation

// Strings for the resorts list, download sheet, settings, tab bar and recording banner
// (design/STRINGS.md, R2 2027-01-01). Format strings use String(format:) with the
// placeholders listed in STRINGS.md; numbers and sizes are formatted before substitution.
extension AppStrings {
    // MARK: Tab bar

    /// tab.resorts. Named `tabResortsTitle` because `tabResorts` already exists with the old text ("雪場 3D").
    var tabResortsTitle: String { t("雪場", "スキー場", "Resorts", "Stations") }

    // MARK: Resorts list

    var listTitle: String { t("雪場", "スキー場", "Resorts", "Stations") }
    var listSearchPrompt: String { t("搜尋雪場或地區", "スキー場・エリアを検索", "Search resorts or regions", "Station ou région") }
    var listSectionTrip: String { t("本次行程", "今回の旅行", "This Trip", "Ce séjour") }
    /// %d total, %d downloaded.
    var listFooterCount: String { t("共 %d 個雪場・已下載 %d 個", "全%d件・ダウンロード済み%d件", "%d resorts · %d downloaded", "%d stations · %d téléchargées") }
    var listOfflineReady: String { t("可離線使用", "オフラインで使用可", "Offline ready", "Dispo hors ligne") }
    /// %@ size.
    var listUpdateStatus: String { t("有新版・%@", "更新あり・%@", "Update available · %@", "Mise à jour disponible · %@") }
    var listUpdateButton: String { t("更新", "更新", "Update", "Mettre à jour") }
    /// %@ size.
    var listDownloadSize: String { t("下載 %@", "ダウンロード %@", "Download %@", "Télécharger %@") }
    /// %d percent.
    var listDownloadingPercent: String { t("下載中 %d%%", "ダウンロード中 %d%%", "Downloading %d%%", "Téléchargement %d%%") }
    var listExtracting: String { t("解壓縮中…", "展開中…", "Extracting…", "Décompression…") }
    var listDownloadFailed: String { t("下載失敗", "ダウンロードに失敗しました", "Download failed", "Échec du téléchargement") }
    /// %@ distance.
    var listDistanceAway: String { t("距離 %@", "現在地から %@", "%@ away", "à %@") }
    /// %@ resort name.
    var listDeleteConfirm: String {
        t("刪除「%@」的離線圖資以釋放空間？", "「%@」のオフラインマップを削除しますか？", "Delete the offline map for %@ to free up storage?", "Supprimer la carte hors ligne de %@ pour libérer de la place ?")
    }
    var listNoResultsHint: String { t("試試雪場英文名或地區名。", "英語名やエリア名でもお試しください。", "Try the English name or a region.", "Essayez le nom anglais ou une région.") }
    var listClearSearch: String { t("清除搜尋", "検索をクリア", "Clear Search", "Effacer la recherche") }

    // MARK: Resorts list order

    var sortTitle: String { t("排序方式", "並べ替え", "Sort By", "Trier par") }

    func sortModeName(_ mode: ResortSortMode) -> String {
        switch mode {
        case .region: return t("地區", "エリア", "Region", "Région")
        case .recent: return t("近期看過", "最近見た順", "Recently Viewed", "Vues récemment")
        case .nearest: return t("離我最近", "近い順", "Nearest", "Les plus proches")
        case .downloaded: return t("已下載優先", "ダウンロード済み優先", "Downloaded First", "Téléchargées d’abord")
        case .name: return t("名稱", "名前", "Name", "Nom")
        case .verticalDrop: return t("落差最大", "標高差が大きい順", "Biggest Vertical Drop", "Plus grand dénivelé")
        }
    }

    var sortSectionRecent: String { t("近期看過", "最近見たスキー場", "Recently Viewed", "Vues récemment") }
    var sortSectionOthers: String { t("其他雪場", "その他のスキー場", "Other Resorts", "Autres stations") }
    var sortSectionDownloaded: String { t("已下載", "ダウンロード済み", "Downloaded", "Téléchargées") }
    var sortSectionNotDownloaded: String { t("未下載", "未ダウンロード", "Not Downloaded", "Non téléchargées") }
    /// %@ elevation difference.
    var sortVerticalDrop: String { t("落差 %@", "標高差 %@", "%@ drop", "Dénivelé %@") }
    var sortRecentEmpty: String {
        t("打開過 3D 地圖的雪場會排在這裡。", "3Dマップを開いたスキー場がここに並びます。", "Resorts whose 3D map you open will show up here.", "Les stations dont vous ouvrez la carte 3D apparaîtront ici.")
    }
    var sortLocationNeeded: String {
        t(
            "需要你的位置，才能依距離排序。請在「設定」允許使用位置。",
            "近い順に並べるには現在地が必要です。「設定」で位置情報を許可してください。",
            "Your location is needed to sort by distance. Allow location access in Settings.",
            "Votre position est nécessaire pour trier par distance. Autorisez-la dans Réglages."
        )
    }
    var sortLocating: String { t("正在取得你的位置…", "現在地を取得中…", "Getting your location…", "Recherche de votre position…") }
    var sortOpenSettings: String { t("開啟設定", "設定を開く", "Open Settings", "Ouvrir Réglages") }

    // MARK: Hero card and download sheet

    /// %@ size.
    var heroDownloadAndOpen: String { t("下載並開啟（%@）", "ダウンロードして開く（%@）", "Download & Open (%@)", "Télécharger et ouvrir (%@)") }
    var downloadNote: String {
        t("下載後沒有網路也能開啟 3D 地圖。", "ダウンロードすると、電波がなくても3Dマップを開けます。", "Once downloaded, the 3D map opens without a connection.", "Une fois téléchargée, la carte 3D s’ouvre sans connexion.")
    }
    func packDownloadError(_ error: Error) -> String {
        if let error = error as? PackDownloadError {
            switch error {
            case .checksumMismatch:
                return t("下載的檔案不完整，或雪場圖資正在更新。請稍後再試。",
                         "ファイルが不完全か、マップが更新中です。しばらくしてからもう一度お試しください。",
                         "The file is incomplete, or this map is being updated. Try again later.",
                         "Le fichier est incomplet, ou cette carte est en cours de mise à jour. Réessayez plus tard.")
            case .notInManifest, .invalidRequest:
                return t("目前沒有這個雪場的離線圖資。",
                         "このスキー場のオフラインマップは現在ありません。",
                         "There is no offline map for this resort right now.",
                         "Il n’y a pas de carte hors ligne pour cette station pour l’instant.")
            case .http:
                return t("圖資伺服器暫時無法使用。請稍後再試。",
                         "マップのサーバーを利用できません。しばらくしてからもう一度お試しください。",
                         "The map server is unavailable. Try again later.",
                         "Le serveur de cartes est indisponible. Réessayez plus tard.")
            }
        }
        if error is URLError {
            return t("網路連線中斷。請確認網路後再試。",
                     "接続が切れました。通信環境を確認して、もう一度お試しください。",
                     "The connection was lost. Check your network and try again.",
                     "La connexion a été perdue. Vérifiez le réseau et réessayez.")
        }
        if (error as? CocoaError)?.code == .fileWriteOutOfSpace {
            return t("iPhone 儲存空間不足。請清出空間後再試。",
                     "iPhoneの空き容量が足りません。空きを作ってからもう一度お試しください。",
                     "Your iPhone is out of storage. Free up some space and try again.",
                     "L’iPhone n’a plus de place. Libérez-en un peu et réessayez.")
        }
        return t("無法儲存圖資。請再試一次。",
                 "マップを保存できませんでした。もう一度お試しください。",
                 "The map couldn't be saved. Try again.",
                 "La carte n’a pas pu être enregistrée. Réessayez.")
    }
    /// %@ downloaded, %@ total, %d percent.
    var downloadProgress: String { t("下載中 %@ / %@（%d%%）", "ダウンロード中 %@ / %@（%d%%）", "Downloading %@ of %@ (%d%%)", "Téléchargement : %@ sur %@ (%d%%)") }

    // MARK: Settings

    var settingsGeneral: String { t("一般", "一般", "General", "Général") }
    var settingsLanguageSystem: String { t("跟隨系統", "システムに従う", "System Default", "Langue du téléphone") }
    var settingsMetric: String { t("公制（m、km）", "メートル法（m・km）", "Metric (m, km)", "Métriques (m, km)") }
    var settingsImperial: String { t("英制（ft、mi）", "ヤード・ポンド法（ft・mi）", "Imperial (ft, mi)", "Impériales (ft, mi)") }
    var settingsPowerStandard: String { t("標準", "標準", "Standard", "Standard") }
    var settingsPowerStandardNote: String { t("定位最準，較耗電", "高精度、電池消費は多め", "Most accurate, uses more battery", "Le plus précis, use plus de batterie") }
    var settingsPowerSaver: String { t("省電", "省電力", "Battery Saver", "Économie") }
    var settingsPowerSaverNote: String { t("延長續航，軌跡較粗略", "電池が長持ち、軌跡は粗め", "Longer battery life, less detailed track", "La batterie dure plus longtemps, trace moins détaillée") }
    var settingsPacksCount: String { t("已下載雪場", "ダウンロード済み", "Downloaded Resorts", "Stations téléchargées") }
    /// %@ version, %@ build.
    var updateBuild: String { t("版本 %@（組建 %@）", "バージョン %@（ビルド %@）", "Version %@ (build %@)", "Version %@ (build %@)") }

    // MARK: VoiceOver

    var a11ySettings: String { t("設定", "設定", "Settings", "Réglages") }
    var a11yBackcountry: String { t("野雪區", "バックカントリー", "Backcountry", "Hors-piste") }
    /// %@ card summary.
    var a11yTripCard: String { t("本次行程，%@", "今回の旅行、%@", "This trip, %@", "Ce séjour, %@") }
    /// %@ resort name, %@ size.
    var a11yDownloadResort: String { t("下載 %@，%@", "%@をダウンロード、%@", "Download %@, %@", "Télécharger %@, %@") }
    /// %@ resort name.
    var a11yCancelDownload: String { t("取消下載 %@", "%@のダウンロードを中止", "Cancel download of %@", "Annuler le téléchargement de %@") }
    /// %@ resort name.
    var a11yRetryDownload: String { t("重新下載 %@", "%@を再ダウンロード", "Retry download of %@", "Réessayer le téléchargement de %@") }
    /// %@ resort name.
    var a11yDownloadDone: String { t("%@ 下載完成", "%@のダウンロードが完了しました", "%@ downloaded", "%@ : téléchargement terminé") }
    /// %@ resort name.
    var a11yDownloadFailed: String { t("%@ 下載失敗", "%@のダウンロードに失敗しました", "%@ download failed", "%@ : échec du téléchargement") }
    var a11yOpenRecords: String { t("前往紀錄", "記録を開く", "Opens Records", "Ouvre Activités") }
}
