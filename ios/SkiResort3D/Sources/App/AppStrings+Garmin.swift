import Foundation

// Same words as Android's ui/settings/GarminStrings.kt.
extension AppStrings {
    var garminSection: String { t("手錶", "ウォッチ", "Watch", "Montre") }
    var garminTitle: String { t("Garmin 手錶", "Garminウォッチ", "Garmin watch", "Montre Garmin") }
    var garminOn: String { t("已連接", "接続済み", "Connected", "Connectée") }
    var garminOff: String { t("未連接", "未接続", "Not connected", "Non connectée") }
    var garminNeedsKey: String { t("需要新的金鑰", "新しいキーが必要です", "Needs a new key", "Nouvelle clé nécessaire") }
    var garminIntro: String {
        t(
            "用手錶的滑雪活動記錄，結束後同步到 Garmin Connect。之後打開 Ski Map，那天就會自動出現在「紀錄」裡，有趟數、落差、速度和路線重播。",
            "ウォッチのスキーアクティビティで記録し、終わったらGarmin Connectに同期します。次にSki Mapを開くと、その日が自動で「記録」に入り、本数・標高差・速度・ルート再生を見られます。",
            "Record with the ski activity on your watch and sync it to Garmin Connect. The next time you open Ski Map, that day is in your records, with runs, drop, speed and replay.",
            "Enregistrez avec l’activité ski de la montre et synchronisez avec Garmin Connect. À la prochaine ouverture de Ski Map, la journée est dans vos activités, avec descentes, dénivelé, vitesse et replay."
        )
    }
    var garminStepsTitle: String { t("連接一次就好", "接続は最初の1回だけ", "Connect once", "À connecter une seule fois") }
    var garminSteps: [String] {
        [
            t("打開下面的 Garmin 網頁，用你平常的 Garmin Connect 帳號登入。", "下のGarminのページを開き、いつものGarmin Connectのアカウントでログインします。", "Open the Garmin page below and sign in with your usual Garmin Connect account.", "Ouvrez la page Garmin ci-dessous et connectez-vous avec votre compte Garmin Connect habituel."),
            t("按「Create Key」（建立金鑰），同意條款，期限選最長的一年。金鑰是一長串字母和數字，讓 Ski Map 讀得到你的滑雪活動。", "「Create Key」（キーを作成）を押し、規約に同意して、期限は一番長い1年を選びます。キーは長い英数字で、Ski Mapがスキーの記録を読むために使います。", "Tap Create Key, accept the terms and choose the longest period, one year. The key is a long line of letters and numbers that lets Ski Map read your ski activities.", "Touchez Create Key (créer une clé), acceptez les conditions et choisissez la durée la plus longue, un an. La clé est une longue suite de lettres et de chiffres qui permet à Ski Map de lire vos activités de ski."),
            t("馬上複製整串金鑰，因為 Garmin 只顯示一次。沒複製到的話，刪掉再建立一個。然後回到這裡貼上，按「連接」。", "キーは一度しか表示されないので、すぐに全体をコピーします。コピーし忘れたら、削除して作り直してください。ここに戻って貼り付け、「接続」を押します。", "Copy the whole key right away: Garmin shows it only once. If you missed it, delete it and create another. Then come back, paste it here and tap Connect.", "Copiez tout de suite la clé entière : Garmin ne l’affiche qu’une fois. Si vous l’avez manquée, supprimez-la et créez-en une autre. Revenez ensuite ici, collez-la et touchez Connecter."),
        ]
    }
    var garminOpenPage: String { t("打開 Garmin 網頁", "Garminのページを開く", "Open the Garmin page", "Ouvrir la page Garmin") }
    var garminKeyField: String { t("貼上金鑰", "キーを貼り付け", "Paste the key", "Collez la clé") }
    var garminKeyNote: String {
        t(
            "金鑰等於你 Garmin 帳號資料的密碼。它只存在這支手機，只會傳給 Garmin。",
            "キーはGarminアカウントのデータを読むパスワードと同じです。このスマホだけに保存し、Garmin以外には送りません。",
            "The key opens the data in your Garmin account, like a password. It stays on this phone and is sent only to Garmin.",
            "La clé ouvre les données de votre compte Garmin, comme un mot de passe. Elle reste sur ce téléphone et n’est envoyée qu’à Garmin."
        )
    }
    var garminConnect: String { t("連接", "接続", "Connect", "Connecter") }
    var garminSyncNow: String { t("立即同步", "今すぐ同期", "Sync now", "Synchroniser") }
    var garminSyncing: String { t("同步中…", "同期中…", "Syncing…", "Synchronisation…") }
    var garminLastSync: String { t("上次同步", "前回の同期", "Last sync", "Dernière synchro") }
    var garminDisconnect: String { t("中斷連接", "接続を解除", "Disconnect", "Déconnecter") }
    var garminDisconnectNote: String {
        t("已經帶入的紀錄會留著。", "取り込んだ記録は残ります。", "The days already brought in stay.", "Les journées déjà importées restent.")
    }
    var garminRules: String {
        t("會帶入這個雪季（9 月起）的滑雪和單板活動。手機和手錶都記到的，同一趟只算一次；手機漏掉的，用手錶的補上。", "今シーズン（9月から）のスキーとスノーボードを取り込みます。スマホとウォッチの両方で記録した滑走は1本だけ数え、スマホで抜けた部分はウォッチの記録で補います。", "Brings in skiing and snowboarding from this season, since September. A run that both the phone and the watch recorded counts once, and the watch fills in what the phone missed.", "Importe le ski et le snowboard de cette saison, depuis septembre. Une descente enregistrée par le téléphone et la montre compte une seule fois, et la montre complète ce que le téléphone a manqué.")
    }

    func garminResult(_ result: GarminConnect.Result) -> String {
        var lines: [String] = []
        if result.added > 0 { lines.append(String(format: t("帶入了 %d 筆紀錄。", "%d件を取り込みました。", "Brought in: %d.", "Importées : %d."), result.added)) }
        if result.filledIn > 0 { lines.append(String(format: t("%d 筆手機也有紀錄，用手錶補上了漏掉的部分。", "%d件はスマホにも記録があり、抜けていた部分をウォッチで補いました。", "Filled in from the watch where the phone missed something: %d.", "Complétées par la montre là où le téléphone avait manqué quelque chose : %d."), result.filledIn)) }
        if result.alreadyRecorded > 0 { lines.append(String(format: t("%d 筆手機都記到了，沒有重複帶入。", "%d件はスマホにすべて記録があるため、重複して取り込みませんでした。", "Already recorded by the phone, so not added again: %d.", "Déjà enregistrées par le téléphone, donc pas ajoutées : %d."), result.alreadyRecorded)) }
        if result.waiting > 0 { lines.append(String(format: t("%d 筆等手機這次的錄製結束後再比對。", "%d件はスマホの記録が終わってから確認します。", "Waiting until the phone stops recording: %d.", "En attente de la fin de l’enregistrement du téléphone : %d."), result.waiting)) }
        if result.unreadable > 0 {
            lines.append(String(format: t("%d 筆讀不出來。", "%d件は読み取れませんでした。", "Could not be read: %d.", "Illisibles : %d."), result.unreadable))
        }
        return lines.isEmpty ? t("沒有新的滑雪紀錄。", "新しいスキーの記録はありません。", "No new ski days.", "Aucune nouvelle journée de ski.") : lines.joined(separator: "\n")
    }

    func garminProblem(_ problem: GarminProblem) -> String {
        switch problem {
        case .badKey:
            return t("Garmin 不接受這串金鑰。可能沒有複製完整，或已經到期。請到 Garmin 網頁刪掉舊的、建立新的，再貼到這裡。", "Garminがこのキーを受け付けません。全体をコピーできていないか、期限が切れています。Garminのページで古いキーを削除し、新しく作って貼り付けてください。", "Garmin does not accept this key. It may not have been copied whole, or it has run out. On the Garmin page, delete the old one, create a new one and paste it here.", "Garmin refuse cette clé. Elle n’a peut-être pas été copiée en entier, ou elle a expiré. Sur la page Garmin, supprimez l’ancienne, créez-en une nouvelle et collez-la ici.")
        case .tooManyRequests:
            return t("Garmin 暫時不讓我們讀取，請晚一點再試。", "Garminから一時的に読み取れません。しばらくしてからお試しください。", "Garmin does not let us read right now. Try again later.", "Garmin ne permet pas la lecture pour l’instant. Réessayez plus tard.")
        case .offline:
            return t("連不上 Garmin，有網路時會再試。", "Garminに接続できません。通信できるときに再試行します。", "Cannot reach Garmin. It is tried again with a connection.", "Garmin est injoignable. Nouvel essai dès qu’il y aura une connexion.")
        case .unexpected:
            return t("現在讀不到 Garmin 的資料。如果你連的是要登入的 Wi-Fi，請先登入，或晚一點再試。", "今はGarminのデータを読み取れません。ログインが必要なWi-Fiの場合は先にログインするか、しばらくしてからお試しください。", "Cannot read from Garmin right now. If your Wi-Fi needs a sign-in, do that first, or try again later.", "Lecture impossible chez Garmin pour l’instant. Si votre Wi-Fi demande une connexion, faites-la d’abord, ou réessayez plus tard.")
        }
    }
}
