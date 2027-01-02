import Foundation

/// Meeting points, on screen and in notifications. The same words as MeetupStrings.kt on Android.
extension AppStrings {
    var meetTitle: String { t("集合", "集合", "Meet up", "Rendez-vous") }
    var meetIntro: String {
        t(
            "在地圖上選地點，再選時間和要約的隊友。接受的人會在地圖上看到旗子，時間快到時手機會提醒。",
            "地図で場所を選び、時間と仲間を決めて誘います。参加する人の地図に旗が表示され、時間前にお知らせします。",
            "Pick a place on the map, then a time and teammates. Everyone who accepts sees a flag on their map and gets a reminder.",
            "Choisissez un lieu sur la carte, puis une heure et des coéquipiers. Ceux qui acceptent voient un drapeau sur leur carte et reçoivent un rappel."
        )
    }
    var meetNew: String { t("約集合", "集合を決める", "Plan a meeting point", "Créer un rendez-vous") }
    var meetNeedTeam: String {
        t("先到「團隊」分頁加入隊伍，才能約隊友集合。", "先に「チーム」タブでチームに参加すると、仲間を集合に誘えます。", "Join a team in the Team tab first. Then you can ask teammates to meet.", "Rejoignez d’abord une équipe dans l’onglet Équipe. Vous pourrez ensuite donner rendez-vous à vos coéquipiers.")
    }
    var meetNeedPeople: String {
        t("隊伍裡還沒有其他人，先邀請隊友加入。", "チームにまだほかの人がいません。先に仲間を招待してください。", "Nobody else is in the team yet. Invite your teammates first.", "Il n’y a encore que vous dans l’équipe. Invitez d’abord vos coéquipiers.")
    }
    var meetPlace: String { t("地點", "場所", "Place", "Lieu") }
    var meetChangePlace: String { t("改地點", "場所を変える", "Change place", "Changer le lieu") }
    var meetTime: String { t("時間", "時間", "Time", "Heure") }
    func meetIn(minutes: Int) -> String {
        if minutes < 60 { return t("\(minutes) 分鐘後", "\(minutes)分後", "In \(minutes) min", "Dans \(minutes) min") }
        let hours = minutes / 60
        return t("\(hours) 小時後", "\(hours)時間後", hours == 1 ? "In 1 hour" : "In \(hours) hours", "Dans \(hours) h")
    }
    var meetOtherTime: String { t("自己選時間", "時間を選ぶ", "Pick a time", "Choisir l’heure") }
    var meetTimePassed: String { t("這個時間已經過了", "この時間はもう過ぎています", "This time has passed", "Cette heure est déjà passée") }
    var meetWho: String { t("約誰", "誘う人", "Who to ask", "Qui inviter") }
    var meetEveryone: String { t("全選", "全員", "Everyone", "Tout le monde") }
    var meetSend: String { t("送出邀請", "誘いを送る", "Send invitation", "Envoyer l’invitation") }
    var meetSave: String { t("送出更改", "変更を送る", "Send changes", "Envoyer les changements") }
    func meetFrom(_ name: String) -> String { t("\(name) 約你集合", "\(name)さんからのお誘い", "\(name) wants to meet", "\(name) propose un rendez-vous") }
    var meetMine: String { t("我約的集合", "自分が決めた集合", "You planned this", "Votre rendez-vous") }
    var meetAccept: String { t("我會去", "参加する", "I'll be there", "J’y serai") }
    var meetDecline: String { t("不去", "参加しない", "Can't come", "Je ne viens pas") }
    var meetLater: String { t("晚點再回覆", "あとで答える", "Answer later", "Répondre plus tard") }
    var meetShowOnMap: String { t("在地圖上看", "地図で見る", "Show on map", "Voir sur la carte") }
    var meetEdit: String { t("更改", "変更", "Change", "Modifier") }
    var meetCancel: String { t("取消集合", "取り消す", "Cancel meeting", "Annuler le rendez-vous") }
    var meetCancelConfirm: String {
        t("要取消這次集合嗎？會通知你約的人。", "この集合を取り消しますか？誘った人に知らせます。", "Cancel this meeting point? The people you asked will be told.", "Annuler ce rendez-vous ? Les personnes invitées seront prévenues.")
    }
    var meetKeep: String { t("先不取消", "そのままにする", "Keep it", "Le garder") }
    var meetCancelled: String { t("已取消", "取り消されました", "Cancelled", "Annulé") }
    var meetNotSent: String {
        t("還沒送出，恢復連線後會自動送出。", "まだ送信していません。電波が戻ると自動で送ります。", "Not sent yet. It goes out by itself once you have a connection.", "Pas encore envoyé. L’envoi se fera tout seul avec la connexion.")
    }
    var meetAnswerNotSent: String {
        t("你的回覆還沒送出，恢復連線後會自動送出。", "返事はまだ送信していません。電波が戻ると自動で送ります。", "Your answer is not sent yet. It goes out by itself once you have a connection.", "Votre réponse n’est pas encore envoyée. L’envoi se fera tout seul avec la connexion.")
    }
    var meetRefused: String {
        t(
            "集合的更改沒有送成功，可能已經取消或時間已過。",
            "集合の更新を送れませんでした。すでに取り消されたか、時間が過ぎている可能性があります。",
            "The meeting point could not be updated. It may have been cancelled, or its time has passed.",
            "Le rendez-vous n’a pas pu être modifié. Il a peut-être été annulé, ou l’heure est passée."
        )
    }
    var meetReminders: String {
        t("時間前 15 分鐘和時間到時會提醒你，沒有訊號也會響。", "15分前と時間ちょうどにお知らせします。電波がなくても鳴ります。", "You are reminded 15 minutes before and at the time, also without a signal.", "Un rappel arrive 15 minutes avant et à l’heure dite, même sans réseau.")
    }
    var meetPushOff: String {
        t(
            "App 關著時收不到新的邀請，打開 App 或正在記錄滑雪時才會收到。",
            "アプリを閉じている間は、新しいお誘いが届きません。アプリを開いたときか、滑走を記録している間に届きます。",
            "New invitations can't reach you while the app is closed. They arrive when you open it or while you record.",
            "Les nouvelles invitations ne vous parviennent pas quand l’app est fermée. Elles arrivent à l’ouverture ou pendant l’enregistrement."
        )
    }
    var meetNotificationsOff: String {
        t("手機沒有開啟通知，你收不到邀請，時間快到時也不會提醒你。", "通知がオフのため、お誘いも時間前のお知らせも届きません。", "Notifications are off, so you won't get invitations or reminders.", "Les notifications sont désactivées : vous ne recevrez ni invitations ni rappels.")
    }
    func meetNewsInvited(_ name: String) -> String { t("\(name) 約你集合", "\(name)さんから集合のお誘い", "\(name) wants to meet", "\(name) propose un rendez-vous") }
    func meetNewsChanged(_ name: String) -> String { t("\(name) 更改了集合", "\(name)さんが集合を変更しました", "\(name) changed a meeting point", "\(name) a modifié un rendez-vous") }
    func meetNewsCancelled(_ name: String) -> String { t("\(name) 取消了集合", "\(name)さんが集合を取り消しました", "\(name) cancelled a meeting point", "\(name) a annulé un rendez-vous") }
    func meetNewsYes(_ name: String) -> String { t("\(name) 會來集合", "\(name)さんは集合に来ます", "\(name) is coming", "\(name) vient au rendez-vous") }
    func meetNewsNo(_ name: String) -> String { t("\(name) 不來集合", "\(name)さんは集合に来ません", "\(name) can't come", "\(name) ne vient pas au rendez-vous") }
    func meetRemindSoon(_ minutes: Int) -> String { t("\(minutes) 分鐘後集合", "\(minutes)分後に集合", "Meeting in \(minutes) min", "Rendez-vous dans \(minutes) min") }
    var meetRemindNow: String { t("集合時間到了", "集合の時間です", "Time to meet", "C’est l’heure du rendez-vous") }
    var meetSomeone: String { t("隊友", "チームの人", "A teammate", "Un coéquipier") }

    /// "今天 10:30", in this phone's time zone.
    func meetMoment(_ date: Date, now: Date = Date()) -> String { "\(meetDay(date, now: now)) \(MeetupTime.clock(date))" }

    func meetDay(_ date: Date, now: Date = Date()) -> String {
        let calendar = Calendar.current
        let days = calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: calendar.startOfDay(for: date)).day ?? 0
        if days == 0 { return t("今天", "今日", "Today", "Aujourd’hui") }
        if days == 1 { return t("明天", "明日", "Tomorrow", "Demain") }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: languageCode)
        formatter.dateFormat = languageCode == "fr" ? "EEE d/M" : "M/d EEE"
        return formatter.string(from: date)
    }

    var meetNotDeliveredWhy: String {
        t("還沒收到的人，可能是手機沒有網路，或 App 關著：這時可能已經看到通知，但要打開 App 才會顯示收到。假期成員要先在假期頁按「\(tripLocationUse)」，才會收到邀請。",
          "届いていない人は、電波がないか、アプリを閉じているのかもしれません。通知を見ていても、アプリを開くまでは「届いた」と出ないことがあります。旅行のメンバーは、旅行の画面で「\(tripLocationUse)」を押すまで届きません。",
          "Anyone it has not reached may be offline or have the app closed. They may have seen the notification, but it only counts as delivered once they open the app. Trip members only get invitations after they tap \"\(tripLocationUse)\" on the trip page.",
          "Les personnes non jointes sont peut-être hors ligne ou ont fermé l’app. Elles ont pu voir la notification, mais l’invitation ne compte comme reçue qu’une fois l’app ouverte. Les participants d’un séjour ne reçoivent les invitations qu’après avoir touché « \(tripLocationUse) » sur la page du séjour.")
    }

    func meetStatus(_ person: Meetup.Person, of meetup: Meetup) -> String {
        let answer: String
        switch person.said {
        case .no: return t("不來", "不参加", "Can't come", "Ne vient pas")
        case .yes: answer = t("會來", "参加", "Coming", "Vient")
        case nil:
            if person.seen == 0 { return t("還沒收到邀請", "まだ届いていません", "Invitation not delivered yet", "Invitation pas encore reçue") }
            answer = t("已收到，還沒回覆", "届きました。返事待ち", "Delivered, no answer yet", "Reçue, pas encore de réponse")
        }
        // They said yes to another time or place, which matters more than the yes.
        return person.seen < meetup.rev ? answer + " · " + t("還沒收到更改", "変更はまだ届いていません", "Change not delivered yet", "Changement pas encore reçu") : answer
    }
}

extension MeetupState {
    func name(_ id: String, _ s: AppStrings) -> String {
        names[id].flatMap { $0.isEmpty ? nil : $0 } ?? s.meetSomeone
    }
}
