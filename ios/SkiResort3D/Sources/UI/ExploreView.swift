import SwiftUI

struct ExploreView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

    var body: some View {
        let lang = viewModel.settingsStore.settings.language.resolvedCode
        let units = viewModel.settingsStore.settings.unitSystem
        let s = viewModel.strings
        let url = PackRepository.buildWebAssetURL(view: .explore, localeCode: lang)

        ZStack(alignment: .top) {
            PooledSkiResortWebView(
                slot: .explore,
                pool: viewModel.webViewPool,
                url: url,
                callbacks: WebHostCallbacks(
                    onRequestOpenResort: { id, from in
                        viewModel.openResort(id: id, from: from)
                    },
                    onRequestOpenPortal: {
                        viewModel.selectedTab = .resorts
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
                    }
                )
            )

            if viewModel.navigationState.isActive {
                GeometryReader { proxy in
                    exploreHint(proxy: proxy, units: units, strings: s)
                }
            }
        }
    }

    /// EX7 / NATIVE-SCREENS 10.2 (Explore): portrait sT+8 with 16 sides; landscape top 8,
    /// centered, width min(420, width − sL − sR − 24), collapsed by default; iPad sT+8,
    /// width 420, 16 from the right (the web search box is top-left).
    private func exploreHint(proxy: GeometryProxy, units: UnitSystem, strings s: AppStrings) -> some View {
        let insets = proxy.safeAreaInsets
        let screenHeight = proxy.size.height + insets.top + insets.bottom
        let isLandscape = screenHeight < 500
        let isPad = horizontalSizeClass == .regular && !isLandscape
        let hud = NavigationHudView(
            navState: viewModel.navigationState,
            units: units,
            strings: s,
            startsCollapsed: isLandscape,
            onNextWaypoint: { viewModel.advanceNavigationWaypoint() },
            onStop: { viewModel.stopNavigation() }
        )
        return Group {
            if isLandscape {
                hud
                    .frame(width: min(420, max(0, proxy.size.width - GS.Space.s24)))
                    .frame(maxWidth: .infinity)
                    .padding(.top, max(0, GS.Space.s8 - insets.top))
            } else if isPad {
                hud
                    .frame(width: min(420, proxy.size.width - 2 * GS.Space.s16))
                    .frame(maxWidth: .infinity, alignment: .trailing)
                    .padding(.trailing, GS.Space.s16)
                    .padding(.top, GS.Space.s8)
            } else {
                hud
                    .padding(.horizontal, GS.Space.s16)
                    .padding(.top, GS.Space.s8)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
}
