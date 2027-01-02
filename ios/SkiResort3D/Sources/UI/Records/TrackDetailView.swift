import SwiftUI

/// Day detail for one track (NATIVE-SCREENS 5.5, TD1–TD16). Pushed from Records by track id;
/// pops itself if the track disappears (deleted here or elsewhere).
struct TrackDetailView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.dismiss) private var dismiss
    let trackId: String
    let onOpenRun: (Int) -> Void

    var body: some View {
        if let track = viewModel.savedTracks.first(where: { $0.id == trackId }) {
            TrackDetailContent(track: track, onOpenRun: onOpenRun)
        } else {
            Color.clear
                .background(GS.Color.bg.ignoresSafeArea())
                .onAppear { dismiss() }
        }
    }
}

private struct TrackDetailContent: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.dismiss) private var dismiss
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    let track: TrackRecord
    let onOpenRun: (Int) -> Void

    private enum ExportState {
        case preparing
        case ready(URL)
        case unavailable
    }

    @State private var points: [TrackPoint] = []
    @State private var segments: [TrackSegment] = []
    /// Recordings made with 1.0.x lost their points when saved; there is nothing to replay or export.
    @State private var hasNoPoints = false
    @State private var exportState: ExportState = .preparing
    @State private var confirmDelete = false
    @State private var showInlineTitle = false

    var body: some View {
        let s = viewModel.strings
        let units = viewModel.settingsStore.settings.unitSystem
        let lang = viewModel.settingsStore.settings.language.resolvedCode
        let landscape = verticalSizeClass == .compact
        let isPad = horizontalSizeClass == .regular
        let isSki = track.activityType == "ski"

        ScrollView {
            VStack(alignment: .leading, spacing: GS.Space.s16) {
                titleBlock(strings: s, lang: lang)
                statGrid(strings: s, units: units, columns: statColumns(landscape: landscape, isPad: isPad))

                Button {
                    // Decision 5.6-2: open the map directly; back from the map lands here again.
                    Task { await viewModel.launchReplay(trackId: track.id) }
                } label: {
                    Label(isSki ? s.rideReplayDay : s.play3DReplay, systemImage: "cube.fill")
                }
                .buttonStyle(.gsPrimary)
                .disabled(hasNoPoints)

                exportButton(strings: s)

                if hasNoPoints {
                    Text(s.trackHasNoPoints)
                        .font(GS.Font.subhead)
                        .foregroundColor(GS.Color.text2)
                }

                if isSki, !hasNoPoints {
                    rides(strings: s, units: units)
                }

                // The sensor file and the GPS points, to compare the found turns with a film of the run.
                if isSki, viewModel.dayAnalysis?.trackId == track.id, viewModel.dayAnalysis?.turns.isEmpty == false,
                   case .ready(let gpx) = exportState, let motion = MotionLog.url(trackId: track.id) {
                    ShareLink(items: [gpx, motion]) {
                        Label(s.rideExportMotion, systemImage: "waveform.path")
                    }
                    .buttonStyle(.gsSecondary)
                }

                if !isSki, points.count >= 2 {
                    VStack(alignment: .leading, spacing: GS.Space.s12) {
                        TrackChartsView(
                            points: points,
                            units: units,
                            strings: s,
                            languageCode: lang,
                            elevationRangeM: track.minEleM.flatMap { minE in track.maxEleM.map { (minE, $0) } },
                            avgSpeedKmh: track.shownAvgSpeedKmh,
                            sideBySide: landscape && !isPad
                        )
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .gsCard(cornerRadius: GS.Radius.lg)
                }

                if !isSki, !segments.isEmpty {
                    segmentsCard(strings: s, units: units)
                }
            }
            .padding(.horizontal, GS.Space.s16)
            .padding(.vertical, GS.Space.s16)
            .frame(maxWidth: GS.Size.contentMaxWidth)
            .frame(maxWidth: .infinity)
        }
        .coordinateSpace(name: "detailScroll")
        .background(GS.Color.bg.ignoresSafeArea())
        .navigationTitle(showInlineTitle ? track.title : "")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                if track.activityType == "ski" { HelpButton(topic: "day", strings: s, compact: false) }
            }
            ToolbarItem(placement: .navigationBarTrailing) {
                Menu {
                    Button(role: .destructive) {
                        confirmDelete = true
                    } label: {
                        Label(s.deleteTrack, systemImage: "trash")
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                        .frame(minWidth: GS.Size.tapMin, minHeight: GS.Size.tapMin)
                }
                .accessibilityLabel(Text(s.a11yMoreActions))
            }
        }
        .confirmationDialog(s.recordsDeleteTrackConfirm, isPresented: $confirmDelete, titleVisibility: .visible) {
            Button(s.deleteTrack, role: .destructive) {
                let id = track.id
                dismiss()
                Task { await viewModel.deleteTrack(id: id) }
            }
            Button(s.cancel, role: .cancel) {}
        }
        .task(id: [track.id, String(track.pointCount)]) {
            segments = await viewModel.fetchTrackSegments(trackId: track.id)
            points = await viewModel.fetchTrackPoints(trackId: track.id)
            hasNoPoints = points.count < 2
            // Recordings from older versions get their runs, names and corrected totals here too.
            if track.activityType == "ski", !hasNoPoints { await viewModel.analyzeDay(track: track, points: points) }
            if !hasNoPoints, let url = try? GpxSerializer.writeTemporaryFile(track: track, points: points) {
                exportState = .ready(url)
            } else {
                exportState = .unavailable
            }
        }
    }

    private func statColumns(landscape: Bool, isPad: Bool) -> Int {
        if dynamicTypeSize.isAccessibilitySize { return 1 }
        return (landscape || isPad) ? 3 : 2
    }

    // MARK: Title (TD15)

    private func titleBlock(strings s: AppStrings, lang: String) -> some View {
        let start = Date(timeIntervalSince1970: TimeInterval(track.startTimeMs) / 1000)
        let subtitle = GSActivityFormat.fullDate(start, languageCode: lang) + " "
            + GSActivityFormat.timeRange(startMs: track.startTimeMs, endMs: track.endTimeMs)
        let isHike = track.activityType == "hike"
        return VStack(alignment: .leading, spacing: GS.Space.s8) {
            Text(track.title)
                .font(GS.Font.title2)
                .foregroundColor(GS.Color.text)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            Text(subtitle)
                .font(GS.Font.subhead)
                .foregroundColor(GS.Color.text2)
                .fixedSize(horizontal: false, vertical: true)
            if let resort = viewModel.catalog.resorts.first(where: { $0.id == track.resortId })?.localizedName(for: lang),
               !track.title.contains(resort) {
                Label(resort, systemImage: "mountain.2")
                    .font(GS.Font.subhead)
                    .foregroundColor(GS.Color.text2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            GSChip(
                text: isHike ? s.hikeMode : s.skiMode,
                systemImage: isHike ? "figure.hiking" : "figure.skiing.downhill",
                tone: .accent
            )
        }
        .background(
            GeometryReader { geo in
                Color.clear.preference(key: DetailTitleBottomKey.self, value: geo.frame(in: .named("detailScroll")).maxY)
            }
        )
        .onPreferenceChange(DetailTitleBottomKey.self) { bottom in
            // The inline bar title appears once the big title has scrolled away.
            let hidden = bottom < 0
            if hidden != showInlineTitle { showInlineTitle = hidden }
        }
    }

    // MARK: Stats (TD1–TD8)

    private func statGrid(strings s: AppStrings, units: UnitSystem, columns: Int) -> some View {
        var tiles: [(String, String)] = [
            (s.distance, UnitFormatter.formatDistance(track.totalDistanceM, units: units)),
            (s.duration, UnitFormatter.formatDuration(track.durationSec)),
        ]
        if track.activityType == "ski" {
            tiles.append((s.runs, "\(track.skiRunCount)"))
            tiles.append((s.verticalDrop, UnitFormatter.formatElevation(track.skiVerticalDropM, units: units)))
        } else {
            tiles.append((s.ascent, UnitFormatter.formatElevation(track.hikeAscentM, units: units)))
            tiles.append((s.descent, UnitFormatter.formatElevation(track.hikeDescentM, units: units)))
        }
        tiles.append((s.maxSpeed, UnitFormatter.formatSpeed(track.maxSpeedKmh, units: units)))
        tiles.append((s.avgSpeed, UnitFormatter.formatSpeed(track.shownAvgSpeedKmh, units: units)))

        let grid = Array(repeating: GridItem(.flexible(), spacing: GS.Space.s8, alignment: .top), count: columns)
        return LazyVGrid(columns: grid, alignment: .leading, spacing: GS.Space.s8) {
            ForEach(tiles.indices, id: \.self) { i in
                let parts = GSActivityFormat.splitValueUnit(tiles[i].1)
                GSStatTile(label: tiles[i].0, value: parts.value, unit: parts.unit)
            }
        }
    }

    // MARK: Export (TD13)

    @ViewBuilder
    private func exportButton(strings s: AppStrings) -> some View {
        switch exportState {
        case .ready(let url):
            ShareLink(item: url) {
                Label(s.exportGpx, systemImage: "square.and.arrow.up")
            }
            .buttonStyle(.gsSecondary)
        case .preparing:
            // Stays in place while the file is written, so the layout does not jump.
            Button {} label: {
                HStack(spacing: GS.Space.s8) {
                    ProgressView()
                    Text(s.exportGpx)
                }
            }
            .buttonStyle(.gsSecondary)
            .disabled(true)
            .accessibilityValue(Text(s.detailExportPreparing))
        case .unavailable:
            EmptyView()
        }
    }

    // MARK: Runs

    @ViewBuilder
    private func rides(strings s: AppStrings, units: UnitSystem) -> some View {
        if let day = viewModel.dayAnalysis, day.trackId == track.id {
            if day.analysis.runs.isEmpty {
                Text(s.rideNoRuns)
                    .font(GS.Font.subhead)
                    .foregroundColor(GS.Color.text2)
            }
            if !day.analysis.legs.isEmpty {
                DayTimelineView(day: day, units: units, strings: s, onOpenRun: onOpenRun)
                    .gsCard(cornerRadius: GS.Radius.lg)
                RideListView(analysis: day.analysis, units: units, strings: s, onOpenRun: onOpenRun)
            }
        } else {
            HStack(spacing: GS.Space.s8) {
                ProgressView()
                Text(s.rideAnalyzing)
                    .font(GS.Font.subhead)
                    .foregroundColor(GS.Color.text2)
            }
        }
    }

    // MARK: Segments (TD14)

    private func segmentsCard(strings s: AppStrings, units: UnitSystem) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(s.detailSegments)
                .font(GS.Font.title3)
                .foregroundColor(GS.Color.text)
                .accessibilityAddTraits(.isHeader)
                .padding(.bottom, GS.Space.s8)
            ForEach(Array(segments.enumerated()), id: \.element.id) { index, seg in
                if index > 0 {
                    Divider().overlay(GS.Color.border).padding(.leading, 40)
                }
                HStack(spacing: GS.Space.s12) {
                    Image(systemName: Self.segmentIcon(seg.kind))
                        .font(.system(size: GS.Size.iconSm, weight: .semibold))
                        .foregroundColor(GS.Color.accent)
                        .frame(width: 28)
                        .accessibilityHidden(true)
                    Text(s.segmentLabel(seg.kind))
                        .font(GS.Font.headline)
                        .foregroundColor(GS.Color.text)
                    Spacer(minLength: GS.Space.s8)
                    Text(UnitFormatter.formatDistance(seg.distanceM, units: units))
                        .font(GS.Font.subhead.monospacedDigit())
                        .foregroundColor(GS.Color.text)
                    Text(GSActivityFormat.signedElevation(seg.eleDeltaM, units: units))
                        .font(GS.Font.subhead.monospacedDigit())
                        .foregroundColor(GS.Color.text2)
                        .frame(minWidth: 72, alignment: .trailing)
                }
                .frame(minHeight: 48)
                .accessibilityElement(children: .combine)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .gsCard(cornerRadius: GS.Radius.lg)
    }

    private static func segmentIcon(_ kind: String) -> String {
        switch kind {
        case "run": return "figure.skiing.downhill"
        case "lift": return "cablecar"
        case "walk": return "figure.walk"
        case "moving": return "arrow.right"
        case "rest": return "cup.and.saucer"
        default: return "pause.circle"
        }
    }
}

private struct DetailTitleBottomKey: PreferenceKey {
    static let defaultValue: CGFloat = .infinity
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = min(value, nextValue())
    }
}
