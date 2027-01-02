import SwiftUI

@main
struct SkiResort3DApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var viewModel = MainViewModel(teamBackend: .shared)
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            ContentView()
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
