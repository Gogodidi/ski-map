import SwiftUI
import UIKit

struct ContentView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @State private var lastDownloadStatuses: [String: PackDownloadStatus] = [:]

    init() {
        _ = Self.tabBarAppearanceConfigured
    }

    var body: some View {
        let s = viewModel.strings

        TabView(selection: $viewModel.selectedTab) {
            ResortsListView()
                .modifier(OpaqueTabBar())
                .tabItem {
                    Label(s.tabResortsTitle, systemImage: "mountain.2.fill")
                }
                .tag(MainTab.resorts)

            TripsView(model: viewModel.trips)
                .modifier(OpaqueTabBar())
                .tabItem {
                    Label(s.tripTab, systemImage: "calendar")
                }
                .tag(MainTab.trips)

            RecordsView()
                .modifier(OpaqueTabBar())
                .tabItem {
                    Label(s.tabRecords, systemImage: "waveform.path.ecg")
                }
                .tag(MainTab.records)

            TeamView()
                .modifier(OpaqueTabBar())
                .tabItem {
                    Label(s.tabTeam, systemImage: "person.3.fill")
                }
                .tag(MainTab.team)
        }
        .modifier(GlassTabTint())
        .fullScreenCover(item: $viewModel.activeResortSession, onDismiss: viewModel.trips.mapClosed) { session in
            Resort3DView(session: session)
                .modifier(ActionPresentations(isFront: true))
                .environmentObject(viewModel)
        }
        .sheet(isPresented: $viewModel.showSettings) {
            SettingsView()
                .environmentObject(viewModel)
        }
        .sheet(item: $viewModel.whatsNew) { release in
            WhatsNewView(release: release, onDone: { viewModel.whatsNew = nil })
                .environmentObject(viewModel)
        }
        .modifier(ActionPresentations(isFront: viewModel.activeResortSession == nil))
        .modifier(AskToNotifyInTeam(viewModel: viewModel, backend: viewModel.teamBackend))
        .alert(s.updateFoundTitle, isPresented: $viewModel.showUpdateAlert, presenting: viewModel.availableUpdate) { _ in
            Button(s.openReleasePage) {
                viewModel.openUpdateReleasePage()
            }
            Button(s.skipVersion, role: .destructive) {
                viewModel.skipCurrentUpdate()
            }
            Button(s.later, role: .cancel) {}
        } message: { update in
            Text(String(format: s.updateBuild, update.versionName, String(update.buildNumber)) + "\n" + update.releaseNotes)
        }
        .onChange(of: viewModel.downloadStatuses) { newStatuses in
            announceDownloadEvents(old: lastDownloadStatuses, new: newStatuses)
            lastDownloadStatuses = newStatuses
        }
        .onChange(of: reduceTransparency) { viewModel.webViewPool.pushGlass(reduceTransparency: $0) }
        .onAppear {
            lastDownloadStatuses = viewModel.downloadStatuses
            viewModel.onAppear()
        }
    }

    /// VoiceOver announcements for finished and failed downloads, wherever the download was started.
    private func announceDownloadEvents(old: [String: PackDownloadStatus], new: [String: PackDownloadStatus]) {
        guard UIAccessibility.isVoiceOverRunning else { return }
        let s = viewModel.strings
        let lang = viewModel.settingsStore.settings.language.resolvedCode
        for event in ResortDownloadEvent.events(old: old, new: new) {
            let message: String
            switch event {
            case .finished(let id):
                message = String(format: s.a11yDownloadDone, resortName(id, lang: lang))
            case .failed(let id):
                message = String(format: s.a11yDownloadFailed, resortName(id, lang: lang))
            }
            UIAccessibility.post(notification: .announcement, argument: message)
        }
    }

    private func resortName(_ id: String, lang: String) -> String {
        viewModel.catalog.resorts.first(where: { $0.id == id })?.localizedName(for: lang) ?? id
    }

    /// iOS 26 and later: the system's Liquid Glass tab bar, which a custom background would cover.
    /// Before that, an opaque tab bar (DESIGN 5.10): surface background, 1 pt border line on top, accent when selected,
    /// text2 otherwise, 11 pt semibold labels. Set once for standard and scroll-edge, in all three layouts.
    private static let tabBarAppearanceConfigured: Void = {
        if #available(iOS 26.0, *) { return }
        let appearance = UITabBarAppearance()
        appearance.configureWithOpaqueBackground()
        appearance.backgroundColor = GS.UIPalette.surface
        appearance.shadowColor = GS.UIPalette.border
        let font = UIFont.systemFont(ofSize: 11, weight: .semibold)
        for item in [
            appearance.stackedLayoutAppearance,
            appearance.inlineLayoutAppearance,
            appearance.compactInlineLayoutAppearance,
        ] {
            item.normal.iconColor = GS.UIPalette.text2
            item.normal.titleTextAttributes = [.foregroundColor: GS.UIPalette.text2, .font: font]
            item.selected.iconColor = GS.UIPalette.accent
            item.selected.titleTextAttributes = [.foregroundColor: GS.UIPalette.accent, .font: font]
        }
        UITabBar.appearance().standardAppearance = appearance
        UITabBar.appearance().scrollEdgeAppearance = appearance
    }()
}

/// Invitations to meet come as notifications, so being in a team is the moment to ask. iOS asks only once.
private struct AskToNotifyInTeam: ViewModifier {
    let viewModel: MainViewModel
    @ObservedObject var backend: LiveTeamBackend

    func body(content: Content) -> some View {
        content.task(id: backend.activeRoom != nil) {
            if backend.activeRoom != nil { viewModel.askToRemind() }
        }
    }
}

/// The accent for the selected tab on iOS 26 and later, where the glass tab bar ignores
/// `UITabBar.appearance()`. Earlier versions take it from the appearance above.
private struct GlassTabTint: ViewModifier {
    @ViewBuilder
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.tint(GS.Color.accent)
        } else {
            content
        }
    }
}

/// On iOS 26 and later the tab bar stays glass, and the screen keeps its own control colors
/// instead of inheriting `GlassTabTint`.
private struct OpaqueTabBar: ViewModifier {
    @ViewBuilder
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.tint(nil as SwiftUI.Color?)
        } else {
            content
                .toolbarBackground(GS.Color.surface, for: .tabBar)
                .toolbarBackground(.visible, for: .tabBar)
        }
    }
}

/// The recording banner and the "today's route" shortcut above the tab bar. Put it on the List or ScrollView
/// itself: an inset outside a `NavigationStack` does not reach the list inside, and covers its last rows.
struct TabBottomBars: ViewModifier {
    @EnvironmentObject private var viewModel: MainViewModel
    var showsRecording = true

    func body(content: Content) -> some View {
        content
            .modifier(RecordingBannerInset(
                locationManager: viewModel.locationManager,
                isEnabled: showsRecording,
                strings: viewModel.strings,
                units: viewModel.settingsStore.settings.unitSystem,
                onOpenRecords: { viewModel.selectedTab = .records }
            ))
            .modifier(TodayRouteInset(store: viewModel.dayRouteStore, strings: viewModel.strings) { live in
                viewModel.openDayRoute(live)
            })
    }
}

/// The recording banner under a screen's content (NATIVE-SCREENS 13).
private struct RecordingBannerInset: ViewModifier {
    @ObservedObject var locationManager: LocationRecordingManager
    let isEnabled: Bool
    let strings: AppStrings
    let units: UnitSystem
    let onOpenRecords: () -> Void

    func body(content: Content) -> some View {
        content.safeAreaInset(edge: .bottom, spacing: 0) {
            if isEnabled, locationManager.recordingState != .idle {
                RecordingBannerView(
                    isRecording: locationManager.recordingState == .recording,
                    elapsedSec: locationManager.liveElapsedSec,
                    distanceM: locationManager.liveDistanceM,
                    units: units,
                    strings: strings,
                    action: onOpenRecords
                )
                .frame(maxWidth: GS.Size.contentMaxWidth)
                .padding(.horizontal, GS.Size.edge)
                .padding(.bottom, GS.Space.s8)
                .frame(maxWidth: .infinity)
            }
        }
    }
}

/// Recording banner (NATIVE-SCREENS 13): record red while recording, surface with a warning ring while paused.
private struct RecordingBannerView: View {
    let isRecording: Bool
    let elapsedSec: Int64
    let distanceM: Double
    let units: UnitSystem
    let strings: AppStrings
    let action: () -> Void

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous)

        Button(action: action) {
            HStack(spacing: GS.Space.s12) {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: GS.Space.s12) {
                        stateLabel
                        Spacer(minLength: GS.Space.s8)
                        numbers
                    }
                    VStack(alignment: .leading, spacing: GS.Space.s4) {
                        stateLabel
                        numbers
                    }
                }
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
            }
            .foregroundColor(isRecording ? GS.Color.onRecord : GS.Color.text)
            .padding(.horizontal, GS.Space.s16)
            .padding(.vertical, GS.Space.s8)
            .frame(maxWidth: .infinity, minHeight: GS.Size.tapMin, alignment: .leading)
            .contentShape(shape)
            .modifier(RecordingBannerSurface(isRecording: isRecording))
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(accessibilityText))
        .accessibilityHint(Text(strings.a11yOpenRecords))
        .accessibilityAddTraits(.isButton)
    }

    private var stateLabel: some View {
        HStack(spacing: GS.Space.s8) {
            if isRecording {
                RecordingPulseDot()
            } else {
                Image(systemName: "pause.fill")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundColor(GS.Color.warning)
            }
            Text(isRecording ? strings.recordingActive : strings.recordingPaused)
                .font(GS.Font.headline)
                .foregroundColor(isRecording ? GS.Color.onRecord : GS.Color.warning)
        }
    }

    private var numbers: some View {
        HStack(spacing: GS.Space.s12) {
            Text(UnitFormatter.formatDuration(elapsedSec))
            Text(UnitFormatter.formatDistance(distanceM, units: units))
        }
        .font(GS.Font.headline.monospacedDigit())
        .fixedSize()
    }

    private var accessibilityText: String {
        [
            isRecording ? strings.recordingActive : strings.recordingPaused,
            Self.spokenDuration(elapsedSec, languageCode: strings.languageCode),
            UnitFormatter.formatDistance(distanceM, units: units),
        ].joined(separator: strings.t("，", "、", ", "))
    }

    /// "1 小時 12 分" / "1時間12分" / "1 hour, 12 minutes" in the app language.
    static func spokenDuration(_ seconds: Int64, languageCode: String) -> String {
        let formatter = DateComponentsFormatter()
        formatter.unitsStyle = .full
        formatter.allowedUnits = seconds >= 3600 ? [.hour, .minute] : [.minute, .second]
        var calendar = Calendar(identifier: .gregorian)
        calendar.locale = Locale(identifier: languageCode == "zh-TW" ? "zh-Hant-TW" : languageCode)
        formatter.calendar = calendar
        return formatter.string(from: TimeInterval(max(0, seconds))) ?? UnitFormatter.formatDuration(seconds)
    }
}

/// Solid red while recording, so it can't be missed; glass with a warning ring while paused.
private struct RecordingBannerSurface: ViewModifier {
    let isRecording: Bool

    @ViewBuilder
    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: GS.Radius.md, style: .continuous)
        if isRecording {
            content.background(shape.fill(GS.Color.record))
        } else {
            content
                .gsOverlaySurface(cornerRadius: GS.Radius.md)
                .overlay(shape.strokeBorder(GS.Color.warning, lineWidth: 1.5))
        }
    }
}

/// White status dot that breathes on a 1.2 s cycle while recording; solid when Reduce Motion is on.
/// Owns its animation state so it restarts every time it is inserted (resume after pause, layout switch).
private struct RecordingPulseDot: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var dimmed = false

    var body: some View {
        Circle()
            .fill(GS.Color.onRecord)
            .frame(width: 10, height: 10)
            .opacity(dimmed && !reduceMotion ? 0.35 : 1)
            .onAppear { start() }
            .onChange(of: reduceMotion) { _ in start() }
            .accessibilityHidden(true)
    }

    private func start() {
        guard !reduceMotion else {
            dimmed = false
            return
        }
        dimmed = false
        withAnimation(.easeInOut(duration: 0.6).repeatForever(autoreverses: true)) {
            dimmed = true
        }
    }
}
