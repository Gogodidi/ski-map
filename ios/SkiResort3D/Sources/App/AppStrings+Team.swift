import Foundation

extension AppStrings {
    // MARK: Profile

    var teamProfileTitle: String { t("我的名字和頭像", "名前とアイコン", "My Name and Avatar") }
    var teamProfileName: String { t("名字", "名前", "Name") }
    var teamProfileNamePlaceholder: String { t("隊友看到的名字", "メンバーに表示される名前", "The name your teammates see") }
    var teamProfileNameMissing: String { t("設定名字和頭像", "名前とアイコンを設定", "Set your name and avatar") }
    var teamProfileChoosePhoto: String { t("選照片", "写真を選ぶ", "Choose Photo") }
    var teamProfilePhotoFailed: String { t("這張照片打不開，請換一張。", "この写真は開けません。別の写真を選んでください。", "That photo couldn't be opened. Try another one.") }
    var teamProfileFooter: String {
        t(
            "只有同隊的人看得到。離開隊伍後，伺服器上的名字、頭像和位置會刪除。",
            "同じチームの人だけに表示されます。退出すると、サーバー上の名前・アイコン・位置は削除されます。",
            "Only people in your team can see this. When you leave, your name, avatar and position are deleted from the server."
        )
    }
    var teamProfileSave: String { t("儲存", "保存", "Save") }
    var profileSetupTitle: String { t("先設定名字和頭像", "名前とアイコンを決めましょう", "Pick a name and an avatar") }
    var profileSetupBody: String {
        t(
            "滑雪時，隊友靠這個認出你。之後可以在設定裡更改。",
            "ゲレンデで仲間があなたを見分ける目印です。あとで設定から変えられます。",
            "This is how your friends spot you on the mountain. You can change it later in Settings."
        )
    }
    var profileSetupDone: String { t("開始使用", "はじめる", "Get Started") }
    var avatarSearch: String { t("搜尋圖案，例如：狐狸", "イラストを検索（例：キツネ）", "Search pictures, such as fox") }
    var avatarClearSearch: String { t("清除搜尋", "検索をクリア", "Clear search") }
    var avatarNoResults: String { t("找不到這個圖案，換個字試試。", "見つかりません。別の言葉で試してください。", "No picture found. Try another word.") }
    var avatarBackground: String { t("背景顏色", "背景の色", "Background color") }
    func a11yAvatarBackground(_ number: Int) -> String { t("背景顏色 \(number)", "背景の色 \(number)", "Background color \(number)") }
    var avatarCredits: String {
        t(
            "頭像圖案：Microsoft Fluent Emoji（MIT）、Open Peeps、Lorelei、Notionists（CC0）。",
            "アイコンのイラスト：Microsoft Fluent Emoji（MIT）、Open Peeps、Lorelei、Notionists（CC0）。",
            "Avatar pictures: Microsoft Fluent Emoji (MIT), Open Peeps, Lorelei and Notionists (CC0)."
        )
    }

    // MARK: Sharing

    var teamShareMine: String { t("分享我的位置", "自分の位置を共有", "Share My Location") }
    func teamShareMineOn(_ hours: Int) -> String {
        t(
            "隊友看得到你，鎖屏也會更新。\(hours) 小時後自動關閉。",
            "メンバーに表示中。画面ロック中も更新し、\(hours)時間後に自動でオフになります。",
            "Your teammates can see you, also with the screen locked. Turns off after \(hours) hours."
        )
    }
    var teamShareMineOff: String {
        t("隊友現在看不到你的位置。", "メンバーにあなたの位置は表示されていません。", "Your teammates can't see where you are.")
    }
    var teamShareMineRemoving: String {
        t(
            "正在刪除你最後的位置，需要訊號才能完成。",
            "最後の位置を削除しています。完了には電波が必要です。",
            "Deleting your last position. This needs a signal."
        )
    }
    var teamOnline: String { t("已連線", "接続中", "Online") }
    var teamConnecting: String { t("連線中…", "接続しています…", "Connecting…") }
    var teamOffline: String { t("沒有連線", "オフライン", "Offline") }
    var teamOfflineHint: String {
        t(
            "看到的是最後一次收到的位置。有訊號時會自動更新。",
            "最後に受信した位置を表示しています。電波が戻ると自動で更新されます。",
            "Showing the last positions received. They update when you have signal again."
        )
    }
    var teamPositionNow: String { t("現在", "現在", "Now") }
    func teamPositionMinutesAgo(_ minutes: Int) -> String {
        minutes < 60
            ? t("\(minutes) 分鐘前", "\(minutes)分前", "\(minutes) min ago")
            : t("\(minutes / 60) 小時前", "\(minutes / 60)時間前", "\(minutes / 60) h ago")
    }
    var teamLocating: String { t("正在定位…", "現在地を取得しています…", "Finding your location…") }
    var teamNotSharing: String { t("沒有分享位置", "位置を共有していません", "Not sharing location") }
    func teamYou(_ name: String) -> String { t("\(name)（你）", "\(name)（あなた）", "\(name) (you)") }
    func teamDefaultName(_ owner: String) -> String { t("\(owner) 的隊伍", "\(owner)のチーム", "\(owner)'s team") }

    // MARK: Joining and managing

    func teamInviteTitle(_ code: String) -> String { t("加入隊伍 \(code)？", "チーム \(code) に参加しますか？", "Join team \(code)?") }
    var teamInviteBody: String {
        t("加入後，隊友會看到你的名字、頭像和位置。", "参加すると、あなたの名前・アイコン・位置がメンバーに表示されます。", "Your teammates will see your name, avatar and location.")
    }
    var teamMakeLeader: String { t("設為隊長", "リーダーにする", "Make Leader") }
    var teamRemoveMember: String { t("移出隊伍", "チームから外す", "Remove from Team") }
    func teamRemoveConfirm(_ name: String) -> String { t("把「\(name)」移出隊伍？", "「\(name)」をチームから外しますか？", "Remove \(name) from the team?") }
    var teamRemoveNewCode: String {
        t("邀請碼會換新，舊的不能再用。", "招待コードが新しくなり、古いコードは使えなくなります。", "The invite code changes, and the old one stops working.")
    }
    func a11yMemberActions(_ name: String) -> String { t("\(name) 的選項", "\(name) の操作", "Options for \(name)") }
    var teamLocationDenied: String {
        t("請先在設定裡允許 Ski Map 使用位置。", "設定で Ski Map に位置情報を許可してください。", "Allow Ski Map to use your location in Settings first.")
    }
    var teamOpenSettings: String { t("打開設定", "設定を開く", "Open Settings") }

    func teamNotice(_ notice: LiveTeamBackend.Notice) -> String {
        switch notice {
        case .offline:
            return t("連不上隊伍服務。請在有訊號時再試一次。", "チームサービスに接続できません。電波のある場所でもう一度お試しください。", "Can't reach the team service. Try again when you have signal.")
        case .teamNotFound:
            return t("找不到這個隊伍。請確認 6 碼邀請碼。", "チームが見つかりません。6桁の招待コードを確認してください。", "No team with that code. Check the 6-character invite code.")
        case .teamFull:
            return t("這個隊伍已滿 20 人。", "このチームは満員（20人）です。", "This team already has 20 people.")
        case .slowDown:
            return t("試太多次了，請過 10 分鐘再試。", "試行回数が多すぎます。10分後にお試しください。", "Too many tries. Wait 10 minutes.")
        case .removed:
            return t("你已經不在這個隊伍裡了。", "このチームのメンバーではなくなりました。", "You're no longer in this team.")
        case .alreadyInTeam:
            return t("請先離開目前的隊伍，再加入或建立另一個。", "先に今のチームから退出してください。", "Leave your current team before joining or creating another.")
        case .failed:
            return t("沒有成功，請再試一次。", "うまくいきませんでした。もう一度お試しください。", "That didn't work. Try again.")
        }
    }
}
