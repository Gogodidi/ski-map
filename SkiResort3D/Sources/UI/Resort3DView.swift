import SwiftUI

struct Resort3DView: View {
    @EnvironmentObject private var viewModel: MainViewModel
    let session: ActiveResortSession
    @State private var isPlayingReplay = true
    @State private var replayRate: Double = 1.0

    var body: some View {
        let lang = viewModel.settingsStore.settings.language.resolvedCode
        let s = viewModel.strings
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
                callbacks: WebHostCallbacks(
                    onRequestOpenResort: { id, from in
                        viewModel.openResort(id: id, from: from)
                    },
                    onRequestOpenExplore: {
                        viewModel.activeResortSession = nil
                        viewModel.selectedTab = .explore
                    },
                    onRequestOpenPortal: {
                        viewModel.activeResortSession = nil
                        viewModel.selectedTab = .resorts
                    },
                    onCloseReplay: {
                        viewModel.webViewPool.pushReplay(nil)
                    }
                )
            )
            .ignoresSafeArea()

            VStack {
                HStack(spacing: 12) {
                    Button {
                        viewModel.activeResortSession = nil
                    } label: {
                        Label(s.back, systemImage: "chevron.left")
                            .font(.subheadline.weight(.semibold))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                            .background(.ultraThinMaterial)
                            .clipShape(Capsule())
                    }

                    Text(session.resort.localizedName(for: lang))
                        .font(.subheadline.weight(.bold))
                        .lineLimit(1)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(.ultraThinMaterial)
                        .clipShape(Capsule())

                    Spacer()

                    Image(systemName: viewModel.locationManager.userLocation != nil ? "location.fill" : "location.slash")
                        .font(.subheadline)
                        .foregroundColor(viewModel.locationManager.userLocation != nil ? .green : .secondary)
                        .padding(8)
                        .background(.ultraThinMaterial)
                        .clipShape(Circle())
                }
                .padding(.horizontal, 12)
                .padding(.top, 8)

                Spacer()

                if session.replayTrack != nil {
                    HStack(spacing: 20) {
                        Button {
                            isPlayingReplay.toggle()
                            viewModel.webViewPool.controlReplay(action: isPlayingReplay ? "play" : "pause")
                        } label: {
                            Image(systemName: isPlayingReplay ? "pause.fill" : "play.fill")
                                .font(.title3)
                        }

                        Button {
                            replayRate = replayRate >= 4.0 ? 1.0 : replayRate * 2.0
                            viewModel.webViewPool.controlReplay(action: "rate", value: replayRate)
                        } label: {
                            Text("\(Int(replayRate))x")
                                .font(.subheadline.weight(.bold).monospacedDigit())
                        }

                        Button {
                            viewModel.webViewPool.pushReplay(nil)
                            viewModel.activeResortSession = nil
                        } label: {
                            Image(systemName: "xmark")
                                .font(.subheadline.weight(.bold))
                        }
                    }
                    .padding(.horizontal, 24)
                    .padding(.vertical, 12)
                    .background(.ultraThinMaterial)
                    .clipShape(Capsule())
                    .padding(.bottom, 24)
                }
            }
        }
    }
}
