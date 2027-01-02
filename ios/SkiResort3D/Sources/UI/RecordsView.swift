import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// Records tab (NATIVE-SCREENS 5): start card or live recording card, saved routes,
/// tracks grouped by day. A track opens the day detail as a pushed page (decision 5.6-1),
/// navigated by `TrackRecord.id` (the model is not Hashable).
struct RecordsView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    /// Kept between launches, so the card opens on the last choice.
    @AppStorage("recording_activity") private var selectedActivity: RecordingActivityType = .ski
    @State private var showFileImporter = false
    @State private var path: [String] = []
    @State private var pendingRouteDelete: RouteRecord?
    @State private var pendingTrackDelete: TrackRecord?

    var body: some View {
        let s = viewModel.strings
        let units = viewModel.settingsStore.settings.unitSystem
        let lang = viewModel.settingsStore.settings.language.resolvedCode

        NavigationStack(path: $path) {
            List {
                Section {
                    RecordingSectionCard(
                        locationManager: viewModel.locationManager,
                        team: viewModel.teamBackend,
                        selectedActivity: $selectedActivity,
                        strings: s,
                        units: units,
                        languageCode: lang,
                        onStart: { viewModel.startRecording(activityType: selectedActivity) },
                        onImport: { showFileImporter = true },
                        onStop: { Task { await viewModel.stopRecording() } }
                    )
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                }

                if !viewModel.savedRoutes.isEmpty {
                    Section {
                        ForEach(viewModel.savedRoutes) { route in
                            routeRow(route, strings: s, units: units)
                        }
                    } header: {
                        sectionHeader(s.savedRoutes, help: "routes")
                    }
                }

                Section {
                    if viewModel.savedTracks.isEmpty {
                        RecordsEmptyState(
                            systemImage: "figure.skiing.downhill",
                            title: s.recordsEmptyTitle,
                            message: s.recordsEmptyBody
                        )
                        .listRowBackground(Color.clear)
                    }
                } header: {
                    sectionHeader(s.recordsTracksSection)
                }

                ForEach(GSActivityFormat.groupByDay(viewModel.savedTracks), id: \.day) { group in
                    Section {
                        ForEach(group.tracks) { track in
                            trackRow(track, strings: s, units: units)
                        }
                    } header: {
                        VStack(alignment: .leading, spacing: GS.Space.s2) {
                            Text(GSActivityFormat.dayHeader(group.day, languageCode: lang))
                                .font(GS.Font.headline)
                                .foregroundColor(GS.Color.text)
                            if let totals = dayTotals(group.tracks, strings: s, units: units) {
                                Text(totals)
                                    .font(GS.Font.subhead.monospacedDigit())
                                    .foregroundColor(GS.Color.text2)
                            }
                        }
                        .textCase(nil)
                        .accessibilityElement(children: .combine)
                    }
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .frame(maxWidth: GS.Size.contentMaxWidth)
            .frame(maxWidth: .infinity)
            .background(GS.Color.bg.ignoresSafeArea())
            .modifier(TabBottomBars(showsRecording: false))
            .navigationTitle(s.tabRecords)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button {
                        viewModel.showSettings = true
                    } label: {
                        Image(systemName: "gearshape")
                            .frame(minWidth: GS.Size.tapMin, minHeight: GS.Size.tapMin)
                    }
                    .accessibilityLabel(Text(s.settings))
                }
            }
            .navigationDestination(for: String.self) { value in
                // "<track id>" is the day, "<track id>#<number>" one run of it.
                let parts = value.split(separator: "#").map(String.init)
                if parts.count == 2, let number = Int(parts[1]) {
                    RunDetailView(trackId: parts[0], runNumber: number)
                        .modifier(TabBottomBars(showsRecording: false))
                } else {
                    TrackDetailView(trackId: value) { number in path.append("\(value)#\(number)") }
                        .modifier(TabBottomBars(showsRecording: false))
                }
            }
            .fileImporter(
                isPresented: $showFileImporter,
                allowedContentTypes: [.xml, .data],
                allowsMultipleSelection: false
            ) { result in
                if case .success(let urls) = result, let first = urls.first {
                    viewModel.importTrackFile(url: first)
                }
            }
            .alert(
                s.recordsImportErrorTitle,
                isPresented: Binding(
                    get: { viewModel.importErrorMessage != nil },
                    set: { if !$0 { viewModel.importErrorMessage = nil } }
                )
            ) {
                Button(s.confirm, role: .cancel) {}
            } message: {
                Text(viewModel.importErrorMessage ?? "")
            }
            .alert(
                viewModel.alreadyImportedGotMore ? s.recordsFilledIn : s.recordsAlreadyImported,
                isPresented: Binding(
                    get: { viewModel.alreadyImportedTitle != nil },
                    set: { if !$0 { viewModel.alreadyImportedTitle = nil } }
                )
            ) {
                Button(s.confirm, role: .cancel) {}
            } message: {
                Text(viewModel.alreadyImportedTitle ?? "")
            }
            .modifier(RecordingLocationAlert(viewModel: viewModel))
            .confirmationDialog(
                s.recordsDeleteRouteConfirm,
                isPresented: Binding(get: { pendingRouteDelete != nil }, set: { if !$0 { pendingRouteDelete = nil } }),
                titleVisibility: .visible,
                presenting: pendingRouteDelete
            ) { route in
                Button(s.recordsDeleteRoute, role: .destructive) {
                    Task { await viewModel.deleteRoute(id: route.id) }
                }
                Button(s.cancel, role: .cancel) {}
            }
            .confirmationDialog(
                s.recordsDeleteTrackConfirm,
                isPresented: Binding(get: { pendingTrackDelete != nil }, set: { if !$0 { pendingTrackDelete = nil } }),
                titleVisibility: .visible,
                presenting: pendingTrackDelete
            ) { track in
                Button(s.deleteTrack, role: .destructive) {
                    Task { await viewModel.deleteTrack(id: track.id) }
                }
                Button(s.cancel, role: .cancel) {}
            }
        }
    }

    private func sectionHeader(_ title: String, help topic: String? = nil) -> some View {
        HStack(spacing: 0) {
            Text(title)
                .font(GS.Font.title3)
                .foregroundColor(GS.Color.text)
                .accessibilityAddTraits(.isHeader)
            if let topic { HelpButton(topic: topic, strings: viewModel.strings, compact: false) }
        }
        .textCase(nil)
    }

    /// "5 趟 · 落差 2493 m · 最快 65.2 km/h" across the ski recordings of one day.
    private func dayTotals(_ tracks: [TrackRecord], strings s: AppStrings, units: UnitSystem) -> String? {
        let ski = tracks.filter { $0.activityType == "ski" && $0.skiRunCount > 0 }
        guard !ski.isEmpty else { return nil }
        return [
            s.recordsRunsCount(ski.reduce(0) { $0 + $1.skiRunCount }),
            s.rideDayDrop(UnitFormatter.formatElevation(ski.reduce(0) { $0 + $1.skiVerticalDropM }, units: units)),
            s.rideDayTopSpeed(UnitFormatter.formatSpeed(ski.map(\.maxSpeedKmh).max() ?? 0, units: units)),
        ].joined(separator: " · ")
    }

    // MARK: Rows

    /// RC11–RC13: name, "2.4 km・0:45", Navigate button; the row itself is not tappable.
    private func routeRow(_ route: RouteRecord, strings s: AppStrings, units: UnitSystem) -> some View {
        let detail = "\(UnitFormatter.formatDistance(route.totalDistance3dM, units: units))\u{30FB}\(UnitFormatter.formatDuration(route.estimatedDurationSec))"
        return ViewThatFits(in: .horizontal) {
            HStack(spacing: GS.Space.s12) {
                routeText(route, detail: detail)
                Spacer(minLength: GS.Space.s8)
                navigateButton(route, strings: s)
            }
            VStack(alignment: .leading, spacing: GS.Space.s8) {
                routeText(route, detail: detail)
                navigateButton(route, strings: s)
            }
        }
        .frame(minHeight: 64)
        .listRowBackground(GS.Color.surface)
        .swipeActions(edge: .trailing) {
            Button(role: .destructive) {
                pendingRouteDelete = route
            } label: {
                Label(s.recordsDeleteRoute, systemImage: "trash")
            }
        }
        .contextMenu {
            Button { viewModel.startNavigation(route: route) } label: {
                Label(s.startNavigation, systemImage: "location.north.line")
            }
            Button(role: .destructive) { pendingRouteDelete = route } label: {
                Label(s.recordsDeleteRoute, systemImage: "trash")
            }
        }
        .accessibilityAction(named: Text(s.recordsDeleteRoute)) { pendingRouteDelete = route }
    }

    private func routeText(_ route: RouteRecord, detail: String) -> some View {
        VStack(alignment: .leading, spacing: GS.Space.s2) {
            Text(route.title)
                .font(GS.Font.headline)
                .foregroundColor(GS.Color.text)
                .fixedSize(horizontal: false, vertical: true)
            Text(detail)
                .font(GS.Font.subhead.monospacedDigit())
                .foregroundColor(GS.Color.text2)
        }
        .accessibilityElement(children: .combine)
    }

    private func navigateButton(_ route: RouteRecord, strings s: AppStrings) -> some View {
        Button {
            viewModel.startNavigation(route: route)
        } label: {
            Text(s.startNavigation)
                .font(GS.Font.callout.weight(.semibold))
                .foregroundColor(GS.Color.accent)
                .padding(.horizontal, GS.Space.s16)
                .frame(minHeight: 36)
                .background(Capsule().fill(GS.Color.accentSoft))
                .frame(minHeight: GS.Size.tapMin)
                .contentShape(Rectangle())
        }
        .buttonStyle(.borderless)
    }

    /// RC16–RC17: 40 pt icon, title (2 lines), "09:12–15:40・12.4 km・18 runs", chevron.
    private func trackRow(_ track: TrackRecord, strings s: AppStrings, units: UnitSystem) -> some View {
        let isHike = track.activityType == "hike"
        var parts = [GSActivityFormat.timeRange(startMs: track.startTimeMs, endMs: track.endTimeMs)]
        parts.append(UnitFormatter.formatDistance(track.totalDistanceM, units: units))
        parts.append(isHike
            ? "+\(UnitFormatter.formatElevation(track.hikeAscentM, units: units))"
            : s.recordsRunsCount(track.skiRunCount))

        return NavigationLink(value: track.id) {
            HStack(spacing: GS.Space.s12) {
                Image(systemName: isHike ? "figure.hiking" : "figure.skiing.downhill")
                    .font(.system(size: GS.Size.iconSm, weight: .semibold))
                    .foregroundColor(GS.Color.accent)
                    .frame(width: 40, height: 40)
                    .background(Circle().fill(GS.Color.accentSoft))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: GS.Space.s2) {
                    Text(track.title)
                        .font(GS.Font.headline)
                        .foregroundColor(GS.Color.text)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(parts.joined(separator: "\u{30FB}"))
                        .font(GS.Font.subhead.monospacedDigit())
                        .foregroundColor(GS.Color.text2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(minHeight: 64)
            .accessibilityElement(children: .combine)
        }
        .listRowBackground(GS.Color.surface)
        .swipeActions(edge: .trailing) {
            Button(role: .destructive) {
                pendingTrackDelete = track
            } label: {
                Label(s.deleteTrack, systemImage: "trash")
            }
        }
        .contextMenu {
            Button(role: .destructive) { pendingTrackDelete = track } label: {
                Label(s.deleteTrack, systemImage: "trash")
            }
        }
        .accessibilityAction(named: Text(s.deleteTrack)) { pendingTrackDelete = track }
    }
}

// MARK: - Start card / live recording card

/// Observes the location manager directly: MainViewModel does not forward its changes,
/// so the elapsed time and live numbers would otherwise not tick.
private struct RecordingSectionCard: View {
    @ObservedObject var locationManager: LocationRecordingManager
    @ObservedObject var team: LiveTeamBackend
    @Binding var selectedActivity: RecordingActivityType
    let strings: AppStrings
    let units: UnitSystem
    let languageCode: String
    let onStart: () -> Void
    let onImport: () -> Void
    let onStop: () -> Void

    @Environment(\.verticalSizeClass) private var verticalSizeClass
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var confirmStop = false
    @State private var pulse = false
    @State private var lastState: RecordingState?

    var body: some View {
        Group {
            if locationManager.recordingState == .idle {
                startCard
            } else {
                recordingCard
            }
        }
        .padding(GS.Space.s16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous).fill(GS.Color.surface))
        .overlay(RoundedRectangle(cornerRadius: GS.Radius.lg, style: .continuous).strokeBorder(GS.Color.border, lineWidth: 1))
        .confirmationDialog(strings.recordsStopConfirm, isPresented: $confirmStop, titleVisibility: .visible) {
            Button(strings.stopRecording, role: .destructive, action: onStop)
            Button(strings.recordsKeepRecording, role: .cancel) {}
        }
        .onAppear { lastState = locationManager.recordingState }
        .onChange(of: locationManager.recordingState) { state in
            let old = lastState ?? state
            lastState = state
            announce(from: old, to: state)
        }
    }

    // RC1–RC3
    private var startCard: some View {
        let s = strings
        return VStack(alignment: .leading, spacing: GS.Space.s12) {
            HStack(spacing: GS.Space.s12) {
                ActivitySegmented(
                    selection: $selectedActivity,
                    options: [
                        (.ski, s.skiMode, "figure.skiing.downhill"),
                        (.hike, s.hikeMode, "figure.hiking"),
                    ]
                )
                HelpButton(topic: "recording", strings: s)
            }

            Button(action: onStart) {
                Label(s.startRecording, systemImage: "record.circle.fill")
            }
            .buttonStyle(RecordButtonStyle())

            Button(action: onImport) {
                Label(s.recordsImportFile, systemImage: "square.and.arrow.down")
            }
            .buttonStyle(.gsSecondary)
        }
    }

    // RC5–RC10
    private var recordingCard: some View {
        let s = strings
        let isRecording = locationManager.recordingState == .recording
        let activity = locationManager.activeTrack?.activityType == "hike" ? s.hikeMode : s.skiMode
        let landscape = verticalSizeClass == .compact && !dynamicTypeSize.isAccessibilitySize

        return VStack(alignment: .leading, spacing: GS.Space.s12) {
            HStack(spacing: GS.Space.s8) {
                statusChip(isRecording: isRecording)
                Spacer(minLength: GS.Space.s8)
                Text(activity)
                    .font(GS.Font.subhead)
                    .foregroundColor(GS.Color.text2)
            }

            if let room = team.activeRoom, team.isSharing {
                Label(strings.teamRecordingShares(room.name.isEmpty ? room.inviteCode : room.name), systemImage: "person.2.fill")
                    .font(GS.Font.footnote)
                    .foregroundColor(GS.Color.text2)
                    .fixedSize(horizontal: false, vertical: true)
            }

            if landscape {
                HStack(alignment: .center, spacing: GS.Space.s16) {
                    elapsed
                    liveTiles
                }
            } else {
                elapsed
                liveTiles
            }

            ViewThatFits(in: .horizontal) {
                HStack(spacing: GS.Space.s8) { controlButtons(isRecording: isRecording, oneLine: true) }
                VStack(spacing: GS.Space.s8) { controlButtons(isRecording: isRecording, oneLine: false) }
            }
        }
    }

    private func statusChip(isRecording: Bool) -> some View {
        HStack(spacing: GS.Space.s8) {
            if isRecording {
                Circle()
                    .fill(GS.Color.record)
                    .frame(width: 10, height: 10)
                    .opacity(reduceMotion ? 1 : (pulse ? 0.35 : 1))
                    .animation(reduceMotion ? nil : .easeInOut(duration: 0.6).repeatForever(autoreverses: true), value: pulse)
                    .onAppear { pulse = true }
                    .onDisappear { pulse = false }
            } else {
                Image(systemName: "pause.fill")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundColor(GS.Color.warning)
            }
            // "Recording" text stays in text color: record red on dark surface is only 3.58:1.
            Text(isRecording ? strings.recordingActive : strings.recordingPaused)
                .font(GS.Font.footnote.weight(.semibold))
                .foregroundColor(isRecording ? GS.Color.text : GS.Color.warning)
        }
        .padding(.horizontal, GS.Space.s12)
        .frame(minHeight: 28)
        .background(Capsule().fill(GS.Color.surface2))
        .accessibilityElement(children: .combine)
    }

    private var elapsed: some View {
        Text(UnitFormatter.formatDuration(locationManager.liveElapsedSec))
            .gsHero()
            .foregroundColor(GS.Color.text)
            .accessibilityLabel(Text(strings.a11yRecordingElapsed(
                GSActivityFormat.spokenDuration(locationManager.liveElapsedSec, languageCode: languageCode)
            )))
            .accessibilityAddTraits(.updatesFrequently)
    }

    private var liveTiles: some View {
        let s = strings
        let tiles: [(String, String?)] = [
            (s.distance, UnitFormatter.formatDistance(locationManager.liveDistanceM, units: units)),
            (s.recordsSpeedNow, UnitFormatter.formatSpeed(locationManager.liveSpeedKmh, units: units)),
            (s.recordsElevationNow, locationManager.liveElevationM.map { UnitFormatter.formatElevation($0, units: units) }),
        ]
        // The same two numbers as on the lock screen.
        let skied: [(String, String?)] = [
            (s.liveRuns, String(locationManager.liveTotals.runs)),
            (s.rideDrop, UnitFormatter.formatElevation(locationManager.liveTotals.dropM, units: units)),
        ]
        return VStack(spacing: GS.Space.s8) {
            if locationManager.activeTrack?.activityType != "hike" { tileRow(skied) }
            tileRow(tiles)
        }
    }

    private func tileRow(_ tiles: [(String, String?)]) -> some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: GS.Space.s8) { LiveTiles(tiles: tiles) }
            LazyVGrid(columns: [GridItem(.flexible(), spacing: GS.Space.s8), GridItem(.flexible())], spacing: GS.Space.s8) {
                LiveTiles(tiles: tiles)
            }
            VStack(spacing: GS.Space.s8) { LiveTiles(tiles: tiles) }
        }
    }

    /// Side by side, the longer label keeps one line and the other button takes the width that is left.
    @ViewBuilder
    private func controlButtons(isRecording: Bool, oneLine: Bool) -> some View {
        Button {
            if isRecording {
                locationManager.pauseRecording()
            } else {
                locationManager.resumeRecording()
            }
        } label: {
            Label(
                isRecording ? strings.pauseRecording : strings.resumeRecording,
                systemImage: isRecording ? "pause.fill" : "play.fill"
            )
            .fixedSize(horizontal: oneLine, vertical: false)
        }
        .buttonStyle(.gsSecondary)

        Button {
            confirmStop = true
        } label: {
            Label(strings.stopRecording, systemImage: "stop.fill")
                .foregroundColor(GS.Color.danger)
                .fixedSize(horizontal: oneLine, vertical: false)
        }
        .buttonStyle(.gsSecondary)
    }

    private func announce(from old: RecordingState, to new: RecordingState) {
        guard old != new else { return }
        let text: String
        switch (old, new) {
        case (.idle, .recording):
            text = strings.a11yRecordingStarted
            UINotificationFeedbackGenerator().notificationOccurred(.success)
        case (_, .paused):
            text = strings.recordingPaused
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        case (.paused, .recording):
            text = strings.recordingActive
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        case (_, .idle):
            text = strings.a11yRecordingSaved
            UINotificationFeedbackGenerator().notificationOccurred(.success)
        default:
            return
        }
        UIAccessibility.post(notification: .announcement, argument: text)
    }
}

/// Three live numbers, unit moved into the label row so the number stays on one line
/// in a ~83 pt column (DESIGN 5.7). Missing values show "—".
private struct LiveTiles: View {
    let tiles: [(String, String?)]

    var body: some View {
        ForEach(tiles.indices, id: \.self) { i in
            let parts = tiles[i].1.map(GSActivityFormat.splitValueUnit)
            VStack(alignment: .leading, spacing: GS.Space.s2) {
                HStack(spacing: GS.Space.s4) {
                    Text(tiles[i].0)
                        .foregroundColor(GS.Color.text2)
                    if let unit = parts?.unit {
                        Text(unit)
                            .foregroundColor(GS.Color.text3)
                    }
                }
                .font(GS.Font.statLabel)
                Text(parts?.value ?? GSStatTile.placeholder)
                    .font(GS.Font.mapStat)
                    .foregroundColor(GS.Color.text)
                    .fixedSize()
            }
            .padding(.horizontal, GS.Space.s12)
            .padding(.vertical, GS.Space.s8)
            .frame(maxWidth: .infinity, minHeight: GS.Size.statMinHeight, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.surface2))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Text(tiles[i].0))
            .accessibilityValue(Text(tiles[i].1 ?? GSStatTile.placeholder))
        }
    }
}

/// 48 pt segmented control with icons (the system one is ~32 pt).
private struct ActivitySegmented: View {
    @Binding var selection: RecordingActivityType
    let options: [(RecordingActivityType, String, String)]

    var body: some View {
        HStack(spacing: GS.Space.s4) {
            ForEach(options, id: \.0) { option in
                let selected = option.0 == selection
                Button {
                    selection = option.0
                } label: {
                    Label(option.1, systemImage: option.2)
                        .font(GS.Font.headline)
                        .foregroundColor(selected ? GS.Color.text : GS.Color.text2)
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
                .buttonStyle(.borderless)
                .accessibilityAddTraits(selected ? [.isSelected] : [])
            }
        }
        .padding(GS.Space.s4)
        .frame(minHeight: GS.Size.tapMin)
        .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.sunken))
    }
}

/// Red variant of the primary button, only for "Start" (DESIGN 5.3): record fill, onRecord text.
private struct RecordButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(GS.Font.headline)
            .foregroundColor(GS.Color.onRecord)
            .multilineTextAlignment(.center)
            .padding(.horizontal, GS.Space.s20)
            .frame(maxWidth: .infinity, minHeight: GS.Size.tapPrimary)
            .background(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous).fill(GS.Color.record))
            .contentShape(RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous))
            .opacity(isEnabled ? (configuration.isPressed ? 0.85 : 1) : 0.45)
    }
}

/// DESIGN 5.9 empty state (ContentUnavailableView is iOS 17).
private struct RecordsEmptyState: View {
    let systemImage: String
    let title: String
    let message: String

    var body: some View {
        VStack(spacing: GS.Space.s8) {
            Image(systemName: systemImage)
                .font(.system(size: 40, weight: .regular))
                .foregroundColor(GS.Color.text3)
                .accessibilityHidden(true)
            Text(title)
                .font(GS.Font.headline)
                .foregroundColor(GS.Color.text)
            Text(message)
                .font(GS.Font.subhead)
                .foregroundColor(GS.Color.text2)
                .fixedSize(horizontal: false, vertical: true)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.horizontal, GS.Space.s16)
        .padding(.vertical, GS.Space.s24)
        .accessibilityElement(children: .combine)
    }
}

/// Says why a recording did not start: without usable positions it would be saved empty.
private struct RecordingLocationAlert: ViewModifier {
    @ObservedObject var viewModel: MainViewModel

    func body(content: Content) -> some View {
        let s = viewModel.strings
        content.alert(s.recordingLocationDenied, isPresented: $viewModel.showRecordingLocationDenied) {
            Button(s.teamOpenSettings) {
                if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            }
            Button(s.cancel, role: .cancel) {}
        } message: {
            Text(s.recordingLocationDeniedBody)
        }
    }
}
