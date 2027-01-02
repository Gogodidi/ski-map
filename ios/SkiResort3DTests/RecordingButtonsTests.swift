import SwiftUI
import XCTest
@testable import SkiResort3D

@MainActor
final class RecordingButtonsTests: XCTestCase {
    private func measure(width: CGFloat, code: String, type: DynamicTypeSize = .large) -> CGSize {
        let view = RecordingButtons(isRecording: true, strings: AppStrings(code: code), onPauseOrResume: {}, onStop: {})
            .environment(\.dynamicTypeSize, type)
        return UIHostingController(rootView: view).sizeThatFits(in: CGSize(width: width, height: 2_000))
    }

    /// 311 and 348 points are what the card leaves on an iPhone SE and an iPhone 17.
    func testBothNamesKeepOneLineSideBySide() {
        for code in ["zh-TW", "ja", "en"] {
            for width in [311, 348] as [CGFloat] {
                let size = measure(width: width, code: code)
                XCTAssertEqual(size.height, GS.Size.tapMin, accuracy: 1, "\(code) \(width)")
                XCTAssertLessThanOrEqual(size.width, width, "\(code) \(width)")
            }
        }
    }

    func testLargestTextStacksInsideTheCard() {
        for code in ["zh-TW", "ja", "en"] {
            let size = measure(width: 311, code: code, type: .accessibility5)
            XCTAssertGreaterThan(size.height, 2 * GS.Size.tapMin, code)
            XCTAssertLessThanOrEqual(size.width, 311, code)
        }
    }

    /// The names were laid out without any width once: the buttons had room, but showed only their icons.
    func testNamesAreDrawn() throws {
        for width in [311, 348] as [CGFloat] {
            let widths = try [true, false].map { recording -> Int in
                let view = RecordingButtons(isRecording: recording, strings: AppStrings(code: "zh-TW"), onPauseOrResume: {}, onStop: {})
                    .frame(width: width)
                    .environment(\.colorScheme, .light)
                let renderer = ImageRenderer(content: view)
                let image = try XCTUnwrap(renderer.cgImage)
                return redColumns(of: image)
            }
            // Five characters and an icon; the icon alone is under 20 points wide
            XCTAssertGreaterThan(widths.min() ?? 0, 70, "\(width)")
        }
    }

    /// Columns with the red of the stop button's icon and name.
    private func redColumns(of image: CGImage) -> Int {
        let width = image.width, height = image.height
        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        let context = CGContext(
            data: &pixels, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        )
        context?.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        return (0..<width).filter { x in
            (0..<height).contains { y in
                let i = (y * width + x) * 4
                return pixels[i + 3] > 200 && Int(pixels[i]) > Int(pixels[i + 1]) + 80 && Int(pixels[i]) > Int(pixels[i + 2]) + 80
            }
        }.count
    }
}
