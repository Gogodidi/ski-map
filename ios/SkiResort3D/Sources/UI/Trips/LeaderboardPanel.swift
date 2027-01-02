import SwiftUI

/// Who of the trip skied most, for one day or the whole trip. Everyone chooses for themselves to take part.
struct LeaderboardPanel: View {
    @ObservedObject var model: TripsModel
    let trip: SavedTrip
    let today: CalendarDay
    let units: UnitSystem
    let strings: AppStrings
    @State private var oneDay: Bool
    @State private var chosenDay: CalendarDay
    @State private var by = RankBy.drop
    @State private var isLeaving = false

    init(model: TripsModel, trip: SavedTrip, today: CalendarDay, units: UnitSystem, strings: AppStrings) {
        self.model = model
        self.trip = trip
        self.today = today
        self.units = units
        self.strings = strings
        _oneDay = State(initialValue: today >= trip.start && today <= trip.end)
        _chosenDay = State(initialValue: trip.firstRankedDay(today))
    }

    private var started: Bool { today >= trip.start }
    /// The dates of the trip can change while this is open.
    private var day: CalendarDay { min(max(chosenDay, trip.start), trip.end) }

    var body: some View {
        let list = trip.standings(on: started && oneDay ? day : nil, by: by)
        TripPanel {
            HStack(spacing: GS.Space.s8) {
                Text(strings.rankTitle)
                    .font(GS.Font.title3)
                    .foregroundColor(GS.Color.text)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                HelpButton(topic: "leaderboard", strings: strings)
            }
            if started, !list.isEmpty { choices }
            ForEach(list) { place($0) }
            others(list.count)
            takingPart
        }
        .confirmationDialog(strings.rankLeaveConfirm, isPresented: $isLeaving, titleVisibility: .visible) {
            Button(strings.rankLeave, role: .destructive) { model.leaveLeaderboard(trip.id) }
            Button(strings.cancel, role: .cancel) {}
        }
    }

    @ViewBuilder
    private var choices: some View {
        Picker(strings.rankTitle, selection: $oneDay) {
            Text(strings.rankTrip).tag(false)
            Text(strings.rankDay).tag(true)
        }
        .pickerStyle(.segmented)
        .controlSize(.large)
        if oneDay { dayStepper }
        Picker(strings.rankTitle, selection: $by) {
            Text(strings.rankDrop).tag(RankBy.drop)
            Text(strings.tripRuns).tag(RankBy.runs)
        }
        .pickerStyle(.segmented)
        .controlSize(.large)
    }

    private var dayStepper: some View {
        let number = day == today ? strings.tripToday : strings.tripDay(trip.start.days(to: day) + 1)
        return HStack {
            step("chevron.left", label: strings.rankDayBefore, by: -1, enabled: day > trip.start)
            Text("\(strings.tripDayLabel(day)) · \(number)")
                .font(GS.Font.headline)
                .foregroundColor(GS.Color.text)
                .frame(maxWidth: .infinity)
            step("chevron.right", label: strings.rankDayAfter, by: 1, enabled: day < min(today, trip.end))
        }
    }

    private func step(_ icon: String, label: String, by days: Int, enabled: Bool) -> some View {
        Button {
            chosenDay = day.adding(days)
        } label: {
            Image(systemName: icon)
                .font(.system(size: 17, weight: .semibold))
                .foregroundColor(enabled ? GS.Color.accent : GS.Color.text3.opacity(0.4))
                .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .accessibilityLabel(Text(label))
    }

    @ViewBuilder
    private func others(_ count: Int) -> some View {
        if count == 0 {
            Text(strings.rankNobody).font(GS.Font.body).foregroundColor(GS.Color.text2)
        } else if count < trip.members.count {
            Text(strings.rankNotIn(trip.members.count - count)).font(GS.Font.footnote).foregroundColor(GS.Color.text2)
        }
    }

    @ViewBuilder
    private var takingPart: some View {
        Text(trip.takesPart ? strings.rankSharing : strings.rankIntro)
            .font(GS.Font.footnote)
            .foregroundColor(GS.Color.text2)
            .fixedSize(horizontal: false, vertical: true)
        if trip.takesPart {
            Button(strings.rankLeave) { isLeaving = true }
                .font(GS.Font.headline)
                .tint(GS.Color.text2)
                .frame(minHeight: GS.Size.tapMin)
                .disabled(model.isBusy)
        } else {
            Button(strings.rankJoin) { model.joinLeaderboard(trip.id) }
                .buttonStyle(.gsPrimary)
                .disabled(model.isBusy)
        }
    }

    private func place(_ standing: Standing) -> some View {
        let mine = standing.member.id == trip.memberId
        let first = standing.place == 1
        return HStack(spacing: GS.Space.s8) {
            Text(standing.place.map { "\($0)" } ?? "–")
                .font(GS.Font.headline.monospacedDigit())
                .foregroundColor(first ? GS.Color.onAccent : GS.Color.text2)
                .frame(width: 26, height: 26)
                .background(Circle().fill(first ? GS.Color.accent : .clear))
                .accessibilityLabel(Text(standing.place.map(strings.rankPlace) ?? ""))
            TripMemberAvatar(member: standing.member, photos: model.photos, size: 36)
            VStack(alignment: .leading, spacing: GS.Space.s2) {
                Text(mine ? strings.tripYou(standing.member.name) : standing.member.name)
                    .font(GS.Font.headline)
                    .foregroundColor(GS.Color.text)
                    .lineLimit(1)
                if standing.total.addedRuns > 0 {
                    Text(strings.rankAdded(runs: standing.total.addedRuns, drop: elevation(standing.total.addedDrop)))
                        .font(GS.Font.footnote)
                        .foregroundColor(GS.Color.text2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            result(standing)
        }
        .padding(GS.Space.s8)
        .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(mine ? GS.Color.accentSoft : .clear))
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func result(_ standing: Standing) -> some View {
        if standing.place == nil {
            Text(strings.rankNone).font(GS.Font.footnote).foregroundColor(GS.Color.text2)
        } else {
            let drop = elevation(standing.total.drop)
            let runs = strings.rankRuns(standing.total.runs)
            VStack(alignment: .trailing, spacing: GS.Space.s2) {
                Text(by == .drop ? drop : runs).font(GS.Font.title3.monospacedDigit()).foregroundColor(GS.Color.text)
                Text(by == .drop ? runs : drop).font(GS.Font.footnote.monospacedDigit()).foregroundColor(GS.Color.text2)
            }
            .lineLimit(1)
            .fixedSize()
        }
    }

    private func elevation(_ metres: Int) -> String { UnitFormatter.formatElevation(Double(metres), units: units) }
}
