import Foundation

// Strings for Explore, Records, day detail and charts, Team, BLE, safety watch, SOS,
// ski plan panel, navigation hint, replay controls and AR (design/STRINGS.md, R2 2027-01-01).
// Property names are the STRINGS.md keys in camelCase. Three keys would collide with an
// existing property of a different meaning (`plan.title`, `ble.title`, `ble.noPeers`), so
// they carry an `R2` suffix; the old properties stay for any other caller.
extension AppStrings {
    // MARK: records.*

    var recordsImportFile: String { t("匯入 GPX／TCX／FIT", "GPX・TCX・FITを読み込む", "Import GPX/TCX/FIT") }
    var recordsSpeedNow: String { t("速度", "速度", "Speed") }
    var recordsElevationNow: String { t("海拔", "標高", "Elevation") }
    var recordsStopConfirm: String { t("結束並儲存這次紀錄？", "この記録を停止して保存しますか？", "Stop and save this recording?") }
    var recordsKeepRecording: String { t("繼續紀錄", "記録を続ける", "Keep Recording") }
    var recordsTracksSection: String { t("軌跡", "トラック", "Tracks") }
    var recordsEmptyTitle: String { t("還沒有紀錄", "まだ記録がありません", "No recordings yet") }
    var recordsEmptyBody: String {
        t(
            "上山前按「開始紀錄」，或匯入 GPX／TCX／FIT 檔。",
            "滑る前に「記録開始」をタップするか、GPX・TCX・FITファイルを読み込んでください。",
            "Tap Start before you head up, or import a GPX, TCX or FIT file."
        )
    }
    func recordsRunsCount(_ count: Int) -> String {
        if languageCode != "zh-TW" && languageCode != "ja" && count == 1 { return "1 run" }
        return String(format: t("%d 趟", "%d本", "%d runs"), count)
    }
    var recordsImportErrorTitle: String { t("無法匯入", "読み込めませんでした", "Couldn't Import") }
    var recordsAlreadyImported: String { t("這份紀錄已經有了", "この記録はすでにあります", "You Already Have This Record") }
    var recordsDeleteTrackConfirm: String {
        t("刪除這筆軌跡？刪除後無法復原。", "このトラックを削除しますか？元に戻せません。", "Delete this track? This can't be undone.")
    }
    var recordsDeleteRoute: String { t("刪除路線", "ルートを削除", "Delete Route") }
    var recordsDeleteRouteConfirm: String { t("刪除這條路線？", "このルートを削除しますか？", "Delete this route?") }

    // MARK: detail.*

    var detailSpeedChart: String { t("速度", "速度", "Speed") }
    func detailAvgValue(_ value: String) -> String { String(format: t("平均 %@", "平均 %@", "Avg %@"), value) }
    var detailSegments: String { t("分段", "区間", "Segments") }
    var detailExportPreparing: String { t("準備中…", "準備中…", "Preparing…") }

    // MARK: team.*

    var teamSafetyTitle: String { t("安全工具", "安全ツール", "Safety") }
    var teamArTitle: String { t("AR 找山", "AR 山座同定", "AR Peak Finder") }
    func teamWatchRemaining(_ time: String) -> String {
        String(format: t("留守中・剩 %@", "見守り中・残り%@", "Active · %@ left"), time)
    }
    var teamSharingTitle: String { t("隊伍位置共享", "チーム位置共有", "Team Location Sharing") }
    var teamInviteCode: String { t("邀請碼", "招待コード", "Invite Code") }
    var teamJoinDivider: String { t("或用邀請碼加入", "または招待コードで参加", "Or join with an invite code") }
    var teamLeaderTag: String { t("隊長", "リーダー", "Leader") }
    var teamLeaveTeam: String { t("離開隊伍", "チームを退出", "Leave Team") }
    func teamLeaveConfirm(_ teamName: String) -> String {
        String(
            format: t(
                "離開「%@」？隊友將看不到你的位置。",
                "「%@」から退出しますか？メンバーにあなたの位置が表示されなくなります。",
                "Leave %@? Your teammates will no longer see your location."
            ),
            teamName
        )
    }
    var teamQrInvalid: String { t("這不是 Gogo Ski Map 的邀請 QR。", "Gogo Ski Map の招待QRではありません。", "This isn't a Gogo Ski Map invite QR code.") }

    // MARK: ble.*

    var bleTitleR2: String { t("BLE 安全繩", "BLE セーフティロープ", "BLE Safety Rope") }
    var bleOfflineTag: String { t("離線可用", "オフライン", "Offline") }
    var bleStateIdle: String { t("未啟動", "停止中", "Off") }
    var bleStateStopped: String { t("已停止", "停止", "Stopped") }
    var bleStateScanning: String { t("掃描中", "スキャン中", "Scanning") }
    var bleStatePoweredOn: String { t("藍牙已開啟", "Bluetooth オン", "Bluetooth On") }
    var bleStatePoweredOff: String { t("藍牙已關閉", "Bluetooth オフ", "Bluetooth Off") }
    var bleStateUnauthorized: String { t("未允許使用藍牙", "Bluetooth が許可されていません", "Bluetooth Not Allowed") }
    var bleStateUnavailable: String { t("無法使用藍牙", "Bluetooth を使用できません", "Bluetooth Unavailable") }
    var bleStateSimulator: String { t("模擬器", "シミュレータ", "Simulator") }
    /// Maps `BleSafetyRopeManager.bluetoothStateText` (raw English values) to a localized label.
    func bleStateLabel(_ raw: String) -> String {
        switch raw {
        case "idle": return bleStateIdle
        case "stopped": return bleStateStopped
        case "scanning": return bleStateScanning
        case "poweredOn": return bleStatePoweredOn
        case "poweredOff": return bleStatePoweredOff
        case "unauthorized": return bleStateUnauthorized
        case "simulator": return bleStateSimulator
        default: return bleStateUnavailable
        }
    }
    var bleSosAlert: String { t("SOS 警示", "SOS 発信", "SOS Alert") }
    var bleSosConfirm: String { t("向附近隊友廣播 SOS？", "近くのメンバーに SOS を発信しますか？", "Broadcast SOS to nearby teammates?") }
    var bleSosSend: String { t("廣播 SOS", "SOS を発信", "Broadcast SOS") }
    func bleSignal(_ dbm: Int) -> String { String(format: t("訊號 %d dBm", "電波 %d dBm", "Signal %d dBm"), dbm) }
    var bleProximityNear: String { t("近", "近い", "Near") }
    var bleProximityCaution: String { t("注意", "注意", "Caution") }
    var bleProximityFar: String { t("遠", "遠い", "Far") }
    var bleProximityLost: String { t("失聯", "圏外", "Lost") }
    var bleNoPeersR2: String { t("掃描附近隊友中…", "近くのメンバーを検索中…", "Scanning for nearby teammates…") }
    var bleNoPeersHint: String { t("隊友要開啟同一個安全繩代碼。", "メンバーも同じロープコードで開始してください。", "Teammates need to start the same rope code.") }

    // MARK: watch.*

    func watchOverdue(_ time: String) -> String { String(format: t("已逾時 %@", "%@ 超過", "Overdue by %@"), time) }
    var watchDefaultLabel: String { t("滑雪／野雪行程", "スキー・BC", "Ski / BC trip") }
    var watchPrivacyNote: String {
        t("時間到時，這支手機會提醒你。不會把位置傳給家人。",
          "時間になると、このiPhoneでお知らせします。家族に位置は送られません。",
          "This phone reminds you when time is up. Your family is not sent your location.")
    }
    var watchReminderTitle: String { t("留守時間到了", "見守りの時間になりました", "Safety watch: time is up") }
    func watchReminderBody(_ label: String) -> String {
        String(format: t("「%@」的時間到了。請確認你平安，或延長時間。",
                         "「%@」の時間になりました。無事を確認するか、時間を延長してください。",
                         "Time is up for %@. Confirm you are safe, or add more time."), label)
    }
    var watchRemindersOff: String {
        t("提醒沒有設定成功，時間到時這支手機不會通知你。請到「設定」確認已允許通知。",
          "リマインダーを設定できませんでした。時間になっても通知されません。「設定」で通知が許可されているか確認してください。",
          "The reminder could not be set, so this phone will not notify you when time is up. Check in Settings that notifications are allowed.")
    }
    var watchStopConfirm: String { t("結束留守計時？", "見守りを終了しますか？", "End the safety watch?") }

    // MARK: sos.*

    var sosMessage: String { t("求助訊息", "SOSメッセージ", "SOS Message") }
    var sosNoLocation: String {
        t("尚未取得定位，訊息不含座標", "位置情報が未取得のため、座標は含まれません", "No location yet, so the message has no coordinates")
    }

    func sosLocationAge(_ minutes: Int) -> String {
        String(format: t("這是 %d 分鐘前的位置", "%d 分前の位置です", "This position is %d min old"), minutes)
    }

    // MARK: plan.* and nav.*

    var planTitleR2: String { t("滑雪計畫", "スキープラン", "Ski Plan") }
    var navNext: String { t("下一點", "次の地点", "Next") }
    var navSkip: String { t("跳到下一點", "次の地点へ", "Skip to Next") }
    var navStop: String { t("停止導航", "ナビを終了", "Stop Navigation") }
    var navStopConfirm: String { t("停止導航？", "ナビを終了しますか？", "Stop navigation?") }
    var navBackOnRoute: String { t("已回到路線", "ルートに戻りました", "Back on route") }

    // MARK: a11y.* (VoiceOver only)

    func a11yRecordingElapsed(_ spokenDuration: String) -> String {
        String(format: t("已經紀錄 %@", "記録時間 %@", "Recording for %@"), spokenDuration)
    }
    var a11yRecordingStarted: String { t("開始紀錄", "記録を開始しました", "Recording started") }
    var trackHasNoPoints: String {
        t("這筆紀錄沒有軌跡點，無法重播或匯出。", "この記録には軌跡データがないため、再生と書き出しはできません。", "This activity has no track points, so it can’t be replayed or exported.")
    }
    var planSaved: String { t("已儲存到「紀錄」", "「記録」に保存しました", "Saved to Records") }
    var a11yRecordingSaved: String { t("紀錄已儲存", "記録を保存しました", "Recording saved") }
    var a11yElevationChart: String { t("海拔圖", "標高グラフ", "Elevation chart") }
    var a11ySpeedChart: String { t("速度圖", "速度グラフ", "Speed chart") }
    func a11yChartRange(_ low: String, _ high: String) -> String {
        String(format: t("最低 %@，最高 %@", "最低 %@、最高 %@", "Low %@, high %@"), low, high)
    }
    var a11yMoreActions: String { t("更多動作", "その他の操作", "More Actions") }
    var a11yScanQr: String { t("掃描邀請 QR", "招待QRをスキャン", "Scan Invite QR Code") }
    func a11yMemberDistance(_ name: String, _ distance: String) -> String {
        String(format: t("%@，距離 %@", "%@、距離 %@", "%@, %@ away"), name, distance)
    }
    func a11yPeerSlot(_ slot: Int) -> String { String(format: t("%d 號隊友", "メンバー%d", "Teammate %d"), slot) }
    func a11yCallContact(_ name: String, _ number: String) -> String {
        String(format: t("撥打 %@，%@", "%@に電話、%@", "Call %@, %@"), name, number)
    }
    var a11yClosePlan: String { t("關閉滑雪計畫", "スキープランを閉じる", "Close Ski Plan") }
    var a11yElevationProfile: String { t("高度剖面", "高低図", "Elevation profile") }
    var a11yDirection: String { t("方向", "方向", "Direction") }
    var a11yExpand: String { t("展開", "展開", "Expand") }
    var a11yCollapse: String { t("收合", "折りたたむ", "Collapse") }
    var a11yPlay: String { t("播放", "再生", "Play") }
    var a11yPause: String { t("暫停", "一時停止", "Pause") }
    var a11yPlaybackSpeed: String { t("播放速度", "再生速度", "Playback speed") }
    func a11ySpeedTimes(_ times: Int) -> String { String(format: t("%d 倍", "%d倍", "%d times"), times) }
    var a11yEndReplay: String { t("結束重播", "リプレイを終了", "End Replay") }
    func a11yHeading(_ degrees: Int) -> String { String(format: t("方位 %d 度", "方位%d度", "Heading %d degrees"), degrees) }

    // MARK: Added in implementation (not in STRINGS.md; VoiceOver values and direction words)

    /// Value of a toggle button (the label never contains the state, NATIVE-SCREENS 6.4).
    var a11yToggleOn: String { t("開啟", "オン", "On") }
    var a11yToggleOff: String { t("關閉", "オフ", "Off") }

    /// Navigation arrow value, e.g. "右前方 30 度".
    func a11yRelativeDirection(_ direction: GSActivityFormat.RelativeDirection, degrees: Int) -> String {
        let word: String
        switch direction {
        case .ahead: return t("正前方", "正面", "Straight ahead")
        case .aheadRight: word = t("右前方", "右前方", "Ahead right")
        case .right: word = t("右方", "右", "Right")
        case .behindRight: word = t("右後方", "右後方", "Behind right")
        case .behind: return t("正後方", "真後ろ", "Behind")
        case .behindLeft: word = t("左後方", "左後方", "Behind left")
        case .left: word = t("左方", "左", "Left")
        case .aheadLeft: word = t("左前方", "左前方", "Ahead left")
        }
        return String(format: t("%@ %d 度", "%@ %d度", "%@, %d degrees"), word, degrees)
    }

    /// Eight-point compass name for the AR heading read-out.
    func compassPointName(_ index: Int) -> String {
        switch ((index % 8) + 8) % 8 {
        case 0: return t("北", "北", "North")
        case 1: return t("東北", "北東", "Northeast")
        case 2: return t("東", "東", "East")
        case 3: return t("東南", "南東", "Southeast")
        case 4: return t("南", "南", "South")
        case 5: return t("西南", "南西", "Southwest")
        case 6: return t("西", "西", "West")
        default: return t("西北", "北西", "Northwest")
        }
    }
}
