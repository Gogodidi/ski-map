import SwiftUI

/// Everything a resort row shows. Plain values so unchanged rows are skipped while another row's
/// download progress updates.
struct ResortRowModel: Equatable {
    let resort: ResortItem
    let name: String
    let elevationText: String
    let state: ResortPackState
    let sizeText: String?
    let canDelete: Bool
    /// Distance on the "Nearest resort" row, or the value the list is sorted by.
    var distanceText: String? = nil
}

struct ResortRowActions {
    let open: () -> Void
    let download: () -> Void
    let cancel: () -> Void
    let retry: () -> Void
    let update: () -> Void
    let delete: () -> Void
}

/// Resort list row (DESIGN 5.2 `GSListRow`): name with BC tag, elevation and status on the second line,
/// one trailing control. The row body and the trailing control are separate buttons and separate
/// VoiceOver elements.
struct ResortRowView: View, Equatable {
    let model: ResortRowModel
    let strings: AppStrings
    let actions: ResortRowActions

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    static func == (lhs: ResortRowView, rhs: ResortRowView) -> Bool {
        lhs.model == rhs.model && lhs.strings.languageCode == rhs.strings.languageCode
    }

    var body: some View {
        let layout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: GS.Space.s8))
            : AnyLayout(HStackLayout(alignment: .center, spacing: GS.Space.s12))

        layout {
            mainButton
            trailingControl
        }
        .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
        .contextMenu {
            if model.canDelete {
                Button(role: .destructive, action: actions.delete) {
                    Label(strings.deletePack, systemImage: "trash")
                }
            }
        }
        .swipeActions(edge: .trailing) {
            if model.canDelete {
                Button(role: .destructive, action: actions.delete) {
                    Label(strings.deletePack, systemImage: "trash")
                }
            }
        }
    }

    private var status: ResortStatusDescriptor? {
        ResortStatusDescriptor.make(state: model.state, sizeText: model.sizeText, strings: strings)
    }

    private var mainButton: some View {
        Button(action: actions.open) {
            HStack(alignment: .center, spacing: GS.Space.s12) {
                VStack(alignment: .leading, spacing: GS.Space.s4) {
                    HStack(alignment: .firstTextBaseline, spacing: GS.Space.s8) {
                        Text(model.name)
                            .font(GS.Font.headline)
                            .foregroundColor(GS.Color.text)
                            .fixedSize(horizontal: false, vertical: true)
                        if model.resort.isBackcountry {
                            GSChip(text: strings.backcountryBadge)
                        }
                    }
                    ResortStatusLine(elevation: model.elevationText, status: status)
                }
                Spacer(minLength: 0)
                if let distance = model.distanceText {
                    Text(distance)
                        .font(GS.Font.subhead.monospacedDigit())
                        .foregroundColor(GS.Color.text2)
                }
            }
            .padding(.vertical, GS.Space.s8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(rowAccessibilityLabel))
        .accessibilityActions {
            if model.canDelete {
                Button(strings.deletePack, action: actions.delete)
            }
        }
    }

    private var rowAccessibilityLabel: String {
        var parts = [model.name]
        if model.resort.isBackcountry { parts.append(strings.a11yBackcountry) }
        if let distance = model.distanceText { parts.append(distance) }
        parts.append(model.elevationText)
        if let status { parts.append(status.text) }
        return parts.joined(separator: ", ")
    }

    @ViewBuilder
    private var trailingControl: some View {
        switch model.state {
        case .notDownloaded:
            iconButton(
                systemImage: "arrow.down.circle",
                color: GS.Color.accent,
                label: model.sizeText.map { String(format: strings.a11yDownloadResort, model.name, $0) }
                    ?? String(format: strings.listDownloadSize, model.name),
                action: actions.download
            )

        case .downloading(let progress, _, _):
            Button(action: actions.cancel) {
                ResortRingProgress(progress: progress)
                    .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .accessibilityLabel(Text(String(format: strings.a11yCancelDownload, model.name)))
            .accessibilityValue(Text("\(ResortPackState.percent(progress))%"))

        case .extracting:
            ProgressView()
                .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                .accessibilityHidden(true)

        case .offline:
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundColor(GS.Color.text3)
                .frame(width: GS.Size.tapMin / 2, height: GS.Size.tapMin)
                .accessibilityHidden(true)

        case .updatable:
            Button(action: actions.update) {
                GSChip(text: strings.listUpdateButton, systemImage: "arrow.triangle.2.circlepath", tone: .warning)
                    .frame(minHeight: GS.Size.tapMin)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .accessibilityLabel(Text(strings.updatePack))
            .accessibilityValue(Text(model.name))

        case .failed:
            iconButton(
                systemImage: "arrow.clockwise",
                color: GS.Color.accent,
                label: String(format: strings.a11yRetryDownload, model.name),
                action: actions.retry
            )
        }
    }

    private func iconButton(systemImage: String, color: Color, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: GS.Size.iconMd, weight: .semibold))
                .foregroundColor(color)
                .frame(width: GS.Size.tapMin, height: GS.Size.tapMin)
                .contentShape(Rectangle())
        }
        .buttonStyle(.borderless)
        .accessibilityLabel(Text(label))
    }
}
