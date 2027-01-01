import SwiftUI

@main
struct SkiResort3DApp: App {
    @StateObject private var viewModel = MainViewModel()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(viewModel)
                .background(KeyboardDismissOnTap())
                .onOpenURL { url in
                    viewModel.handleIncomingURL(url)
                }
        }
    }
}
