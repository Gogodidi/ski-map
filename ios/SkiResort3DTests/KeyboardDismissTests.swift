import UIKit
import WebKit
import XCTest
@testable import SkiResort3D

@MainActor
final class KeyboardDismissTests: XCTestCase {
    func testTapOutsideAFieldDismisses() {
        XCTAssertTrue(KeyboardDismissOnTap.shouldDismiss(touching: UIView()))
        XCTAssertTrue(KeyboardDismissOnTap.shouldDismiss(touching: UIButton()))
        XCTAssertTrue(KeyboardDismissOnTap.shouldDismiss(touching: nil))
    }

    func testTapOnAFieldOrWebPageKeepsTheKeyboard() {
        let field = UITextField()
        let inner = UIView()
        field.addSubview(inner)
        XCTAssertFalse(KeyboardDismissOnTap.shouldDismiss(touching: field))
        XCTAssertFalse(KeyboardDismissOnTap.shouldDismiss(touching: inner))
        XCTAssertFalse(KeyboardDismissOnTap.shouldDismiss(touching: UITextView()))
        XCTAssertFalse(KeyboardDismissOnTap.shouldDismiss(touching: WKWebView()))
    }
}
