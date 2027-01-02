import SwiftUI

// Pieces shared by the resorts list, trip card and download sheet. One look per download state (DESIGN 5.8).

enum ResortFormat {
    /// "129–1306 m": unit written once, after the top elevation.
    static func elevationRange(bottom: Double, top: Double, units: UnitSystem) -> String {
        let low = UnitFormatter.formatElevation(bottom, units: units)
        let high = UnitFormatter.formatElevation(top, units: units)
        let suffix = units == .metric ? " m" : " ft"
        let lowNumber = low.hasSuffix(suffix) ? String(low.dropLast(suffix.count)) : low
        return "\(lowNumber)–\(high)"
    }

    /// "850 m", "9.4 km", "12 km": how far a resort is, without decimals that mean nothing from afar.
    static func distance(km: Double, units: UnitSystem) -> String {
        let value = units == .metric ? km : km / 1.609344
        let unit = units == .metric ? "km" : "mi"
        if value < (units == .metric ? 1 : 0.25) {
            return UnitFormatter.formatDistance(km * 1000, units: units)
        }
        // 9.95 would round to "10.0".
        return String(format: value < 9.95 ? "%.1f \(unit)" : "%.0f \(unit)", value)
    }
}

/// Icon, text and color of a download state on the second line of a row or the trip card info line.
struct ResortStatusDescriptor: Equatable {
    enum Tone: Equatable {
        case secondary
        case accent
        case success
        case warning
        case danger
    }

    let systemImage: String?
    let text: String
    let tone: Tone

    var color: Color {
        switch tone {
        case .secondary: return GS.Color.text2
        case .accent: return GS.Color.accent
        case .success: return GS.Color.success
        case .warning: return GS.Color.warning
        case .danger: return GS.Color.danger
        }
    }

    /// nil when there is nothing to add after the elevation (not downloaded and the size is unknown).
    static func make(state: ResortPackState, sizeText: String?, strings s: AppStrings) -> ResortStatusDescriptor? {
        switch state {
        case .notDownloaded:
            return sizeText.map { ResortStatusDescriptor(systemImage: nil, text: $0, tone: .secondary) }
        case .downloading(let progress, _, _):
            return ResortStatusDescriptor(
                systemImage: nil,
                text: String(format: s.listDownloadingPercent, ResortPackState.percent(progress)),
                tone: .accent
            )
        case .extracting:
            return ResortStatusDescriptor(systemImage: nil, text: s.listExtracting, tone: .secondary)
        case .offline:
            return ResortStatusDescriptor(systemImage: "checkmark.circle.fill", text: s.listOfflineReady, tone: .success)
        case .updatable:
            return ResortStatusDescriptor(
                systemImage: "arrow.triangle.2.circlepath",
                text: sizeText.map { String(format: s.listUpdateStatus, $0) } ?? s.updateAvailable,
                tone: .warning
            )
        case .failed:
            return ResortStatusDescriptor(systemImage: "exclamationmark.triangle.fill", text: s.listDownloadFailed, tone: .danger)
        }
    }
}

/// "624–3775 m・✓ Offline ready・3.2 km away". Puts the status on its own line when it does not fit.
struct ResortStatusLine: View {
    let elevation: String
    let status: ResortStatusDescriptor?
    var trailing: String? = nil

    var body: some View {
        ViewThatFits(in: .horizontal) {
            oneLine
                .fixedSize(horizontal: true, vertical: false)
            VStack(alignment: .leading, spacing: GS.Space.s2) {
                Text(elevation)
                    .foregroundColor(GS.Color.text2)
                if status != nil || trailing != nil {
                    statusText
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .font(GS.Font.subhead)
        .multilineTextAlignment(.leading)
    }

    private var oneLine: Text {
        var text = Text(elevation).foregroundColor(GS.Color.text2)
        if status != nil || trailing != nil {
            text = text + Text("・").foregroundColor(GS.Color.text2) + statusText
        }
        return text
    }

    private var statusText: Text {
        var text = Text("")
        if let status {
            if let icon = status.systemImage {
                text = text + Text(Image(systemName: icon)).foregroundColor(status.color) + Text(" ")
            }
            text = text + Text(status.text).foregroundColor(status.color)
        }
        if let trailing {
            if status != nil { text = text + Text("・").foregroundColor(GS.Color.text2) }
            text = text + Text(trailing).foregroundColor(GS.Color.text2)
        }
        return text
    }
}

/// Determinate progress ring, 28 pt, 3 pt line, with a stop square in the middle (tap target supplied by the caller).
struct ResortRingProgress: View {
    let progress: Double

    var body: some View {
        ZStack {
            Circle()
                .stroke(GS.Color.sunken, lineWidth: 3)
            Circle()
                .trim(from: 0, to: min(max(progress, 0), 1))
                .stroke(GS.Color.accent, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Image(systemName: "stop.fill")
                .font(.system(size: 10, weight: .bold))
                .foregroundColor(GS.Color.accent)
        }
        .frame(width: GS.Size.iconLg, height: GS.Size.iconLg)
    }
}

/// Linear progress bar, 8 pt tall, accent on a sunken track.
struct ResortLinearProgress: View {
    let progress: Double

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(GS.Color.sunken)
                Capsule()
                    .fill(GS.Color.accent)
                    .frame(width: geo.size.width * min(max(progress, 0), 1))
            }
        }
        .frame(height: 8)
        .accessibilityElement()
        .accessibilityValue(Text("\(ResortPackState.percent(progress))%"))
    }
}

/// Error status line (DESIGN 5.8): surface2 background, danger icon, danger title, optional detail in text.
struct ResortErrorBanner: View {
    let title: String
    let message: String?

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: GS.Space.s12) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.system(size: GS.Size.iconSm, weight: .semibold))
                .foregroundColor(GS.Color.danger)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: GS.Space.s2) {
                Text(title)
                    .font(GS.Font.headline)
                    .foregroundColor(GS.Color.danger)
                if let message, !message.isEmpty {
                    Text(message)
                        .font(GS.Font.footnote)
                        .foregroundColor(GS.Color.text)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, GS.Space.s16)
        .padding(.vertical, GS.Space.s12)
        .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous)
                .fill(GS.Color.surface2)
        )
        .accessibilityElement(children: .combine)
    }
}
