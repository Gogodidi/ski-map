import SwiftUI

/// One trip: who comes and where they stay, then every day with its plan and what this phone recorded.
struct TripDetailView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @ObservedObject var model: TripsModel
    let trip: SavedTrip
    let show: (TripSheet) -> Void
    /// Deleting when true, leaving when false.
    @State private var ending: Bool?

    var body: some View {
        let s = viewModel.strings
        let today = CalendarDay.today
        let records = TripDayRecord.byDay(viewModel.savedTracks, trip: trip)
        ScrollViewReader { reader in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: GS.Space.s12) {
                    if model.isOffline {
                        Text(s.tripOfflineView).font(GS.Font.footnote).foregroundColor(GS.Color.text2)
                    }
                    TripHeader(trip: trip, resort: viewModel.resort(trip.resortId), today: today, strings: s,
                               onMap: { viewModel.openResort(id: trip.resortId, from: "list") },
                               onInvite: { show(.invite(trip.id)) })
                    total(records, strings: s)
                    if trip.hasLeaderboard {
                        LeaderboardPanel(model: model, trip: trip, today: today, units: viewModel.settingsStore.settings.unitSystem, strings: s)
                    }
                    TripPeople(model: model, trip: trip)
                    ForEach(trip.dates) { date in
                        TripDayCard(model: model, trip: trip, date: date, record: records[date], today: today) { show(.day(trip.id, date)) }
                            .id(date)
                    }
                    location(strings: s)
                }
                .padding(.horizontal, GS.Space.s16)
                .padding(.vertical, GS.Space.s8)
                .frame(maxWidth: GS.Size.contentMaxWidth)
                .frame(maxWidth: .infinity)
            }
            // During the trip, today is what people come for.
            .onAppear { if today > trip.start, today <= trip.end { reader.scrollTo(today, anchor: .top) } }
        }
        .background(GS.Color.bg.ignoresSafeArea())
        .navigationTitle(trip.name)
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await model.refresh() }
        .toolbar { ToolbarItem(placement: .navigationBarTrailing) { menu(strings: s) } }
        .confirmationDialog(
            ending == true ? s.tripDeleteConfirm : s.tripLeaveConfirm,
            isPresented: Binding(get: { ending != nil }, set: { if !$0 { ending = nil } }),
            titleVisibility: .visible,
            presenting: ending
        ) { delete in
            Button(delete ? s.tripDelete : s.tripLeave, role: .destructive) { model.leave(trip.id, delete: delete) }
            Button(s.cancel, role: .cancel) {}
        }
    }

    @ViewBuilder
    private func menu(strings s: AppStrings) -> some View {
        if model.isBusy {
            ProgressView()
        } else {
            Menu {
                if trip.isCaptain { Button { show(.edit(trip.id)) } label: { Label(s.tripEdit, systemImage: "pencil") } }
                if trip.members.count > 1 {
                    Button { ending = false } label: { Label(s.tripLeave, systemImage: "rectangle.portrait.and.arrow.right") }
                }
                if trip.isCaptain { Button(role: .destructive) { ending = true } label: { Label(s.tripDelete, systemImage: "trash") } }
            } label: {
                Image(systemName: "ellipsis.circle").frame(minWidth: GS.Size.tapMin, minHeight: GS.Size.tapMin)
            }
            .accessibilityLabel(Text(s.tripMore))
        }
    }

    @ViewBuilder
    private func total(_ records: [CalendarDay: TripDayRecord], strings s: AppStrings) -> some View {
        let tracks = records.values.flatMap(\.tracks)
        let added = model.filledIn(trip, on: trip.dates)
        let units = viewModel.settingsStore.settings.unitSystem
        if !tracks.isEmpty || !added.isEmpty {
            TripPanel(title: s.tripTotal) {
                if !tracks.isEmpty { TripStats(record: TripDayRecord(tracks: tracks), units: units, strings: s) }
                TripSkiedLine(text: s.tripSkiedAll, added: added, units: units, strings: s) {
                    viewModel.showSkied(trip, on: nil, tracks: tracks)
                }
                Text(trip.sharesScores ? s.rankOnlyTotals : s.tripOnlyOnPhone).font(GS.Font.footnote).foregroundColor(GS.Color.text2)
            }
        }
    }

    private func location(strings s: AppStrings) -> some View {
        TripPanel {
            TripLine(systemImage: "location", text: s.tripLocation, detail: nil)
            Text(s.tripLocationBody)
                .font(GS.Font.footnote)
                .foregroundColor(GS.Color.text2)
                .fixedSize(horizontal: false, vertical: true)
            Button(model.isTeam(trip) ? s.tripLocationOpen : s.tripLocationUse) { viewModel.shareLocation(with: trip) }
                .buttonStyle(.gsSecondary)
        }
    }
}

struct TripHeader: View {
    let trip: SavedTrip
    let resort: ResortItem?
    let today: CalendarDay
    let strings: AppStrings
    let onMap: () -> Void
    let onInvite: () -> Void

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous)
        VStack(alignment: .leading, spacing: 0) {
            TripPhoto(resort: resort).frame(height: 150)
            VStack(alignment: .leading, spacing: GS.Space.s4) {
                Text(strings.tripStatus(trip, today: today)).font(GS.Font.footnote).foregroundColor(GS.Color.accent)
                Text(resort?.localizedName(for: strings.languageCode) ?? trip.resortId).font(GS.Font.title2).foregroundColor(GS.Color.text)
                Text(strings.tripDatesLabel(trip.start, trip.end)).font(GS.Font.subhead).foregroundColor(GS.Color.text2)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: GS.Space.s8) { buttons(wrap: false) }
                    VStack(spacing: GS.Space.s8) { buttons(wrap: false) }
                    // The largest text on a small phone
                    VStack(spacing: GS.Space.s8) { buttons(wrap: true) }
                }
                .padding(.top, GS.Space.s12)
            }
            .padding(GS.Space.s16)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(GS.Color.surface)
        .clipShape(shape)
        .overlay(shape.strokeBorder(GS.Color.border, lineWidth: 1))
    }

    @ViewBuilder
    private func buttons(wrap: Bool) -> some View {
        Button(action: onMap) { Label(strings.tripOpenMap, systemImage: "map").fixedSize(horizontal: !wrap, vertical: true) }
            .buttonStyle(.gsSecondary)
        Button(action: onInvite) { Label(strings.tripInvite, systemImage: "person.badge.plus").fixedSize(horizontal: !wrap, vertical: true) }
            .buttonStyle(.gsSecondary)
    }
}

/// Who comes, and where each of them stays.
private struct TripPeople: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @ObservedObject var model: TripsModel
    let trip: SavedTrip
    @State private var removing: TripSnapshot.Member?

    var body: some View {
        let s = viewModel.strings
        TripPanel(title: "\(s.tripWho) (\(trip.members.count))") {
            ForEach(trip.members) { member in
                if member.id != trip.members.first?.id { Divider().overlay(GS.Color.border) }
                row(member, strings: s)
            }
        }
        .confirmationDialog(
            s.tripRemoveConfirm(removing?.name ?? ""),
            isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
            titleVisibility: .visible,
            presenting: removing
        ) { member in
            Button(s.tripRemove, role: .destructive) { model.removeMember(trip.id, memberId: member.id) }
            Button(s.cancel, role: .cancel) {}
        }
    }

    private func row(_ member: TripSnapshot.Member, strings s: AppStrings) -> some View {
        let mine = member.id == trip.memberId
        let name = mine ? s.tripYou(member.name) : member.name
        let organizer = member.id == trip.snapshot.team.captainId
        return HStack(spacing: GS.Space.s12) {
            TripMemberAvatar(member: member, photos: model.photos)
            VStack(alignment: .leading, spacing: GS.Space.s2) {
                Text(organizer ? "\(name) · \(s.tripOrganizer)" : name).font(GS.Font.headline).foregroundColor(GS.Color.text)
                Text("\(s.tripLodging) · \(member.stay?.name ?? s.tripNotChosen)").font(GS.Font.footnote).foregroundColor(GS.Color.text2)
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
            if mine {
                myLodging(isSet: member.stay != nil, strings: s)
            } else if trip.isCaptain {
                Menu {
                    Button(role: .destructive) { removing = member } label: { Label(s.tripRemove, systemImage: "person.badge.minus") }
                } label: {
                    Image(systemName: "ellipsis")
                        .foregroundColor(GS.Color.text2)
                        .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel(Text(s.tripMemberActions(member.name)))
            }
        }
        .frame(minHeight: GS.Size.tapMin)
    }

    @ViewBuilder
    private func myLodging(isSet: Bool, strings s: AppStrings) -> some View {
        let choose = { viewModel.pickLodging(LodgingPick(tripId: trip.id, resortId: trip.resortId)) }
        Group {
            if isSet {
                Menu(s.tripChangeLodging) {
                    Button(s.tripChooseLodging, action: choose)
                    Button(s.tripClearLodging, role: .destructive) { model.saveLodging(trip.id, place: nil, date: nil) }
                }
            } else {
                Button(s.tripChooseLodging, action: choose)
            }
        }
        .font(GS.Font.headline)
        .tint(GS.Color.accent)
        .frame(minHeight: GS.Size.tapMin)
        .disabled(model.isBusy)
    }
}

private struct TripDayCard: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @ObservedObject var model: TripsModel
    let trip: SavedTrip
    let date: CalendarDay
    let record: TripDayRecord?
    let today: CalendarDay
    let onEdit: () -> Void

    var body: some View {
        let s = viewModel.strings
        let day = trip.day(date)
        TripPanel {
            heading(strings: s)
            if !day.note.isEmpty { TripLine(systemImage: "note.text", text: day.note) }
            if let route = day.route {
                TripLine(systemImage: TripIcon.route, text: route.title, detail: route.title == route.stopNames ? nil : route.stopNames) {
                    viewModel.showRoute(route, of: trip, on: date)
                }
            } else if date >= today {
                TripLine(systemImage: TripIcon.route, text: s.tripNoRoute, muted: true)
            }
            if let other = trip.me?.stays[date.text] { TripLine(systemImage: "bed.double", text: other.name) }
            recorded(strings: s)
            skied(strings: s)
        }
    }

    @ViewBuilder
    private func skied(strings s: AppStrings) -> some View {
        let added = model.filledIn(trip, on: [date])
        let nothing = record == nil && added.isEmpty
        if !nothing || date <= today {
            TripSkiedLine(
                text: nothing ? s.tripFillIn : s.tripSkiedDay,
                added: added,
                units: viewModel.settingsStore.settings.unitSystem,
                strings: s
            ) { viewModel.showSkied(trip, on: date, tracks: record?.tracks ?? []) }
        }
    }

    private func heading(strings s: AppStrings) -> some View {
        let number = s.tripDay(trip.start.days(to: date) + 1)
        return HStack {
            VStack(alignment: .leading, spacing: GS.Space.s2) {
                Text(s.tripDayLabel(date)).font(GS.Font.title3).foregroundColor(GS.Color.text)
                Text(date == today ? "\(number) · \(s.tripToday)" : number)
                    .font(GS.Font.footnote)
                    .foregroundColor(date == today ? GS.Color.accent : GS.Color.text2)
            }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
            Spacer(minLength: GS.Space.s8)
            Button(action: onEdit) {
                Image(systemName: "pencil")
                    .font(.system(size: GS.Size.iconSm, weight: .semibold))
                    .foregroundColor(GS.Color.accent)
                    .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text("\(s.tripPlanDay) \(s.tripDayLabel(date))"))
        }
    }

    @ViewBuilder
    private func recorded(strings s: AppStrings) -> some View {
        if let record {
            TripStats(record: record, units: viewModel.settingsStore.settings.unitSystem, strings: s)
            ForEach(record.tracks) { track in
                TripLine(systemImage: "waveform.path.ecg", text: track.title) { model.path.append(.track(track.id)) }
            }
        } else if date < today {
            TripLine(systemImage: "waveform.path.ecg", text: s.tripNotRecorded, muted: true)
        }
    }
}
