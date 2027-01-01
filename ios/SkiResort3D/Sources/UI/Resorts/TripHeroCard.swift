import SwiftUI

struct TripHeroActions {
    let open: () -> Void
    let openDownloadSheet: () -> Void
    let cancel: () -> Void
    let retry: () -> Void
    let delete: () -> Void
}

/// "This Trip" card (DESIGN 5.1 `GSHeroCard`, NATIVE-SCREENS 2.3): overview picture, name, region,
/// elevation and status, and one primary button whose label and action follow the download state.
struct TripHeroCard: View {
    let resort: ResortItem
    let name: String
    let regionName: String
    let elevationText: String
    let state: ResortPackState
    let sizeText: String?
    /// Already formatted as "距離 3.2 km" (`listDistanceAway`); only when the nearest resort is the trip resort.
    let distanceText: String?
    let canDelete: Bool
    /// True while the 3D map covers the list: the picture is released.
    let isImageSuspended: Bool
    let strings: AppStrings
    let actions: TripHeroActions

    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.colorSchemeContrast) private var colorSchemeContrast

    var body: some View {
        let showsImage = !dynamicTypeSize.isAccessibilitySize
        let sideBySide = horizontalSizeClass == .regular || verticalSizeClass == .compact

        Group {
            if showsImage && sideBySide {
                TripHeroSplitLayout(imageFraction: 0.45, minHeight: 160) {
                    image
                    details
                }
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    if showsImage {
                        image.frame(height: 140)
                    }
                    details
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(GS.Color.surface)
        .clipShape(RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous)
                .strokeBorder(colorSchemeContrast == .increased ? GS.Color.borderStrong : GS.Color.border, lineWidth: 1)
        )
        .contentShape(.contextMenuPreview, RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous))
        .contextMenu {
            if canDelete {
                Button(role: .destructive, action: actions.delete) {
                    Label(strings.deletePack, systemImage: "trash")
                }
            }
        }
    }

    private var image: some View {
        ResortOverviewImage(resort: resort, isSuspended: isImageSuspended)
    }

    private var status: ResortStatusDescriptor? {
        if case .failed = state { return nil }
        return ResortStatusDescriptor.make(state: state, sizeText: sizeText, strings: strings)
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: GS.Space.s12) {
            VStack(alignment: .leading, spacing: GS.Space.s4) {
                Text(name)
                    .font(GS.Font.title2)
                    .foregroundColor(GS.Color.text)
                Text(regionName)
                    .font(GS.Font.subhead)
                    .foregroundColor(GS.Color.text2)
                ResortStatusLine(elevation: elevationText, status: status, trailing: distanceText)
            }
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(String(format: strings.a11yTripCard, accessibilitySummary)))
            .accessibilityActions {
                if canDelete {
                    Button(strings.deletePack, action: actions.delete)
                }
            }

            actionArea
        }
        .padding(GS.Space.s16)
    }

    private var accessibilitySummary: String {
        var parts = [name, regionName, elevationText]
        if let status { parts.append(status.text) }
        if case .failed = state { parts.append(strings.listDownloadFailed) }
        if let distanceText { parts.append(distanceText) }
        return parts.joined(separator: ", ")
    }

    @ViewBuilder
    private var actionArea: some View {
        switch state {
        case .offline:
            Button(strings.open3D, action: actions.open)
                .buttonStyle(.gsPrimary)

        case .updatable:
            VStack(spacing: GS.Space.s8) {
                Button(strings.open3D, action: actions.open)
                    .buttonStyle(.gsPrimary)
                Button(strings.updatePack, action: actions.openDownloadSheet)
                    .buttonStyle(.gsSecondary)
            }

        case .notDownloaded:
            Button(
                sizeText.map { String(format: strings.heroDownloadAndOpen, $0) } ?? strings.downloadAndOpen,
                action: actions.openDownloadSheet
            )
            .buttonStyle(.gsPrimary)

        case .downloading(let progress, let downloaded, let total):
            VStack(alignment: .leading, spacing: GS.Space.s8) {
                ResortLinearProgress(progress: progress)
                    .accessibilityLabel(Text(String(format: strings.listDownloadingPercent, ResortPackState.percent(progress))))
                Text("\(UnitFormatter.formatBytes(downloaded)) / \(UnitFormatter.formatBytes(total))")
                    .font(GS.Font.footnote.monospacedDigit())
                    .foregroundColor(GS.Color.text2)
                Button(strings.cancel, action: actions.cancel)
                    .buttonStyle(.gsSecondary)
                    .accessibilityLabel(Text(String(format: strings.a11yCancelDownload, name)))
            }

        case .extracting:
            HStack(spacing: GS.Space.s12) {
                ProgressView()
                Text(strings.listExtracting)
                    .font(GS.Font.subhead)
                    .foregroundColor(GS.Color.text2)
            }
            .frame(maxWidth: .infinity, minHeight: GS.Size.tapPrimary)
            .accessibilityElement(children: .combine)

        case .failed(let message):
            VStack(spacing: GS.Space.s12) {
                ResortErrorBanner(title: strings.listDownloadFailed, message: message)
                Button(strings.retry, action: actions.retry)
                    .buttonStyle(.gsPrimary)
                    .accessibilityLabel(Text(String(format: strings.a11yRetryDownload, name)))
            }
        }
    }
}

/// Picture on the left (a fixed share of the width), text on the right; height follows the text,
/// never below `minHeight`, and the picture fills that height.
private struct TripHeroSplitLayout: Layout {
    let imageFraction: CGFloat
    let minHeight: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? GS.Size.contentMaxWidth
        return CGSize(width: width, height: height(width: width, subviews: subviews))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard subviews.count == 2 else { return }
        let imageWidth = (bounds.width * imageFraction).rounded()
        let textWidth = bounds.width - imageWidth
        subviews[0].place(
            at: bounds.origin,
            anchor: .topLeading,
            proposal: ProposedViewSize(width: imageWidth, height: bounds.height)
        )
        subviews[1].place(
            at: CGPoint(x: bounds.minX + imageWidth, y: bounds.minY),
            anchor: .topLeading,
            proposal: ProposedViewSize(width: textWidth, height: nil)
        )
    }

    private func height(width: CGFloat, subviews: Subviews) -> CGFloat {
        guard subviews.count == 2 else { return minHeight }
        let textWidth = width - (width * imageFraction).rounded()
        let textHeight = subviews[1].sizeThatFits(ProposedViewSize(width: textWidth, height: nil)).height
        return max(minHeight, textHeight)
    }
}
