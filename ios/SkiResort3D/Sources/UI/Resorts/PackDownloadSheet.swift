import SwiftUI

/// Offline pack download sheet (NATIVE-SCREENS section 3): overview thumbnail, name, size and elevation,
/// a one-line note, and a status area pinned to the bottom so buttons do not jump between states.
struct PackDownloadSheet: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.dismiss) private var dismiss
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var detent: PresentationDetent = .medium
    let resort: ResortItem

    var body: some View {
        let s = viewModel.strings
        let isLargeType = dynamicTypeSize >= .accessibility1

        NavigationStack {
            ViewThatFits(in: .vertical) {
                content(strings: s, scrolls: false)
                ScrollView {
                    content(strings: s, scrolls: true)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(GS.Color.surface.ignoresSafeArea())
            .navigationTitle(s.packDownloadTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(GS.Color.surface, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(s.close) {
                        dismiss()
                    }
                    .frame(minWidth: GS.Size.tapMin, minHeight: GS.Size.tapMin)
                }
            }
        }
        .presentationDetents(isLargeType ? [.medium, .large] : [.medium], selection: $detent)
        .presentationDragIndicator(.visible)
        .onAppear {
            if isLargeType { detent = .large }
        }
        .onChange(of: isLargeType) { large in
            detent = large ? .large : .medium
        }
    }

    @ViewBuilder
    private func content(strings s: AppStrings, scrolls: Bool) -> some View {
        if verticalSizeClass == .compact {
            HStack(alignment: .top, spacing: GS.Space.s24) {
                thumbnail
                VStack(alignment: .leading, spacing: GS.Space.s12) {
                    info(strings: s, alignment: .leading)
                    if !scrolls { Spacer(minLength: GS.Space.s16) }
                    statusArea(strings: s)
                }
            }
            .padding(.horizontal, GS.Space.s24)
            .padding(.vertical, GS.Space.s16)
        } else {
            VStack(spacing: GS.Space.s12) {
                thumbnail
                info(strings: s, alignment: .center)
                if !scrolls { Spacer(minLength: GS.Space.s16) }
                statusArea(strings: s)
            }
            .padding(.horizontal, GS.Space.s24)
            .padding(.top, GS.Space.s16)
            .padding(.bottom, GS.Space.s24)
        }
    }

    private var thumbnail: some View {
        ResortOverviewImage(resort: resort)
            .frame(width: 240, height: 130)
            .clipShape(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous))
    }

    private func info(strings s: AppStrings, alignment: HorizontalAlignment) -> some View {
        let lang = viewModel.settingsStore.settings.language.resolvedCode
        let units = viewModel.settingsStore.settings.unitSystem
        let elevation = ResortFormat.elevationRange(bottom: resort.botEle, top: resort.topEle, units: units)
        let sizeText = viewModel.estimatedPackSizeText(resortId: resort.id)
        let textAlignment: TextAlignment = alignment == .center ? .center : .leading

        return VStack(alignment: alignment, spacing: GS.Space.s8) {
            Text(resort.localizedName(for: lang))
                .font(GS.Font.title2)
                .foregroundColor(GS.Color.text)
            Text(sizeText.map { "\($0)・\(elevation)" } ?? elevation)
                .font(GS.Font.subhead.monospacedDigit())
                .foregroundColor(GS.Color.text2)
            Text(s.downloadNote)
                .font(GS.Font.footnote)
                .foregroundColor(GS.Color.text2)
        }
        .multilineTextAlignment(textAlignment)
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: Alignment(horizontal: alignment, vertical: .center))
    }

    @ViewBuilder
    private func statusArea(strings s: AppStrings) -> some View {
        let status = viewModel.downloadStatuses[resort.id] ?? .idle
        let sizeText = viewModel.estimatedPackSizeText(resortId: resort.id)
        let isUpdate = viewModel.updatablePackIds.contains(resort.id)

        switch status {
        case .idle:
            Button {
                viewModel.startPackDownload(resort: resort, openAfter: true)
            } label: {
                Text(isUpdate ? s.updatePack : (sizeText.map { String(format: s.heroDownloadAndOpen, $0) } ?? s.downloadAndOpen))
            }
            .buttonStyle(.gsPrimary)

        case .downloading(let progress, let downloaded, let total):
            VStack(spacing: GS.Space.s8) {
                ResortLinearProgress(progress: progress)
                    .accessibilityLabel(Text(s.packDownloadTitle))
                Text(String(
                    format: s.downloadProgress,
                    UnitFormatter.formatBytes(downloaded),
                    UnitFormatter.formatBytes(total),
                    ResortPackState.percent(progress)
                ))
                .font(GS.Font.footnote.monospacedDigit())
                .foregroundColor(GS.Color.text2)
                .multilineTextAlignment(.center)
                Button(s.cancel) {
                    viewModel.cancelPackDownload(resortId: resort.id)
                }
                .buttonStyle(.gsSecondary)
            }

        case .extracting:
            HStack(spacing: GS.Space.s12) {
                ProgressView()
                Text(s.listExtracting)
                    .font(GS.Font.subhead)
                    .foregroundColor(GS.Color.text2)
            }
            .frame(maxWidth: .infinity, minHeight: GS.Size.tapPrimary)
            .accessibilityElement(children: .combine)

        case .error(let message):
            VStack(spacing: GS.Space.s12) {
                ResortErrorBanner(title: s.listDownloadFailed, message: message)
                Button(s.retry) {
                    viewModel.startPackDownload(resort: resort, openAfter: true)
                }
                .buttonStyle(.gsPrimary)
            }
        }
    }
}
