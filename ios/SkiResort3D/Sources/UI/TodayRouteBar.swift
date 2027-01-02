import SwiftUI

/// Adds the "today's route" shortcut under a screen's content (see `TabBottomBars`), so the map with your
/// position and route is one tap away from every tab.
struct TodayRouteInset: ViewModifier {
    @ObservedObject var store: DayRouteStore
    let strings: AppStrings
    let onOpen: (LiveDayRoute) -> Void

    func body(content: Content) -> some View {
        content.safeAreaInset(edge: .bottom, spacing: 0) {
            if let live = store.live {
                TimelineView(.periodic(from: .now, by: 60)) { context in
                    if live.isActive(at: context.date) {
                        TodayRouteBar(live: live, strings: strings) { onOpen(live) }
                            .frame(maxWidth: GS.Size.contentMaxWidth)
                            .padding(.horizontal, GS.Size.edge)
                            .padding(.bottom, GS.Space.s8)
                            .frame(maxWidth: .infinity)
                    }
                }
            }
        }
    }
}

private struct TodayRouteBar: View {
    let live: LiveDayRoute
    let strings: AppStrings
    let action: () -> Void

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous)
        Button(action: action) {
            HStack(spacing: GS.Space.s12) {
                Image(systemName: "point.topleft.down.curvedto.point.bottomright.up")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundColor(GS.Color.accent)
                VStack(alignment: .leading, spacing: 2) {
                    Text(strings.todayRoute)
                        .font(GS.Font.headline)
                        .foregroundColor(GS.Color.text)
                    Text(strings.todayRouteStops(now: live.now, next: live.next, title: live.title))
                        .font(.footnote)
                        .foregroundColor(GS.Color.text2)
                        .lineLimit(1)
                }
                Spacer(minLength: GS.Space.s8)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundColor(GS.Color.text2)
            }
            .padding(.horizontal, GS.Space.s16)
            .padding(.vertical, GS.Space.s8)
            .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin, alignment: .leading)
            .background(shape.fill(GS.Color.surface))
            .overlay(shape.strokeBorder(GS.Color.border, lineWidth: 1))
            .contentShape(shape)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityHint(Text(strings.todayRouteHint))
    }
}

extension AppStrings {
    var todayRoute: String { t("今日路線", "今日のルート", "Today's route") }
    var todayRouteHint: String {
        t("在地圖上看現在位置和路線", "地図で現在地とルートを見る", "Shows your position and route on the map")
    }

    /// "Transarc → Arpette"; the route's own name when the map has not said where you are yet.
    func todayRouteStops(now: String, next: String, title: String) -> String {
        let stops = [now, next].filter { !$0.isEmpty }
        return stops.isEmpty ? title : stops.joined(separator: " → ")
    }
}
