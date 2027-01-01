import SwiftUI
import UIKit

/// Navigation hint over the 3D map and the Explore page (NATIVE-SCREENS 10).
/// The host places it; this view only draws the card. `startsCollapsed` is the default
/// for landscape; the user's own expand/collapse choice wins once made.
struct NavigationHudView: View {
    let navState: NavigationState
    let units: UnitSystem
    let strings: AppStrings
    var startsCollapsed: Bool = false
    let onNextWaypoint: () -> Void
    let onStop: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var userExpanded: Bool?
    @State private var lastOffRouteAlert = false
    @State private var showBackOnRoute = false
    @State private var backOnRouteTask: Task<Void, Never>?
    @State private var confirmStop = false

    private var isExpanded: Bool { userExpanded ?? !startsCollapsed }

    /// NH10 text on the danger bar: white in light mode, near-black in dark mode (both ≥ 6.5:1).
    private static let offRouteText = Color(uiColor: GS.UIPalette.dynamic(
        light: GS.UIPalette.hex(0xFFFFFF),
        dark: GS.UIPalette.hex(0x0B0F14)
    ))

    var body: some View {
        let s = strings
        VStack(spacing: 0) {
            VStack(alignment: .leading, spacing: GS.Space.s8) {
                headerRow(strings: s)

                if isExpanded {
                    expandedRow(strings: s)
                }

                if showBackOnRoute && !navState.isOffRoute {
                    Label(s.navBackOnRoute, systemImage: "checkmark.circle.fill")
                        .font(GS.Font.subhead)
                        .foregroundColor(GS.Color.success)
                        .transition(.opacity)
                }
            }
            .padding(.horizontal, GS.Space.s12)
            .padding(.vertical, GS.Space.s8)

            if navState.isOffRoute {
                HStack(spacing: GS.Space.s8) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .accessibilityHidden(true)
                    Text("\(s.navOffRoute) (\(UnitFormatter.formatDistance(navState.offRouteDistanceM, units: units)))")
                        .font(GS.Font.subhead.weight(.semibold).monospacedDigit())
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                }
                .foregroundColor(Self.offRouteText)
                .padding(.horizontal, GS.Space.s12)
                .frame(maxWidth: .infinity, minHeight: 36, alignment: .leading)
                .background(GS.Color.danger)
                .accessibilityElement(children: .combine)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous))
        .gsOverlaySurface(cornerRadius: GS.Radius.lg)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .accessibilityElement(children: .contain)
        .confirmationDialog(s.navStopConfirm, isPresented: $confirmStop, titleVisibility: .visible) {
            Button(s.navStop, role: .destructive, action: onStop)
            Button(s.cancel, role: .cancel) {}
        }
        .onChange(of: navState.isOffRoute) { offRoute in
            if offRoute && !lastOffRouteAlert {
                let generator = UINotificationFeedbackGenerator()
                generator.notificationOccurred(.warning)
                announce("\(s.navOffRoute) \(UnitFormatter.formatDistance(navState.offRouteDistanceM, units: units))")
            } else if !offRoute && lastOffRouteAlert {
                announce(s.navBackOnRoute)
                flashBackOnRoute()
            }
            lastOffRouteAlert = offRoute
        }
        .onChange(of: navState.isArrived) { arrived in
            guard arrived else { return }
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            announce(s.navArrived)
        }
        .onDisappear { backOnRouteTask?.cancel() }
    }

    // MARK: Rows

    private func headerRow(strings s: AppStrings) -> some View {
        HStack(spacing: GS.Space.s12) {
            arrow(strings: s)

            VStack(alignment: .leading, spacing: GS.Space.s2) {
                // The one place a route name may be cut to one line; expanding shows it in full.
                Text(navState.route?.title ?? "")
                    .font(GS.Font.headline)
                    .foregroundColor(GS.Color.text)
                    .lineLimit(isExpanded ? nil : 1)
                    .fixedSize(horizontal: false, vertical: isExpanded)
                if navState.isArrived {
                    Label(s.navArrived, systemImage: "checkmark.circle.fill")
                        .font(GS.Font.subhead)
                        .foregroundColor(GS.Color.success)
                } else {
                    Text("\(s.navNext) \(navState.targetIndex + 1)/\(navState.waypoints.count) · \(UnitFormatter.formatDistance(navState.distanceToNextM, units: units))")
                        .font(GS.Font.subhead.monospacedDigit())
                        .foregroundColor(GS.Color.text2)
                        .lineLimit(isExpanded ? nil : 1)
                }
            }
            .accessibilityElement(children: .combine)

            Spacer(minLength: 0)

            Button {
                withAnimation(GS.Motion.animation(reduceMotion: reduceMotion)) { userExpanded = !isExpanded }
            } label: {
                Image(systemName: isExpanded ? "chevron.up" : "chevron.down")
                    .font(.system(size: GS.Size.iconSm, weight: .semibold))
                    .foregroundColor(GS.Color.text)
                    .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text(isExpanded ? s.a11yCollapse : s.a11yExpand))

            Button {
                confirmStop = true
            } label: {
                Image(systemName: "xmark")
                    .font(.system(size: GS.Size.iconSm, weight: .semibold))
                    .foregroundColor(GS.Color.text)
                    .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(Text(s.navStop))
        }
    }

    private func arrow(strings s: AppStrings) -> some View {
        let color: Color = navState.isArrived ? GS.Color.success : (navState.isOffRoute ? GS.Color.danger : GS.Color.accent)
        let degrees = navState.isArrived ? 0 : navState.relativeArrowDeg
        let direction = GSActivityFormat.relativeDirection(degrees)
        return Image(systemName: "arrow.up")
            .font(.system(size: GS.Size.iconMd, weight: .bold))
            .foregroundColor(color)
            .rotationEffect(.degrees(degrees))
            // The rotation is information; only the tween goes under Reduce Motion.
            .animation(reduceMotion ? nil : .easeInOut(duration: GS.Motion.base), value: degrees)
            .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
            .background(Circle().fill(GS.Color.surface2))
            .overlay(alignment: .topTrailing) {
                if navState.isOffRoute {
                    Text("!")
                        .font(GS.Font.statLabel.weight(.heavy))
                        .foregroundColor(Self.offRouteText)
                        .frame(width: 18, height: 18)
                        .background(Circle().fill(GS.Color.danger))
                        .offset(x: 2, y: -2)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(s.a11yDirection))
            .accessibilityValue(Text(navState.isArrived
                ? s.navArrived
                : s.a11yRelativeDirection(direction.direction, degrees: direction.degrees)))
    }

    private func expandedRow(strings s: AppStrings) -> some View {
        let canSkip = !navState.isArrived && navState.targetIndex < navState.waypoints.count - 1
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: GS.Space.s8) {
                stats(strings: s)
                if canSkip { skipButton(strings: s) }
            }
            VStack(alignment: .leading, spacing: GS.Space.s8) {
                stats(strings: s)
                if canSkip { skipButton(strings: s) }
            }
        }
    }

    private func stats(strings s: AppStrings) -> some View {
        HStack(spacing: GS.Space.s8) {
            HudStatTile(label: s.navRemaining, formatted: UnitFormatter.formatDistance(navState.remainingDistanceM, units: units))
            HudStatTile(label: s.navEta, formatted: UnitFormatter.formatDuration(navState.remainingEtaSec))
        }
    }

    private func skipButton(strings s: AppStrings) -> some View {
        Button(s.navSkip, action: onNextWaypoint)
            .buttonStyle(GSSecondaryButtonStyle(fullWidth: false))
    }

    // MARK: Helpers

    private func announce(_ text: String) {
        UIAccessibility.post(notification: .announcement, argument: text)
    }

    private func flashBackOnRoute() {
        backOnRouteTask?.cancel()
        withAnimation(GS.Motion.animation(reduceMotion: reduceMotion)) { showBackOnRoute = true }
        backOnRouteTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 3_000_000_000)
            guard !Task.isCancelled else { return }
            withAnimation(GS.Motion.animation(reduceMotion: reduceMotion)) { showBackOnRoute = false }
        }
    }
}

/// Small stat tile for the hint (mapStat 22, unit beside the number). GSStatTile is the
/// 28 pt list version; this card has to stay short over the map.
private struct HudStatTile: View {
    let label: String
    let formatted: String

    var body: some View {
        let parts = GSActivityFormat.splitValueUnit(formatted)
        VStack(alignment: .leading, spacing: 0) {
            Text(label)
                .font(GS.Font.statLabel)
                .foregroundColor(GS.Color.text2)
            HStack(alignment: .firstTextBaseline, spacing: GS.Space.s2) {
                Text(parts.value)
                    .font(GS.Font.mapStat)
                    .foregroundColor(GS.Color.text)
                if let unit = parts.unit {
                    Text(unit)
                        .font(GS.Font.statUnit)
                        .foregroundColor(GS.Color.text2)
                }
            }
            .lineLimit(1)
            .fixedSize() // never break the number or its unit
        }
        .padding(.horizontal, GS.Space.s8)
        .padding(.vertical, GS.Space.s4)
        .frame(minWidth: 88, minHeight: 48, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.surface2))
        .accessibilityElement(children: .combine)
    }
}
