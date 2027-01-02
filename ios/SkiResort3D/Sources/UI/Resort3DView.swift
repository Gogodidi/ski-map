import SwiftUI

/// Who draws the back and SOS buttons on the 3D map (bridge v2, design/BRIDGE.md).
enum ResortWebChrome {
    /// The one switch. false: the native top bar stays as before, because the bundled page
    /// never calls onChromeReady and has no ski plan or AR entry points.
    /// true: the page draws back, SOS, ski plan and AR; native shows back and SOS only
    /// until the page reports onChromeReady(true), after a load failure, or after iOS
    /// ends the web process. Turn on only together with a web bundle that speaks bridge v2.
    static let usesWebChrome = true
}

struct Resort3DView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    let session: ActiveResortSession
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    /// Bottom edge (window y) of the native top area: legacy bar + hint, or the hint alone.
    @State private var topChromeBottom: CGFloat = 0
    /// Height of the native bottom panel, safe area included.
    @State private var bottomChromeHeight: CGFloat = 0

    private var isReplay: Bool {
        session.replayTrack != nil || session.multiReplay != nil
    }

    /// The ski plan panel or the page's replay panel covers the bottom of the map.
    private var bottomPanelVisible: Bool {
        viewModel.showSkiPlanPanel || isReplay
    }

    var body: some View {
        let lang = viewModel.settingsStore.settings.language.resolvedCode
        let url = PackRepository.buildWebAssetURL(
            view: .resort,
            resortId: session.resort.id,
            from: session.from,
            localeCode: lang
        )

        ZStack {
            PooledSkiResortWebView(
                slot: .resort,
                pool: viewModel.webViewPool,
                url: url,
                callbacks: webCallbacks
            )
            .ignoresSafeArea()

            GeometryReader { proxy in
                let screenBottom = proxy.frame(in: .global).maxY + proxy.safeAreaInsets.bottom
                let layout = MapPanelLayout(proxy: proxy, regularWidth: horizontalSizeClass == .regular)
                ZStack(alignment: .top) {
                    Group {
                        if ResortWebChrome.usesWebChrome {
                            webChromeOverlay(proxy: proxy, layout: layout)
                        } else {
                            legacyOverlay(lang: lang, layout: layout)
                        }
                    }

                    bottomLayer(layout: layout)

                    sideLayer(layout: layout, overlayMinY: proxy.frame(in: .global).minY)
                }
                .animation(GS.Motion.animation(reduceMotion: reduceMotion), value: viewModel.showSkiPlanPanel)
                .onPreferenceChange(BottomChromeKey.self) { panelTop in
                    let bottom = panelTop.isFinite ? max(0, screenBottom - panelTop) : 0
                    bottomChromeHeight = bottom
                    // Two measurements can arrive in one update and their tasks may swap, so send the latest.
                    Task { @MainActor in viewModel.webViewPool.updateResortLayout(bottom: bottomChromeHeight) }
                }
            }
        }
        .onAppear { pushSheetMode() }
        .task { await viewModel.webViewPool.monitorResortPage() }
        .onChange(of: bottomPanelVisible) { _ in pushSheetMode() }
        .onChange(of: reduceTransparency) { viewModel.webViewPool.pushGlass(reduceTransparency: $0) }
        .onDisappear {
            // The pool outlives this screen; do not leave a panel size behind for the next resort.
            viewModel.webViewPool.updateResortLayout(top: 0, bottom: 0, sheet: .auto, legacyContent: 0)
        }
    }

    private var webCallbacks: WebHostCallbacks {
        WebHostCallbacks(
            onRequestOpenResort: { id, from in
                viewModel.openResort(id: id, from: from)
            },
            onRequestOpenExplore: {
                viewModel.activeResortSession = nil
                viewModel.openPlanner()
            },
            onRequestOpenPortal: {
                viewModel.activeResortSession = nil
                viewModel.selectedTab = .resorts
            },
            onOpenSkiPlan: {
                viewModel.showSkiPlanPanel = true
            },
            onSkiPlanChanged: { json in
                viewModel.updateSkiPlanFromWeb(json: json)
            },
            onSkiPlanImported: { title, json in
                viewModel.importSkiPlanFromWeb(title: title, json: json)
            },
            onCloseReplay: {
                viewModel.webViewPool.pushReplay(nil)
                viewModel.webViewPool.pushMultiReplay(nil)
                // A map opened only to replay a track closes with it, back to the activity.
                if isReplay { viewModel.activeResortSession = nil }
            },
            onOpenWatch: {
                viewModel.showWatchSheet = true
            },
            onOpenSos: {
                viewModel.presentSos()
            },
            onSaveReliveProject: { json in
                viewModel.saveReliveProjectFromWeb(json: json)
            },
            onDeleteReliveProject: { id in
                viewModel.deleteReliveProjectFromWeb(id: id)
            },
            onPickReliveMedia: {
                viewModel.showReliveMediaPicker = true
            },
            onReliveExportStart: { meta in
                viewModel.handleReliveExportStart(meta)
            },
            onReliveExportChunk: { chunk in
                viewModel.handleReliveExportChunk(chunk)
            },
            onReliveExportFinish: {
                viewModel.handleReliveExportFinish()
            },
            onBack: {
                viewModel.activeResortSession = nil
            },
            onOpenAr: {
                viewModel.showArPeakFinder = true
            },
            onOpenTeam: {
                viewModel.activeResortSession = nil
                viewModel.selectedTab = .team
            },
            onStayPicked: { json in
                viewModel.lodgingPicked(json: json)
            },
            onStayChanged: { id, json in
                viewModel.ownStayChanged(resortId: id, json: json)
            },
            onMeetupNew: {
                viewModel.newMeetupFromMap(resortId: session.resort.id)
            },
            onMeetupPicked: { json in
                viewModel.meetupFlow.placePicked(json: json, resort: session.resort.id)
            },
            onMeetupTapped: { id in
                viewModel.meetupFlow.openId = id
            },
            onDayRoutesChanged: { json in
                viewModel.dayRouteStore.save(json)
            },
            onSkied: { json in
                viewModel.skied(json: json)
            }
            // onChromeReady: WebViewPool tracks it; this screen observes pool.resortChromeReady.
        )
    }

    private func pushSheetMode() {
        viewModel.webViewPool.updateResortLayout(sheet: bottomPanelVisible ? .hidden : .auto)
    }

    // MARK: usesWebChrome == false: the existing native top bar

    private func legacyOverlay(lang: String, layout: MapPanelLayout) -> some View {
        let s = viewModel.strings
        return VStack(spacing: GS.Space.s8) {
            VStack(spacing: GS.Space.s8) {
                HStack(spacing: GS.Space.s8) {
                    GSBackButton(title: s.back) {
                        viewModel.activeResortSession = nil
                    }

                    Text(session.resort.localizedName(for: lang))
                        .font(GS.Font.subhead.weight(.bold))
                        .foregroundColor(GS.Color.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                        .padding(.horizontal, GS.Space.s12)
                        .frame(minHeight: GS.Size.tapMin)
                        .gsOverlayCapsule()

                    Spacer(minLength: 0)

                    GSIconButton(
                        systemImage: "point.topleft.down.curvedto.point.bottomright.up",
                        accessibilityLabel: s.planTitleR2,
                        isPressed: viewModel.showSkiPlanPanel
                    ) {
                        viewModel.showSkiPlanPanel.toggle()
                    }

                    GSIconButton(systemImage: "camera.viewfinder", accessibilityLabel: s.teamArTitle) {
                        viewModel.showArPeakFinder = true
                    }

                    GSSosButton(size: GS.Size.tapMin, accessibilityLabel: s.sosTitle) {
                        viewModel.presentSos()
                    }
                }
                .padding(.horizontal, GS.Space.s12)
                .padding(.top, GS.Space.s8)

                legacyHint(layout: layout)
            }
            .background(
                GeometryReader { bar in
                    Color.clear.preference(key: TopChromeKey.self, value: bar.frame(in: .global).maxY)
                }
            )
            .onPreferenceChange(TopChromeKey.self) { barBottom in
                topChromeBottom = barBottom
                // Old pages read `content` (bar bottom + 8, as before); v2 pages read `top`.
                Task { @MainActor in
                    viewModel.webViewPool.updateResortLayout(top: barBottom, legacyContent: barBottom + 8)
                }
            }

            Spacer()
        }
    }

    /// Navigation hint under the legacy bar: full width on phones in portrait, 420 wide
    /// and centered in landscape, 420 wide on the left on iPad (NATIVE-SCREENS 10.2).
    @ViewBuilder
    private func legacyHint(layout: MapPanelLayout) -> some View {
        if layout.isLandscape {
            navigationHint(startsCollapsed: true)
                .frame(width: min(420, max(0, layout.size.width - 2 * GS.Space.s12)))
                .frame(maxWidth: .infinity)
        } else if layout.isPad {
            navigationHint(startsCollapsed: false)
                .frame(width: min(420, max(0, layout.size.width - 2 * GS.Space.s12)))
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, GS.Space.s12)
        } else {
            navigationHint(startsCollapsed: false)
                .padding(.horizontal, GS.Space.s12)
        }
    }

    // MARK: usesWebChrome == true: the page draws the chrome

    private func webChromeOverlay(proxy: GeometryProxy, layout: MapPanelLayout) -> some View {
        let s = viewModel.strings
        let insets = proxy.safeAreaInsets
        let sosSize = layout.webSosSize
        // Offsets are inside the safe area. Portrait: back at sT+4, SOS at sT, 16 from the edges.
        // Landscape: both 12 from the top of the screen, sL+12 / sR+12 from the sides.
        let sosTop: CGFloat = layout.webSosTop
        let backTop: CGFloat = layout.isLandscape ? sosTop : 4
        let side: CGFloat = layout.isLandscape ? GS.Space.s12 : GS.Space.s16

        return ZStack(alignment: .top) {
            ResortFallbackChrome(
                pool: viewModel.webViewPool,
                backTitle: s.back,
                sosLabel: s.sosTitle,
                sosSize: sosSize,
                backTop: backTop,
                sosTop: sosTop,
                side: side,
                onBack: { viewModel.activeResortSession = nil },
                onSos: { viewModel.presentSos() }
            )

            webHint(layout: layout, insets: insets, side: side)
                .background(
                    GeometryReader { hint in
                        Color.clear.preference(key: TopChromeKey.self, value: hint.frame(in: .global).maxY)
                    }
                )
                .onPreferenceChange(TopChromeKey.self) { hintBottom in
                    let isActive = viewModel.navigationState.isActive
                    // The unsized first pass reports 0, and can do so after the real height.
                    guard layout.isMeasured, !isActive || hintBottom > 0 else { return }
                    topChromeBottom = isActive ? hintBottom : 0
                    Task { @MainActor in
                        let top = topChromeBottom // the latest one, see `bottom` above
                        viewModel.webViewPool.updateResortLayout(
                            top: top,
                            legacyContent: top > 0 ? top + GS.Space.s8 : 0
                        )
                    }
                }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }

    /// NATIVE-SCREENS 10.2 (resort page): portrait sT+64 with 16 sides; landscape top 8,
    /// centered between back and the right column, min(420, free width), collapsed by
    /// default; iPad sT+64, 420 wide, 16 from the left.
    @ViewBuilder
    private func webHint(layout: MapPanelLayout, insets: EdgeInsets, side: CGFloat) -> some View {
        if !layout.isMeasured {
            // The first pass has no size and would count as landscape: that prompt is never
            // seen, but its height would be reported after the real one.
            Color.clear.frame(height: 0)
        } else if layout.isLandscape {
            // Keep clear of the back button (left) and the SOS column (right).
            let reserved: CGFloat = 2 * (GS.Space.s12 + 110 + GS.Space.s8)
            navigationHint(startsCollapsed: true)
                .frame(width: min(420, max(0, layout.size.width - reserved)))
                .frame(maxWidth: .infinity)
                .padding(.top, max(0, GS.Space.s8 - insets.top))
        } else if layout.isPad {
            navigationHint(startsCollapsed: false)
                .frame(width: min(420, max(0, layout.size.width - 2 * side)))
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, side)
                .padding(.top, layout.webSosTop + layout.webSosSize + GS.Space.s8)
        } else {
            navigationHint(startsCollapsed: false)
                .padding(.horizontal, side)
                .padding(.top, layout.webSosTop + layout.webSosSize + GS.Space.s8)
        }
    }

    // MARK: shared panels

    @ViewBuilder
    private func navigationHint(startsCollapsed: Bool) -> some View {
        if viewModel.navigationState.isActive {
            NavigationHudView(
                navState: viewModel.navigationState,
                units: viewModel.settingsStore.settings.unitSystem,
                strings: viewModel.strings,
                startsCollapsed: startsCollapsed,
                onNextWaypoint: { viewModel.advanceNavigationWaypoint() },
                onStop: { viewModel.stopNavigation() }
            )
        }
    }

    private func skiPlanPanel(placement: SkiPlanPanelView.Placement) -> some View {
        SkiPlanPanelView(
            mode: viewModel.planInteractionMode,
            waypoints: viewModel.skiPlanWaypoints,
            units: viewModel.settingsStore.settings.unitSystem,
            strings: viewModel.strings,
            placement: placement,
            onModeChange: { viewModel.setPlanMode($0) },
            onUndo: { viewModel.sendSkiPlanAction("undo") },
            onReverse: { viewModel.sendSkiPlanAction("reverse") },
            onClear: { viewModel.sendSkiPlanAction("clear") },
            onSave: { viewModel.saveCurrentSkiPlan() },
            onClose: {
                viewModel.setPlanMode(.browse)
                viewModel.showSkiPlanPanel = false
            }
        )
    }

    /// Panels that sit on the bottom edge: the portrait ski plan sheet (full width, into the
    /// bottom safe area). Its top edge is what `bottom` reports.
    private func bottomLayer(layout: MapPanelLayout) -> some View {
        let showPlanSheet = viewModel.showSkiPlanPanel && !layout.usesSidePlan
        let planMax = layout.screenHeight * (dynamicTypeSize.isAccessibilitySize ? 0.6 : 0.8)
        return VStack(spacing: 0) {
            Spacer(minLength: 0)
            if showPlanSheet {
                // The clear box only proposes the height cap; the panel hugs its content at
                // the bottom and is measured on itself, so `bottom` is the real panel height.
                Color.clear
                    .frame(height: planMax)
                    .allowsHitTesting(false)
                    .overlay(alignment: .bottom) {
                        skiPlanPanel(placement: .bottom)
                            .background(BottomChromeReporter())
                    }
                    .transition(reduceMotion ? .opacity : .move(edge: .bottom))
            }
        }
    }

    /// Landscape and iPad: the ski plan is a floating left card, so it reports no `bottom`
    /// (the sheet is still hidden through pushSheetMode).
    @ViewBuilder
    private func sideLayer(layout: MapPanelLayout, overlayMinY: CGFloat) -> some View {
        if viewModel.showSkiPlanPanel && layout.usesSidePlan {
            let belowButtons = ResortWebChrome.usesWebChrome
                ? layout.webSosTop + layout.webSosSize + GS.Space.s8
                : 0
            let belowTop = max(0, topChromeBottom - overlayMinY + GS.Space.s8)
            // Landscape: MAP-SPEC left card top (68). iPad: also below the hint when it shows.
            let top = layout.isLandscape && ResortWebChrome.usesWebChrome
                ? max(belowButtons, max(0, 68 - layout.insets.top))
                : max(belowButtons, belowTop)
            HStack(spacing: 0) {
                skiPlanPanel(placement: .side)
                    .frame(width: layout.sidePlanWidth)
                    .frame(maxHeight: .infinity, alignment: .top)
                Spacer(minLength: 0)
            }
            .padding(.leading, GS.Space.s12)
            .padding(.top, top)
            .padding(.bottom, max(0, 12 - layout.insets.bottom))
            .transition(reduceMotion ? .opacity : .move(edge: .leading))
        }
    }

}

/// Geometry shared by the panels over the 3D map (MAP-SPEC: landscape when the screen is
/// shorter than 500; iPad = regular width).
private struct MapPanelLayout {
    let size: CGSize
    let insets: EdgeInsets
    let regularWidth: Bool

    init(proxy: GeometryProxy, regularWidth: Bool) {
        size = proxy.size
        insets = proxy.safeAreaInsets
        self.regularWidth = regularWidth
    }

    var screenHeight: CGFloat { size.height + insets.top + insets.bottom }
    var screenWidth: CGFloat { size.width + insets.leading + insets.trailing }
    var isLandscape: Bool { screenHeight < 500 }
    /// False in the first layout pass of the cover, before it has a real size.
    var isMeasured: Bool { screenHeight >= 200 && screenWidth >= 200 }
    var isPad: Bool { regularWidth && !isLandscape }
    /// The ski plan becomes a left card in landscape and on iPad (NATIVE-SCREENS 9.2).
    var usesSidePlan: Bool { isLandscape || regularWidth }
    var sidePlanWidth: CGFloat {
        isPad ? min(GS.Size.sidePanelWidth, size.width - 2 * GS.Space.s12)
              : min(GS.Size.sidePanelWidth, screenWidth * 0.46)
    }
    /// Web-chrome fallback SOS: 48 on very short landscape screens, otherwise 56.
    var webSosSize: CGFloat { isLandscape && screenHeight < 390 ? GS.Size.tapMin : GS.Size.sos }
    /// Inside the safe area: 0 in portrait, 12 from the screen top in landscape.
    var webSosTop: CGFloat { isLandscape ? max(0, 12 - insets.top) : 0 }
}

/// Native back and SOS shown while the page has not drawn its own, or has stopped responding.
private struct ResortFallbackChrome: View {
    @ObservedObject var pool: WebViewPool
    let backTitle: String
    let sosLabel: String
    let sosSize: CGFloat
    let backTop: CGFloat
    let sosTop: CGFloat
    let side: CGFloat
    let onBack: () -> Void
    let onSos: () -> Void

    var body: some View {
        if !pool.resortChromeReady || !pool.resortPageResponsive {
            HStack(alignment: .top, spacing: 0) {
                GSBackButton(title: backTitle, action: onBack)
                    .padding(.top, backTop)
                Spacer(minLength: GS.Space.s8)
                GSSosButton(size: sosSize, accessibilityLabel: sosLabel, action: onSos)
                    .padding(.top, sosTop)
            }
            .padding(.horizontal, side)
            .frame(maxWidth: .infinity, alignment: .top)
        }
    }
}

/// Bottom edge of the native top panel over the 3D map, in window coordinates.
private struct TopChromeKey: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = max(value, nextValue())
    }
}

/// Reports the top edge of the bottom panel it is attached to as a background.
private struct BottomChromeReporter: View {
    var body: some View {
        GeometryReader { panel in
            Color.clear.preference(key: BottomChromeKey.self, value: panel.frame(in: .global).minY)
        }
    }
}

/// Top edge of the native bottom panel (ski plan, replay controls), in window coordinates.
/// Infinity when there is no panel.
private struct BottomChromeKey: PreferenceKey {
    static let defaultValue: CGFloat = .infinity
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = min(value, nextValue())
    }
}
