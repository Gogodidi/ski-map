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
            t("打開下面的 Garmin Connect 網頁並登入。", "下のGarmin Connectのページを開いてログインします。", "Open the Garmin Connect page below and sign in."),
            t("建立個人 API 金鑰。金鑰會到期，期限選長一點就不用常換。", "個人用APIキーを作ります。キーには期限があるので、長めを選ぶと楽です。", "Create a personal API key. Keys run out, so choose a long period."),
            t("金鑰只會顯示一次。複製後回到這裡貼上。", "キーは一度しか表示されません。コピーして、ここに貼り付けます。", "The key is shown only once. Copy it and paste it here."),
        ]
    }
    var garminOpenPage: String { t("打開 Garmin Connect 網頁", "Garmin Connectのページを開く", "Open Garmin Connect") }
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
        t(
            "會帶入這個雪季（9 月起）的滑雪和單板活動。同一段時間手機已經有紀錄的話，就不會再帶入手錶的。",
            "今シーズン（9月から）のスキーとスノーボードを取り込みます。同じ時間の記録がスマホにある場合、ウォッチの記録は取り込みません。",
            "Brings in skiing and snowboarding from this season, since September. When the phone recorded the same time, the watch's recording is left out, so nothing counts twice."
        )
    }

    func garminResult(_ result: GarminConnect.Result) -> String {
        var lines: [String] = []
        if result.added > 0 { lines.append(String(format: t("帶入了 %d 筆紀錄。", "%d件を取り込みました。", "Brought in: %d."), result.added)) }
        if result.alreadyRecorded > 0 {
            lines.append(String(format: t("%d 筆手機已經有紀錄，沒有重複帶入。", "%d件はスマホに記録があるため取り込みませんでした。", "Already recorded by the phone: %d."), result.alreadyRecorded))
        }
        if result.unreadable > 0 {
            lines.append(String(format: t("%d 筆讀不出來。", "%d件は読み取れませんでした。", "Could not be read: %d."), result.unreadable))
        }
        return lines.isEmpty ? t("沒有新的滑雪紀錄。", "新しいスキーの記録はありません。", "No new ski days.") : lines.joined(separator: "\n")
    }

    func garminProblem(_ problem: GarminProblem) -> String {
        switch problem {
        case .badKey:
            return t("Garmin 不接受這個金鑰，可能貼錯或過期了。請建立新的金鑰再貼上。", "Garminがこのキーを受け付けません。貼り間違いか期限切れです。新しいキーを作って貼り付けてください。", "Garmin does not accept this key. It may be mistyped or expired. Create a new one and paste it.")
        case .tooManyRequests:
            return t("Garmin 要我們晚一點再試。", "Garminの制限中です。少し待ってからお試しください。", "Garmin asks to try again later.")
        case .offline:
            return t("連不上 Garmin，有網路時會再試。", "Garminに接続できません。通信できるときに再試行します。", "Cannot reach Garmin. It is tried again with a connection.")
        case .unexpected:
            return t("Garmin 的回覆看不懂，請晚一點再試。", "Garminの応答を読み取れません。しばらくしてからお試しください。", "Garmin gave an unexpected answer. Try again later.")
        }
    }
}
