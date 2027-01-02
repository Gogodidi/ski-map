import Foundation

/// Meeting points, on screen and in notifications. The same words as MeetupStrings.kt on Android.
extension AppStrings {
    var meetTitle: String { t("集合", "集合", "Meet up") }
    var meetIntro: String {
        t(
            "在地圖上選地點，再選時間和要約的隊友。接受的人會在地圖上看到旗子，時間快到時手機會提醒。",
            "地図で場所を選び、時間と仲間を決めて誘います。参加する人の地図に旗が表示され、時間前にお知らせします。",
            "Pick a place on the map, then a time and teammates. Everyone who accepts sees a flag on their map and gets a reminder."
        )
    }
    var meetNew: String { t("約集合", "集合を決める", "Plan a meeting point") }
    var meetNeedTeam: String {
        t("先到「團隊」分頁加入隊伍，才能約隊友集合。", "先に「チーム」タブでチームに参加すると、仲間を集合に誘えます。", "Join a team in the Team tab first. Then you can ask teammates to meet.")
    }
    var meetNeedPeople: String {
        t("隊伍裡還沒有其他人，先邀請隊友加入。", "チームにまだほかの人がいません。先に仲間を招待してください。", "Nobody else is in the team yet. Invite your teammates first.")
    }
    var meetPlace: String { t("地點", "場所", "Place") }
    var meetChangePlace: String { t("改地點", "場所を変える", "Change place") }
    var meetTime: String { t("時間", "時間", "Time") }
    func meetIn(minutes: Int) -> String {
        if minutes < 60 { return t("\(minutes) 分鐘後", "\(minutes)分後", "In \(minutes) min") }
        let hours = minutes / 60
        return t("\(hours) 小時後", "\(hours)時間後", hours == 1 ? "In 1 hour" : "In \(hours) hours")
    }
    var meetOtherTime: String { t("自己選時間", "時間を選ぶ", "Pick a time") }
    var meetTimePassed: String { t("這個時間已經過了", "この時間はもう過ぎています", "This time has passed") }
    var meetWho: String { t("約誰", "誘う人", "Who to ask") }
    var meetEveryone: String { t("全選", "全員", "Everyone") }
    var meetSend: String { t("送出邀請", "誘いを送る", "Send invitation") }
    var meetSave: String { t("送出更改", "変更を送る", "Send changes") }
    func meetFrom(_ name: String) -> String { t("\(name) 約你集合", "\(name)さんからのお誘い", "\(name) wants to meet") }
    var meetMine: String { t("我約的集合", "自分が決めた集合", "You planned this") }
    var meetAccept: String { t("我會去", "参加する", "I'll be there") }
    var meetDecline: String { t("不去", "参加しない", "Can't come") }
    var meetLater: String { t("晚點再回覆", "あとで答える", "Answer later") }
    var meetShowOnMap: String { t("在地圖上看", "地図で見る", "Show on map") }
    var meetEdit: String { t("更改", "変更", "Change") }
    var meetCancel: String { t("取消集合", "取り消す", "Cancel meeting") }
    var meetCancelConfirm: String {
        t("要取消這次集合嗎？會通知你約的人。", "この集合を取り消しますか？誘った人に知らせます。", "Cancel this meeting point? The people you asked will be told.")
    }
    var meetKeep: String { t("先不取消", "そのままにする", "Keep it") }
    var meetCancelled: String { t("已取消", "取り消されました", "Cancelled") }
    var meetNotSent: String {
        t("還沒送出，恢復連線後會自動送出。", "まだ送信していません。電波が戻ると自動で送ります。", "Not sent yet. It goes out by itself once you have a connection.")
    }
    var meetAnswerNotSent: String {
        t("你的回覆還沒送出，恢復連線後會自動送出。", "返事はまだ送信していません。電波が戻ると自動で送ります。", "Your answer is not sent yet. It goes out by itself once you have a connection.")
    }
    var meetRefused: String {
        t(
            "集合的更改沒有送成功，可能已經取消或時間已過。",
            "集合の更新を送れませんでした。すでに取り消されたか、時間が過ぎている可能性があります。",
            "The meeting point could not be updated. It may have been cancelled, or its time has passed."
        )
    }
    var meetReminders: String {
        t("時間前 15 分鐘和時間到時會提醒你，沒有訊號也會響。", "15分前と時間ちょうどにお知らせします。電波がなくても鳴ります。", "You are reminded 15 minutes before and at the time, also without a signal.")
    }
    var meetPushOff: String {
        t(
            "App 關著時收不到新的邀請，打開 App 或正在記錄滑雪時才會收到。",
            "アプリを閉じている間は、新しいお誘いが届きません。アプリを開いたときか、滑走を記録している間に届きます。",
            "New invitations can't reach you while the app is closed. They arrive when you open it or while you record."
        )
    }
    var meetNotificationsOff: String {
        t("手機沒有開啟通知，你收不到邀請，時間快到時也不會提醒你。", "通知がオフのため、お誘いも時間前のお知らせも届きません。", "Notifications are off, so you won't get invitations or reminders.")
    }
    func meetNewsInvited(_ name: String) -> String { t("\(name) 約你集合", "\(name)さんから集合のお誘い", "\(name) wants to meet") }
    func meetNewsChanged(_ name: String) -> String { t("\(name) 更改了集合", "\(name)さんが集合を変更しました", "\(name) changed a meeting point") }
    func meetNewsCancelled(_ name: String) -> String { t("\(name) 取消了集合", "\(name)さんが集合を取り消しました", "\(name) cancelled a meeting point") }
    func meetNewsYes(_ name: String) -> String { t("\(name) 會來集合", "\(name)さんは集合に来ます", "\(name) is coming") }
    func meetNewsNo(_ name: String) -> String { t("\(name) 不來集合", "\(name)さんは集合に来ません", "\(name) can't come") }
    func meetRemindSoon(_ minutes: Int) -> String { t("\(minutes) 分鐘後集合", "\(minutes)分後に集合", "Meeting in \(minutes) min") }
    var meetRemindNow: String { t("集合時間到了", "集合の時間です", "Time to meet") }
    var meetSomeone: String { t("隊友", "チームの人", "A teammate") }

    /// "今天 10:30", in this phone's time zone.
    func meetMoment(_ date: Date, now: Date = Date()) -> String { "\(meetDay(date, now: now)) \(MeetupTime.clock(date))" }

    func meetDay(_ date: Date, now: Date = Date()) -> String {
        let calendar = Calendar.current
        let days = calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: calendar.startOfDay(for: date)).day ?? 0
        if days == 0 { return t("今天", "今日", "Today") }
        if days == 1 { return t("明天", "明日", "Tomorrow") }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: languageCode)
        formatter.dateFormat = "M/d EEE"
        return formatter.string(from: date)
    }

    var meetNotDeliveredWhy: String {
        t("還沒收到的人，可能是手機沒有網路，或 App 關著：這時可能已經看到通知，但要打開 App 才會顯示收到。假期成員要先在假期頁按「\(tripLocationUse)」，才會收到邀請。",
          "届いていない人は、電波がないか、アプリを閉じているのかもしれません。通知を見ていても、アプリを開くまでは「届いた」と出ないことがあります。旅行のメンバーは、旅行の画面で「\(tripLocationUse)」を押すまで届きません。",
          "Anyone it has not reached may be offline or have the app closed. They may have seen the notification, but it only counts as delivered once they open the app. Trip members only get invitations after they tap \"\(tripLocationUse)\" on the trip page.")
    }

    func meetStatus(_ person: Meetup.Person, of meetup: Meetup) -> String {
        let answer: String
        switch person.said {
        case .no: return t("不來", "不参加", "Can't come")
        case .yes: answer = t("會來", "参加", "Coming")
        case nil:
            if person.seen == 0 { return t("還沒收到邀請", "まだ届いていません", "Invitation not delivered yet") }
            answer = t("已收到，還沒回覆", "届きました。返事待ち", "Delivered, no answer yet")
        }
        // They said yes to another time or place, which matters more than the yes.
        return person.seen < meetup.rev ? answer + " · " + t("還沒收到更改", "変更はまだ届いていません", "Change not delivered yet") : answer
    }
}

extension MeetupState {
    func name(_ id: String, _ s: AppStrings) -> String {
        names[id].flatMap { $0.isEmpty ? nil : $0 } ?? s.meetSomeone
    }
}
