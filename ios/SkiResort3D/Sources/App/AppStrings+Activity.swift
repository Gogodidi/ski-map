import Foundation

// Strings for Explore, Records, day detail and charts, Team, BLE, safety watch, SOS,
// ski plan panel, navigation hint, replay controls and AR (design/STRINGS.md, R2 2027-01-01).
// Property names are the STRINGS.md keys in camelCase. Three keys would collide with an
// existing property of a different meaning (`plan.title`, `ble.title`, `ble.noPeers`), so
// they carry an `R2` suffix; the old properties stay for any other caller.
extension AppStrings {
    // MARK: records.*

    var recordsImportFile: String { t("匯入 GPX／TCX／FIT", "GPX・TCX・FITを読み込む", "Import GPX/TCX/FIT", "Importer GPX/TCX/FIT") }
    var recordsSpeedNow: String { t("速度", "速度", "Speed", "Vitesse") }
    var recordsElevationNow: String { t("海拔", "標高", "Elevation", "Altitude") }
    var recordsStopConfirm: String { t("結束並儲存這次紀錄？", "この記録を停止して保存しますか？", "Stop and save this recording?", "Arrêter et enregistrer cette sortie ?") }
    var recordsKeepRecording: String { t("繼續紀錄", "記録を続ける", "Keep Recording", "Continuer l’enregistrement") }
    var recordsTracksSection: String { t("軌跡", "トラック", "Tracks", "Traces") }
    var recordsEmptyTitle: String { t("還沒有紀錄", "まだ記録がありません", "No recordings yet", "Aucun enregistrement") }
    var recordsEmptyBody: String {
        t(
            "上山前按「開始紀錄」，或匯入 GPX／TCX／FIT 檔。",
            "滑る前に「記録開始」をタップするか、GPX・TCX・FITファイルを読み込んでください。",
            "Tap Start before you head up, or import a GPX, TCX or FIT file.",
            "Touchez Démarrer avant de monter, ou importez un fichier GPX, TCX ou FIT."
        )
    }
    func recordsRunsCount(_ count: Int) -> String {
        String(format: t("%d 趟", "%d本", count == 1 ? "%d run" : "%d runs", count < 2 ? "%d descente" : "%d descentes"), count)
    }
    var recordsImportErrorTitle: String { t("無法匯入", "読み込めませんでした", "Couldn't Import", "Importation impossible") }
    var recordsAlreadyImported: String { t("這份紀錄已經有了", "この記録はすでにあります", "You Already Have This Record", "Vous avez déjà cet enregistrement") }
    var recordsFilledIn: String {
        t("那段時間已經有紀錄，只補上了缺的部分", "同じ時間の記録があるため、足りない部分だけを追加しました", "Same Time as This Record, So Only the Missing Parts Were Added", "Même horaire que cet enregistrement : seules les parties manquantes ont été ajoutées")
    }
    var recordsDeleteTrackConfirm: String {
        t("刪除這筆軌跡？刪除後無法復原。", "このトラックを削除しますか？元に戻せません。", "Delete this track? This can't be undone.", "Supprimer cette trace ? C’est définitif.")
    }
    var recordsDeleteRoute: String { t("刪除路線", "ルートを削除", "Delete Route", "Supprimer l’itinéraire") }
    var recordsDeleteRouteConfirm: String { t("刪除這條路線？", "このルートを削除しますか？", "Delete this route?", "Supprimer cet itinéraire ?") }

    // MARK: detail.*

    var detailSpeedChart: String { t("速度", "速度", "Speed", "Vitesse") }
    func detailAvgValue(_ value: String) -> String { String(format: t("平均 %@", "平均 %@", "Avg %@", "Moy. %@"), value) }
    var detailSegments: String { t("分段", "区間", "Segments", "Étapes") }
    var detailExportPreparing: String { t("準備中…", "準備中…", "Preparing…", "Préparation…") }

    // MARK: team.*

    var teamSafetyTitle: String { t("安全工具", "安全ツール", "Safety", "Sécurité") }
    var teamArTitle: String { t("AR 找山", "AR 山座同定", "AR Peak Finder", "Sommets en RA") }
    func teamWatchRemaining(_ time: String) -> String {
        String(format: t("進行中・剩 %@", "報告待ち・残り%@", "On · %@ left", "Activé · reste %@"), time)
    }
    var teamSharingTitle: String { t("隊伍位置共享", "チーム位置共有", "Team Location Sharing", "Position de l’équipe") }
    var teamInviteCode: String { t("邀請碼", "招待コード", "Invite Code", "Code d’invitation") }
    var teamJoinDivider: String { t("或用邀請碼加入", "または招待コードで参加", "Or join with an invite code", "Ou rejoindre avec un code d’invitation") }
    var teamLeaderTag: String { t("隊長", "リーダー", "Leader", "Responsable") }
    var teamLeaveTeam: String { t("離開隊伍", "チームを退出", "Leave Team", "Quitter l’équipe") }
    func teamLeaveConfirm(_ teamName: String) -> String {
        String(
            format: t(
                "離開「%@」？隊友將看不到你的位置。",
                "「%@」から退出しますか？メンバーにあなたの位置が表示されなくなります。",
                "Leave %@? Your teammates will no longer see your location.",
                "Quitter %@ ? Vos coéquipiers ne verront plus votre position."
            ),
            teamName
        )
    }
    var teamQrInvalid: String { t("這不是 Gogo Ski Map 的邀請 QR。", "Gogo Ski Map の招待QRではありません。", "This isn't a Gogo Ski Map invite QR code.", "Ce n’est pas un QR code d’invitation Gogo Ski Map.") }

    // MARK: ble.*

    var bleTitleR2: String { t("沒訊號時找隊友", "電波がないときの仲間さがし", "Teammates Without a Signal", "Coéquipiers sans réseau") }
    var bleAutomatic: String {
        t("開始紀錄後自動用藍牙找附近的隊友，不用輸入代碼，也不用網路。暫停或結束紀錄就停止。",
          "記録を始めると、Bluetooth で近くのメンバーを自動で探します。コードもネットも不要です。一時停止や終了で止まります。",
          "While you record, Bluetooth finds teammates nearby by itself. No code and no internet needed. It stops when you pause or stop recording.",
          "Pendant l’enregistrement, le Bluetooth trouve tout seul les coéquipiers proches. Sans code ni Internet. Il s’arrête avec la pause ou la fin de l’enregistrement.")
    }
    var bleLostSwitch: String { t("和隊友斷線時提醒我", "接続が切れたら知らせる", "Alert me when I lose a teammate", "M’alerter si je perds un coéquipier") }
    var bleLostSwitchBody: String {
        t("適合要一直滑在一起的時候。大約 45 秒收不到附近隊友的藍牙訊號就通知。",
          "ずっと一緒に滑るとき向けです。近くのメンバーの Bluetooth が約45秒届かないと通知します。",
          "For when you stay together. Notifies you after about 45 seconds without a teammate's Bluetooth signal.",
          "Utile si vous restez ensemble. Vous prévient après environ 45 secondes sans signal Bluetooth d’un coéquipier.")
    }
    var bleStateIdle: String { t("未啟動", "停止中", "Off", "Désactivé") }
    var bleStateStopped: String { t("已停止", "停止", "Stopped", "Arrêté") }
    var bleStateScanning: String { t("掃描中", "スキャン中", "Scanning", "Recherche") }
    var bleStatePoweredOn: String { t("藍牙已開啟", "Bluetooth オン", "Bluetooth On", "Bluetooth activé") }
    var bleStatePoweredOff: String { t("藍牙已關閉", "Bluetooth オフ", "Bluetooth Off", "Bluetooth désactivé") }
    var bleStateUnauthorized: String { t("未允許使用藍牙", "Bluetooth が許可されていません", "Bluetooth Not Allowed", "Bluetooth non autorisé") }
    var bleStateUnavailable: String { t("無法使用藍牙", "Bluetooth を使用できません", "Bluetooth Unavailable", "Bluetooth indisponible") }
    var bleStateSimulator: String { t("模擬器", "シミュレータ", "Simulator", "Simulateur") }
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
    func bleSignal(_ dbm: Int) -> String { String(format: t("訊號 %d dBm", "電波 %d dBm", "Signal %d dBm", "Signal %d dBm"), dbm) }
    var bleProximityNear: String { t("近", "近い", "Near", "Proche") }
    var bleProximityCaution: String { t("注意", "注意", "Caution", "Attention") }
    var bleProximityFar: String { t("遠", "遠い", "Far", "Loin") }
    var bleProximityLost: String { t("失聯", "圏外", "Lost", "Perdu") }
    var bleNoPeersR2: String { t("掃描附近隊友中…", "近くのメンバーを検索中…", "Scanning for nearby teammates…", "Recherche de coéquipiers proches…") }
    var bleNoPeersHint: String {
        t("隊友也要正在紀錄，並且先把 Ski Map 開在畫面上。",
          "メンバーも記録中で、最初は Ski Map を画面に開いておく必要があります。",
          "Your teammates need to be recording too, with Ski Map open on the screen at first.",
          "Vos coéquipiers doivent aussi enregistrer, avec Ski Map ouvert à l’écran au début.")
    }
    /// What Bluetooth can and cannot do, in the order people need it.
    var bleLimits: [String] {
        [
            t("出發前大家都按開始紀錄、打開這一頁，看到彼此後再鎖屏。不要把 Ski Map 滑掉，滑掉就會停止。",
              "出発前に全員が記録を始めてこの画面を開き、お互いが表示されてからロックしてください。Ski Map を終了すると止まります。",
              "Before you set off, everyone starts recording and opens this page. Lock your phones once you see each other. Closing Ski Map stops it.",
              "Avant de partir, chacun lance l’enregistrement et ouvre cette page. Verrouillez les téléphones une fois que vous vous voyez. Fermer Ski Map arrête tout."),
            t("鎖屏後，已連上的 iPhone（最多 6 支）會繼續保持連線。",
              "ロック後も、つながった iPhone（最大6台）は接続を保ちます。",
              "Connected iPhones (up to 6) stay connected when locked.",
              "Les iPhone connectés (6 au plus) le restent une fois verrouillés."),
            t("走散再靠近時，鎖屏的手機可能找不到對方，請打開 Ski Map。",
              "離れた後に近づいても、ロック中は見つからないことがあります。Ski Map を開いてください。",
              "After you were apart, locked phones may not find each other again. Open Ski Map.",
              "Après une séparation, des téléphones verrouillés peuvent ne pas se retrouver. Ouvrez Ski Map."),
            t("和 Android 隊友，只有 iPhone 開著 Ski Map 時才偵測得到。",
              "Android のメンバーとは、iPhone で Ski Map を開いている間だけ検出できます。",
              "With teammates on Android, it works only while the iPhone has Ski Map open.",
              "Avec des coéquipiers sur Android, cela ne marche que si Ski Map est ouvert sur l’iPhone."),
            t("藍牙距離短，會被身體和地形擋住。這不是雪崩發報器，也不能代替求救。",
              "Bluetooth は届く距離が短く、体や地形で遮られます。雪崩ビーコンや救助要請の代わりにはなりません。",
              "Bluetooth is short range and blocked by bodies and terrain. It does not replace an avalanche beacon or a call for help.",
              "Le Bluetooth porte peu et les corps et le relief l’arrêtent. Il ne remplace ni un DVA ni un appel aux secours."),
        ]
    }
    var bleNotificationsOff: String {
        t("通知已關閉，鎖屏時收不到隊友的 SOS。請到「設定」開啟。",
          "通知がオフのため、ロック中はメンバーの SOS を知らせられません。「設定」でオンにしてください。",
          "Notifications are off, so you will not hear a teammate's SOS while locked. Turn them on in Settings.",
          "Les notifications sont désactivées : téléphone verrouillé, vous n’entendrez pas le SOS d’un coéquipier. Activez-les dans Réglages.")
    }
    func bleLostAlertTitle(_ who: String) -> String {
        t("和 \(who) 斷線了", "\(who) との接続が切れました", "Lost contact with \(who)", "Contact perdu avec \(who)")
    }
    var bleLostAlertBody: String {
        t("已經約 45 秒收不到訊號。停下來確認，並打開 Ski Map 尋找對方。",
          "約45秒間、電波が届いていません。止まって確認し、Ski Map を開いて探してください。",
          "No signal for about 45 seconds. Stop and check, and open Ski Map to look for them.",
          "Aucun signal depuis environ 45 secondes. Arrêtez-vous pour vérifier et ouvrez Ski Map pour chercher.")
    }
    func bleSosReceivedTitle(_ who: String) -> String {
        t("\(who) 發出 SOS", "\(who) が SOS を発信", "SOS from \(who)", "SOS de \(who)")
    }
    func bleWaitReceivedTitle(_ who: String) -> String {
        t("\(who) 請你等一下", "\(who) が「待って」と言っています", "\(who) asks you to wait", "\(who) vous demande d’attendre")
    }
    var bleSosReceivedBody: String {
        t("打開 Ski Map 看位置。先打電話或過去確認，必要時打救援電話。", "Ski Map で位置を確認し、電話するか向かってください。必要なら救助を呼んでください。", "Open Ski Map to see where. Call or go to them, and call rescue if needed.", "Ouvrez Ski Map pour voir le lieu. Appelez ou allez sur place, et prévenez les secours si besoin.")
    }
    var bleCallReceivedBody: String {
        t("打開 Ski Map 的「團隊」查看距離。", "Ski Map の「チーム」で距離を確認してください。", "Open Team in Ski Map to see the distance.", "Ouvrez Équipe dans Ski Map pour voir la distance.")
    }

    // MARK: recording.*

    var recordingLocationDenied: String { t("還沒有開始紀錄", "記録を開始していません", "Recording has not started", "L’enregistrement n’a pas commencé") }
    var recordingLocationDeniedBody: String {
        t("請在「設定」裡允許 Ski Map 使用位置，並打開「精確位置」，不然紀錄會是空的。",
          "「設定」で Ski Map に位置情報を許可し、「正確な位置情報」をオンにしてください。オフのままだと記録が空になります。",
          "In Settings, allow Ski Map to use your location and turn on Precise Location. Otherwise the recording would be empty.",
          "Dans Réglages, autorisez Ski Map à utiliser votre position et activez Position exacte. Sinon, l’enregistrement serait vide.")
    }

    // MARK: watch.*

    func watchOverdue(_ time: String) -> String { String(format: t("已逾時 %@", "%@ 超過", "Overdue by %@", "En retard de %@"), time) }
    var watchDefaultLabel: String { t("滑雪／野雪行程", "スキー・BC", "Ski / BC trip", "Sortie ski / hors-piste") }
    var watchPrivacyNote: String {
        t("時間到時，這支手機會提醒你。沒有給家人連結時，不會傳出位置。",
          "時間になると、このiPhoneでお知らせします。家族用のリンクを作らない限り、位置は送られません。",
          "This phone reminds you when time is up. Unless you make a link for family, your position is not sent.",
          "Ce téléphone vous prévient à l’heure dite. Sans lien pour vos proches, votre position n’est pas envoyée.")
    }
    /// Beside the warning that the reminder is not set.
    var watchPrivacyOnlyNote: String {
        t("沒有給家人連結時，不會傳出位置。",
          "家族用のリンクを作らない限り、位置は送られません。",
          "Unless you make a link for family, your position is not sent.",
          "Sans lien pour vos proches, votre position n’est pas envoyée.")
    }
    var watchReminderTitle: String { t("平安回報：時間到了", "下山報告の時間です", "Safe return: time is up", "Retour prévu : c’est l’heure") }
    func watchReminderBody(_ label: String) -> String {
        String(format: t("「%@」的時間到了。請確認你平安，或延長時間。",
                         "「%@」の時間になりました。無事を確認するか、時間を延長してください。",
                         "Time is up for %@. Confirm you are safe, or add more time.",
                         "C’est l’heure pour %@. Confirmez que tout va bien ou ajoutez du temps."), label)
    }
    var watchRemindersOff: String {
        t("提醒沒有設定成功，時間到時這支手機不會通知你。請到「設定」確認已允許通知。",
          "リマインダーを設定できませんでした。時間になっても通知されません。「設定」で通知が許可されているか確認してください。",
          "The reminder could not be set, so this phone will not notify you when time is up. Check in Settings that notifications are allowed.",
          "Le rappel n’a pas pu être programmé : ce téléphone ne vous préviendra pas à l’heure dite. Vérifiez dans Réglages que les notifications sont autorisées.")
    }
    var watchStopConfirm: String { t("結束平安回報？", "下山報告を終了しますか？", "End safe return?", "Terminer le retour prévu ?") }

    // MARK: family.*

    var familyStart: String { t("開始，並傳連結給家人", "開始して家族にリンクを送る", "Start and send family a link", "Démarrer et envoyer un lien à mes proches") }
    var familyTimerOnly: String { t("只用計時提醒", "タイマーだけ使う", "Only use the timer", "Utiliser seulement le minuteur") }
    var familyTitle: String { t("給家人看位置", "家族に位置を見せる", "Let family see where you are", "Montrer où je suis à mes proches") }
    var familyName: String { t("你的名字（家人會看到）", "あなたの名前（家族に表示）", "Your name, as family sees it", "Votre nom, tel que vos proches le verront") }
    var familyMakeLink: String { t("建立連結", "リンクを作る", "Make a link", "Créer un lien") }
    var familyIntro: String {
        t("家人不用裝 App，就能在地圖上看到你最後的位置和預計收工時間，也會看到你的名字、留言和手機電量。不會留下路線。結束平安回報後，連結就失效；沒有結束的話，預計收工 24 小時後失效。分享時請讓 App 留在背景，滑掉就會停止更新。",
          "家族はアプリなしで、地図上の最後の位置と下山予定を見られます。名前、メモ、電池残量も表示されます。経路は残りません。リンクは下山報告を終了すると使えなくなり、終了しなくても下山予定の24時間後に切れます。共有中はアプリをバックグラウンドに残してください。上にスワイプして終了すると更新が止まります。",
          "Without the app, family sees your last position on a map and when you plan to be back, with your name, note and battery level. No route is kept. The link stops when you end safe return, or 24 hours after your planned return. Keep the app in the background while sharing: swiping it away stops the updates.",
          "Sans l’app, vos proches voient sur une carte votre dernière position et l’heure de retour prévue, avec votre nom, votre message et votre batterie. Aucun parcours n’est gardé. Le lien s’arrête quand vous terminez, ou 24 heures après le retour prévu. Pendant le partage, laissez l’app en arrière-plan : la fermer arrête les mises à jour.")
    }
    var familySendLink: String { t("傳送連結", "リンクを送る", "Send link", "Envoyer le lien") }
    func familyMessage(_ name: String, _ url: String) -> String {
        t("在這裡可以看到 \(name) 最後的位置和預計收工時間：", "\(name)の最後の位置と下山予定はここで見られます：", "See where \(name) is and when they plan to be back:", "Voir où est \(name) et l’heure de retour prévue :") + "\n" + url
    }
    var familyLinkHint: String {
        t("有這個連結的人都看得到你的位置，請只傳給家人。", "リンクを知っている人は誰でも位置を見られます。家族だけに送ってください。", "Anyone with the link can see your position. Send it to family only.", "Toute personne qui a le lien peut voir votre position. Ne l’envoyez qu’à vos proches.")
    }
    var familyStop: String { t("停止分享位置", "位置の共有を止める", "Stop sharing my position", "Arrêter de partager ma position") }
    var familyWaitingFirst: String {
        t("還在等網路，連上後會自動傳送。", "接続を待っています。電波が届くと送信します。", "Waiting for a connection. It is sent once there is one.", "En attente d’une connexion. L’envoi se fera dès qu’elle revient.")
    }
    var familyWaitingGps: String {
        t("連結可以用了，但手機還在定位，家人暫時看不到位置。", "リンクは有効です。測位中のため、位置はまだ家族に見えません。", "The link works. Family can't see a position until this phone has GPS.", "Le lien marche. Vos proches ne verront une position que lorsque ce téléphone aura le GPS.")
    }
    func familySeen(_ time: String) -> String {
        t("家人看到的是你 \(time) 的位置", "家族に見えているのは \(time) の位置です", "Family sees where you were at \(time)", "Vos proches voient où vous étiez à \(time)")
    }
    func familyNotSent(_ time: String) -> String {
        t("現在傳不出去，家人看到的還是你 \(time) 的位置。連上網路後會自動再傳。",
          "送信できません。家族に見えているのは \(time) の位置です。電波が届くと再送します。",
          "Can't send right now. Family still sees where you were at \(time). It is sent again once there is a connection.",
          "Envoi impossible pour l’instant. Vos proches voient encore où vous étiez à \(time). L’envoi reprendra avec la connexion.")
    }
    var familyRemoving: String {
        t("已停止分享。連上網路後會刪除最後的位置，在那之前請先不要滑掉 App。定位圖示可能還會亮著，但不會再傳出位置。", "共有は止まりました。電波が届くと最後の位置を削除します。それまでアプリを終了しないでください。位置情報のマークが残ることがありますが、位置は送られません。", "Sharing has stopped. Your last position is deleted once there is a connection. Don't swipe the app away before that. The location indicator may stay on, but your position is no longer sent.", "Le partage est arrêté. Votre dernière position sera supprimée dès qu’il y aura une connexion. Ne fermez pas l’app avant. L’icône de localisation peut rester affichée, mais votre position n’est plus envoyée.")
    }
    var familySafeUntold: String {
        t("家人還沒收到你平安下山的消息，連上網路後會自動傳送，在那之前請先不要滑掉 App。時間晚了的話，請直接聯絡他們。",
          "無事に下山したことは、まだ家族に伝わっていません。電波が届くと送信します。それまでアプリを終了しないでください。遅い時間なら直接連絡してください。",
          "Family has not been told yet that you are back safely. It is sent once there is a connection, so don't swipe the app away. Call or message them if it is getting late.",
          "Vos proches ne savent pas encore que vous êtes de retour. Le message partira avec la connexion : ne fermez pas l’app. S’il se fait tard, appelez-les ou écrivez-leur.")
    }
    var familyPlanUnsent: String {
        t("家人還看不到你改的收工時間或求助狀態。時間快到的話，請直接聯絡他們。",
          "変更した下山予定やSOSは、まだ家族に見えていません。予定の時刻が近い場合は直接連絡してください。",
          "Family can't see your new return time or SOS yet. Call or message them if the time is close.",
          "Vos proches ne voient pas encore votre nouvelle heure de retour ou votre SOS. Si l’heure approche, appelez-les ou écrivez-leur.")
    }
    var familyEnded: String {
        t("連結已經失效。要繼續分享，請建立新的連結。", "リンクは使えなくなりました。続けるには新しいリンクを作ってください。", "The link no longer works. Make a new one to go on.", "Le lien ne marche plus. Créez-en un nouveau pour continuer.")
    }
    var familyNoLocation: String {
        t("這個 App 不能使用定位，所以無法分享。請到 iPhone 設定開啟定位權限。", "位置情報を使えないため共有できません。iPhoneの設定で位置情報を許可してください。", "Sharing is not possible because location is off for this app. Allow it in iPhone Settings.", "Partage impossible : la localisation est désactivée pour cette app. Autorisez-la dans Réglages sur l’iPhone.")
    }
    var familySafe: String { t("我已平安下山，告訴家人", "無事に下山したと家族に伝える", "I'm back safely, tell family", "Je suis de retour, prévenir mes proches") }
    var familyEndQuietly: String { t("結束，不告訴家人", "伝えずに終了", "End without telling family", "Terminer sans prévenir mes proches") }
    var familyMarkSos: String { t("同時在家人的網頁標示你在求助", "家族のページにもSOSを表示する", "Also show on family's page that you need help", "Indiquer aussi sur la page de mes proches que j’ai besoin d’aide") }
    var familySosMarked: String { t("連上網路後，家人的網頁會顯示你在求助", "電波が届くと、家族のページにSOSが表示されます", "Family's page shows it once this phone has a connection", "La page de vos proches l’affichera dès que ce téléphone aura une connexion") }
    var familyClearSos: String { t("取消求助標示", "SOS表示を取り消す", "Take back the SOS", "Annuler le SOS") }

    // MARK: sos.*

    var sosMessage: String { t("求助訊息", "SOSメッセージ", "SOS Message", "Message SOS") }
    var sosNoLocation: String {
        t("尚未取得定位，訊息不含座標", "位置情報が未取得のため、座標は含まれません", "No location yet, so the message has no coordinates", "Pas encore de position : le message n’a pas de coordonnées")
    }

    func sosLocationAge(_ minutes: Int) -> String {
        String(format: t("這是 %d 分鐘前的位置", "%d 分前の位置です", "This position is %d min old", "Cette position date de %d min"), minutes)
    }

    // MARK: plan.* and nav.*

    var planTitleR2: String { t("滑雪計畫", "スキープラン", "Ski Plan", "Plan de ski") }
    var navNext: String { t("下一點", "次の地点", "Next", "Suivant") }
    var navSkip: String { t("跳到下一點", "次の地点へ", "Skip to Next", "Passer au suivant") }
    var navStop: String { t("停止導航", "ナビを終了", "Stop Navigation", "Arrêter le guidage") }
    var navStopConfirm: String { t("停止導航？", "ナビを終了しますか？", "Stop navigation?", "Arrêter le guidage ?") }
    var navBackOnRoute: String { t("已回到路線", "ルートに戻りました", "Back on route", "De retour sur l’itinéraire") }

    // MARK: a11y.* (VoiceOver only)

    func a11yRecordingElapsed(_ spokenDuration: String) -> String {
        String(format: t("已經紀錄 %@", "記録時間 %@", "Recording for %@", "Enregistrement depuis %@"), spokenDuration)
    }
    var a11yRecordingStarted: String { t("開始紀錄", "記録を開始しました", "Recording started", "Enregistrement démarré") }
    var trackHasNoPoints: String {
        t("這筆紀錄沒有軌跡點，無法重播或匯出。", "この記録には軌跡データがないため、再生と書き出しはできません。", "This activity has no track points, so it can’t be replayed or exported.", "Cette activité n’a pas de points : elle ne peut être ni relue ni exportée.")
    }
    var planSaved: String { t("已儲存到「紀錄」", "「記録」に保存しました", "Saved to Records", "Enregistré dans Activités") }
    var a11yRecordingSaved: String { t("紀錄已儲存", "記録を保存しました", "Recording saved", "Enregistrement sauvegardé") }
    var a11yElevationChart: String { t("海拔圖", "標高グラフ", "Elevation chart", "Graphique d’altitude") }
    var a11ySpeedChart: String { t("速度圖", "速度グラフ", "Speed chart", "Graphique de vitesse") }
    func a11yChartRange(_ low: String, _ high: String) -> String {
        String(format: t("最低 %@，最高 %@", "最低 %@、最高 %@", "Low %@, high %@", "Min. %@, max. %@"), low, high)
    }
    var a11yMoreActions: String { t("更多動作", "その他の操作", "More Actions", "Plus d’actions") }
    var a11yScanQr: String { t("掃描邀請 QR", "招待QRをスキャン", "Scan Invite QR Code", "Scanner le QR code d’invitation") }
    func a11yMemberDistance(_ name: String, _ distance: String) -> String {
        String(format: t("%@，距離 %@", "%@、距離 %@", "%@, %@ away", "%@, à %@"), name, distance)
    }
    func a11yPeerSlot(_ slot: Int) -> String { String(format: t("%d 號隊友", "メンバー%d", "Teammate %d", "Coéquipier %d"), slot) }
    func a11yCallContact(_ name: String, _ number: String) -> String {
        String(format: t("撥打 %@，%@", "%@に電話、%@", "Call %@, %@", "Appeler %@, %@"), name, number)
    }
    var a11yClosePlan: String { t("關閉滑雪計畫", "スキープランを閉じる", "Close Ski Plan", "Fermer le plan de ski") }
    var a11yElevationProfile: String { t("高度剖面", "高低図", "Elevation profile", "Profil d’altitude") }
    var a11yDirection: String { t("方向", "方向", "Direction", "Direction") }
    var a11yExpand: String { t("展開", "展開", "Expand", "Déplier") }
    var a11yCollapse: String { t("收合", "折りたたむ", "Collapse", "Replier") }
    var a11yPlay: String { t("播放", "再生", "Play", "Lecture") }
    var a11yPause: String { t("暫停", "一時停止", "Pause", "Pause") }
    var a11yPlaybackSpeed: String { t("播放速度", "再生速度", "Playback speed", "Vitesse de lecture") }
    func a11ySpeedTimes(_ times: Int) -> String { String(format: t("%d 倍", "%d倍", "%d times", "%d fois"), times) }
    var a11yEndReplay: String { t("結束重播", "リプレイを終了", "End Replay", "Quitter le replay") }
    func a11yHeading(_ degrees: Int) -> String { String(format: t("方位 %d 度", "方位%d度", "Heading %d degrees", "Cap %d degrés"), degrees) }

    // MARK: Added in implementation (not in STRINGS.md; VoiceOver values and direction words)

    /// Value of a toggle button (the label never contains the state, NATIVE-SCREENS 6.4).
    var a11yToggleOn: String { t("開啟", "オン", "On", "Activé") }
    var a11yToggleOff: String { t("關閉", "オフ", "Off", "Désactivé") }

    /// Navigation arrow value, e.g. "右前方 30 度".
    func a11yRelativeDirection(_ direction: GSActivityFormat.RelativeDirection, degrees: Int) -> String {
        let word: String
        switch direction {
        case .ahead: return t("正前方", "正面", "Straight ahead", "Tout droit")
        case .aheadRight: word = t("右前方", "右前方", "Ahead right", "Devant à droite")
        case .right: word = t("右方", "右", "Right", "À droite")
        case .behindRight: word = t("右後方", "右後方", "Behind right", "Derrière à droite")
        case .behind: return t("正後方", "真後ろ", "Behind", "Derrière")
        case .behindLeft: word = t("左後方", "左後方", "Behind left", "Derrière à gauche")
        case .left: word = t("左方", "左", "Left", "À gauche")
        case .aheadLeft: word = t("左前方", "左前方", "Ahead left", "Devant à gauche")
        }
        return String(format: t("%@ %d 度", "%@ %d度", "%@, %d degrees", "%@, %d degrés"), word, degrees)
    }

    /// Eight-point compass name for the AR heading read-out.
    func compassPointName(_ index: Int) -> String {
        switch ((index % 8) + 8) % 8 {
        case 0: return t("北", "北", "North", "Nord")
        case 1: return t("東北", "北東", "Northeast", "Nord-est")
        case 2: return t("東", "東", "East", "Est")
        case 3: return t("東南", "南東", "Southeast", "Sud-est")
        case 4: return t("南", "南", "South", "Sud")
        case 5: return t("西南", "南西", "Southwest", "Sud-ouest")
        case 6: return t("西", "西", "West", "Ouest")
        default: return t("西北", "北西", "Northwest", "Nord-ouest")
        }
    }
}
