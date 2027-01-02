import SwiftUI

extension AppStrings {
    func tripDayLabel(_ day: CalendarDay) -> String { day.formatted("MMMdEEE", languageCode: languageCode) }

    func tripDatesLabel(_ start: CalendarDay, _ end: CalendarDay) -> String {
        let first = start.formatted("MMMd", languageCode: languageCode)
        return start == end ? first : "\(first) – \(end.formatted("MMMd", languageCode: languageCode))"
    }

    /// "42 days to go", "Day 3" or "Ended".
    func tripStatus(_ trip: SavedTrip, today: CalendarDay) -> String {
        if trip.isOver(today) { return tripOver }
        if today < trip.start { return tripDaysToGo(today.days(to: trip.start)) }
        return tripDay(trip.start.days(to: today) + 1)
    }
}

/// A white card with an optional title.
struct TripPanel<Content: View>: View {
    var title: String?
    @ViewBuilder let content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: GS.Space.s12) {
            if let title {
                Text(title)
                    .font(GS.Font.title3)
                    .foregroundColor(GS.Color.text)
                    .accessibilityAddTraits(.isHeader)
            }
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .gsCard(cornerRadius: GS.Radius.lg)
    }
}

/// An icon with one or two lines of text; with an action it is a row to tap.
struct TripLine: View {
    let systemImage: String
    let text: String
    var detail: String?
    var muted = false
    var action: (() -> Void)?

    var body: some View {
        if let action {
            Button(action: action) { row(chevron: true).frame(minHeight: GS.Size.tapMin).contentShape(Rectangle()) }
                .buttonStyle(.plain)
        } else {
            row(chevron: false)
        }
    }

    private func row(chevron: Bool) -> some View {
        HStack(spacing: GS.Space.s12) {
            Image(systemName: systemImage)
                .font(.system(size: 17, weight: .medium))
                .foregroundColor(GS.Color.text2)
                .frame(width: 24)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: GS.Space.s2) {
                Text(text)
                    .font(GS.Font.body)
                    .foregroundColor(muted ? GS.Color.text2 : GS.Color.text)
                    .fixedSize(horizontal: false, vertical: true)
                if let detail, !detail.isEmpty {
                    Text(detail)
                        .font(GS.Font.footnote)
                        .foregroundColor(GS.Color.text2)
                        .lineLimit(2)
                }
            }
            .multilineTextAlignment(.leading)
            Spacer(minLength: 0)
            if chevron {
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundColor(GS.Color.text3)
                    .accessibilityHidden(true)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

struct TripMemberAvatar: View {
    let member: TripSnapshot.Member
    let photos: [String: Data]
    var size: CGFloat = 40

    var body: some View {
        TeamAvatarView(name: member.name, color: member.color, emoji: member.emoji, photo: photos[member.photo], size: size)
    }
}

/// Overlapping faces, with a count for those who don't fit.
struct TripAvatarStack: View {
    let members: [TripSnapshot.Member]
    let photos: [String: Data]
    private let size: CGFloat = 30

    var body: some View {
        let shown = members.count > 5 ? Array(members.prefix(4)) : members
        HStack(spacing: -8) {
            ForEach(shown) { member in
                TripMemberAvatar(member: member, photos: photos, size: size)
                    .overlay(Circle().strokeBorder(GS.Color.surface, lineWidth: 1.5))
            }
            if shown.count < members.count {
                Text("+\(members.count - shown.count)")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundColor(GS.Color.text2)
                    .frame(width: size, height: size)
                    .background(Circle().fill(GS.Color.surface2))
            }
        }
        .accessibilityHidden(true)
    }
}

/// The resort's picture, or plain colour for a resort this version does not know.
struct TripPhoto: View {
    let resort: ResortItem?

    var body: some View {
        if let resort { ResortOverviewImage(resort: resort) } else { GS.Color.surface2 }
    }
}

struct TripStats: View {
    let record: TripDayRecord
    let units: UnitSystem
    let strings: AppStrings

    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 120), alignment: .leading)], alignment: .leading, spacing: GS.Space.s8) {
            stat(strings.tripRuns, "\(record.runs)")
            stat(strings.tripDown, UnitFormatter.formatElevation(record.dropM, units: units))
            stat(strings.tripDistance, UnitFormatter.formatDistance(record.distanceM, units: units))
            stat(strings.tripTopSpeed, UnitFormatter.formatSpeed(record.maxSpeedKmh, units: units))
        }
    }

    private func stat(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: GS.Space.s2) {
            Text(label).font(GS.Font.footnote).foregroundColor(GS.Color.text2)
            Text(value).font(GS.Font.headline.monospacedDigit()).foregroundColor(GS.Color.text)
        }
        .lineLimit(1)
        .accessibilityElement(children: .combine)
    }
}

/// Opens the map with the way skied. What was filled in by hand stays apart from the recorded numbers.
struct TripSkiedLine: View {
    let text: String
    let added: [AddedDay]
    let units: UnitSystem
    let strings: AppStrings
    let action: () -> Void

    var body: some View {
        TripLine(systemImage: "map", text: text, detail: detail, action: action)
    }

    private var detail: String? {
        let runs = added.reduce(0) { $0 + $1.runs }
        let lifts = added.reduce(0) { $0 + $1.lifts }
        if runs == 0 { return lifts == 0 ? nil : strings.tripFilled(lifts: lifts) }
        let distance = added.reduce(0) { $0 + $1.distanceM }
        let drop = added.reduce(0) { $0 + $1.dropM }
        return strings.tripFilled(
            runs: runs,
            distance: UnitFormatter.formatDistance(distance, units: units),
            drop: UnitFormatter.formatElevation(drop, units: units)
        )
    }
}

/// What went wrong. Attach it to the screen in front: a screen under a sheet can't show an alert.
struct TripProblemAlert: ViewModifier {
    @ObservedObject var model: TripsModel
    let strings: AppStrings
    let isFront: Bool

    func body(content: Content) -> some View {
        content.alert(
            model.problem.map(strings.tripProblem) ?? "",
            isPresented: Binding(get: { isFront && model.problem != nil }, set: { if isFront, !$0 { model.problem = nil } })
        ) {
            Button(strings.confirm, role: .cancel) {}
        }
    }
}
