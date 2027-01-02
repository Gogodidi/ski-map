import SwiftUI

private enum TripLimit {
    static let days = 60
    static let name = 32
    static let note = 200
}

/// A form in a sheet: cancel on the left, the action on the right.
private struct TripSheetFrame<Content: View>: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.dismiss) private var dismiss
    let title: String
    let action: String
    var enabled = true
    let onAction: () -> Void
    @ViewBuilder let content: () -> Content

    var body: some View {
        NavigationStack {
            Form { content() }
                .scrollDismissesKeyboard(.interactively)
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button(viewModel.strings.cancel) { dismiss() } }
                    ToolbarItem(placement: .confirmationAction) { Button(action, action: onAction).disabled(!enabled) }
                }
        }
        .tint(GS.Color.accent)
    }
}

/// New trip, or the organizer changing one.
struct TripForm: View {
    @EnvironmentObject private var viewModel: MainViewModel
    let trip: SavedTrip?
    let onSave: (String, TripDates) -> Void
    @State private var resortId: String?
    @State private var start: CalendarDay
    @State private var end: CalendarDay
    /// nil while the name follows the resort.
    @State private var typed: String?

    init(trip: SavedTrip?, suggestedResortId: String?, onSave: @escaping (String, TripDates) -> Void) {
        self.trip = trip
        self.onSave = onSave
        _resortId = State(initialValue: trip?.resortId ?? suggestedResortId)
        _start = State(initialValue: trip?.start ?? .today)
        _end = State(initialValue: trip?.end ?? CalendarDay.today.adding(6))
        _typed = State(initialValue: trip?.name)
    }

    var body: some View {
        let s = viewModel.strings
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        TripSheetFrame(
            title: trip == nil ? s.tripCreate : s.tripEdit,
            action: trip == nil ? s.tripCreateBtn : s.tripSave,
            enabled: resortId != nil && !trimmed.isEmpty,
            onAction: {
                guard let resortId else { return }
                onSave(trimmed, TripDates(resort: resortId, start: start.text, end: end.text))
            }
        ) {
            Section {
                NavigationLink {
                    TripResortPicker(firstId: resortId) { resortId = $0 }
                } label: {
                    LabeledContent(s.tripResort, value: viewModel.resort(resortId)?.localizedName(for: s.languageCode) ?? s.tripChooseResort)
                }
                TripDateRow(label: s.tripStarts, date: startDate, range: earliest.noon()...Date.distantFuture)
                TripDateRow(label: s.tripEnds, date: endDate, range: start.noon()...start.adding(TripLimit.days - 1).noon())
            }
            .environment(\.locale, CalendarDay.locale(s.languageCode))
            Section(s.tripName) {
                TextField(s.tripName, text: Binding(get: { name }, set: { typed = String($0.prefix(TripLimit.name)) }))
                    .submitLabel(.done)
            }
            if trip == nil, viewModel.trips.sharing.isOn {
                Section {} footer: { Text(s.rankWhat) }
            }
        }
    }

    private var name: String {
        if let typed { return typed }
        guard let full = viewModel.resort(resortId)?.localizedName(for: viewModel.strings.languageCode) else { return "" }
        // Without what stands in brackets, which makes it too long.
        let short = full.components(separatedBy: CharacterSet(charactersIn: "（(")).first ?? full
        return String(viewModel.strings.tripDefaultName(short.trimmingCharacters(in: .whitespaces)).prefix(TripLimit.name))
    }

    /// A trip that has begun keeps its first day.
    private var earliest: CalendarDay { min(trip?.start ?? .today, .today) }

    private var startDate: Binding<Date> {
        Binding(get: { start.noon() }, set: { date in
            // The trip moves as a whole.
            let length = start.days(to: end)
            start = CalendarDay(date)
            end = start.adding(length)
        })
    }

    private var endDate: Binding<Date> { Binding(get: { end.noon() }, set: { end = CalendarDay($0) }) }
}

/// At the largest text sizes the date goes below its name: side by side they are wider than a small phone.
struct TripDateRow: View {
    @Environment(\.dynamicTypeSize) private var textSize
    let label: String
    @Binding var date: Date
    let range: ClosedRange<Date>

    var body: some View {
        if textSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: GS.Space.s8) {
                Text(label).fixedSize(horizontal: false, vertical: true).accessibilityHidden(true)
                // The date itself cannot wrap.
                picker.labelsHidden().dynamicTypeSize(...DynamicTypeSize.accessibility1)
            }
        } else {
            picker
        }
    }

    private var picker: some View {
        DatePicker(label, selection: $date, in: range, displayedComponents: .date)
    }
}

private struct TripResortPicker: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.dismiss) private var dismiss
    let firstId: String?
    let onPick: (String) -> Void
    @State private var query = ""

    var body: some View {
        let s = viewModel.strings
        let found = viewModel.catalog.resorts.filter { $0.matchesSearch(query) }
        let shown = found.filter { $0.id == firstId } + found.filter { $0.id != firstId }
        List(shown) { resort in
            Button {
                onPick(resort.id)
                dismiss()
            } label: {
                VStack(alignment: .leading, spacing: GS.Space.s2) {
                    Text(resort.localizedName(for: s.languageCode)).font(GS.Font.headline).foregroundColor(GS.Color.text)
                    Text(resort.regionName).font(GS.Font.footnote).foregroundColor(GS.Color.text2)
                }
            }
        }
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: s.tripSearchResort)
        .navigationTitle(s.tripChooseResort)
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// Typing or scanning a friend's code.
struct TripCodeView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    let onCode: (String) -> Void
    @State private var text = ""
    @State private var scanning = false
    @State private var scanned: String?

    var body: some View {
        let s = viewModel.strings
        let code = TeamQrHelper.parseJoinCode(from: text)
        TripSheetFrame(title: s.tripJoin, action: s.tripJoinBtn, enabled: code != nil, onAction: { if let code { onCode(code) } }) {
            Section {
                TextField(s.tripCodeLabel, text: $text)
                    .font(GS.Font.body.monospaced())
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .submitLabel(.done)
                    // A pasted invite message becomes its code.
                    .onChange(of: text) { new in
                        if new.count > 6, let found = TeamQrHelper.parseJoinCode(from: new) { text = found }
                    }
            } footer: {
                Text(s.tripJoinHint)
            }
            Button { scanning = true } label: { Label(s.tripScan, systemImage: "qrcode.viewfinder") }
        }
        .sheet(isPresented: $scanning, onDismiss: {
            guard let text = scanned else { return }
            scanned = nil
            if let code = TeamQrHelper.parseJoinCode(from: text) { onCode(code) } else { viewModel.trips.problem = .teamNotFound }
        }) {
            QrScannerSheet { scanned = $0 }
        }
    }
}

/// Before joining: which trip it is, and what the others will see.
struct TripInvitationView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    let invitation: TripInvitation
    let onJoin: () -> Void

    var body: some View {
        let s = viewModel.strings
        TripSheetFrame(title: s.tripJoinTrip, action: s.tripJoinBtn, onAction: onJoin) {
            if let trip = invitation.invite.trip {
                let resort = viewModel.resort(trip.resort)
                Section {
                    VStack(alignment: .leading, spacing: GS.Space.s4) {
                        Text(s.tripJoinTitle(invitation.invite.name)).font(GS.Font.title2).foregroundColor(GS.Color.text)
                        Text(resort?.localizedName(for: s.languageCode) ?? trip.resort).font(GS.Font.headline).foregroundColor(GS.Color.text)
                        if let start = CalendarDay(trip.start), let end = CalendarDay(trip.end) {
                            Text("\(s.tripDatesLabel(start, end)) · \(s.tripJoinedPeople(invitation.invite.members))")
                                .font(GS.Font.subhead)
                                .foregroundColor(GS.Color.text2)
                        }
                    }
                    .fixedSize(horizontal: false, vertical: true)
                } footer: {
                    VStack(alignment: .leading, spacing: GS.Space.s8) {
                        Text(s.tripJoinBody)
                        if viewModel.trips.sharing.isOn { Text(s.rankWhat) }
                    }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

/// QR code and link for friends.
struct TripInviteView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.dismiss) private var dismiss
    let trip: SavedTrip

    var body: some View {
        let s = viewModel.strings
        let link = TeamQrHelper.inviteURL(for: trip.code)
        let message = s.tripInviteMessage(name: trip.name, dates: s.tripDatesLabel(trip.start, trip.end))
        NavigationStack {
            ScrollView {
                VStack(spacing: GS.Space.s16) {
                    if let image = TeamQrHelper.generateQrImage(for: link.absoluteString) {
                        // Always on white, also in dark mode: scanners need the contrast.
                        Image(uiImage: image)
                            .interpolation(.none)
                            .resizable()
                            .scaledToFit()
                            .frame(width: 220, height: 220)
                            .padding(GS.Space.s16)
                            .background(Color.white)
                            .clipShape(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous))
                            .accessibilityLabel(Text("QR Code"))
                    }
                    Text(trip.code)
                        .font(GS.Font.title2.monospaced())
                        .foregroundColor(GS.Color.text)
                        .textSelection(.enabled)
                    Text(s.tripInviteHint)
                        .font(GS.Font.body)
                        .foregroundColor(GS.Color.text2)
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                    ShareLink(item: "\(message)\n\(link.absoluteString)") { Label(s.tripShare, systemImage: "square.and.arrow.up") }
                        .buttonStyle(.gsPrimary)
                }
                .padding(GS.Space.s16)
                .frame(maxWidth: GS.Size.contentMaxWidth)
                .frame(maxWidth: .infinity)
            }
            .background(GS.Color.bg.ignoresSafeArea())
            .navigationTitle(s.tripInviteTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button(s.tripDone) { dismiss() } } }
        }
    }
}

/// The plan for one day, for everyone; and where I stay that day.
struct TripDayForm: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var model: TripsModel
    let trip: SavedTrip
    let date: CalendarDay
    let onLodging: (LodgingPick) -> Void
    /// What was there when the person began: the service turns the change away if it is newer by then.
    @State private var before: TripDay
    @State private var note: String
    @State private var route: TripRoute?
    /// Where I stay only that night. nil is the usual place.
    @State private var night: TripPlace?

    init(model: TripsModel, trip: SavedTrip, date: CalendarDay, onLodging: @escaping (LodgingPick) -> Void) {
        self.model = model
        self.trip = trip
        self.date = date
        self.onLodging = onLodging
        let day = trip.day(date)
        let draft = model.draft(trip.id, date)
        _before = State(initialValue: draft?.before ?? day)
        _note = State(initialValue: draft?.note ?? day.note)
        _route = State(initialValue: draft == nil ? day.route : draft?.route)
        _night = State(initialValue: draft == nil ? trip.me?.stays[date.text] : draft?.night)
    }

    var body: some View {
        let s = viewModel.strings
        TripSheetFrame(title: s.tripDayLabel(date), action: s.tripSave, enabled: !model.isBusy, onAction: save) {
            Section {
                TextField(s.tripNotePlaceholder, text: Binding(get: { note }, set: { note = String($0.prefix(TripLimit.note)) }), axis: .vertical)
                    .lineLimit(2...5)
            } header: {
                Text(s.tripNote)
            } footer: {
                if before.rev > 0, let author = trip.members.first(where: { $0.id == before.by }) { Text(s.tripBy(author.name)) }
            }
            routeSection(strings: s)
            lodgingSection(strings: s)
        }
    }

    private func routeSection(strings s: AppStrings) -> some View {
        let saved = TripRoute.saved(in: viewModel.dayRouteStore.json).filter { $0.resortId == trip.resortId }
        return Section {
            Text(route?.title ?? s.tripNoRoute).foregroundColor(route == nil ? GS.Color.text2 : GS.Color.text)
            if !saved.isEmpty {
                Menu(s.tripChooseRoute) {
                    ForEach(saved) { one in
                        // Start and end are where its author stays, and the others need not know.
                        Button(one.title) { route = one.from(nil) }
                    }
                }
            }
            if route != nil { Button(s.tripRemoveRoute, role: .destructive) { route = nil } }
        } header: {
            Text(s.tripRoute)
        } footer: {
            if saved.isEmpty { Text(s.tripNoSavedRoutes) }
        }
    }

    private func lodgingSection(strings s: AppStrings) -> some View {
        Section(s.tripTonight) {
            Text((night ?? trip.me?.stay)?.name ?? s.tripNoLodging)
            Button(s.tripOtherLodgingTonight) {
                // Choosing closes this form. It comes back with this once the map has closed.
                model.dayDraft = draft
                onLodging(LodgingPick(tripId: trip.id, resortId: trip.resortId, date: date))
            }
            if night != nil { Button(s.tripSameLodging) { night = nil } }
        }
        .disabled(model.isBusy)
    }

    private var draft: TripDayDraft {
        TripDayDraft(tripId: trip.id, date: date, before: before, note: note, route: route, night: night)
    }

    private func save() {
        model.saveDay(draft) { dismiss() }
    }
}
