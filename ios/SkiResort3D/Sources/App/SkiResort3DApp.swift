import SwiftUI

@main
struct SkiResort3DApp: App {
    @StateObject private var viewModel = MainViewModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            Group {
                if viewModel.profileSetupOpen {
                    ProfileSetupView(profile: viewModel.teamBackend.profile, strings: viewModel.strings) { profile in
                        withAnimation { viewModel.finishProfileSetup(profile) }
                    }
                } else {
                    ContentView()
                }
            }
                .environmentObject(viewModel)
                .background(KeyboardDismissOnTap())
                .onOpenURL { url in
                    viewModel.handleIncomingURL(url)
                }
                .onAppear { viewModel.teamBackend.setForeground(true) }
                .task { await viewModel.watchSessionManager.checkReminder(strings: viewModel.strings) }
                .onChange(of: scenePhase) { phase in
                    if phase != .inactive { viewModel.teamBackend.setForeground(phase == .active) }
                    if phase == .active { Task { await viewModel.watchSessionManager.checkReminder(strings: viewModel.strings) } }
                }
        }
    }
}
