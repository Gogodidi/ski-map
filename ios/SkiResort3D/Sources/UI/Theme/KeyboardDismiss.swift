import SwiftUI
import UIKit
import WebKit

/// Tapping anywhere outside a text field puts the keyboard away, on every screen and sheet.
/// Without it a field inside a ScrollView can leave the keyboard over the tab bar with no way out.
struct KeyboardDismissOnTap: UIViewRepresentable {
    func makeUIView(context: Context) -> UIView { InstallerView() }
    func updateUIView(_ uiView: UIView, context: Context) {}

    /// A tap on a text field keeps the keyboard; a web page handles its own fields.
    static func shouldDismiss(touching view: UIView?) -> Bool {
        var current = view
        while let candidate = current {
            if candidate is UITextInput || candidate is WKWebView { return false }
            current = candidate.superview
        }
        return true
    }

    private final class InstallerView: UIView, UIGestureRecognizerDelegate {
        private var installed: UITapGestureRecognizer?

        override init(frame: CGRect) {
            super.init(frame: frame)
            isUserInteractionEnabled = false
        }

        required init?(coder: NSCoder) { nil }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            if let installed {
                installed.view?.removeGestureRecognizer(installed)
                self.installed = nil
            }
            guard let window else { return }
            let tap = UITapGestureRecognizer(target: self, action: #selector(dismissKeyboard))
            tap.cancelsTouchesInView = false // The tapped button still gets its tap.
            tap.delaysTouchesEnded = false
            tap.delegate = self
            window.addGestureRecognizer(tap)
            installed = tap
        }

        @objc private func dismissKeyboard(_ tap: UITapGestureRecognizer) {
            // After the tapped control has reacted: closing first would move it away from the finger.
            let window = tap.view
            DispatchQueue.main.async { window?.endEditing(true) }
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
            KeyboardDismissOnTap.shouldDismiss(touching: touch.view)
        }

        func gestureRecognizer(
            _ gestureRecognizer: UIGestureRecognizer,
            shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
        ) -> Bool { true }
    }
}
