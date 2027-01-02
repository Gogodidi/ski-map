import SwiftUI

enum TripSheet: Identifiable, Equatable {
    case create
    case edit(String)
    case code
    case invitation(TripInvitation)
    case invite(String)
    case day(String, CalendarDay)

    var id: String {
        switch self {
        case .create: return "create"
        case .edit(let id): return "edit \(id)"
        case .code: return "code"
        case .invitation(let invitation): return "invitation \(invitation.code)"
        case .invite(let id): return "invite \(id)"
        case .day(let id, let day): return "day \(id) \(day.text)"
        }
    }
}

/// Trips tab: ski trips first, the mountain planner behind them.
struct TripsView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @ObservedObject var model: TripsModel
    @Environment(\.scenePhase) private var scenePhase
    @State private var sheet: TripSheet?
    /// Runs once the open sheet has closed: two can't be on screen at once.
    @State private var next: (() -> Void)?
    @State private var dayIsOpen = false

    var body: some View {
        NavigationStack(path: $model.path) {
            TripListView(model: model, show: { sheet = $0 })
                .modifier(TabBottomBars())
                .navigationDestination(for: TripPage.self) { page in destination(page) }
        }
        .sheet(item: $sheet, onDismiss: sheetClosed) { sheet in
            content(of: sheet)
                .modifier(TripProblemAlert(model: model, strings: viewModel.strings, isFront: true))
                .environmentObject(viewModel)
        }
        .modifier(TripProblemAlert(model: model, strings: viewModel.strings, isFront: sheet == nil && viewModel.selectedTab == .trips))
        .onChange(of: sheet) { if case .day = $0 { dayIsOpen = true } }
        .onChange(of: model.returnsToDay) { _ in returnToDay() }
        // A message on the page keeps the day from opening until it is read.
        .onChange(of: model.problem) { _ in returnToDay() }
        .onChange(of: viewModel.pendingPackPrompt == nil) { closed in
            guard closed else { return }
            // The download question came instead of the map. It is still closing.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                if viewModel.activeResortSession == nil { model.mapClosed() }
            }
        }
        .onChange(of: model.invitation) { showInvitation($0) }
        .onAppear { showInvitation(model.invitation) }
        .task { await model.takeOverMapStays() }
        .task(id: scenePhase) {
            guard scenePhase == .active else { return }
            while !Task.isCancelled {
                await model.refresh()
                try? await Task.sleep(nanoseconds: 30_000_000_000)
            }
        }
    }

    @ViewBuilder
    private func destination(_ page: TripPage) -> some View {
        switch page {
        case .trip(let id):
            if let trip = model.trip(id) {
                TripDetailView(model: model, trip: trip, show: { sheet = $0 })
                    .modifier(TabBottomBars())
            } else {
                GS.Color.bg.ignoresSafeArea()
            }
        case .planner:
            ExploreView()
                .modifier(TabBottomBars())
                .navigationTitle(viewModel.strings.tripPlanner)
                .navigationBarTitleDisplayMode(.inline)
                .toolbarBackground(.visible, for: .navigationBar)
        case .track(let id):
            TrackDetailView(trackId: id) { model.path.append(.run(id, $0)) }
                .modifier(TabBottomBars())
        case .run(let id, let number):
            RunDetailView(trackId: id, runNumber: number)
                .modifier(TabBottomBars())
        }
    }

    @ViewBuilder
    private func content(of shown: TripSheet) -> some View {
        switch shown {
        case .create:
            TripForm(trip: nil, suggestedResortId: viewModel.resortSortStore.recentIds.first ?? viewModel.tripResortId) { name, dates in
                close { model.create(name: name, dates: dates) { sheet = .invite($0) } }
            }
        case .edit(let id):
            TripForm(trip: model.trip(id), suggestedResortId: nil) { name, dates in
                close { model.change(id, name: name, dates: dates) }
            }
        case .code:
            TripCodeView { code in close { viewModel.useInviteCode(code, agreed: true) } }
        case .invitation(let invitation):
            TripInvitationView(invitation: invitation) {
                close {
                    model.invitation = nil
                    model.join(code: invitation.code)
                }
            }
        case .invite(let id):
            if let trip = model.trip(id) { TripInviteView(trip: trip) }
        case .day(let id, let day):
            if let trip = model.trip(id) {
                TripDayForm(model: model, trip: trip, date: day) { pick in close { viewModel.pickLodging(pick) } }
            }
        }
    }

    private func close(then action: @escaping () -> Void) {
        next = action
        sheet = nil
    }

    private func sheetClosed() {
        if model.invitation != nil, next == nil { model.invitation = nil }
        // Saved or cancelled, and not on the way to the map.
        if dayIsOpen, next == nil { model.dayDraft = nil }
        dayIsOpen = false
        let action = next
        next = nil
        action?()
    }

    private func returnToDay() {
        guard model.returnsToDay, model.problem == nil else { return }
        model.returnsToDay = false
        guard sheet == nil, model.invitation == nil, let draft = model.dayDraft, model.trip(draft.tripId) != nil else { return }
        sheet = .day(draft.tripId, draft.date)
    }

    private func showInvitation(_ invitation: TripInvitation?) {
        guard let invitation, sheet != .invitation(invitation) else { return }
        sheet = .invitation(invitation)
    }
}

/// All trips, and what the person plans without one.
struct TripListView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @ObservedObject var model: TripsModel
    let show: (TripSheet) -> Void

    var body: some View {
        let s = viewModel.strings
        let today = CalendarDay.today
        let trips = model.trips.inOrder(today)
        let past = trips.filter { $0.isOver(today) }
        ScrollView {
            LazyVStack(alignment: .leading, spacing: GS.Space.s12) {
                ForEach(trips.filter { !$0.isOver(today) }) { card($0, today: today) }
                newTrip(first: trips.isEmpty, strings: s)
                TripPlansPanel(model: model, store: viewModel.dayRouteStore, today: today)
                plannerRow(strings: s)
                if !past.isEmpty {
                    Text(s.tripPast)
                        .font(GS.Font.title3)
                        .foregroundColor(GS.Color.text)
                        .padding(.top, GS.Space.s8)
                        .accessibilityAddTraits(.isHeader)
                    ForEach(past) { card($0, today: today) }
                }
            }
            .padding(.horizontal, GS.Space.s16)
            .padding(.vertical, GS.Space.s8)
            .frame(maxWidth: GS.Size.contentMaxWidth)
            .frame(maxWidth: .infinity)
        }
        .background(GS.Color.bg.ignoresSafeArea())
        .navigationTitle(s.tripTab)
        .refreshable { await model.refresh() }
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                if model.isBusy { ProgressView() }
            }
            ToolbarItem(placement: .navigationBarTrailing) {
                HelpButton(topic: "trips", strings: s, compact: false)
            }
        }
    }

    private func card(_ trip: SavedTrip, today: CalendarDay) -> some View {
        Button { model.path.append(.trip(trip.id)) } label: {
            TripCard(trip: trip, resort: viewModel.resort(trip.resortId), photos: model.photos, today: today, strings: viewModel.strings)
        }
        .buttonStyle(.plain)
    }

    private func newTrip(first: Bool, strings s: AppStrings) -> some View {
        TripPanel {
            if first {
                VStack(alignment: .leading, spacing: GS.Space.s4) {
                    Text(s.tripEmptyTitle).font(GS.Font.title2).foregroundColor(GS.Color.text)
                    Text(s.tripEmptyBody).font(GS.Font.body).foregroundColor(GS.Color.text2)
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            Button { show(.create) } label: { Label(s.tripCreate, systemImage: "plus") }
                .buttonStyle(.gsPrimary)
            Button { show(.code) } label: { Label(s.tripJoin, systemImage: "qrcode.viewfinder") }
                .buttonStyle(.gsSecondary)
        }
        .disabled(model.isBusy)
    }

    private func plannerRow(strings s: AppStrings) -> some View {
        TripPanel {
            TripLine(systemImage: "figure.hiking", text: s.tripPlanner, detail: s.tripPlannerBody) { model.path.append(.planner) }
        }
    }
}

/// Routes and lodging that are not part of a trip.
private struct TripPlansPanel: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @ObservedObject var model: TripsModel
    @ObservedObject var store: DayRouteStore
    let today: CalendarDay

    var body: some View {
        let s = viewModel.strings
        let lang = s.languageCode
        if let resort = viewModel.resort(model.trips.next(today)?.resortId ?? viewModel.resortSortStore.recentIds.first)
            ?? viewModel.resort(TripConfig.currentTripResortId) {
            let place = resort.localizedName(for: lang)
            TripPanel(title: s.tripMyPlans) {
                // In a trip, where I stay is part of the trip.
                if !model.trips.contains(where: { $0.resortId == resort.id && !$0.isOver(today) }) {
                    TripLine(systemImage: "bed.double", text: model.ownStays[resort.id]?.name ?? s.tripNoLodging, detail: s.tripStayAt(place)) {
                        viewModel.pickLodging(LodgingPick(resortId: resort.id))
                    }
                }
                ForEach(TripRoute.saved(in: store.json)) { route in
                    TripLine(
                        systemImage: TripIcon.route,
                        text: route.title,
                        detail: viewModel.resort(route.resortId)?.localizedName(for: lang)
                    ) { viewModel.showRoute(route) }
                }
                TripLine(systemImage: "plus", text: s.tripNewRoute, detail: place) { viewModel.openMap(resort.id, for: .dayPlanner) }
            }
        }
    }
}

enum TripIcon {
    static let route = "point.topleft.down.curvedto.point.bottomright.up"
}

private struct TripCard: View {
    let trip: SavedTrip
    let resort: ResortItem?
    let photos: [String: Data]
    let today: CalendarDay
    let strings: AppStrings

    var body: some View {
        let over = trip.isOver(today)
        let shape = RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous)
        VStack(alignment: .leading, spacing: 0) {
            if !over { TripPhoto(resort: resort).frame(height: 170) }
            VStack(alignment: .leading, spacing: GS.Space.s4) {
                if !over {
                    Text(strings.tripStatus(trip, today: today)).font(GS.Font.footnote).foregroundColor(GS.Color.accent)
                }
                Text(trip.name)
                    .font(over ? GS.Font.headline : GS.Font.title2)
                    .foregroundColor(GS.Color.text)
                    .lineLimit(2)
                Text("\(resort?.localizedName(for: strings.languageCode) ?? trip.resortId) · \(strings.tripDatesLabel(trip.start, trip.end))")
                    .font(GS.Font.subhead)
                    .foregroundColor(GS.Color.text2)
                HStack(spacing: GS.Space.s8) {
                    TripAvatarStack(members: trip.members, photos: photos)
                    Text(strings.tripPeople(trip.members.count)).font(GS.Font.footnote).foregroundColor(GS.Color.text2)
                }
                .padding(.top, GS.Space.s4)
            }
            .multilineTextAlignment(.leading)
            .padding(GS.Space.s16)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(GS.Color.surface)
        .clipShape(shape)
        .overlay(shape.strokeBorder(GS.Color.border, lineWidth: 1))
        .contentShape(shape)
        .accessibilityElement(children: .combine)
    }
}
