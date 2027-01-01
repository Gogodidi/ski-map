import SwiftUI
import UIKit
import ImageIO

/// Loads the bundled 3D overview picture (`WebAssets/resorts/3d/<id>-overview.webp`, 1280×694)
/// downsampled to the size it is shown at (DESIGN section 8). Never decodes the full image.
enum ResortOverviewImageLoader {
    static let sourceWidth: CGFloat = 1280
    static let sourceHeight: CGFloat = 694

    /// Relative path of the overview picture inside the app bundle (same as the catalog's `imagePath` for all 82 resorts).
    static func relativePath(for resort: ResortItem) -> String {
        "WebAssets/resorts/3d/\(resort.id)-overview.webp"
    }

    /// File URL of the picture, or nil when it is missing (WebAssets is optional in the build) or the path
    /// escapes the bundle. Touches the file system, so call it off the main thread.
    static func fileURL(relativePath: String, bundle: Bundle = .main) -> URL? {
        guard let root = bundle.resourceURL?.standardizedFileURL else { return nil }
        let url = root.appendingPathComponent(relativePath).standardizedFileURL
        guard url.path.hasPrefix(root.path + "/") else { return nil }
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    /// Longest side in pixels needed to cover a `width`×`height` pt frame with aspect fill,
    /// capped at the source width. Returns 0 for an empty frame.
    static func maxPixelSize(width: CGFloat, height: CGFloat, scale: CGFloat) -> Int {
        guard width > 0, height > 0, scale > 0 else { return 0 }
        let coverWidth = max(width, height * sourceWidth / sourceHeight)
        return Int(min(sourceWidth, (coverWidth * scale).rounded(.up)))
    }

    /// ImageIO thumbnail decode: no cache on the source, decoded immediately at the requested size.
    static func decode(url: URL, maxPixelSize: Int) -> CGImage? {
        guard maxPixelSize > 0 else { return nil }
        let sourceOptions = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let source = CGImageSourceCreateWithURL(url as CFURL, sourceOptions) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceShouldCache: false,
            kCGImageSourceThumbnailMaxPixelSize: maxPixelSize,
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    }
}

/// Overview picture that fills its frame (aspect fill, clipped). Decodes on a background thread,
/// drops the bitmap when it leaves the screen or while `isSuspended` (3D map open), and shows the
/// `mountain.2` placeholder while loading or when the file is missing. Hidden from VoiceOver.
struct ResortOverviewImage: View {
    let resort: ResortItem
    var isSuspended = false

    @Environment(\.displayScale) private var displayScale
    @State private var image: UIImage?

    private struct LoadKey: Equatable {
        let path: String
        let pixels: Int
        let suspended: Bool
    }

    var body: some View {
        GeometryReader { geo in
            let key = LoadKey(
                path: ResortOverviewImageLoader.relativePath(for: resort),
                pixels: ResortOverviewImageLoader.maxPixelSize(
                    width: geo.size.width,
                    height: geo.size.height,
                    scale: displayScale
                ),
                suspended: isSuspended
            )
            ZStack {
                GS.Color.surface2
                Image(systemName: "mountain.2")
                    .font(.system(size: GS.Size.iconLg))
                    .foregroundColor(GS.Color.text3)
                if let image {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFill()
                        .frame(width: geo.size.width, height: geo.size.height)
                        .clipped()
                }
            }
            .frame(width: geo.size.width, height: geo.size.height)
            .clipped()
            .task(id: key) {
                await load(key)
            }
        }
        .onDisappear {
            image = nil
        }
        .accessibilityHidden(true)
    }

    private func load(_ key: LoadKey) async {
        guard !key.suspended, key.pixels > 0 else {
            image = nil
            return
        }
        let path = key.path
        let pixels = key.pixels
        let decoded = await Task.detached(priority: .userInitiated) { () -> UIImage? in
            guard let url = ResortOverviewImageLoader.fileURL(relativePath: path),
                  let cgImage = ResortOverviewImageLoader.decode(url: url, maxPixelSize: pixels) else { return nil }
            return UIImage(cgImage: cgImage)
        }.value
        guard !Task.isCancelled else { return }
        image = decoded
    }
}
