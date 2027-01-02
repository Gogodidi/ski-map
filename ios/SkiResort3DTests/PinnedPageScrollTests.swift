import UIKit
import XCTest
@testable import SkiResort3D

@MainActor
final class PinnedPageScrollTests: XCTestCase {
    private let pin = PinnedPageScroll()

    private final class ZoomedScrollView: UIScrollView {
        override var zoomScale: CGFloat {
            get { 2 }
            set { }
        }
    }

    private func prepare(_ view: UIScrollView) -> UIScrollView {
        view.frame = CGRect(x: 0, y: 0, width: 390, height: 844)
        view.contentSize = CGSize(width: 390, height: 1400)
        view.delegate = pin
        return view
    }

    func testPageStaysPutWhenTheKeyboardScrollsIt() {
        let view = prepare(UIScrollView())
        view.contentOffset = CGPoint(x: 0, y: 195)
        XCTAssertEqual(view.contentOffset, .zero)
    }

    func testZoomedPageCanBeMoved() {
        let view = prepare(ZoomedScrollView())
        view.contentOffset = CGPoint(x: 0, y: 195)
        XCTAssertEqual(view.contentOffset.y, 195)
    }
}
