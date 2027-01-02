import SwiftUI
import UserNotifications

/// What the person has filled in so far. Without an `id` it is a new one.
struct MeetupDraft: Equatable {
    var id: String?
    var resort: String
    var place: MeetPlace
    var at: Date
    var invite: Set<String> = []
}

/// Which of the meeting point windows is open. The place is chosen on the map in between.
@MainActor
final class MeetupFlow: ObservableObject {
    enum Window: String, Identifiable {
        case form, details, invitation
        var id: String { rawValue }
    }

    @Published var draft: MeetupDraft?
    @Published var choosingPlace = false
    /// One meeting point, opened from the map or a notification.
    @Published var openId: String?
    /// Invitations put off with "answer later". They stay in the Team tab.
    @Published var putOff: Set<String> = []
    /// Why no meeting point can be planned now.
    @Published var problem: String?

    /// The map has answered: a place as JSON, or an empty text when none was chosen.
    func placePicked(json: String, resort: String, now: Date = Date()) {
        guard choosingPlace else { return }
        choosingPlace = false
        guard let place = try? JSONDecoder().decode(MeetPlace.self, from: Data(json.utf8)), !place.name.isEmpty else { return }
        if draft == nil {
            draft = MeetupDraft(resort: resort, place: place, at: MeetupTime.rounded(minutes: 60, from: now))
        } else {
            draft?.resort = resort
            draft?.place = place
        }
    }

    func invitation(_ state: MeetupState, now: Date = Date()) -> Meetup? {
        state.shown.first { $0.awaitsAnswer(of: state.me) && !putOff.contains($0.id) && $0.date > now }
    }

    func opened(_ state: MeetupState) -> Meetup? { state.current().first { $0.id == openId } }

    func window(_ state: MeetupState) -> Window? {
        if choosingPlace { return nil }
        if draft != nil { return .form }
        if opened(state) != nil { return .details }
        return invitation(state) == nil ? nil : .invitation
    }

    func close(_ window: Window, _ state: MeetupState) {
        switch window {
        case .form: draft = nil
        case .details: openId = nil
        case .invitation:
            if let id = invitation(state)?.id { putOff.insert(id) }
        }
    }
}

/// The windows of meeting points. They can come up on any screen, so they belong to the front one.
struct MeetupPresentations: ViewModifier {
    @EnvironmentObject private var viewModel: MainViewModel
    @ObservedObject var flow: MeetupFlow
    @ObservedObject var center: MeetupCenter
    let backend: LiveTeamBackend
    let isFront: Bool

    func body(content: Content) -> some View {
        content
            .background(
                Color.clear
                    .sheet(item: window) { window in
                        MeetupSheet(window: window, flow: flow, center: center, backend: backend)
                            .environmentObject(viewModel)
                    }
            )
            .background(
                Color.clear
                    .alert(message ?? "", isPresented: hasMessage) {
                        Button(viewModel.strings.confirm, role: .cancel) {}
                    }
            )
    }

    private var window: Binding<MeetupFlow.Window?> {
        Binding(
            get: { isFront ? flow.window(center.state) : nil },
            set: { new in
                guard isFront, new == nil, let open = flow.window(center.state) else { return }
                flow.close(open, center.state)
            }
        )
    }

    private var message: String? {
        flow.problem ?? (center.refused ? viewModel.strings.meetRefused : nil)
    }

    private var hasMessage: Binding<Bool> {
        Binding(
            get: { isFront && message != nil },
            set: { shown in
                guard !shown, isFront else { return }
                flow.problem = nil
                center.refused = false
            }
        )
    }
}

private struct MeetupSheet: View {
    @EnvironmentObject private var viewModel: MainViewModel
    let window: MeetupFlow.Window
    @ObservedObject var flow: MeetupFlow
    @ObservedObject var center: MeetupCenter
    let backend: LiveTeamBackend

    var body: some View {
        let s = viewModel.strings
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: GS.Space.s12) { content(s) }
                    .padding(GS.Space.s16)
                    .frame(maxWidth: GS.Size.contentMaxWidth)
                    .frame(maxWidth: .infinity)
            }
            .background(GS.Color.bg.ignoresSafeArea())
            .navigationTitle(s.meetTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(window == .form ? s.cancel : s.close) { flow.close(window, center.state) }
                }
            }
        }
        .tint(GS.Color.accent)
        .presentationDetents(window == .form ? [.large] : [.medium, .large])
    }

    @ViewBuilder
    private func content(_ s: AppStrings) -> some View {
        switch window {
        case .form:
            if let draft = flow.draft {
                MeetupForm(
                    draft: Binding(get: { flow.draft ?? draft }, set: { flow.draft = $0 }),
                    backend: backend,
                    strings: s,
                    onChangePlace: { viewModel.pickMeetupPlace(resort: draft.resort) },
                    onSend: { viewModel.sendMeetup($0) }
                )
            }
        case .details:
            if let meetup = flow.opened(center.state) {
                MeetupDetails(meetup: meetup, state: center.state, backend: backend, strings: s)
            }
        case .invitation:
            if let meetup = flow.invitation(center.state) {
                MeetupHead(meetup: meetup, state: center.state, strings: s)
                MeetupAnswerButtons(given: nil, isNew: true, strings: s) { viewModel.answerMeetup(meetup.id, yes: $0) }
                Button(s.meetShowOnMap) {
                    flow.close(.invitation, center.state)
                    viewModel.showMeetup(meetup)
                }
                .buttonStyle(.gsSecondary)
                Button(s.meetLater) { flow.close(.invitation, center.state) }
                    .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin)
                MeetupNote(text: s.meetReminders)
            }
        }
    }
}

private struct MeetupNote: View {
    let text: String
    var tone = GS.Color.text2

    var body: some View {
        Text(text)
            .font(GS.Font.footnote)
            .foregroundColor(tone)
            .fixedSize(horizontal: false, vertical: true)
    }
}

private struct MeetupHead: View {
    let meetup: Meetup
    let state: MeetupState
    let strings: AppStrings

    var body: some View {
        VStack(alignment: .leading, spacing: GS.Space.s4) {
            MeetupNote(text: meetup.by == state.me ? strings.meetMine : strings.meetFrom(state.name(meetup.by, strings)))
            Text(strings.meetMoment(meetup.date))
                .font(GS.Font.title2)
                .foregroundColor(GS.Color.text)
            Text(meetup.place.name)
                .font(GS.Font.headline)
                .foregroundColor(GS.Color.text)
                .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Large enough for gloves. The answer already given is the filled one with a tick.
private struct MeetupAnswerButtons: View {
    let given: Meetup.Answer?
    /// An invitation that just came: accepting stands out before anything is answered.
    var isNew = false
    let strings: AppStrings
    let onAnswer: (Bool) -> Void

    var body: some View {
        HStack(spacing: GS.Space.s8) {
            button(strings.meetDecline, yes: false, filled: given == .no)
            button(strings.meetAccept, yes: true, filled: given == .yes || isNew)
        }
    }

    @ViewBuilder
    private func button(_ label: String, yes: Bool, filled: Bool) -> some View {
        if filled {
            Button { onAnswer(yes) } label: {
                if isNew { Text(label) } else { Label(label, systemImage: "checkmark") }
            }
            .buttonStyle(.gsPrimary)
            .accessibilityAddTraits(isNew ? [] : .isSelected)
        } else {
            Button(label) { onAnswer(yes) }.buttonStyle(.gsSecondary)
        }
    }
}

/// One meeting point with everyone's answer, and what I can do about it.
private struct MeetupDetails: View {
    @EnvironmentObject private var viewModel: MainViewModel
    let meetup: Meetup
    let state: MeetupState
    @ObservedObject var backend: LiveTeamBackend
    let strings: AppStrings
    @State private var confirmCancel = false

    private var isMine: Bool { meetup.by == state.me }

    var body: some View {
        VStack(alignment: .leading, spacing: GS.Space.s12) {
            MeetupHead(meetup: meetup, state: state, strings: strings)
            if meetup.cancelled {
                Text(strings.meetCancelled)
                    .font(GS.Font.headline)
                    .foregroundColor(GS.Color.warning)
            } else {
                if state.isWaiting(meetup.id) {
                    MeetupNote(text: isMine ? strings.meetNotSent : strings.meetAnswerNotSent, tone: GS.Color.warning)
                }
                ForEach(meetup.people.filter { $0.id != state.me }, id: \.id) { person in
                    MeetupPersonRow(
                        name: state.name(person.id, strings),
                        detail: strings.meetStatus(person, of: meetup),
                        isComing: person.said == .yes,
                        member: backend.members.first { $0.id == person.id },
                        photos: backend.photos
                    )
                }
                if isMine, !state.isWaiting(meetup.id),
                   meetup.people.contains(where: { $0.id != state.me && $0.seen == 0 && $0.said == nil }) {
                    MeetupNote(text: strings.meetNotDeliveredWhy)
                }
                if !isMine {
                    MeetupAnswerButtons(given: meetup.person(state.me)?.said, strings: strings) {
                        viewModel.answerMeetup(meetup.id, yes: $0)
                    }
                }
                actions
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var actions: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: GS.Space.s16) { actionButtons }
            VStack(alignment: .leading, spacing: 0) { actionButtons }
        }
    }

    @ViewBuilder
    private var actionButtons: some View {
        Button(strings.meetShowOnMap) {
            viewModel.meetupFlow.openId = nil
            viewModel.showMeetup(meetup)
        }
        .frame(minHeight: GS.Size.tapMin)
        if isMine {
            Button(strings.meetEdit) {
                viewModel.meetupFlow.openId = nil
                viewModel.meetupFlow.draft = MeetupDraft(
                    id: meetup.id, resort: meetup.resort, place: meetup.place, at: meetup.date,
                    invite: Set(meetup.people.map(\.id))
                )
            }
            .frame(minHeight: GS.Size.tapMin)
            Button(strings.meetCancel, role: .destructive) { confirmCancel = true }
                .frame(minHeight: GS.Size.tapMin)
                // On the button itself, which the question points at.
                .confirmationDialog(strings.meetCancelConfirm, isPresented: $confirmCancel, titleVisibility: .visible) {
                    Button(strings.meetCancel, role: .destructive) {
                        viewModel.meetupFlow.openId = nil
                        viewModel.teamBackend.meetups.cancel(meetup.id)
                    }
                    Button(strings.meetKeep, role: .cancel) {}
                }
        }
    }
}

private struct MeetupPersonRow: View {
    let name: String
    let detail: String
    let isComing: Bool
    let member: TeamMember?
    let photos: [String: Data]

    var body: some View {
        HStack(spacing: GS.Space.s12) {
            MeetupAvatar(name: name, member: member, photos: photos)
            VStack(alignment: .leading, spacing: GS.Space.s2) {
                Text(name)
                    .font(GS.Font.headline)
                    .foregroundColor(GS.Color.text)
                Text(detail)
                    .font(GS.Font.subhead)
                    .foregroundColor(isComing ? GS.Color.success : GS.Color.text2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
    }
}

private struct MeetupAvatar: View {
    let name: String
    let member: TeamMember?
    let photos: [String: Data]

    var body: some View {
        TeamAvatarView(
            name: name,
            color: member?.color ?? TeamAvatarView.defaultColor,
            emoji: member?.emoji ?? "",
            photo: member.flatMap { photos[$0.photoVersion] },
            size: 36
        )
        .accessibilityHidden(true)
    }
}

/// The Team tab's own card.
struct MeetupCard: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @ObservedObject var center: MeetupCenter
    @ObservedObject var backend: LiveTeamBackend
    let strings: AppStrings
    @State private var notificationsOff = false
    @Environment(\.scenePhase) private var scenePhase

    private var isAlone: Bool { !backend.members.contains { $0.id != backend.myId } }

    var body: some View {
        VStack(alignment: .leading, spacing: GS.Space.s12) {
            HStack(spacing: GS.Space.s8) {
                Label(strings.meetTitle, systemImage: "flag.fill")
                    .font(GS.Font.title3)
                    .foregroundColor(GS.Color.text)
                    .accessibilityAddTraits(.isHeader)
                HelpButton(topic: "meetup", strings: strings)
            }
            MeetupNote(text: isAlone ? strings.meetNeedPeople : strings.meetIntro)
            TimelineView(.periodic(from: .now, by: 30)) { timeline in
                list(now: timeline.date)
            }
            Button { viewModel.pickMeetupPlace() } label: {
                Label(strings.meetNew, systemImage: "mappin.and.ellipse")
            }
            .buttonStyle(.gsPrimary)
            .disabled(isAlone)
            if notificationsOff {
                MeetupNote(text: strings.meetNotificationsOff, tone: GS.Color.warning)
                Button(strings.teamOpenSettings) {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                }
                .buttonStyle(.gsSecondary)
            }
            if !center.state.pushWorks { MeetupNote(text: strings.meetPushOff) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .gsCard(cornerRadius: GS.Radius.lg)
        // Again after a visit to Settings.
        .task(id: scenePhase) { notificationsOff = await UNUserNotificationCenter.current().notificationsDenied() }
    }

    private func list(now: Date) -> some View {
        VStack(alignment: .leading, spacing: GS.Space.s12) {
            ForEach(center.state.current(now)) { meetup in
                Divider().overlay(GS.Color.border)
                MeetupDetails(meetup: meetup, state: center.state, backend: backend, strings: strings)
            }
        }
    }
}

private struct MeetupForm: View {
    @Binding var draft: MeetupDraft
    @ObservedObject var backend: LiveTeamBackend
    let strings: AppStrings
    let onChangePlace: () -> Void
    let onSend: (MeetupDraft) -> Void

    private var others: [TeamMember] { backend.members.filter { $0.id != backend.myId } }

    var body: some View {
        // Moves on by itself, so that an open window does not offer a time that has passed.
        TimelineView(.periodic(from: .now, by: 20)) { timeline in
            VStack(alignment: .leading, spacing: GS.Space.s16) {
                place
                time(now: timeline.date)
                people
                send(now: timeline.date)
            }
        }
    }

    private func label(_ text: String) -> some View {
        Text(text).font(GS.Font.statLabel).foregroundColor(GS.Color.text2)
    }

    private var place: some View {
        VStack(alignment: .leading, spacing: GS.Space.s4) {
            label(strings.meetPlace)
            HStack {
                Text(draft.place.name)
                    .font(GS.Font.headline)
                    .foregroundColor(GS.Color.text)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: GS.Space.s8)
                Button(strings.meetChangePlace, action: onChangePlace).frame(minHeight: GS.Size.tapMin)
            }
        }
        .gsCard(cornerRadius: GS.Radius.lg)
    }

    private func time(now: Date) -> some View {
        VStack(alignment: .leading, spacing: GS.Space.s8) {
            label(strings.meetTime)
            Text(strings.meetMoment(draft.at, now: now))
                .font(GS.Font.title2)
                .foregroundColor(draft.at > now ? GS.Color.text : GS.Color.warning)
            if draft.at <= now { MeetupNote(text: strings.meetTimePassed, tone: GS.Color.warning) }
            ViewThatFits(in: .horizontal) {
                HStack(spacing: GS.Space.s8) { quickTimes(now: now) }
                VStack(alignment: .leading, spacing: GS.Space.s8) { quickTimes(now: now) }
            }
            DatePicker(strings.meetOtherTime, selection: $draft.at, in: min(now, draft.at)...now.addingTimeInterval(13 * 86_400))
                .font(GS.Font.body)
                .environment(\.locale, Locale(identifier: strings.languageCode))
        }
        .gsCard(cornerRadius: GS.Radius.lg)
    }

    private func quickTimes(now: Date) -> some View {
        ForEach([30, 60, 120], id: \.self) { minutes in
            Button(strings.meetIn(minutes: minutes)) { draft.at = MeetupTime.rounded(minutes: minutes, from: now) }
                .buttonStyle(GSSecondaryButtonStyle(fullWidth: false))
        }
    }

    private var people: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                label(strings.meetWho)
                Spacer()
                Button(strings.meetEveryone) { draft.invite = Set(others.map(\.id)) }.frame(minHeight: GS.Size.tapMin)
            }
            ForEach(others) { member in
                row(member)
            }
        }
        .gsCard(cornerRadius: GS.Radius.lg)
    }

    private func row(_ member: TeamMember) -> some View {
        let on = draft.invite.contains(member.id)
        return Button {
            if on { draft.invite.remove(member.id) } else { draft.invite.insert(member.id) }
        } label: {
            HStack(spacing: GS.Space.s12) {
                MeetupAvatar(name: member.name, member: member, photos: backend.photos)
                Text(member.name).font(GS.Font.headline).foregroundColor(GS.Color.text)
                Spacer(minLength: GS.Space.s8)
                Image(systemName: on ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 24))
                    .foregroundColor(on ? GS.Color.accent : GS.Color.text3)
            }
            .frame(minHeight: GS.Size.tapPrimary)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? [.isSelected] : [])
    }

    private func send(now: Date) -> some View {
        // Someone may have left the team since.
        let invited = draft.invite.intersection(others.map(\.id))
        return VStack(alignment: .leading, spacing: GS.Space.s8) {
            Button(draft.id == nil ? strings.meetSend : strings.meetSave) {
                var ready = draft
                ready.invite = invited
                onSend(ready)
            }
            .buttonStyle(.gsPrimary)
            .disabled(invited.isEmpty || draft.at <= now)
            MeetupNote(text: strings.meetReminders)
        }
    }
}
