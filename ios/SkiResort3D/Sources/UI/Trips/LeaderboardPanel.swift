import SwiftUI

/// Who of the trip skied most, for a day, the trip or a season. Whoever is in the trip shares, unless they turn it off.
struct LeaderboardPanel: View {
    private enum Span: Hashable { case day, trip, season }

    @ObservedObject var model: TripsModel
    let trip: SavedTrip
    let today: CalendarDay
    let units: UnitSystem
    let strings: AppStrings
    @State private var chosenSpan: Span
    @State private var chosenDay: CalendarDay
    @State private var season: Int
    @State private var by = RankBy.drop
    @State private var comparing: TripSnapshot.Member?
    @Environment(\.dynamicTypeSize) private var typeSize
    @ScaledMetric(relativeTo: .headline) private var badge: CGFloat = 26

    init(model: TripsModel, trip: SavedTrip, today: CalendarDay, units: UnitSystem, strings: AppStrings) {
        self.model = model
        self.trip = trip
        self.today = today
        self.units = units
        self.strings = strings
        _chosenSpan = State(initialValue: trip.isOver(today) ? .trip : .day)
        _chosenDay = State(initialValue: trip.firstRankedDay(today))
        _season = State(initialValue: today.season)
    }

    private var started: Bool { today >= trip.start }
    /// Before the trip there is only the season to compare.
    private var span: Span { started ? chosenSpan : .season }
    /// The dates of the trip can change while this is open.
    private var day: CalendarDay { min(max(chosenDay, trip.start), trip.end) }
    private var over: RankOver {
        switch span {
        case .day: return .day(day)
        case .trip: return .trip
        case .season: return .season(season)
        }
    }
    private var choices: [RankBy] { RankBy.allCases.filter { span != .day || !$0.needsDays } }
    private var rankedBy: RankBy { choices.contains(by) ? by : .drop }

    var body: some View {
        let list = trip.standings(over, by: rankedBy, today: today)
        TripPanel {
            HStack(spacing: GS.Space.s8) {
                Text(strings.rankTitle)
                    .font(GS.Font.title3)
                    .foregroundColor(GS.Color.text)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                HelpButton(topic: "leaderboard", strings: strings)
            }
            if !list.isEmpty {
                spans
                rankings
            }
            ForEach(list) { place($0) }
            others(list.count)
            sharing
        }
        .sheet(item: $comparing) { member in
            LeaderboardComparison(
                title: title,
                standings: list.filter { $0.id == trip.memberId && $0.id != member.id } + list.filter { $0.id == member.id },
                myId: trip.memberId,
                rows: choices,
                oneDay: span == .day,
                photos: model.photos,
                units: units,
                strings: strings
            )
        }
    }

    private var title: String {
        switch over {
        case .day(let date): return strings.tripDayLabel(date)
        case .trip: return strings.rankTrip
        case .season(let year): return strings.rankSeasonName(year)
        }
    }

    @ViewBuilder
    private var spans: some View {
        if started {
            Picker(strings.rankTitle, selection: $chosenSpan) {
                Text(strings.rankDay).tag(Span.day)
                Text(strings.rankTrip).tag(Span.trip)
                Text(strings.rankSeason).tag(Span.season)
            }
            .pickerStyle(.segmented)
            .controlSize(.large)
        }
        if span == .day { dayStepper }
        if span == .season { seasonStepper }
    }

    private var rankings: some View {
        WrappingRow(spacing: GS.Space.s8) {
            ForEach(choices, id: \.self) { choice in
                let chosen = choice == rankedBy
                Button {
                    by = choice
                } label: {
                    Text(strings.rankLabel(choice, oneDay: span == .day))
                        .font(GS.Font.subhead.weight(.semibold))
                        .foregroundColor(chosen ? GS.Color.accent : GS.Color.text)
                        .padding(.horizontal, GS.Space.s12)
                        .frame(minHeight: GS.Size.tapMin)
                        .background(Capsule().fill(chosen ? GS.Color.accentSoft : GS.Color.surface2))
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(chosen ? .isSelected : [])
            }
        }
    }

    private var dayStepper: some View {
        let number = day == today ? strings.tripToday : strings.tripDay(trip.start.days(to: day) + 1)
        return stepper("\(strings.tripDayLabel(day)) · \(number)") {
            step("chevron.left", label: strings.rankDayBefore, enabled: day > trip.start) { chosenDay = day.adding(-1) }
        } after: {
            step("chevron.right", label: strings.rankDayAfter, enabled: day < min(today, trip.end)) { chosenDay = day.adding(1) }
        }
    }

    private var seasonStepper: some View {
        let seasons = trip.seasons(today)
        let before = seasons.last { $0 < season }
        let after = seasons.first { $0 > season }
        return stepper(strings.rankSeasonName(season)) {
            step("chevron.left", label: strings.rankSeasonBefore, enabled: before != nil) { season = before ?? season }
        } after: {
            step("chevron.right", label: strings.rankSeasonAfter, enabled: after != nil) { season = after ?? season }
        }
    }

    private func stepper<Before: View, After: View>(
        _ text: String, @ViewBuilder before: () -> Before, @ViewBuilder after: () -> After
    ) -> some View {
        HStack {
            before()
            Text(text)
                .font(GS.Font.headline)
                .foregroundColor(GS.Color.text)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
            after()
        }
    }

    private func step(_ icon: String, label: String, enabled: Bool, onStep: @escaping () -> Void) -> some View {
        Button(action: onStep) {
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

    /// What the others see of me. Nothing is sent before this phone has shown it once.
    @ViewBuilder
    private var sharing: some View {
        let now = model.sharing
        Text(!now.isOn ? strings.rankOff : now.isExplained ? strings.rankSharing : strings.rankWhat)
            .font(GS.Font.footnote)
            .foregroundColor(GS.Color.text2)
            .fixedSize(horizontal: false, vertical: true)
        if !now.isOn {
            Button(strings.rankTurnOn) { model.shareScores(true) }
                .font(GS.Font.headline)
                .tint(GS.Color.accent)
                .frame(minHeight: GS.Size.tapMin)
        } else if !now.isExplained {
            Button(strings.rankUnderstood) { model.shareScores(true) }
                .buttonStyle(.gsPrimary)
            Button(strings.rankDontShare) { model.shareScores(false) }
                .font(GS.Font.headline)
                .tint(GS.Color.text2)
                .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin)
        }
    }

    private func place(_ standing: Standing) -> some View {
        let mine = standing.member.id == trip.memberId
        let first = standing.place == 1
        // With very large text, the name and the result don't fit beside each other.
        let stacked = typeSize >= .xxxLarge
        let row = (stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: GS.Space.s8)) : AnyLayout(HStackLayout(spacing: GS.Space.s8))) {
            HStack(spacing: GS.Space.s8) {
                Text(standing.place.map { "\($0)" } ?? "–")
                    .font(GS.Font.headline.monospacedDigit())
                    .foregroundColor(first ? GS.Color.onAccent : GS.Color.text2)
                    .frame(width: badge, height: badge)
                    .background(Circle().fill(first ? GS.Color.accent : .clear))
                    .accessibilityLabel(Text(standing.place.map(strings.rankPlace) ?? ""))
                TripMemberAvatar(member: standing.member, photos: model.photos, size: 36)
            }
            VStack(alignment: .leading, spacing: GS.Space.s2) {
                Text(mine ? strings.tripYou(standing.member.name) : standing.member.name)
                    .font(GS.Font.headline)
                    .foregroundColor(GS.Color.text)
                    .lineLimit(stacked ? 3 : 1)
                if standing.total.addedRuns > 0 {
                    Text(strings.rankAdded(runs: standing.total.addedRuns, drop: elevation(standing.total.addedDrop)))
                        .font(GS.Font.footnote)
                        .foregroundColor(GS.Color.text2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            result(standing, stacked: stacked)
        }
        .padding(GS.Space.s8)
        .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(mine ? GS.Color.accentSoft : .clear))
        .contentShape(Rectangle())
        return Button { comparing = standing.member } label: { row }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
            .accessibilityHint(Text(strings.rankCompare))
    }

    @ViewBuilder
    private func result(_ standing: Standing, stacked: Bool) -> some View {
        if standing.place == nil {
            Text(strings.rankNone).font(GS.Font.footnote).foregroundColor(GS.Color.text2)
        } else {
            VStack(alignment: stacked ? .leading : .trailing, spacing: GS.Space.s2) {
                Text(strings.rankText(rankedBy, rankedBy.value(standing.total), units: units))
                    .font(GS.Font.title3.monospacedDigit())
                    .foregroundColor(GS.Color.text)
                if standing.gain > 0 { gain(standing) }
            }
            .lineLimit(stacked ? nil : 1)
            .fixedSize(horizontal: !stacked, vertical: true)
        }
    }

    private func gain(_ standing: Standing) -> some View {
        HStack(spacing: GS.Space.s2) {
            if standing.isUp {
                Image(systemName: "arrow.up").font(.system(size: 11, weight: .bold)).accessibilityLabel(Text(strings.rankUp))
            }
            Text("+" + strings.rankText(rankedBy, standing.gain, units: units)).font(GS.Font.footnote.monospacedDigit())
        }
        .foregroundColor(GS.Color.success)
    }

    private func elevation(_ metres: Int) -> String { UnitFormatter.formatElevation(Double(metres), units: units) }
}

/// As many in a row as fit, each as wide as it needs.
private struct WrappingRow: Layout {
    let spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        let placed = frames(subviews, width: width)
        return CGSize(width: proposal.width ?? (placed.map(\.maxX).max() ?? 0), height: placed.map(\.maxY).max() ?? 0)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (subview, frame) in zip(subviews, frames(subviews, width: bounds.width)) {
            subview.place(at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY), proposal: ProposedViewSize(frame.size))
        }
    }

    private func frames(_ subviews: Subviews, width: CGFloat) -> [CGRect] {
        var out: [CGRect] = []
        var (x, y, row): (CGFloat, CGFloat, CGFloat) = (0, 0, 0)
        for subview in subviews {
            // With very large text, one that is wider than the row wraps inside.
            let size = subview.sizeThatFits(ProposedViewSize(width: width, height: nil))
            if x > 0, x + size.width > width {
                x = 0
                y += row + spacing
                row = 0
            }
            out.append(CGRect(origin: CGPoint(x: x, y: y), size: size))
            x += size.width + spacing
            row = max(row, size.height)
        }
        return out
    }
}

/// Me and one of the others, side by side, with the better one in blue.
private struct LeaderboardComparison: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    let title: String
    let standings: [Standing]
    let myId: String
    let rows: [RankBy]
    let oneDay: Bool
    let photos: [String: Data]
    let units: UnitSystem
    let strings: AppStrings

    /// With very large text, what is compared goes above the two results.
    private var stacked: Bool { typeSize >= .xxxLarge }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: GS.Space.s16) {
                    HStack(alignment: .top) {
                        if !stacked { Color.clear.frame(maxWidth: .infinity, maxHeight: 1) }
                        ForEach(standings) { standing in
                            VStack(spacing: GS.Space.s4) {
                                TripMemberAvatar(member: standing.member, photos: photos, size: 44)
                                Text(standing.id == myId ? strings.tripYou(standing.member.name) : standing.member.name)
                                    .font(GS.Font.footnote.weight(.semibold))
                                    .foregroundColor(GS.Color.text)
                                    .lineLimit(1)
                            }
                            .frame(maxWidth: .infinity)
                        }
                    }
                    ForEach(rows, id: \.self) { row($0) }
                }
                .padding(GS.Space.s16)
                .dynamicTypeSize(...DynamicTypeSize.accessibility2)
            }
            .background(GS.Color.bg.ignoresSafeArea())
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button(strings.tripDone) { dismiss() } } }
        }
        .tint(GS.Color.accent)
        .presentationDetents([.medium, .large])
    }

    private func row(_ by: RankBy) -> some View {
        let values = standings.map { by.value($0.total) }
        let best = values.max() ?? 0
        let tied = values.allSatisfy { $0 == best }
        let label = Text(strings.rankLabel(by, oneDay: oneDay)).font(GS.Font.footnote).foregroundColor(GS.Color.text2)
        return VStack(spacing: GS.Space.s4) {
            if stacked { label }
            HStack {
                if !stacked { label.frame(maxWidth: .infinity, alignment: .leading) }
                ForEach(standings) { standing in
                    let value = by.value(standing.total)
                    Text(value > 0 ? strings.rankText(by, value, units: units) : "–")
                        .font(GS.Font.headline.monospacedDigit())
                        .foregroundColor(value == best && !tied ? GS.Color.accent : GS.Color.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .frame(maxWidth: .infinity)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}
