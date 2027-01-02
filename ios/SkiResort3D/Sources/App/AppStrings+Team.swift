import Foundation

extension AppStrings {
    // MARK: Profile

    var teamProfileTitle: String { t("我的名字和頭像", "名前とアイコン", "My Name and Avatar", "Mon nom et mon avatar") }
    var teamProfileName: String { t("名字", "名前", "Name", "Nom") }
    var teamProfileNamePlaceholder: String { t("隊友看到的名字", "メンバーに表示される名前", "The name your teammates see", "Le nom que voient vos coéquipiers") }
    var teamProfileNameMissing: String { t("設定名字和頭像", "名前とアイコンを設定", "Set your name and avatar", "Choisir un nom et un avatar") }
    var teamProfileChoosePhoto: String { t("選照片", "写真を選ぶ", "Choose Photo", "Choisir une photo") }
    var teamProfilePhotoFailed: String { t("這張照片打不開，請換一張。", "この写真は開けません。別の写真を選んでください。", "That photo couldn't be opened. Try another one.", "Cette photo ne s’ouvre pas. Essayez-en une autre.") }
    var teamProfileFooter: String {
        t(
            "只有同隊的人看得到。離開隊伍後，伺服器上的名字、頭像和位置會刪除。",
            "同じチームの人だけに表示されます。退出すると、サーバー上の名前・アイコン・位置は削除されます。",
            "Only people in your team can see this. When you leave, your name, avatar and position are deleted from the server.",
            "Seule votre équipe peut le voir. Quand vous la quittez, votre nom, votre avatar et votre position sont supprimés du serveur."
        )
    }
    var teamProfileSave: String { t("儲存", "保存", "Save", "Enregistrer") }
    var profileSetupTitle: String { t("先設定名字和頭像", "名前とアイコンを決めましょう", "Pick a name and an avatar", "Choisissez un nom et un avatar") }
    var profileSetupBody: String {
        t(
            "滑雪時，隊友靠這個認出你。之後可以在設定裡更改。",
            "ゲレンデで仲間があなたを見分ける目印です。あとで設定から変えられます。",
            "This is how your friends spot you on the mountain. You can change it later in Settings.",
            "C’est ainsi que vos amis vous repèrent sur les pistes. Vous pourrez changer plus tard dans les réglages."
        )
    }
    var profileSetupDone: String { t("開始使用", "はじめる", "Get Started", "Commencer") }
    var avatarSearch: String { t("搜尋圖案，例如：狐狸", "イラストを検索（例：キツネ）", "Search pictures, such as fox", "Chercher une image, par ex. renard") }
    var avatarClearSearch: String { t("清除搜尋", "検索をクリア", "Clear search", "Effacer la recherche") }
    var avatarNoResults: String { t("找不到這個圖案，換個字試試。", "見つかりません。別の言葉で試してください。", "No picture found. Try another word.", "Aucune image trouvée. Essayez un autre mot.") }
    var avatarBackground: String { t("背景顏色", "背景の色", "Background color", "Couleur de fond") }
    func a11yAvatarBackground(_ number: Int) -> String { t("背景顏色 \(number)", "背景の色 \(number)", "Background color \(number)", "Couleur de fond \(number)") }
    var avatarCredits: String {
        t(
            "頭像圖案：Microsoft Fluent Emoji（MIT）、Open Peeps、Lorelei、Notionists（CC0）。",
            "アイコンのイラスト：Microsoft Fluent Emoji（MIT）、Open Peeps、Lorelei、Notionists（CC0）。",
            "Avatar pictures: Microsoft Fluent Emoji (MIT), Open Peeps, Lorelei and Notionists (CC0).",
            "Images des avatars : Microsoft Fluent Emoji (MIT), Open Peeps, Lorelei et Notionists (CC0)."
        )
    }

    // MARK: Sharing

    var teamShareMine: String { t("紀錄時分享我的位置", "記録中に位置を共有", "Share My Location While Recording", "Partager ma position pendant l’enregistrement") }
    var teamShareMineOn: String {
        t("正在分享。隊友看得到你，鎖屏也會更新；暫停或結束紀錄就停止。",
          "共有中です。画面ロック中も更新し、一時停止や終了で止まります。",
          "Sharing now, also with the screen locked. It stops when you pause or stop recording.",
          "Partage en cours, même écran verrouillé. Il s’arrête avec la pause ou la fin de l’enregistrement.")
    }
    var teamShareMineWaiting: String {
        t("隊友現在看不到你。按「開始紀錄」後才會分享。",
          "今はメンバーに表示されていません。「記録開始」を押すと共有します。",
          "Your teammates can't see you now. Sharing begins when you start recording.",
          "Vos coéquipiers ne vous voient pas pour l’instant. Le partage commence avec l’enregistrement.")
    }
    var teamShareMinePaused: String {
        t("紀錄已暫停，隊友看不到你。", "記録は一時停止中で、メンバーには表示されません。", "Recording is paused, so your teammates can't see you.", "L’enregistrement est en pause : vos coéquipiers ne vous voient pas.")
    }
    var teamShareMineOff: String {
        t("紀錄時隊友也看不到你的位置。", "記録中もメンバーに位置は表示されません。", "Your teammates can't see where you are, even while you record.", "Vos coéquipiers ne voient pas où vous êtes, même pendant l’enregistrement.")
    }
    var teamShareSos: String {
        t("正在發 SOS，沒有在紀錄也會分享位置。", "SOS 発信中は、記録していなくても位置を共有します。", "While you send an SOS, your location is shared even without recording.", "Pendant un SOS, votre position est partagée même sans enregistrement.")
    }
    var teamSosSend: String { t("向隊友發 SOS 和我的位置", "メンバーに SOS と位置を送る", "Send SOS and My Location to My Team", "Envoyer un SOS et ma position à l’équipe") }
    var teamSosButton: String { t("發 SOS", "SOS を送る", "Send SOS", "Envoyer un SOS") }
    var teamSosConfirm: String {
        t("這會把 SOS 和你的位置送給隊友，直到你取消。隊友不一定會馬上看到，也不會通知救援。緊急時請先打電話求救。",
          "取り消すまで、SOS と位置をメンバーに送ります。すぐに見てもらえるとは限らず、救助隊にも通知されません。緊急のときは、先に電話で助けを呼んでください。",
          "This sends an SOS and your location to your team until you end it. They may not see it right away, and it does not alert rescue. In an emergency, call for help first.",
          "Envoie un SOS et votre position à l’équipe jusqu’à ce que vous l’arrêtiez. Vos coéquipiers ne le verront peut-être pas tout de suite, et les secours ne sont pas prévenus. En cas d’urgence, appelez d’abord les secours.")
    }
    var teamSosOn: String { t("正在向隊友求救", "メンバーに SOS を発信中", "Calling your team for help", "Appel à l’aide envoyé à l’équipe") }
    func teamSosProgress(_ delivery: SosDelivery) -> String {
        switch delivery {
        case .sending:
            return t("SOS 正在送出。沒有網路時，只有附近的隊友能用藍牙收到。",
                     "SOS を送信しています。通信できない間は、近くのメンバーにだけ Bluetooth で届きます。",
                     "Sending the SOS. Without a connection, only teammates nearby can get it, over Bluetooth.",
                     "Envoi du SOS. Sans connexion, seuls les coéquipiers proches peuvent le recevoir, par Bluetooth.")
        case .withoutPosition:
            return t("SOS 已送到伺服器，但還不知道你的位置，也不保證隊友已經看到。請開啟定位；緊急時請直接打電話，說明你在哪裡。",
                     "SOS はサーバーに届きましたが、まだ位置がわからず、メンバーが見たとも限りません。位置情報をオンにしてください。緊急のときは、すぐ電話で場所を伝えてください。",
                     "The SOS is on the server, but your location is not known yet, and your teammates may not have seen it. Turn on location. In an emergency, call right away and say where you are.",
                     "Le SOS est sur le serveur, mais votre position n’est pas encore connue et vos coéquipiers ne l’ont peut-être pas vu. Activez la localisation. En cas d’urgence, appelez tout de suite et dites où vous êtes.")
        case .delivered:
            return t("SOS 已送到伺服器，但不保證隊友已經看到。隊友的手機有網路時，打開 App 或正在紀錄就看得到；App 關著時只能盡量通知。緊急時請直接打電話求救。",
                     "SOS はサーバーに届きましたが、メンバーが見たとは限りません。電波があれば、アプリを開いている人と記録中の人には表示されます。アプリを閉じている人には、できる範囲で通知します。緊急のときは、すぐ電話で助けを呼んでください。",
                     "The SOS is on the server, but that does not mean your teammates have seen it. With a connection, they see it while the app is open or recording. If it is closed, we can only try to notify them. In an emergency, call for help right away.",
                     "Le SOS est sur le serveur, mais cela ne veut pas dire que vos coéquipiers l’ont vu. Avec une connexion, ils le voient si l’app est ouverte ou enregistre. Si elle est fermée, nous ne pouvons qu’essayer de les prévenir. En cas d’urgence, appelez tout de suite les secours.")
        case .ending: return teamSosEndingBody
        case .ended: return teamSosEndedByMeBody
        }
    }
    func teamSosEndedTitle(_ who: String) -> String { t("\(who) 取消了 SOS", "\(who) が SOS を取り消しました", "\(who) ended the SOS", "\(who) a mis fin au SOS") }
    var teamSosEndedBody: String {
        t("如果不放心，請聯絡對方確認。", "心配なときは本人に連絡してください。", "If you are not sure, get in touch with them.", "En cas de doute, contactez cette personne.")
    }
    var teamSosEnd: String { t("我沒事了，取消 SOS", "無事です。SOS を取り消す", "I'm OK, End SOS", "Tout va bien, arrêter le SOS") }
    var teamSosEnding: String { t("正在取消 SOS", "SOS を取り消しています", "Ending the SOS", "Arrêt du SOS") }
    var teamSosEndedByMe: String { t("已取消 SOS", "SOS を取り消しました", "You Ended the SOS", "Vous avez arrêté le SOS") }
    var teamSosEndingBody: String {
        t("沒有網路時，要等手機連上網路後，隊友才會知道。",
          "通信できない間は、つながってからメンバーに伝わります。",
          "Without a connection, your teammates only find out once your phone is back online.",
          "Sans connexion, vos coéquipiers ne le sauront que lorsque votre téléphone sera de nouveau en ligne.")
    }
    var teamSosEndedByMeBody: String {
        t("伺服器已經收到取消。隊友的手機連上網路時就會看到。",
          "取り消しはサーバーに届きました。メンバーには、スマホがつながったときに伝わります。",
          "The server knows that it is over. Your teammates see it when their phone is online.",
          "Le serveur sait que c’est terminé. Vos coéquipiers le verront quand leur téléphone sera en ligne.")
    }
    var teamPositionNearby: String { t("藍牙", "Bluetooth", "Bluetooth", "Bluetooth") }
    func teamRecordingShares(_ team: String) -> String {
        t("「\(team)」的隊友看得到你的位置", "「\(team)」のメンバーに位置を共有中", "Your location is shared with \(team)", "Votre position est partagée avec \(team)")
    }
    var recordingForgottenTitle: String { t("已自動結束紀錄", "記録を自動で終了しました", "Recording ended automatically", "Enregistrement arrêté automatiquement") }
    var recordingForgottenBody: String {
        t("你在同一個地方超過 2 小時，或已紀錄 12 小時。紀錄已儲存，位置也不再分享。",
          "同じ場所に2時間以上いたか、記録が12時間に達しました。記録は保存され、位置の共有も止まりました。",
          "You stayed in one place for over 2 hours, or recorded for 12. The recording is saved and your location is no longer shared.",
          "Vous êtes resté plus de 2 heures au même endroit, ou l’enregistrement a duré 12 heures. Il est sauvegardé et votre position n’est plus partagée.")
    }
    var teamShareMineRemoving: String {
        t(
            "正在刪除你最後的位置，需要訊號才能完成。",
            "最後の位置を削除しています。完了には電波が必要です。",
            "Deleting your last position. This needs a signal.",
            "Suppression de votre dernière position. Il faut du réseau."
        )
    }
    var teamOnline: String { t("已連線", "接続中", "Online", "En ligne") }
    var teamConnecting: String { t("連線中…", "接続しています…", "Connecting…", "Connexion…") }
    var teamOffline: String { t("沒有連線", "オフライン", "Offline", "Hors ligne") }
    var teamOfflineHint: String {
        t(
            "看到的是最後一次收到的位置。有訊號時會自動更新。",
            "最後に受信した位置を表示しています。電波が戻ると自動で更新されます。",
            "Showing the last positions received. They update when you have signal again.",
            "Dernières positions reçues. Elles s’actualiseront au retour du réseau."
        )
    }
    var teamPositionNow: String { t("現在", "現在", "Now", "À l’instant") }
    func teamPositionMinutesAgo(_ minutes: Int) -> String {
        minutes < 60
            ? t("\(minutes) 分鐘前", "\(minutes)分前", "\(minutes) min ago", "Il y a \(minutes) min")
            : t("\(minutes / 60) 小時前", "\(minutes / 60)時間前", "\(minutes / 60) h ago", "Il y a \(minutes / 60) h")
    }
    /// When a call for help was sent, and how old the position is: they are not the same.
    func teamSosSentAt(_ clock: String) -> String { t("\(clock) 發出", "\(clock) に発信", "sent \(clock)", "envoyé à \(clock)") }
    func teamPositionFrom(_ age: String) -> String { t("位置：\(age)", "位置：\(age)", "position: \(age)", "position : \(age)") }
    var teamNoPositionYet: String { t("還不知道位置", "位置はまだ不明", "position not known yet", "position encore inconnue") }
    var teamLocating: String { t("正在定位…", "現在地を取得しています…", "Finding your location…", "Recherche de votre position…") }
    var teamNotSharing: String { t("沒有分享位置", "位置を共有していません", "Not sharing location", "Ne partage pas sa position") }
    func teamYou(_ name: String) -> String { t("\(name)（你）", "\(name)（あなた）", "\(name) (you)", "\(name) (vous)") }
    func teamDefaultName(_ owner: String) -> String { t("\(owner) 的隊伍", "\(owner)のチーム", "\(owner)'s team", "Équipe de \(owner)") }

    // MARK: Joining and managing

    var teamInviteMessage: String { t("加入我的滑雪隊伍", "スキーチームに参加しませんか？", "Join my ski team", "Rejoignez mon équipe de ski") }
    func teamInviteTitle(_ code: String) -> String { t("加入隊伍 \(code)？", "チーム \(code) に参加しますか？", "Join team \(code)?", "Rejoindre l’équipe \(code) ?") }
    var teamInviteBody: String {
        t("加入後，隊友會看到你的名字和頭像。只有在你按「開始紀錄」之後，他們才看得到你的位置；暫停或結束就停止。沒有訊號時，會用藍牙告訴附近的隊友。",
          "参加すると、名前とアイコンがメンバーに表示されます。位置が表示されるのは「記録開始」を押してからで、一時停止や終了で止まります。電波がないときは Bluetooth で近くのメンバーに伝えます。",
          "Your teammates will see your name and avatar. They see your location only after you start recording, until you pause or stop. Without a signal, Bluetooth tells teammates nearby.",
          "Vos coéquipiers verront votre nom et votre avatar. Ils ne voient votre position qu’une fois l’enregistrement lancé, jusqu’à la pause ou l’arrêt. Sans réseau, le Bluetooth prévient les coéquipiers proches.")
    }
    var teamMakeLeader: String { t("設為隊長", "リーダーにする", "Make Leader", "Nommer responsable") }
    var teamRemoveMember: String { t("移出隊伍", "チームから外す", "Remove from Team", "Retirer de l’équipe") }
    func teamRemoveConfirm(_ name: String) -> String { t("把「\(name)」移出隊伍？", "「\(name)」をチームから外しますか？", "Remove \(name) from the team?", "Retirer \(name) de l’équipe ?") }
    var teamRemoveNewCode: String {
        t("邀請碼會換新，舊的不能再用。", "招待コードが新しくなり、古いコードは使えなくなります。", "The invite code changes, and the old one stops working.", "Le code d’invitation change, et l’ancien ne marche plus.")
    }
    func a11yMemberActions(_ name: String) -> String { t("\(name) 的選項", "\(name) の操作", "Options for \(name)", "Options pour \(name)") }
    var teamOpenSettings: String { t("打開設定", "設定を開く", "Open Settings", "Ouvrir Réglages") }

    func teamNotice(_ notice: LiveTeamBackend.Notice) -> String {
        switch notice {
        case .offline:
            return t("連不上隊伍服務。請在有訊號時再試一次。", "チームサービスに接続できません。電波のある場所でもう一度お試しください。", "Can't reach the team service. Try again when you have signal.", "Service d’équipe injoignable. Réessayez quand vous aurez du réseau.")
        case .teamNotFound:
            return t("找不到這個隊伍。請確認 6 碼邀請碼。", "チームが見つかりません。6桁の招待コードを確認してください。", "No team with that code. Check the 6-character invite code.", "Aucune équipe avec ce code. Vérifiez les 6 caractères du code d’invitation.")
        case .teamFull:
            return t("這個隊伍已滿 20 人。", "このチームは満員（20人）です。", "This team already has 20 people.", "Cette équipe compte déjà 20 personnes.")
        case .slowDown:
            return t("試太多次了，請過 10 分鐘再試。", "試行回数が多すぎます。10分後にお試しください。", "Too many tries. Wait 10 minutes.", "Trop d’essais. Attendez 10 minutes.")
        case .removed:
            return t("你已經不在這個隊伍裡了。", "このチームのメンバーではなくなりました。", "You're no longer in this team.", "Vous ne faites plus partie de cette équipe.")
        case .alreadyInTeam:
            return t("請先離開目前的隊伍，再加入或建立另一個。", "先に今のチームから退出してください。", "Leave your current team before joining or creating another.", "Quittez votre équipe actuelle avant d’en rejoindre ou d’en créer une autre.")
        case .failed:
            return t("沒有成功，請再試一次。", "うまくいきませんでした。もう一度お試しください。", "That didn't work. Try again.", "Cela n’a pas marché. Réessayez.")
        }
    }
}
