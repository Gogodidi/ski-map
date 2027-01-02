import Foundation

// Same words as Android's ui/settings/GarminStrings.kt.
extension AppStrings {
    var garminSection: String { t("手錶", "ウォッチ", "Watch") }
    var garminTitle: String { t("Garmin 手錶", "Garminウォッチ", "Garmin watch") }
    var garminOn: String { t("已連接", "接続済み", "Connected") }
    var garminOff: String { t("未連接", "未接続", "Not connected") }
    var garminNeedsKey: String { t("需要新的金鑰", "新しいキーが必要です", "Needs a new key") }
    var garminIntro: String {
        t(
            "用手錶的滑雪活動記錄，結束後同步到 Garmin Connect。之後打開 Ski Map，那天就會自動出現在「紀錄」裡，有趟數、落差、速度和路線重播。",
            "ウォッチのスキーアクティビティで記録し、終わったらGarmin Connectに同期します。次にSki Mapを開くと、その日が自動で「記録」に入り、本数・標高差・速度・ルート再生を見られます。",
            "Record with the ski activity on your watch and sync it to Garmin Connect. The next time you open Ski Map, that day is in your records, with runs, drop, speed and replay."
        )
    }
    var garminStepsTitle: String { t("連接一次就好", "接続は最初の1回だけ", "Connect once") }
    var garminSteps: [String] {
        [
            t("打開下面的 Garmin 網頁，用你平常的 Garmin Connect 帳號登入。", "下のGarminのページを開き、いつものGarmin Connectのアカウントでログインします。", "Open the Garmin page below and sign in with your usual Garmin Connect account."),
            t("按「Create Key」（建立金鑰），同意條款，期限選最長的一年。金鑰是一長串字母和數字，讓 Ski Map 讀得到你的滑雪活動。", "「Create Key」（キーを作成）を押し、規約に同意して、期限は一番長い1年を選びます。キーは長い英数字で、Ski Mapがスキーの記録を読むために使います。", "Tap Create Key, accept the terms and choose the longest period, one year. The key is a long line of letters and numbers that lets Ski Map read your ski activities."),
            t("馬上複製整串金鑰，因為 Garmin 只顯示一次。沒複製到的話，刪掉再建立一個。然後回到這裡貼上，按「連接」。", "キーは一度しか表示されないので、すぐに全体をコピーします。コピーし忘れたら、削除して作り直してください。ここに戻って貼り付け、「接続」を押します。", "Copy the whole key right away: Garmin shows it only once. If you missed it, delete it and create another. Then come back, paste it here and tap Connect."),
        ]
    }
    var garminOpenPage: String { t("打開 Garmin 網頁", "Garminのページを開く", "Open the Garmin page") }
    var garminKeyField: String { t("貼上金鑰", "キーを貼り付け", "Paste the key") }
    var garminKeyNote: String {
        t(
            "金鑰等於你 Garmin 帳號資料的密碼。它只存在這支手機，只會傳給 Garmin。",
            "キーはGarminアカウントのデータを読むパスワードと同じです。このスマホだけに保存し、Garmin以外には送りません。",
            "The key opens the data in your Garmin account, like a password. It stays on this phone and is sent only to Garmin."
        )
    }
    var garminConnect: String { t("連接", "接続", "Connect") }
    var garminSyncNow: String { t("立即同步", "今すぐ同期", "Sync now") }
    var garminSyncing: String { t("同步中…", "同期中…", "Syncing…") }
    var garminLastSync: String { t("上次同步", "前回の同期", "Last sync") }
    var garminDisconnect: String { t("中斷連接", "接続を解除", "Disconnect") }
    var garminDisconnectNote: String {
        t("已經帶入的紀錄會留著。", "取り込んだ記録は残ります。", "The days already brought in stay.")
    }
    var garminRules: String {
        t("會帶入這個雪季（9 月起）的滑雪和單板活動。手機和手錶都記到的，同一趟只算一次；手機漏掉的，用手錶的補上。", "今シーズン（9月から）のスキーとスノーボードを取り込みます。スマホとウォッチの両方で記録した滑走は1本だけ数え、スマホで抜けた部分はウォッチの記録で補います。", "Brings in skiing and snowboarding from this season, since September. A run that both the phone and the watch recorded counts once, and the watch fills in what the phone missed.")
    }

    func garminResult(_ result: GarminConnect.Result) -> String {
        var lines: [String] = []
        if result.added > 0 { lines.append(String(format: t("帶入了 %d 筆紀錄。", "%d件を取り込みました。", "Brought in: %d."), result.added)) }
        if result.filledIn > 0 { lines.append(String(format: t("%d 筆手機也有紀錄，用手錶補上了漏掉的部分。", "%d件はスマホにも記録があり、抜けていた部分をウォッチで補いました。", "Filled in from the watch where the phone missed something: %d."), result.filledIn)) }
        if result.alreadyRecorded > 0 { lines.append(String(format: t("%d 筆手機都記到了，沒有重複帶入。", "%d件はスマホにすべて記録があるため、重複して取り込みませんでした。", "Already recorded by the phone, so not added again: %d."), result.alreadyRecorded)) }
        if result.waiting > 0 { lines.append(String(format: t("%d 筆等手機這次的錄製結束後再比對。", "%d件はスマホの記録が終わってから確認します。", "Waiting until the phone stops recording: %d."), result.waiting)) }
        if result.unreadable > 0 {
            lines.append(String(format: t("%d 筆讀不出來。", "%d件は読み取れませんでした。", "Could not be read: %d."), result.unreadable))
        }
        return lines.isEmpty ? t("沒有新的滑雪紀錄。", "新しいスキーの記録はありません。", "No new ski days.") : lines.joined(separator: "\n")
    }

    func garminProblem(_ problem: GarminProblem) -> String {
        switch problem {
        case .badKey:
            return t("Garmin 不接受這串金鑰。可能沒有複製完整，或已經到期。請到 Garmin 網頁刪掉舊的、建立新的，再貼到這裡。", "Garminがこのキーを受け付けません。全体をコピーできていないか、期限が切れています。Garminのページで古いキーを削除し、新しく作って貼り付けてください。", "Garmin does not accept this key. It may not have been copied whole, or it has run out. On the Garmin page, delete the old one, create a new one and paste it here.")
        case .tooManyRequests:
            return t("Garmin 暫時不讓我們讀取，請晚一點再試。", "Garminから一時的に読み取れません。しばらくしてからお試しください。", "Garmin does not let us read right now. Try again later.")
        case .offline:
            return t("連不上 Garmin，有網路時會再試。", "Garminに接続できません。通信できるときに再試行します。", "Cannot reach Garmin. It is tried again with a connection.")
        case .unexpected:
            return t("現在讀不到 Garmin 的資料。如果你連的是要登入的 Wi-Fi，請先登入，或晚一點再試。", "今はGarminのデータを読み取れません。ログインが必要なWi-Fiの場合は先にログインするか、しばらくしてからお試しください。", "Cannot read from Garmin right now. If your Wi-Fi needs a sign-in, do that first, or try again later.")
        }
    }
}
