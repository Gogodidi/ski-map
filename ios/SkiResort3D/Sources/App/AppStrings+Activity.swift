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
        String(format: t("進行中・剩 %@", "報告待ち・残り%@", "On · %@ left"), time)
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

    var bleTitleR2: String { t("沒訊號時找隊友", "電波がないときの仲間さがし", "Teammates Without a Signal") }
    var bleAutomatic: String {
        t("開始紀錄後自動用藍牙找附近的隊友，不用輸入代碼，也不用網路。暫停或結束紀錄就停止。",
          "記録を始めると、Bluetooth で近くのメンバーを自動で探します。コードもネットも不要です。一時停止や終了で止まります。",
          "While you record, Bluetooth finds teammates nearby by itself. No code and no internet needed. It stops when you pause or stop recording.")
    }
    var bleLostSwitch: String { t("和隊友斷線時提醒我", "接続が切れたら知らせる", "Alert me when I lose a teammate") }
    var bleLostSwitchBody: String {
        t("適合要一直滑在一起的時候。大約 45 秒收不到附近隊友的藍牙訊號就通知。",
          "ずっと一緒に滑るとき向けです。近くのメンバーの Bluetooth が約45秒届かないと通知します。",
          "For when you stay together. Notifies you after about 45 seconds without a teammate's Bluetooth signal.")
    }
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
    func bleSignal(_ dbm: Int) -> String { String(format: t("訊號 %d dBm", "電波 %d dBm", "Signal %d dBm"), dbm) }
    var bleProximityNear: String { t("近", "近い", "Near") }
    var bleProximityCaution: String { t("注意", "注意", "Caution") }
    var bleProximityFar: String { t("遠", "遠い", "Far") }
    var bleProximityLost: String { t("失聯", "圏外", "Lost") }
    var bleNoPeersR2: String { t("掃描附近隊友中…", "近くのメンバーを検索中…", "Scanning for nearby teammates…") }
    var bleNoPeersHint: String {
        t("隊友也要正在紀錄，並且先把 Ski Map 開在畫面上。",
          "メンバーも記録中で、最初は Ski Map を画面に開いておく必要があります。",
          "Your teammates need to be recording too, with Ski Map open on the screen at first.")
    }
    /// What Bluetooth can and cannot do, in the order people need it.
    var bleLimits: [String] {
        [
            t("出發前大家都按開始紀錄、打開這一頁，看到彼此後再鎖屏。不要把 Ski Map 滑掉，滑掉就會停止。",
              "出発前に全員が記録を始めてこの画面を開き、お互いが表示されてからロックしてください。Ski Map を終了すると止まります。",
              "Before you set off, everyone starts recording and opens this page. Lock your phones once you see each other. Closing Ski Map stops it."),
            t("鎖屏後，已連上的 iPhone（最多 6 支）會繼續保持連線。",
              "ロック後も、つながった iPhone（最大6台）は接続を保ちます。",
              "Connected iPhones (up to 6) stay connected when locked."),
            t("走散再靠近時，鎖屏的手機可能找不到對方，請打開 Ski Map。",
              "離れた後に近づいても、ロック中は見つからないことがあります。Ski Map を開いてください。",
              "After you were apart, locked phones may not find each other again. Open Ski Map."),
            t("和 Android 隊友，只有 iPhone 開著 Ski Map 時才偵測得到。",
              "Android のメンバーとは、iPhone で Ski Map を開いている間だけ検出できます。",
              "With teammates on Android, it works only while the iPhone has Ski Map open."),
            t("藍牙距離短，會被身體和地形擋住。這不是雪崩發報器，也不能代替求救。",
              "Bluetooth は届く距離が短く、体や地形で遮られます。雪崩ビーコンや救助要請の代わりにはなりません。",
              "Bluetooth is short range and blocked by bodies and terrain. It does not replace an avalanche beacon or a call for help."),
        ]
    }
    var bleNotificationsOff: String {
        t("通知已關閉，鎖屏時收不到隊友的 SOS。請到「設定」開啟。",
          "通知がオフのため、ロック中はメンバーの SOS を知らせられません。「設定」でオンにしてください。",
          "Notifications are off, so you will not hear a teammate's SOS while locked. Turn them on in Settings.")
    }
    func bleLostAlertTitle(_ who: String) -> String {
        t("和 \(who) 斷線了", "\(who) との接続が切れました", "Lost contact with \(who)")
    }
    var bleLostAlertBody: String {
        t("已經約 45 秒收不到訊號。停下來確認，並打開 Ski Map 尋找對方。",
          "約45秒間、電波が届いていません。止まって確認し、Ski Map を開いて探してください。",
          "No signal for about 45 seconds. Stop and check, and open Ski Map to look for them.")
    }
    func bleSosReceivedTitle(_ who: String) -> String {
        t("\(who) 發出 SOS", "\(who) が SOS を発信", "SOS from \(who)")
    }
    func bleWaitReceivedTitle(_ who: String) -> String {
        t("\(who) 請你等一下", "\(who) が「待って」と言っています", "\(who) asks you to wait")
    }
    var bleSosReceivedBody: String {
        t("打開 Ski Map 看位置。先打電話或過去確認，必要時打救援電話。", "Ski Map で位置を確認し、電話するか向かってください。必要なら救助を呼んでください。", "Open Ski Map to see where. Call or go to them, and call rescue if needed.")
    }
    var bleCallReceivedBody: String {
        t("打開 Ski Map 的「團隊」查看距離。", "Ski Map の「チーム」で距離を確認してください。", "Open Team in Ski Map to see the distance.")
    }

    // MARK: recording.*

    var recordingLocationDenied: String { t("還沒有開始紀錄", "記録を開始していません", "Recording has not started") }
    var recordingLocationDeniedBody: String {
        t("請在「設定」裡允許 Ski Map 使用位置，並打開「精確位置」，不然紀錄會是空的。",
          "「設定」で Ski Map に位置情報を許可し、「正確な位置情報」をオンにしてください。オフのままだと記録が空になります。",
          "In Settings, allow Ski Map to use your location and turn on Precise Location. Otherwise the recording would be empty.")
    }

    // MARK: watch.*

    func watchOverdue(_ time: String) -> String { String(format: t("已逾時 %@", "%@ 超過", "Overdue by %@"), time) }
    var watchDefaultLabel: String { t("滑雪／野雪行程", "スキー・BC", "Ski / BC trip") }
    var watchPrivacyNote: String {
        t("時間到時，這支手機會提醒你。沒有給家人連結時，不會傳出位置。",
          "時間になると、このiPhoneでお知らせします。家族用のリンクを作らない限り、位置は送られません。",
          "This phone reminds you when time is up. Unless you make a link for family, your position is not sent.")
    }
    /// Beside the warning that the reminder is not set.
    var watchPrivacyOnlyNote: String {
        t("沒有給家人連結時，不會傳出位置。",
          "家族用のリンクを作らない限り、位置は送られません。",
          "Unless you make a link for family, your position is not sent.")
    }
    var watchReminderTitle: String { t("平安回報：時間到了", "下山報告の時間です", "Safe return: time is up") }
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
    var watchStopConfirm: String { t("結束平安回報？", "下山報告を終了しますか？", "End safe return?") }

    var watchIntroTitle: String { t("這是做什麼用的？", "下山報告とは？", "What is this for?") }
    /// What it does and does not do. [graceMinutes]: how long after the planned return family's page calls it overdue.
    func watchIntro(graceMinutes: Int) -> [String] {
        [
            t("出發滑雪前，先設定預計收工時間，平安下山後再回到這裡結束。時間到了還沒結束，這支 iPhone 會提醒你。",
              "滑り始める前に下山予定を設定し、無事に下山したらここで終了します。時間になっても終了していないと、このiPhoneがあなたに知らせます。",
              "Before you ski, set when you plan to be back. Once you are down safely, come back here and end it. If you have not ended it by then, this iPhone reminds you."),
            t("傳連結給家人的話，他們打開網頁就能看到你最後的位置和預計收工時間。超過 \(graceMinutes) 分鐘還沒回報，網頁會標示逾時，但不會主動通知他們，請先和家人說好什麼時候要看。",
              "家族にリンクを送ると、最後の位置と下山予定をウェブページで見られます。予定を\(graceMinutes)分過ぎても報告がないとページに表示されますが、家族に通知は届きません。いつ確認してもらうか、先に決めておいてください。",
              "If you send family a link, they can open a page with your last position and planned return. If you are more than \(graceMinutes) minutes late, the page says so, but it does not alert them. Agree beforehand when they should look."),
            t("它不會自動報警，也不會通知雪場救援。需要救援時，請自己打電話。",
              "警察やスキー場の救助に自動で連絡することはありません。救助が必要なときは、自分で電話してください。",
              "It never calls the police or ski patrol for you. If you need rescue, call them yourself."),
        ]
    }

    // MARK: family.*

    var familyStart: String { t("開始，並傳連結給家人", "開始して家族にリンクを送る", "Start and send family a link") }
    var familyTimerOnly: String { t("只用計時提醒", "タイマーだけ使う", "Only use the timer") }
    var familyTitle: String { t("給家人看位置", "家族に位置を見せる", "Let family see where you are") }
    var familyName: String { t("你的名字（家人會看到）", "あなたの名前（家族に表示）", "Your name, as family sees it") }
    var familyMakeLink: String { t("建立連結", "リンクを作る", "Make a link") }
    var familyIntro: String {
        t("家人不用裝 App，就能在地圖上看到你最後的位置和預計收工時間，也會看到你的名字、留言和手機電量。不會留下路線。結束平安回報後，連結就失效；沒有結束的話，預計收工 24 小時後失效。分享時請讓 App 留在背景，滑掉就會停止更新。",
          "家族はアプリなしで、地図上の最後の位置と下山予定を見られます。名前、メモ、電池残量も表示されます。経路は残りません。リンクは下山報告を終了すると使えなくなり、終了しなくても下山予定の24時間後に切れます。共有中はアプリをバックグラウンドに残してください。上にスワイプして終了すると更新が止まります。",
          "Without the app, family sees your last position on a map and when you plan to be back, with your name, note and battery level. No route is kept. The link stops when you end safe return, or 24 hours after your planned return. Keep the app in the background while sharing: swiping it away stops the updates.")
    }
    var familySendLink: String { t("傳送連結", "リンクを送る", "Send link") }
    func familyMessage(_ name: String, _ url: String) -> String {
        t("在這裡可以看到 \(name) 最後的位置和預計收工時間：", "\(name)の最後の位置と下山予定はここで見られます：", "See where \(name) is and when they plan to be back:") + "\n" + url
    }
    var familyLinkHint: String {
        t("有這個連結的人都看得到你的位置，請只傳給家人。", "リンクを知っている人は誰でも位置を見られます。家族だけに送ってください。", "Anyone with the link can see your position. Send it to family only.")
    }
    var familyStop: String { t("停止分享位置", "位置の共有を止める", "Stop sharing my position") }
    var familyWaitingFirst: String {
        t("還在等網路，連上後會自動傳送。", "接続を待っています。電波が届くと送信します。", "Waiting for a connection. It is sent once there is one.")
    }
    var familyWaitingGps: String {
        t("連結可以用了，但手機還在定位，家人暫時看不到位置。", "リンクは有効です。測位中のため、位置はまだ家族に見えません。", "The link works. Family can't see a position until this phone has GPS.")
    }
    func familySeen(_ time: String) -> String {
        t("家人看到的是你 \(time) 的位置", "家族に見えているのは \(time) の位置です", "Family sees where you were at \(time)")
    }
    func familyNotSent(_ time: String) -> String {
        t("現在傳不出去，家人看到的還是你 \(time) 的位置。連上網路後會自動再傳。",
          "送信できません。家族に見えているのは \(time) の位置です。電波が届くと再送します。",
          "Can't send right now. Family still sees where you were at \(time). It is sent again once there is a connection.")
    }
    var familyRemoving: String {
        t("已停止分享。連上網路後會刪除最後的位置，在那之前請先不要滑掉 App。定位圖示可能還會亮著，但不會再傳出位置。", "共有は止まりました。電波が届くと最後の位置を削除します。それまでアプリを終了しないでください。位置情報のマークが残ることがありますが、位置は送られません。", "Sharing has stopped. Your last position is deleted once there is a connection. Don't swipe the app away before that. The location indicator may stay on, but your position is no longer sent.")
    }
    var familySafeUntold: String {
        t("家人還沒收到你平安下山的消息，連上網路後會自動傳送，在那之前請先不要滑掉 App。時間晚了的話，請直接聯絡他們。",
          "無事に下山したことは、まだ家族に伝わっていません。電波が届くと送信します。それまでアプリを終了しないでください。遅い時間なら直接連絡してください。",
          "Family has not been told yet that you are back safely. It is sent once there is a connection, so don't swipe the app away. Call or message them if it is getting late.")
    }
    var familyPlanUnsent: String {
        t("家人還看不到你改的收工時間或求助狀態。時間快到的話，請直接聯絡他們。",
          "変更した下山予定やSOSは、まだ家族に見えていません。予定の時刻が近い場合は直接連絡してください。",
          "Family can't see your new return time or SOS yet. Call or message them if the time is close.")
    }
    var familyEnded: String {
        t("連結已經失效。要繼續分享，請建立新的連結。", "リンクは使えなくなりました。続けるには新しいリンクを作ってください。", "The link no longer works. Make a new one to go on.")
    }
    var familyNoLocation: String {
        t("這個 App 不能使用定位，所以無法分享。請到 iPhone 設定開啟定位權限。", "位置情報を使えないため共有できません。iPhoneの設定で位置情報を許可してください。", "Sharing is not possible because location is off for this app. Allow it in iPhone Settings.")
    }
    var familySafe: String { t("我已平安下山，告訴家人", "無事に下山したと家族に伝える", "I'm back safely, tell family") }
    var familyEndQuietly: String { t("結束，不告訴家人", "伝えずに終了", "End without telling family") }
    var familyMarkSos: String { t("同時在家人的網頁標示你在求助", "家族のページにもSOSを表示する", "Also show on family's page that you need help") }
    var familySosMarked: String { t("連上網路後，家人的網頁會顯示你在求助", "電波が届くと、家族のページにSOSが表示されます", "Family's page shows it once this phone has a connection") }
    var familyClearSos: String { t("取消求助標示", "SOS表示を取り消す", "Take back the SOS") }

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
