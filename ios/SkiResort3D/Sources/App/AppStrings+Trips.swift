import Foundation

/// Ski trips. The same words as `TripStrings.kt` on Android.
extension AppStrings {
    var tripTab: String { t("行程", "旅程", "Trips") }
    var tripEmptyTitle: String { t("規劃一趟滑雪假期", "スキー旅行を計画しよう", "Plan a ski trip") }
    var tripEmptyBody: String { t("選好雪場和日期，就能用 QR Code 或連結邀請朋友加入。", "スキー場と日程を選ぶと、QRコードとリンクで友だちを招待できます。", "Pick a resort and dates, then invite friends with a QR code or a link.") }
    var tripCreate: String { t("建立滑雪假期", "スキー旅行を作る", "Create a ski trip") }
    var tripJoin: String { t("用邀請碼加入", "招待コードで参加", "Join with a code") }
    var tripJoinHint: String { t("貼上朋友給的邀請連結或 6 碼邀請碼，也可以掃描 QR Code。", "友だちの招待リンクか6桁のコードを貼り付けるか、QRコードを読み取ってください。", "Paste your friend's invite link or 6-character code, or scan their QR code.") }
    var tripCodeLabel: String { t("邀請碼", "招待コード", "Invite code") }
    var tripScan: String { t("掃描 QR Code", "QRコードを読み取る", "Scan QR code") }
    var tripPast: String { t("過去的假期", "終わった旅行", "Past trips") }
    var tripMyPlans: String { t("我的路線和住宿點", "ルートと宿泊先", "My routes and lodging") }
    var tripNewRoute: String { t("在地圖上排新路線", "地図で新しいルートを作る", "Plan a new route on the map") }
    var tripPlanner: String { t("登山與野雪規劃", "登山・バックカントリー計画", "Hiking and backcountry planner") }
    var tripPlannerBody: String { t("沿步道畫路線、熱力圖，以及已儲存的路線", "登山道に沿ったルート作成、ヒートマップ、保存したルート", "Routes along trails, heatmap and your saved routes") }
    var tripName: String { t("假期名稱", "旅行の名前", "Trip name") }
    var tripResort: String { t("雪場", "スキー場", "Resort") }
    var tripChooseResort: String { t("選擇雪場", "スキー場を選ぶ", "Choose a resort") }
    var tripSearchResort: String { t("搜尋雪場", "スキー場を検索", "Search resorts") }
    var tripCreateBtn: String { t("建立", "作成", "Create") }
    var tripSave: String { t("儲存", "保存", "Save") }
    var tripDone: String { t("完成", "完了", "Done") }
    var tripOver: String { t("已結束", "終了", "Ended") }
    var tripOpenMap: String { t("開啟 3D 地圖", "3D地図を開く", "Open 3D map") }
    var tripInvite: String { t("邀請朋友", "友だちを招待", "Invite friends") }
    var tripInviteTitle: String { t("邀請朋友", "友だちを招待", "Invite friends") }
    var tripInviteHint: String { t("朋友用相機掃描，或直接傳連結。還沒裝 App 的人會看到下載方式。", "カメラでQRコードを読み取るか、リンクを送ってください。アプリがない人には入手方法が表示されます。", "Scan this with a camera, or send the link. Friends without the app are told how to get it.") }
    var tripShare: String { t("分享連結", "リンクを共有", "Share link") }
    var tripWho: String { t("一起去的人", "メンバー", "Who's coming") }
    var tripOrganizer: String { t("主辦人", "主催者", "Organizer") }
    var tripRemove: String { t("移出假期", "旅行から外す", "Remove from trip") }
    var tripLodging: String { t("住宿", "宿泊先", "Lodging") }
    var tripNoLodging: String { t("還沒選", "未設定", "Not set") }
    var tripChooseLodging: String { t("在地圖上選", "地図で選ぶ", "Choose on map") }
    var tripChangeLodging: String { t("更改", "変更", "Change") }
    var tripClearLodging: String { t("移除", "削除", "Remove") }
    var tripNotChosen: String { t("還沒選", "未設定", "Not set") }
    var tripTonight: String { t("這天的住宿點", "この日の宿泊先", "Where you stay this day") }
    var tripOtherLodgingTonight: String { t("這天住別的地方", "この日だけ別の宿にする", "Stay somewhere else this day") }
    var tripSameLodging: String { t("改回平常的住宿點", "いつもの宿に戻す", "Use the usual lodging") }
    var tripToday: String { t("今天", "今日", "Today") }
    var tripPlanDay: String { t("編輯這天", "予定を編集", "Edit plan") }
    var tripNote: String { t("備註", "メモ", "Note") }
    var tripNotePlaceholder: String { t("集合時間、地點、想滑的雪道", "集合時間、場所、行きたいコースなど", "Meeting time and place, runs to try…") }
    var tripRoute: String { t("路線", "ルート", "Route") }
    var tripNoRoute: String { t("還沒排路線", "ルートは未定", "No route yet") }
    var tripChooseRoute: String { t("選已儲存的路線", "保存したルートから選ぶ", "Choose a saved route") }
    var tripRemoveRoute: String { t("移除路線", "ルートを外す", "Remove route") }
    var tripNoSavedRoutes: String { t("還沒有儲存的路線。在 3D 地圖上把纜車和雪道連起來並儲存，就能在這裡選。", "保存したルートがありません。3D地図でリフトとコースをつないで保存すると、ここで選べます。", "No saved routes. Link lifts and runs on the 3D map and save them, then choose one here.") }
    var tripNotRecorded: String { t("沒有紀錄", "記録なし", "Nothing recorded") }
    var tripSkiedDay: String { t("在地圖上看滑過的路線，或補上缺的", "滑ったルートを地図で見る・追加する", "See or add to where I skied") }
    var tripSkiedAll: String { t("在地圖上看整段假期滑過的路線", "旅行中に滑ったルートを地図で見る", "See where I skied on this trip") }
    var tripFillIn: String { t("補上沒記錄到的路線", "記録されなかったコースを追加する", "Add runs that were not recorded") }
    func tripFilled(runs: Int, distance: String, drop: String) -> String {
        t("自己補上 \(runs) 趟 · \(distance) · 落差 \(drop)",
          "手動で追加 \(runs) 本 · \(distance) · 標高差 \(drop)",
          "Added by you: \(runs) \(runs == 1 ? "run" : "runs") · \(distance) · \(drop) drop")
    }
    func tripFilled(lifts: Int) -> String {
        t("自己補上 \(lifts) 座纜車", "手動で追加 リフト \(lifts) 基", "Added by you: \(lifts) \(lifts == 1 ? "lift" : "lifts")")
    }
    var tripRuns: String { t("趟數", "本数", "Runs") }
    var tripDown: String { t("下降", "下降", "Vertical") }
    var tripDistance: String { t("距離", "距離", "Distance") }
    var tripTopSpeed: String { t("最高", "最高", "Top speed") }
    var tripTotal: String { t("這趟假期合計", "この旅行の合計", "Trip total") }
    var tripOnlyOnPhone: String { t("滑行紀錄只存在這支手機，同團的人看不到。", "滑走記録はこのスマホにだけ保存され、メンバーには見えません。", "Your recordings stay on this phone. The others can't see them.") }
    var tripLocation: String { t("分享位置", "位置の共有", "Location sharing") }
    var tripLocationBody: String { t("加入假期不會分享位置。選這團人後，滑雪當天按「開始紀錄」才會分享。", "旅行に参加しても位置は共有されません。このメンバーを選ぶと、滑る日に「記録開始」を押してから共有します。", "Joining a trip doesn't share your location. Once you pick this group, sharing begins when you start recording.") }
    var tripLocationUse: String { t("和這團人分享位置", "このメンバーと共有する", "Share with this group") }
    var tripLocationOpen: String { t("打開「團隊」", "チームを開く", "Open Team") }
    var tripEdit: String { t("編輯假期", "旅行を編集", "Edit trip") }
    var tripDelete: String { t("刪除假期", "旅行を削除", "Delete trip") }
    var tripDeleteConfirm: String { t("刪除這個假期？所有人的行程和住宿點都會刪除。各自手機上的滑行紀錄會保留。", "この旅行を削除しますか？全員の予定と宿泊先が消えます。各自の滑走記録は残ります。", "Delete this trip? Everyone's plans and lodging are removed. Recordings stay on each phone.") }
    var tripLeave: String { t("退出假期", "旅行から抜ける", "Leave trip") }
    var tripLeaveConfirm: String { t("退出這個假期？你的名字和住宿點會刪除，滑行紀錄會保留。", "この旅行から抜けますか？あなたの名前と宿泊先が削除されます。滑走記録は残ります。", "Leave this trip? Your name and lodging are removed. Your recordings stay.") }
    var tripMore: String { t("更多", "その他", "More") }
    var tripJoinBody: String { t("加入後，同團的人會看到你的名字、頭像和你設定的住宿點。不會分享你的位置。", "参加すると、名前・アイコン・設定した宿泊先がメンバーに表示されます。位置は共有されません。", "The others will see your name, avatar and the lodging you set. Your location is not shared.") }
    var tripJoinBtn: String { t("加入", "参加", "Join") }
    var tripChanged: String { t("有人先改了這一天。請看過新的內容，再編輯一次。", "ほかの人が先に変更しました。新しい内容を確認して、もう一度編集してください。", "Someone else changed this day first. Check the new plan, then edit it again.") }
    var tripOfflineView: String { t("目前沒有訊號，這是最後一次收到的內容。", "電波がないため、最後に受信した内容を表示しています。", "No signal. This is the plan as last received.") }
    var tripRemovedFromTrip: String { t("這個假期已被刪除，或你已被移出。", "旅行が削除されたか、メンバーから外されました。", "The trip was deleted, or you were removed from it.") }
    var tripTripTeamNote: String { t("這是滑雪假期的成員。停止分享後，你仍然在假期裡。", "スキー旅行のメンバーです。共有をやめても旅行には残ります。", "These are the people of your ski trip. You stay in the trip when you stop sharing.") }
    var tripStopUsing: String { t("不再和這團人分享位置", "この旅行での位置共有をやめる", "Stop sharing with this trip") }
    var tripStopUsingConfirm: String { t("停止和這團人分享位置？你仍然在假期裡。", "位置共有をやめますか？旅行には残ります。", "Stop sharing your location with this trip? You stay in the trip.") }

    var tripStarts: String { t("開始", "開始", "Starts") }
    var tripEnds: String { t("結束", "終了", "Ends") }

    func tripStayAt(_ place: String) -> String { t("\(place) 的住宿點", "\(place) の宿泊先", "Lodging at \(place)") }
    func tripDefaultName(_ resort: String) -> String { t("\(resort) 滑雪假期", "\(resort) の旅", "\(resort) trip") }
    func tripDaysToGo(_ days: Int) -> String {
        days == 1 ? t("明天出發", "明日出発", "Starts tomorrow") : t("還有 \(days) 天", "あと\(days)日", "\(days) days to go")
    }
    func tripDay(_ number: Int) -> String { t("第 \(number) 天", "\(number)日目", "Day \(number)") }
    func tripPeople(_ count: Int) -> String { t("\(count) 人", "\(count)人", count == 1 ? "1 person" : "\(count) people") }
    func tripInviteMessage(name: String, dates: String) -> String {
        t("一起來「\(name)」（\(dates)）", "「\(name)」（\(dates)）に参加しませんか？", "Join \"\(name)\" (\(dates))")
    }
    func tripYou(_ name: String) -> String { t("\(name)（你）", "\(name)（あなた）", "\(name) (you)") }
    func tripRemoveConfirm(_ name: String) -> String {
        t(
            "把「\(name)」移出假期？邀請碼會換新，舊的連結不能再用。",
            "「\(name)」を旅行から外しますか？招待コードが新しくなり、古いリンクは使えなくなります。",
            "Remove \(name) from the trip? The invite code changes, and the old link stops working."
        )
    }
    func tripMemberActions(_ name: String) -> String { t("\(name) 的選項", "\(name) の操作", "Options for \(name)") }
    func tripBy(_ name: String) -> String { t("\(name) 更新", "\(name) が更新", "Updated by \(name)") }
    func tripJoinTitle(_ name: String) -> String { t("加入「\(name)」？", "「\(name)」に参加しますか？", "Join \"\(name)\"?") }
    func tripJoinedPeople(_ count: Int) -> String {
        t("已有 \(count) 人加入", "\(count)人が参加中", count == 1 ? "1 person is in" : "\(count) people are in")
    }

    // The leaderboard
    var rankTitle: String { t("朋友排行榜", "ランキング", "Leaderboard") }
    var rankTrip: String { t("整趟假期", "旅行全体", "Whole trip") }
    var rankDay: String { t("單日", "1日", "One day") }
    var rankDrop: String { t("落差", "標高差", "Vertical") }
    var rankNone: String { t("還沒有紀錄", "記録なし", "Nothing yet") }
    var rankNobody: String { t("還沒有人參加。", "まだ誰も参加していません。", "Nobody has joined yet.") }
    var rankDayBefore: String { t("前一天", "前の日", "Day before") }
    var rankDayAfter: String { t("後一天", "次の日", "Day after") }
    var rankIntro: String { t("參加後，同團的人會看到你每天的趟數和落差，看不到路線、時間和速度。隨時可以不參加。", "参加すると、毎日の本数と標高差がメンバーに表示されます。ルート・時刻・スピードは表示されません。いつでもやめられます。", "If you join, the others see your runs and vertical for each day. They don't see your route, times or speed. You can stop at any time.") }
    var rankJoin: String { t("參加排行榜", "ランキングに参加", "Join the leaderboard") }
    var rankSharing: String { t("你已參加，同團的人看得到你每天的趟數和落差。名次只算手機記錄的部分，結束紀錄後更新。", "参加中です。毎日の本数と標高差がメンバーに表示されます。順位はスマホで記録した分だけで決まり、記録を終了すると更新されます。", "You take part. The others see your runs and vertical for each day. Only what the phone recorded counts, and it updates after you end a recording.") }
    var rankLeave: String { t("不參加了", "参加をやめる", "Stop taking part") }
    var rankLeaveConfirm: String { t("不參加排行榜？你的成績會從排行榜刪除，手機上的滑行紀錄會保留。", "ランキングへの参加をやめますか？あなたの記録がランキングから削除されます。スマホの滑走記録は残ります。", "Stop taking part? Your results are removed from the leaderboard. Your recordings stay on this phone.") }
    var rankOnlyTotals: String { t("滑行紀錄只存在這支手機。同團的人只看得到排行榜上每天的趟數和落差。", "滑走記録はこのスマホにだけ保存されます。メンバーに見えるのは、ランキングの毎日の本数と標高差だけです。", "Your recordings stay on this phone. The others only see your runs and vertical for each day on the leaderboard.") }
    func rankRuns(_ n: Int) -> String { t("\(n) 趟", "\(n)本", n == 1 ? "1 run" : "\(n) runs") }
    func rankPlace(_ n: Int) -> String { t("第 \(n) 名", "\(n)位", "Place \(n)") }
    func rankNotIn(_ n: Int) -> String {
        t("還有 \(n) 人沒有參加", "ほか\(n)人は参加していません", n == 1 ? "1 person is not taking part" : "\(n) people are not taking part")
    }
    func rankAdded(runs: Int, drop: String) -> String {
        t("自己補上 \(runs) 趟 · \(drop)",
          "手動で追加 \(runs)本 · \(drop)",
          "Added by hand: \(runs) \(runs == 1 ? "run" : "runs") · \(drop)")
    }

    func tripProblem(_ error: TeamApiError) -> String {
        switch error {
        case .offline:
            return t("連不上服務。請在有訊號時再試一次。", "接続できません。電波のある場所でもう一度お試しください。", "Can't connect. Try again when you have signal.")
        case .notMember:
            return tripRemovedFromTrip
        case .teamNotFound:
            return t(
                "找不到這個邀請。請確認邀請碼，或請朋友給新的連結。",
                "招待が見つかりません。コードを確認するか、新しいリンクをもらってください。",
                "No invite with that code. Check it, or ask for a new link."
            )
        case .teamFull:
            return t("這個假期已滿 20 人。", "この旅行は満員（20人）です。", "This trip already has 20 people.")
        case .slowDown:
            return t("試太多次了，請過 10 分鐘再試。", "試行回数が多すぎます。10分後にお試しください。", "Too many tries. Wait 10 minutes.")
        case .other("changed"):
            return tripChanged
        case .other:
            return t("沒有成功，請再試一次。", "うまくいきませんでした。もう一度お試しください。", "That didn't work. Try again.")
        }
    }
}
