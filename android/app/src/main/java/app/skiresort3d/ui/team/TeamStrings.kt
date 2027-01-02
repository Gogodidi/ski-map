package app.skiresort3d.ui.team

import app.skiresort3d.data.team.TeamProblem

data class TeamStrings(
    val profileTitle: String,
    val profileSet: String,
    val name: String,
    val namePlaceholder: String,
    val choosePhoto: String,
    val removePhoto: String,
    val pickEmoji: String,
    val photoFailed: String,
    val profileFooter: String,
    val save: String,
    val edit: String,
    val shareMine: String,
    val shareOn: String,
    val shareWaiting: String,
    val sharePaused: String,
    val shareSos: String,
    val recordingShares: (String) -> String,
    val nearby: String,
    val shareOff: String,
    val shareRemoving: String,
    val online: String,
    val connecting: String,
    val offline: String,
    val offlineHint: String,
    val now: String,
    val minutesAgo: (Int) -> String,
    val hoursAgo: (Int) -> String,
    val notSharing: String,
    val locating: String,
    val you: (String) -> String,
    val members: String,
    val inviteCode: String,
    val defaultTeamName: (String) -> String,
    val inviteTitle: (String) -> String,
    val inviteBody: String,
    val makeLeader: String,
    val removeMember: String,
    val removeConfirm: (String) -> String,
    val memberActions: (String) -> String,
    val leaveConfirm: String,
    val disbandConfirm: String,
    val scanFailed: String,
    val problem: (TeamProblem) -> String,
)

fun teamStringsFor(localeCode: String): TeamStrings = when {
    localeCode.startsWith("ja") -> TeamStrings(
        profileTitle = "名前とアイコン",
        profileSet = "名前とアイコンを設定",
        name = "名前",
        namePlaceholder = "メンバーに表示される名前",
        choosePhoto = "写真を選ぶ",
        removePhoto = "写真を削除",
        pickEmoji = "または絵文字を選ぶ",
        photoFailed = "この写真は開けません。別の写真を選んでください。",
        profileFooter = "同じチームの人だけに表示されます。退出すると、サーバー上の名前・アイコン・位置は削除されます。",
        save = "保存",
        edit = "編集",
        shareMine = "記録中に位置を共有",
        shareOn = "共有中です。画面ロック中も更新し、一時停止や終了で止まります。",
        shareWaiting = "今はメンバーに表示されていません。「記録開始」を押すと共有します。",
        sharePaused = "記録は一時停止中で、メンバーには表示されません。",
        shareSos = "SOS 発信中は、記録していなくても位置を共有します。",
        recordingShares = { "「$it」のメンバーに位置を共有中" },
        nearby = "Bluetooth",
        shareOff = "記録中もメンバーに位置は表示されません。",
        shareRemoving = "最後の位置を削除しています。完了には電波が必要です。",
        online = "接続中",
        connecting = "接続しています…",
        offline = "オフライン",
        offlineHint = "最後に受信した位置を表示しています。電波が戻ると自動で更新されます。",
        now = "現在",
        minutesAgo = { "${it}分前" },
        hoursAgo = { "${it}時間前" },
        notSharing = "位置を共有していません",
        locating = "現在地を取得しています…",
        you = { "$it（あなた）" },
        members = "メンバー",
        inviteCode = "招待コード",
        defaultTeamName = { "${it}のチーム" },
        inviteTitle = { "チーム $it に参加しますか？" },
        inviteBody = "参加すると、名前とアイコンがメンバーに表示されます。位置が表示されるのは「記録開始」を押してからで、一時停止や終了で止まります。電波がないときは Bluetooth で近くのメンバーに伝えます。",
        makeLeader = "リーダーにする",
        removeMember = "チームから外す",
        removeConfirm = { "「$it」をチームから外しますか？招待コードが新しくなり、古いコードは使えなくなります。" },
        memberActions = { "$it の操作" },
        leaveConfirm = "このチームから退出しますか？",
        disbandConfirm = "このチームを解散しますか？全員が退出し、データは削除されます。",
        scanFailed = "チームのQRコードを読み取れませんでした。招待コードを直接入力することもできます。",
        problem = {
            when (it) {
                TeamProblem.OFFLINE -> "チームサービスに接続できません。電波のある場所でもう一度お試しください。"
                TeamProblem.NOT_MEMBER -> "このチームのメンバーではなくなりました。"
                TeamProblem.TEAM_NOT_FOUND -> "チームが見つかりません。6桁の招待コードを確認してください。"
                TeamProblem.TEAM_FULL -> "このチームは満員（20人）です。"
                TeamProblem.SLOW_DOWN -> "試行回数が多すぎます。10分後にお試しください。"
                TeamProblem.ALREADY_IN_TEAM -> "先に今のチームから退出してください。"
                TeamProblem.FAILED -> "うまくいきませんでした。もう一度お試しください。"
            }
        },
    )
    localeCode.startsWith("en") -> TeamStrings(
        profileTitle = "My name and avatar",
        profileSet = "Set your name and avatar",
        name = "Name",
        namePlaceholder = "The name your teammates see",
        choosePhoto = "Choose photo",
        removePhoto = "Remove photo",
        pickEmoji = "Or pick an emoji",
        photoFailed = "That photo couldn't be opened. Try another one.",
        profileFooter = "Only people in your team can see this. When you leave, your name, avatar and position are deleted from the server.",
        save = "Save",
        edit = "Edit",
        shareMine = "Share my location while recording",
        shareOn = "Sharing now, also with the screen locked. It stops when you pause or stop recording.",
        shareWaiting = "Your teammates can't see you now. Sharing begins when you start recording.",
        sharePaused = "Recording is paused, so your teammates can't see you.",
        shareSos = "While you send an SOS, your location is shared even without recording.",
        recordingShares = { "Your location is shared with $it" },
        nearby = "Bluetooth",
        shareOff = "Your teammates can't see where you are, even while you record.",
        shareRemoving = "Deleting your last position. This needs a signal.",
        online = "Online",
        connecting = "Connecting…",
        offline = "Offline",
        offlineHint = "Showing the last positions received. They update when you have signal again.",
        now = "Now",
        minutesAgo = { "$it min ago" },
        hoursAgo = { "$it h ago" },
        notSharing = "Not sharing location",
        locating = "Finding your location…",
        you = { "$it (you)" },
        members = "Members",
        inviteCode = "Invite code",
        defaultTeamName = { "$it's team" },
        inviteTitle = { "Join team $it?" },
        inviteBody = "Your teammates will see your name and avatar. They see your location only after you start recording, until you pause or stop. Without a signal, Bluetooth tells teammates nearby.",
        makeLeader = "Make leader",
        removeMember = "Remove from team",
        removeConfirm = { "Remove $it from the team? The invite code changes, and the old one stops working." },
        memberActions = { "Options for $it" },
        leaveConfirm = "Leave this team?",
        disbandConfirm = "Disband this team? Everyone leaves and its data is deleted.",
        scanFailed = "Couldn't read a team QR code. You can type the invite code instead.",
        problem = {
            when (it) {
                TeamProblem.OFFLINE -> "Can't reach the team service. Try again when you have signal."
                TeamProblem.NOT_MEMBER -> "You're no longer in this team."
                TeamProblem.TEAM_NOT_FOUND -> "No team with that code. Check the 6-character invite code."
                TeamProblem.TEAM_FULL -> "This team already has 20 people."
                TeamProblem.SLOW_DOWN -> "Too many tries. Wait 10 minutes."
                TeamProblem.ALREADY_IN_TEAM -> "Leave your current team before joining or creating another."
                TeamProblem.FAILED -> "That didn't work. Try again."
            }
        },
    )
    else -> TeamStrings(
        profileTitle = "我的名字和頭像",
        profileSet = "設定名字和頭像",
        name = "名字",
        namePlaceholder = "隊友看到的名字",
        choosePhoto = "選照片",
        removePhoto = "移除照片",
        pickEmoji = "或選一個圖案",
        photoFailed = "這張照片打不開，請換一張。",
        profileFooter = "只有同隊的人看得到。離開小隊後，伺服器上的名字、頭像和位置會刪除。",
        save = "儲存",
        edit = "編輯",
        shareMine = "紀錄時分享我的位置",
        shareOn = "正在分享。隊友看得到你，鎖屏也會更新；暫停或結束紀錄就停止。",
        shareWaiting = "隊友現在看不到你。按「開始紀錄」後才會分享。",
        sharePaused = "紀錄已暫停，隊友看不到你。",
        shareSos = "正在發 SOS，沒有在紀錄也會分享位置。",
        recordingShares = { "「$it」的隊友看得到你的位置" },
        nearby = "藍牙",
        shareOff = "紀錄時隊友也看不到你的位置。",
        shareRemoving = "正在刪除你最後的位置，需要訊號才能完成。",
        online = "已連線",
        connecting = "連線中…",
        offline = "沒有連線",
        offlineHint = "看到的是最後一次收到的位置。有訊號時會自動更新。",
        now = "現在",
        minutesAgo = { "$it 分鐘前" },
        hoursAgo = { "$it 小時前" },
        notSharing = "沒有分享位置",
        locating = "正在定位…",
        you = { "$it（你）" },
        members = "隊員",
        inviteCode = "邀請碼",
        defaultTeamName = { "$it 的小隊" },
        inviteTitle = { "加入小隊 $it？" },
        inviteBody = "加入後，隊友會看到你的名字和頭像。只有在你按「開始紀錄」之後，他們才看得到你的位置；暫停或結束就停止。沒有訊號時，會用藍牙告訴附近的隊友。",
        makeLeader = "設為隊長",
        removeMember = "移出小隊",
        removeConfirm = { "把「$it」移出小隊？邀請碼會換新，舊的不能再用。" },
        memberActions = { "$it 的選項" },
        leaveConfirm = "離開這個小隊？",
        disbandConfirm = "解散這個小隊？所有人都會離開，資料會刪除。",
        scanFailed = "沒有讀到小隊的 QR Code。也可以直接輸入邀請碼。",
        problem = {
            when (it) {
                TeamProblem.OFFLINE -> "連不上小隊服務。請在有訊號時再試一次。"
                TeamProblem.NOT_MEMBER -> "你已經不在這個小隊裡了。"
                TeamProblem.TEAM_NOT_FOUND -> "找不到這個小隊。請確認 6 碼邀請碼。"
                TeamProblem.TEAM_FULL -> "這個小隊已滿 20 人。"
                TeamProblem.SLOW_DOWN -> "試太多次了，請過 10 分鐘再試。"
                TeamProblem.ALREADY_IN_TEAM -> "請先離開目前的小隊，再加入或建立另一個。"
                TeamProblem.FAILED -> "沒有成功，請再試一次。"
            }
        },
    )
}
