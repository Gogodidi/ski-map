import SwiftUI
import UIKit

// Gogo Ski Map design tokens (design/tokens.json 1.0.0, 2027-01-01).
// tokens.json is the only source of truth; change values there first, then here.
// Light and dark values switch through UIColor dynamicProvider.

enum GS {}

// MARK: - Color

extension GS {
    /// UIKit versions of the color tokens, for UIView backgrounds and anything outside SwiftUI.
    enum UIPalette {
        static func dynamic(light: UIColor, dark: UIColor) -> UIColor {
            UIColor { traits in traits.userInterfaceStyle == .dark ? dark : light }
        }

        static func hex(_ value: UInt32, alpha: CGFloat = 1) -> UIColor {
            UIColor(
                red: CGFloat((value >> 16) & 0xFF) / 255,
                green: CGFloat((value >> 8) & 0xFF) / 255,
                blue: CGFloat(value & 0xFF) / 255,
                alpha: alpha
            )
        }

        private static func pair(_ light: UInt32, _ dark: UInt32) -> UIColor {
            dynamic(light: hex(light), dark: hex(dark))
        }

        static let bg = pair(0xF3F5F8, 0x0B0F14)
        static let surface = pair(0xFFFFFF, 0x151B23)
        static let surface2 = pair(0xEEF1F5, 0x1D2530)
        static let sunken = pair(0xE4E8EE, 0x0F141A)
        static let border = pair(0xD3D9E1, 0x2B3541)
        static let borderStrong = pair(0xAEB7C2, 0x46525F)
        static let text = pair(0x0E1621, 0xF1F4F8)
        static let text2 = pair(0x46505E, 0xB6C0CC)
        static let text3 = pair(0x5A6676, 0x98A4B3)
        static let accent = pair(0x0A5BD0, 0x62A8FF)
        static let accentSoft = pair(0xE3ECFA, 0x15263D)
        static let onAccent = pair(0xFFFFFF, 0x0B0F14)
        static let sos = pair(0xC8211A, 0xC8211A)
        static let onSos = pair(0xFFFFFF, 0xFFFFFF)
        static let record = pair(0xD92D20, 0xD92D20)
        static let onRecord = pair(0xFFFFFF, 0xFFFFFF)
        static let danger = pair(0xB42318, 0xFF7A6E)
        static let success = pair(0x146C33, 0x4CC57A)
        static let warning = pair(0x8A5300, 0xF0B64A)
        static let scrim = dynamic(light: hex(0x080E16, alpha: 0.40), dark: hex(0x000000, alpha: 0.55))
        static let overlayBorder = dynamic(light: hex(0x080E16, alpha: 0.12), dark: hex(0xFFFFFF, alpha: 0.14))
        /// surface.overlayLight / overlayDark: every panel on top of the map (no blur).
        static let overlay = dynamic(light: hex(0xFFFFFF, alpha: 0.96), dark: hex(0x151B23, alpha: 0.96))
        /// surface.darkStatusScrim start color (dark mode only; transparent in light mode).
        static let statusScrim = dynamic(light: hex(0x0B0F14, alpha: 0), dark: hex(0x0B0F14, alpha: 0.78))
    }

    enum Color {
        static let bg = SwiftUI.Color(uiColor: UIPalette.bg)
        static let surface = SwiftUI.Color(uiColor: UIPalette.surface)
        static let surface2 = SwiftUI.Color(uiColor: UIPalette.surface2)
        static let sunken = SwiftUI.Color(uiColor: UIPalette.sunken)
        static let border = SwiftUI.Color(uiColor: UIPalette.border)
        static let borderStrong = SwiftUI.Color(uiColor: UIPalette.borderStrong)
        static let text = SwiftUI.Color(uiColor: UIPalette.text)
        static let text2 = SwiftUI.Color(uiColor: UIPalette.text2)
        static let text3 = SwiftUI.Color(uiColor: UIPalette.text3)
        static let accent = SwiftUI.Color(uiColor: UIPalette.accent)
        static let accentSoft = SwiftUI.Color(uiColor: UIPalette.accentSoft)
        static let onAccent = SwiftUI.Color(uiColor: UIPalette.onAccent)
        static let sos = SwiftUI.Color(uiColor: UIPalette.sos)
        static let onSos = SwiftUI.Color(uiColor: UIPalette.onSos)
        static let record = SwiftUI.Color(uiColor: UIPalette.record)
        static let onRecord = SwiftUI.Color(uiColor: UIPalette.onRecord)
        static let danger = SwiftUI.Color(uiColor: UIPalette.danger)
        static let success = SwiftUI.Color(uiColor: UIPalette.success)
        static let warning = SwiftUI.Color(uiColor: UIPalette.warning)
        static let scrim = SwiftUI.Color(uiColor: UIPalette.scrim)
        static let overlayBorder = SwiftUI.Color(uiColor: UIPalette.overlayBorder)
        static let overlay = SwiftUI.Color(uiColor: UIPalette.overlay)
        static let statusScrim = SwiftUI.Color(uiColor: UIPalette.statusScrim)

        /// Trail colors. `map` is the same in both modes; `ui` is for legends and lists.
        enum Trail {
            private static func ui(_ light: UInt32, _ dark: UInt32) -> SwiftUI.Color {
                SwiftUI.Color(uiColor: UIPalette.dynamic(light: UIPalette.hex(light), dark: UIPalette.hex(dark)))
            }

            static let green = ui(0x178A4C, 0x3CC57E)
            static let blue = ui(0x1A66D9, 0x4D8FF5)
            static let red = ui(0xD93A22, 0xFF6A50)
            static let black = ui(0x0F1720, 0x0F1720)
            /// Ring drawn around black symbols in dark mode so they stay visible.
            static let blackRing = ui(0x0F1720, 0xE6EBF1)
            static let lift = ui(0x1F2329, 0xE6EBF1)
            static let hikeTrail = ui(0x8A5300, 0xF0B64A)

            /// trail.*.map: line colors on the 3D map, identical in light and dark.
            enum Map {
                static let green = SwiftUI.Color(uiColor: UIPalette.hex(0x178A4C))
                static let blue = SwiftUI.Color(uiColor: UIPalette.hex(0x1A66D9))
                static let red = SwiftUI.Color(uiColor: UIPalette.hex(0xD93A22))
                static let black = SwiftUI.Color(uiColor: UIPalette.hex(0x0F1720))
                static let lift = SwiftUI.Color(uiColor: UIPalette.hex(0x1F2329))
                static let liftAlt = SwiftUI.Color(uiColor: UIPalette.hex(0xFFFFFF))
                static let hikeTrail = SwiftUI.Color(uiColor: UIPalette.hex(0xE07B00))
                static let road = SwiftUI.Color(uiColor: UIPalette.hex(0x8A7A68))
                static let unknown = SwiftUI.Color(uiColor: UIPalette.hex(0x526B80))
            }
        }

        /// data.*: record charts and map shading. Single-hue ramp, no red/green contrast.
        enum Data {
            static let speed: [SwiftUI.Color] = [0xC9DCF7, 0x7FA8EE, 0x3F6FD8, 0x5B3FB8, 0x8E2C8A]
                .map { SwiftUI.Color(uiColor: UIPalette.hex($0)) }
            static let elevation = SwiftUI.Color(uiColor: UIPalette.hex(0x0A5BD0))
            static let elevationFillOpacity: Double = 0.16
            static let heartRate = SwiftUI.Color(uiColor: UIPalette.hex(0xD92D20))

            /// data.slopeShade, keyed by the lower bound in degrees (0–25 is transparent).
            static let slopeShade: [(minDegrees: Double, color: SwiftUI.Color)] = [
                (0, SwiftUI.Color(uiColor: UIPalette.hex(0xFFFFFF, alpha: 0))),
                (25, SwiftUI.Color(uiColor: UIPalette.hex(0xF2C94C))),
                (30, SwiftUI.Color(uiColor: UIPalette.hex(0xF2994A))),
                (35, SwiftUI.Color(uiColor: UIPalette.hex(0xD93A22))),
                (40, SwiftUI.Color(uiColor: UIPalette.hex(0x8E2C8A))),
                (45, SwiftUI.Color(uiColor: UIPalette.hex(0x0F1720))),
            ]
        }
    }
}

// MARK: - Space, radius, size, motion

extension GS {
    enum Space {
        static let s2: CGFloat = 2
        static let s4: CGFloat = 4
        static let s8: CGFloat = 8
        static let s12: CGFloat = 12
        static let s16: CGFloat = 16
        static let s20: CGFloat = 20
        static let s24: CGFloat = 24
        static let s32: CGFloat = 32
        static let s40: CGFloat = 40
        static let s48: CGFloat = 48
    }

    enum Radius {
        static let xs: CGFloat = 6
        static let sm: CGFloat = 10
        static let md: CGFloat = 14
        static let lg: CGFloat = 20
        static let sheet: CGFloat = 22
        static let pill: CGFloat = 999
    }

    enum Size {
        static let tapMin: CGFloat = 48
        static let tapPrimary: CGFloat = 56
        static let tapGap: CGFloat = 8
        static let topBar: CGFloat = 56
        static let tabBar: CGFloat = 64
        static let railWidth: CGFloat = 48
        static let iconSm: CGFloat = 20
        static let iconMd: CGFloat = 24
        static let iconLg: CGFloat = 28
        /// Excludes the bottom safe area.
        static let sheetCollapsed: CGFloat = 50
        static let contentMaxWidth: CGFloat = 640
        static let sidePanelWidth: CGFloat = 380
        static let sos: CGFloat = 56
        /// Excludes the bottom safe area.
        static let sheetResting: CGFloat = 194
        static let sheetFullTopGap: CGFloat = 72
        static let statMinHeight: CGFloat = 56
        static let actionHeight: CGFloat = 56
        static let edge: CGFloat = 16
    }

    enum Motion {
        static let fast: Double = 0.120
        static let base: Double = 0.200
        static let sheet: Double = 0.320
        static let spring = Animation.spring(response: 0.32, dampingFraction: 0.86)

        /// Reduce Motion: opacity-only 120 ms fade, no movement.
        static func animation(reduceMotion: Bool) -> Animation {
            reduceMotion ? .easeInOut(duration: fast) : spring
        }
    }
}

// MARK: - Font (Dynamic Type)

extension GS {
    /// Each style maps to the Dynamic Type text style named in tokens.json (`iosStyle`),
    /// so text scales with the system setting. Default sizes of those styles match the tokens.
    enum Font {
        /// 48 pt, scaled relative to largeTitle. Use `.gsHero()` on Text to get the scaled size.
        static let hero = SwiftUI.Font.largeTitle.weight(.bold).monospacedDigit()
        static let display = SwiftUI.Font.largeTitle.weight(.bold)
        static let title1 = SwiftUI.Font.title.weight(.bold)
        static let title2 = SwiftUI.Font.title2.weight(.bold)
        static let title3 = SwiftUI.Font.title3.weight(.semibold)
        static let headline = SwiftUI.Font.headline
        static let body = SwiftUI.Font.body
        static let callout = SwiftUI.Font.callout.weight(.medium)
        static let subhead = SwiftUI.Font.subheadline.weight(.medium)
        static let footnote = SwiftUI.Font.footnote.weight(.medium)
        static let statValue = SwiftUI.Font.title.weight(.bold).monospacedDigit()
        static let statUnit = SwiftUI.Font.subheadline.weight(.semibold)
        static let statLabel = SwiftUI.Font.footnote.weight(.semibold)
        static let mapStat = SwiftUI.Font.title2.weight(.bold).monospacedDigit()
    }
}

private struct GSHeroFont: ViewModifier {
    @ScaledMetric(relativeTo: .largeTitle) private var size: CGFloat = 48

    func body(content: Content) -> some View {
        content.font(.system(size: size, weight: .bold).monospacedDigit())
    }
}

extension View {
    /// type.hero: 48 pt bold tabular, scaled with Dynamic Type relative to largeTitle.
    func gsHero() -> some View { modifier(GSHeroFont()) }
}

// MARK: - Shadow

extension GS {
    struct ShadowStyle {
        let color: SwiftUI.Color
        let radius: CGFloat
        let x: CGFloat
        let y: CGFloat
    }

    enum Shadow {
        /// shadow.swift.overlay; darker in dark mode (shadow.dark.overlay).
        static let overlay = ShadowStyle(
            color: SwiftUI.Color(uiColor: UIPalette.dynamic(
                light: UIPalette.hex(0x080E16, alpha: 0.12),
                dark: UIPalette.hex(0x000000, alpha: 0.35)
            )),
            radius: 6, x: 0, y: 4
        )
        /// shadow.swift.sheet. Dark mode uses a top hairline instead (see `gsSheetEdge`).
        static let sheet = ShadowStyle(
            color: SwiftUI.Color(uiColor: UIPalette.dynamic(
                light: UIPalette.hex(0x080E16, alpha: 0.16),
                dark: UIPalette.hex(0x000000, alpha: 0)
            )),
            radius: 7, x: 0, y: -2
        )
    }
}

/// The one material for what floats over the map: Liquid Glass on iOS 26 and later, a system blur
/// before that, and the solid overlay color when people turn on Reduce Transparency. The 3D page
/// does the same in web/src/ui/glass.css. Not for SOS, lists or cards.
struct GSGlass<S: InsettableShape>: ViewModifier {
    let shape: S
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

    @ViewBuilder
    func body(content: Content) -> some View {
        if reduceTransparency {
            framed(content.background(shape.fill(GS.Color.overlay)))
        } else if #available(iOS 26.0, *) {
            content.glassEffect(.regular, in: shape)
        } else {
            framed(content.background(.regularMaterial, in: shape))
        }
    }

    private func framed<V: View>(_ view: V) -> some View {
        view
            .overlay(shape.strokeBorder(GS.Color.overlayBorder, lineWidth: 1))
            .gsShadow(GS.Shadow.overlay)
    }
}

extension View {
    func gsShadow(_ style: GS.ShadowStyle) -> some View {
        shadow(color: style.color, radius: style.radius, x: style.x, y: style.y)
    }

    /// Glass panel over the map or the camera image. See `GSGlass`.
    func gsOverlaySurface(cornerRadius: CGFloat = GS.Radius.md) -> some View {
        modifier(GSGlass(shape: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)))
    }

    /// Glass for a bar with text that lists scroll under. Glass alone lets a blue button turn the text
    /// unreadable, so it gets the same share of surface color as the panels on the 3D map (glass.css).
    func gsBarSurface() -> some View {
        background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.surface.opacity(0.74)))
            .gsOverlaySurface(cornerRadius: GS.Radius.md)
    }

    /// Same as `gsOverlaySurface` but capsule-shaped.
    func gsOverlayCapsule() -> some View {
        modifier(GSGlass(shape: Capsule()))
    }

    /// card: surface background with a 1 pt ring.
    func gsCard(padding: CGFloat = GS.Space.s16, cornerRadius: CGFloat = GS.Radius.md) -> some View {
        self.padding(padding)
            .background(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .fill(GS.Color.surface)
            )
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .strokeBorder(GS.Color.border, lineWidth: 1)
            )
    }
}

// MARK: - Buttons

/// Primary button: accent fill, 56 pt tall.
struct GSPrimaryButtonStyle: ButtonStyle {
    var fullWidth = true
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(GS.Font.headline)
            .foregroundColor(GS.Color.onAccent)
            .multilineTextAlignment(.center)
            .padding(.horizontal, GS.Space.s20)
            .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: GS.Size.tapPrimary)
            .background(
                RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous)
                    .fill(GS.Color.accent)
            )
            .contentShape(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous))
            .opacity(isEnabled ? (configuration.isPressed ? 0.85 : 1) : 0.45)
    }
}

/// Secondary button: surface2 fill with border, 48 pt tall.
struct GSSecondaryButtonStyle: ButtonStyle {
    var fullWidth = true
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(GS.Font.headline)
            .foregroundColor(GS.Color.text)
            .multilineTextAlignment(.center)
            .padding(.horizontal, GS.Space.s16)
            .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: GS.Size.tapMin)
            .background(
                RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous)
                    .fill(configuration.isPressed ? GS.Color.sunken : GS.Color.surface2)
            )
            .overlay(
                RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous)
                    .strokeBorder(GS.Color.border, lineWidth: 1)
            )
            .contentShape(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous))
            .opacity(isEnabled ? 1 : 0.45)
    }
}

extension ButtonStyle where Self == GSPrimaryButtonStyle {
    static var gsPrimary: GSPrimaryButtonStyle { GSPrimaryButtonStyle() }
}

extension ButtonStyle where Self == GSSecondaryButtonStyle {
    static var gsSecondary: GSSecondaryButtonStyle { GSSecondaryButtonStyle() }
}

/// Round icon button, never smaller than 48 pt. Always pass a localized accessibility label.
struct GSIconButton: View {
    enum Tone {
        case overlay
        case accent
        case sos
    }

    let systemImage: String
    let accessibilityLabel: String
    var tone: Tone = .overlay
    var size: CGFloat = GS.Size.tapMin
    var isPressed: Bool? = nil
    var badge: Int = 0
    let action: () -> Void

    var body: some View {
        let side = max(size, GS.Size.tapMin)
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: GS.Size.iconSm, weight: .semibold))
                .foregroundColor(foreground)
                .frame(width: side, height: side)
                .background(Circle().fill(background))
                .overlay(Circle().strokeBorder(border, lineWidth: tone == .sos ? 2 : 1))
                .gsShadow(GS.Shadow.overlay)
                .overlay(alignment: .topTrailing) {
                    if badge > 0 {
                        Text("\(badge)")
                            .font(GS.Font.statLabel.monospacedDigit())
                            .foregroundColor(GS.Color.onAccent)
                            .padding(.horizontal, 5)
                            .frame(minWidth: 18, minHeight: 18)
                            .background(Capsule().fill(GS.Color.accent))
                            .offset(x: 4, y: -4)
                            .accessibilityHidden(true)
                    }
                }
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(accessibilityLabel))
        .accessibilityValue(badge > 0 ? Text("\(badge)") : Text(""))
        .modifier(GSPressedTrait(isPressed: isPressed))
    }

    private var foreground: SwiftUI.Color {
        switch tone {
        case .overlay: return isPressed == true ? GS.Color.onAccent : GS.Color.text
        case .accent: return GS.Color.onAccent
        case .sos: return GS.Color.onSos
        }
    }

    private var background: SwiftUI.Color {
        switch tone {
        case .overlay: return isPressed == true ? GS.Color.accent : GS.Color.overlay
        case .accent: return GS.Color.accent
        case .sos: return GS.Color.sos
        }
    }

    private var border: SwiftUI.Color {
        switch tone {
        case .overlay, .accent: return GS.Color.overlayBorder
        case .sos: return GS.Color.onSos
        }
    }
}

/// Adds the "selected" trait for toggle-style buttons (aria-pressed).
private struct GSPressedTrait: ViewModifier {
    let isPressed: Bool?

    func body(content: Content) -> some View {
        if isPressed == true {
            content.accessibilityAddTraits(.isSelected)
        } else {
            content
        }
    }
}

/// Map back button: a quiet 34 pt disc with only an arrow, so it is not pressed by accident.
/// Same place and size as the page's own `.mc-back`: 44 pt to touch, in a 48 pt tall row.
struct GSBackButton: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "arrow.left")
                .font(.system(size: 15, weight: .semibold))
                .foregroundColor(GS.Color.text2)
                .frame(width: 34, height: 34)
                .background(Circle().fill(GS.Color.overlay.opacity(0.72)))
                .overlay(Circle().strokeBorder(GS.Color.overlayBorder, lineWidth: 1))
                .frame(width: 44, height: 44)
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .padding(.vertical, 2)
        .padding(.leading, -5)
    }
}

/// MAP-SPEC SOS button: red circle, white "SOS", 2 pt white ring.
struct GSSosButton: View {
    var size: CGFloat = GS.Size.sos
    let accessibilityLabel: String
    let action: () -> Void

    var body: some View {
        let side = max(size, GS.Size.tapMin)
        Button(action: action) {
            Text("SOS")
                .font(.system(size: side >= GS.Size.sos ? 17 : 15, weight: .heavy))
                .foregroundColor(GS.Color.onSos)
                .frame(width: side, height: side)
                .background(Circle().fill(GS.Color.sos))
                .overlay(Circle().strokeBorder(GS.Color.onSos, lineWidth: 2))
                .gsShadow(GS.Shadow.overlay)
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(accessibilityLabel))
    }
}

// MARK: - Card, chip, stat tile

/// Card container: surface background, 1 pt border, 16 padding.
struct GSCard<Content: View>: View {
    var padding: CGFloat = GS.Space.s16
    @ViewBuilder let content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: GS.Space.s8) {
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .gsCard(padding: padding)
    }
}

/// Capsule label (膠囊標籤). Display only; wrap in a Button with a 48 pt frame to make it tappable.
struct GSChip: View {
    enum Tone {
        case neutral
        case accent
        case success
        case warning
        case danger
    }

    let text: String
    var systemImage: String? = nil
    var tone: Tone = .neutral

    var body: some View {
        HStack(spacing: GS.Space.s4) {
            if let systemImage {
                Image(systemName: systemImage)
                    .font(.system(size: 13, weight: .semibold))
                    .accessibilityHidden(true)
            }
            Text(text)
                .font(GS.Font.footnote)
                .lineLimit(1)
        }
        .foregroundColor(foreground)
        .padding(.horizontal, GS.Space.s12)
        .frame(minHeight: 28)
        .background(Capsule().fill(background))
        .overlay(Capsule().strokeBorder(tone == .neutral ? GS.Color.border : SwiftUI.Color.clear, lineWidth: 1))
    }

    private var foreground: SwiftUI.Color {
        switch tone {
        case .neutral: return GS.Color.text2
        case .accent: return GS.Color.accent
        case .success: return GS.Color.success
        case .warning: return GS.Color.warning
        case .danger: return GS.Color.danger
        }
    }

    private var background: SwiftUI.Color {
        switch tone {
        case .neutral: return GS.Color.surface2
        case .accent: return GS.Color.accentSoft
        case .success, .warning, .danger: return GS.Color.surface2
        }
    }
}

/// Stat tile (數字方塊), at least 56 tall. A missing value shows "—"; the tile is never removed.
struct GSStatTile: View {
    enum Tone {
        case normal
        case warning
    }

    let label: String
    let value: String?
    var unit: String? = nil
    var tone: Tone = .normal

    static let placeholder = "—"

    var body: some View {
        let shown = (value?.isEmpty == false) ? value! : Self.placeholder
        VStack(alignment: .leading, spacing: GS.Space.s2) {
            Text(label)
                .font(GS.Font.statLabel)
                .foregroundColor(GS.Color.text2)
                .lineLimit(1)
            HStack(alignment: .firstTextBaseline, spacing: GS.Space.s2) {
                Text(shown)
                    .font(GS.Font.statValue)
                    .foregroundColor(tone == .warning ? GS.Color.warning : GS.Color.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                if let unit, shown != Self.placeholder {
                    Text(unit)
                        .font(GS.Font.statUnit)
                        .foregroundColor(GS.Color.text2)
                        .lineLimit(1)
                }
            }
        }
        .padding(.horizontal, GS.Space.s12)
        .padding(.vertical, GS.Space.s8)
        .frame(maxWidth: .infinity, minHeight: GS.Size.statMinHeight, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: GS.Radius.sm, style: .continuous)
                .fill(GS.Color.surface2)
        )
        .accessibilityElement(children: .combine)
    }
}
