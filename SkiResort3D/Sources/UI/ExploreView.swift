import SwiftUI

struct ExploreView: View {
    @EnvironmentObject private var viewModel: MainViewModel

    var body: some View {
        let lang = viewModel.settingsStore.settings.language.resolvedCode
        let url = PackRepository.buildWebAssetURL(view: .explore, localeCode: lang)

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
                }
            )
        )
        .ignoresSafeArea(edges: .top)
    }
}
