import PhotosUI
import SwiftUI

/// SOS, safety watch, AR, downloads, sharing and the photo picker, presented from the screen in front.
///
/// The 3D map is a full-screen cover over the tabs. A view that already presents a cover cannot
/// present a sheet as well, so the tabs must not own these while the map is open: SOS would not appear.
/// Attach this to both screens, with `isFront` true for exactly one of them.
struct ActionPresentations: ViewModifier {
    @EnvironmentObject private var viewModel: MainViewModel
    @State private var pickedPhotoItem: PhotosPickerItem?
    let isFront: Bool

    func body(content: Content) -> some View {
        content
            .modifier(MeetupPresentations(
                flow: viewModel.meetupFlow,
                center: viewModel.teamBackend.meetups,
                backend: viewModel.teamBackend,
                isFront: isFront
            ))
            .sheet(item: pendingPack) { resort in
                PackDownloadSheet(resort: resort)
                    .environmentObject(viewModel)
            }
            .sheet(isPresented: whenFront($viewModel.showSosSheet)) {
                SosSheet()
                    .environmentObject(viewModel)
            }
            .sheet(isPresented: whenFront($viewModel.showWatchSheet)) {
                WatchSessionSheet()
                    .environmentObject(viewModel)
            }
            .fullScreenCover(isPresented: whenFront($viewModel.showArPeakFinder)) {
                ArPeakFinderView()
                    .environmentObject(viewModel)
            }
            .sheet(isPresented: sharing) {
                if let items = viewModel.shareExportItems {
                    ActivityShareSheet(items: items)
                }
            }
            .photosPicker(
                isPresented: whenFront($viewModel.showReliveMediaPicker),
                selection: $pickedPhotoItem,
                matching: .any(of: [.images, .videos])
            )
            .onChange(of: pickedPhotoItem) { newItem in
                guard let newItem else { return }
                let isVideo = newItem.supportedContentTypes.contains { $0.conforms(to: .movie) }
                let ext = isVideo ? "mp4" : "jpg"
                let kind = isVideo ? "video" : "photo"
                let filename = "relive-\(Int64(Date().timeIntervalSince1970 * 1000)).\(ext)"
                Task {
                    if let data = try? await newItem.loadTransferable(type: Data.self) {
                        viewModel.handlePickedReliveMedia(data: data, filename: filename, kind: kind)
                    }
                    pickedPhotoItem = nil
                }
            }
    }

    private func whenFront(_ flag: Binding<Bool>) -> Binding<Bool> {
        Binding(
            get: { isFront && flag.wrappedValue },
            set: { if isFront { flag.wrappedValue = $0 } }
        )
    }

    private var pendingPack: Binding<ResortItem?> {
        Binding(
            get: { isFront ? viewModel.pendingPackPrompt : nil },
            set: { if isFront { viewModel.pendingPackPrompt = $0 } }
        )
    }

    private var sharing: Binding<Bool> {
        Binding(
            get: { isFront && viewModel.shareExportItems != nil },
            set: { if isFront, !$0 { viewModel.shareExportItems = nil } }
        )
    }
}
