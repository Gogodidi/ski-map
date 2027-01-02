import Foundation
import WebKit

/// Reads the stays that the map keeps in its page storage, without opening the map. Before 1.4.0 only the map knew them.
@MainActor
final class MapStayReader: NSObject, WKNavigationDelegate, WKURLSchemeHandler {
    private static let script = """
    JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith('ski3d.stay.v1.')).map(k => [k.slice(14), localStorage.getItem(k)])))
    """

    private var done: CheckedContinuation<[String: String]?, Never>?

    /// - Returns: by resort, as the map would have told it; nil when the storage could not be read
    static func read() async -> [String: String]? {
        let reader = MapStayReader()
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(reader, forURLScheme: PackRepository.assetScheme)
        let page = WKWebView(frame: .zero, configuration: config)
        page.navigationDelegate = reader
        return await withCheckedContinuation { done in
            reader.done = done
            page.load(URLRequest(url: PackRepository.buildWebAssetURL(view: .explore)))
        }
    }

    private func finish(_ stays: [String: String]?) {
        done?.resume(returning: stays)
        done = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript(Self.script) { result, _ in
            let data = (result as? String).map { Data($0.utf8) }
            self.finish(data.flatMap { try? JSONDecoder().decode([String: String].self, from: $0) })
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { finish(nil) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { finish(nil) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { finish(nil) }

    /// An empty page at the map's address sees the same storage.
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let page = Data("<!doctype html>".utf8)
        task.didReceive(URLResponse(url: url, mimeType: "text/html", expectedContentLength: page.count, textEncodingName: "utf-8"))
        task.didReceive(page)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
