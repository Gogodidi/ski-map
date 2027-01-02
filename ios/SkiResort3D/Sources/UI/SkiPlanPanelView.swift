import SwiftUI

/// Ski plan panel on the 3D map (NATIVE-SCREENS 9). The host places it: `.bottom` is the
/// full-width sheet on phones in portrait (opaque surface reaching into the bottom safe area),
/// `.side` is the floating left card in landscape and on iPad.
struct SkiPlanPanelView: View {
    enum Placement {
        case bottom
        case side
    }

    let mode: PlanInteractionMode
    let waypoints: [RouteWaypoint]
    let units: UnitSystem
    let strings: AppStrings
    /// The host caps the height through the size it proposes; the panel hugs its content
    /// and switches to scrolling only when the content does not fit.
    var placement: Placement = .bottom
    let onModeChange: (PlanInteractionMode) -> Void
    let onUndo: () -> Void
    let onReverse: () -> Void
    let onClear: () -> Void
    let onSave: () -> Void
    let onClose: () -> Void

    /// The plan as last saved: the button says so until the plan changes, so a tap is not repeated.
    @State private var savedWaypoints: [RouteWaypoint]?
    @AccessibilityFocusState private var titleFocused: Bool
    @ScaledMetric(relativeTo: .body) private var profileHeight: CGFloat = 72

    var body: some View {
        ViewThatFits(in: .vertical) {
            content
            ScrollView { content }
        }
        .background(panelBackground)
        .onAppear {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { titleFocused = true }
        }
    }

    @ViewBuilder
    private var panelBackground: some View {
        switch placement {
        case .bottom:
            UnevenTopRoundedRectangle(radius: GS.Radius.sheet)
                .fill(GS.Color.surface)
                .overlay(
                    UnevenTopRoundedRectangle(radius: GS.Radius.sheet)
                        .stroke(GS.Color.border, lineWidth: 1)
                )
                .gsShadow(GS.Shadow.sheet)
                .ignoresSafeArea(edges: .bottom)
        case .side:
            RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous)
                .fill(GS.Color.surface)
                .overlay(
                    RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous)
                        .strokeBorder(GS.Color.border, lineWidth: 1)
                )
                .gsShadow(GS.Shadow.overlay)
        }
    }

    private var content: some View {
        let s = strings
        let metrics = NavigationEngine.estimateRouteMetrics(waypoints: waypoints, activityType: "ski")

        return VStack(alignment: .leading, spacing: GS.Space.s8) {
            HStack(spacing: GS.Space.s8) {
                Text(s.planTitleR2)
                    .font(GS.Font.headline)
                    .foregroundColor(GS.Color.text)
                    .accessibilityAddTraits(.isHeader)
                    .accessibilityFocused($titleFocused)
                HelpButton(topic: "ski-plan", strings: s)
                Spacer(minLength: 0)
                Button(action: onClose) {
                    Image(systemName: "xmark")
                        .font(.system(size: GS.Size.iconSm, weight: .semibold))
                        .foregroundColor(GS.Color.text)
                        .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                        .background(Circle().fill(GS.Color.surface2))
                        .contentShape(Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(s.a11yClosePlan))
            }

            PlanModeSegmented(
                selection: mode,
                options: [
                    (PlanInteractionMode.browse, s.planBrowse),
                    (PlanInteractionMode.tap, s.planTap),
                    (PlanInteractionMode.draw, s.planDraw),
                ],
                onSelect: onModeChange
            )

            if waypoints.count >= 2 {
                ElevationProfileCanvas(waypoints: waypoints)
                    .frame(height: profileHeight)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(Text(s.a11yElevationProfile))
                    .accessibilityValue(Text(
                        "\(s.descent) \(UnitFormatter.formatElevation(metrics.descentM, units: units)), \(s.ascent) \(UnitFormatter.formatElevation(metrics.ascentM, units: units))"
                    ))

                PlanStatsRow(items: [
                    (s.distance, UnitFormatter.formatDistance(metrics.totalDistance3dM, units: units)),
                    (s.descent, "\u{2212}" + UnitFormatter.formatElevation(metrics.descentM, units: units)),
                    (s.ascent, "+" + UnitFormatter.formatElevation(metrics.ascentM, units: units)),
                    (s.duration, UnitFormatter.formatDuration(metrics.estimatedDurationSec)),
                ])
            } else {
                // Same height as profile + stats so the panel does not jump (SP6).
                Text(s.planEmptyHint)
                    .font(GS.Font.subhead)
                    .foregroundColor(GS.Color.text2)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, minHeight: profileHeight + GS.Space.s8 + 56)
                    .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.surface2))
            }

            ViewThatFits(in: .horizontal) {
                HStack(spacing: GS.Space.s8) { actionButtons }
                VStack(spacing: GS.Space.s8) { actionButtons }
            }

            let isSaved = waypoints.count >= 2 && savedWaypoints == waypoints
            Button {
                guard !isSaved else { return }
                onSave()
                savedWaypoints = waypoints
                UIAccessibility.post(notification: .announcement, argument: s.planSaved)
            } label: {
                Label(isSaved ? s.planSaved : s.planSave, systemImage: isSaved ? "checkmark" : "square.and.arrow.down")
            }
            .buttonStyle(.gsPrimary)
            .disabled(waypoints.count < 2)
            // Full strength, not dimmed: "Saved" is a result to read, not an unavailable button.
            .allowsHitTesting(!isSaved)
        }
        .padding(GS.Space.s16)
    }

    @ViewBuilder
    private var actionButtons: some View {
        Button(action: onUndo) {
            Label(strings.planUndo, systemImage: "arrow.uturn.backward")
        }
        .buttonStyle(.gsSecondary)
        .disabled(waypoints.isEmpty)

        Button(action: onReverse) {
            Label(strings.planReverse, systemImage: "arrow.left.arrow.right")
        }
        .buttonStyle(.gsSecondary)
        .disabled(waypoints.count < 2)

        Button(role: .destructive, action: onClear) {
            Label(strings.planClear, systemImage: "trash")
                .foregroundColor(GS.Color.danger)
        }
        .buttonStyle(.gsSecondary)
        .disabled(waypoints.isEmpty)
    }
}

/// Rectangle with only the top corners rounded (UnevenRoundedRectangle is iOS 17).
private struct UnevenTopRoundedRectangle: Shape {
    let radius: CGFloat

    func path(in rect: CGRect) -> Path {
        let r = min(radius, rect.height / 2, rect.width / 2)
        var p = Path()
        p.move(to: CGPoint(x: rect.minX, y: rect.maxY))
        p.addLine(to: CGPoint(x: rect.minX, y: rect.minY + r))
        p.addArc(center: CGPoint(x: rect.minX + r, y: rect.minY + r), radius: r,
                 startAngle: .degrees(180), endAngle: .degrees(270), clockwise: false)
        p.addLine(to: CGPoint(x: rect.maxX - r, y: rect.minY))
        p.addArc(center: CGPoint(x: rect.maxX - r, y: rect.minY + r), radius: r,
                 startAngle: .degrees(270), endAngle: .degrees(0), clockwise: false)
        p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
        return p
    }
}

/// 48 pt segmented control (the system one is ~32 pt): sunken track, selected segment surface2.
private struct PlanModeSegmented: View {
    let selection: PlanInteractionMode
    let options: [(PlanInteractionMode, String)]
    let onSelect: (PlanInteractionMode) -> Void

    var body: some View {
        HStack(spacing: GS.Space.s4) {
            ForEach(options, id: \.0) { option in
                let selected = option.0 == selection
                Button {
                    onSelect(option.0)
                } label: {
                    Text(option.1)
                        .font(GS.Font.headline)
                        .foregroundColor(selected ? GS.Color.text : GS.Color.text2)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, GS.Space.s4)
                        .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin - 8)
                        .background(
                            RoundedRectangle(cornerRadius: GS.Radius.sm, style: .continuous)
                                .fill(selected ? GS.Color.surface2 : Color.clear)
                        )
                        .overlay(
                            RoundedRectangle(cornerRadius: GS.Radius.sm, style: .continuous)
                                .strokeBorder(selected ? GS.Color.border : Color.clear, lineWidth: 1)
                        )
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(selected ? [.isSelected] : [])
            }
        }
        .padding(GS.Space.s4)
        .frame(minHeight: GS.Size.tapMin)
        .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.sunken))
    }
}

/// Four small labeled numbers under the profile (SP5 adds the labels).
private struct PlanStatsRow: View {
    let items: [(String, String)]

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: GS.Space.s8) { tiles }
            LazyVGrid(columns: [GridItem(.flexible(), spacing: GS.Space.s8), GridItem(.flexible())], spacing: GS.Space.s8) { tiles }
        }
    }

    @ViewBuilder
    private var tiles: some View {
        ForEach(items.indices, id: \.self) { i in
            VStack(alignment: .leading, spacing: 0) {
                Text(items[i].0)
                    .font(GS.Font.statLabel)
                    .foregroundColor(GS.Color.text2)
                Text(items[i].1)
                    .font(GS.Font.headline.monospacedDigit())
                    .foregroundColor(GS.Color.text)
                    .fixedSize()
            }
            .padding(.horizontal, GS.Space.s8)
            .padding(.vertical, GS.Space.s4)
            .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.surface2))
            .accessibilityElement(children: .combine)
        }
    }
}

private struct ElevationProfileCanvas: View {
    let waypoints: [RouteWaypoint]

    var body: some View {
        Canvas { context, size in
            guard waypoints.count >= 2 else { return }
            let eles = waypoints.map(\.ele)
            let minE = eles.min() ?? 0
            let maxE = eles.max() ?? (minE + 1)
            let range = max(maxE - minE, 1.0)

            var line = Path()
            var fill = Path()
            for (i, ele) in eles.enumerated() {
                let x = size.width * CGFloat(i) / CGFloat(eles.count - 1)
                let y = 2 + (size.height - 4) * (1.0 - CGFloat((ele - minE) / range))
                if i == 0 {
                    line.move(to: CGPoint(x: x, y: y))
                    fill.move(to: CGPoint(x: x, y: size.height))
                    fill.addLine(to: CGPoint(x: x, y: y))
                } else {
                    line.addLine(to: CGPoint(x: x, y: y))
                    fill.addLine(to: CGPoint(x: x, y: y))
                }
            }
            fill.addLine(to: CGPoint(x: size.width, y: size.height))
            fill.closeSubpath()

            context.fill(fill, with: .color(GS.Color.accent.opacity(GS.Color.Data.elevationFillOpacity)))
            context.stroke(line, with: .color(GS.Color.accent), lineWidth: 2)
        }
    }
}
