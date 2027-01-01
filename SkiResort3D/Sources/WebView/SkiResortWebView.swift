import SwiftUI
import WebKit

enum WebSlot {
    case explore
    case resort
}

/// Decides what to do after iOS ends a map's web process: reload twice, then show a message.
struct WebProcessRecovery {
    static let maxReloads = 2
    static let window: TimeInterval = 120

    private var reloads: [Date] = []
    private(set) var hasGivenUp = false

    mutating func shouldReload(at now: Date) -> Bool {
        reloads.removeAll { now.timeIntervalSince($0) > Self.window }
        guard reloads.count < Self.maxReloads else {
            hasGivenUp = true
            return false
        }
        reloads.append(now)
        hasGivenUp = false
        return true
    }

    static func failureHTML(retry url: URL) -> String {
        let lang = URLComponents(url: url, resolvingAgainstBaseURL: false)?
            .queryItems?.first { $0.name == "lang" }?.value ?? "zh-TW"
        let text: (title: String, body: String, button: String)
        if lang.hasPrefix("zh") {
            text = ("地圖無法載入", "手機記憶體不足，地圖已停止。請關閉其他 App 後再試一次。", "重新載入")
        } else if lang.hasPrefix("ja") {
            text = ("地図を読み込めません", "メモリが不足したため、地図が停止しました。ほかのアプリを閉じてから、もう一度お試しください。", "再読み込み")
        } else {
            text = ("The map couldn't load", "Your iPhone ran low on memory and stopped the map. Close other apps, then try again.", "Reload")
        }
        let href = url.absoluteString.replacingOccurrences(of: "&", with: "&amp;")
        return """
        <!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <style>:root{color-scheme:light dark}body{font:-apple-system-body;margin:0;min-height:100vh;display:flex;\
        flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 32px;box-sizing:border-box}\
        h1{font:-apple-system-title2;font-weight:700;margin:0 0 8px}p{margin:0 0 24px;opacity:.7}\
        a{background:#0a84ff;color:#fff;text-decoration:none;padding:12px 24px;border-radius:12px}</style>
        <h1>\(text.title)</h1><p>\(text.body)</p><a href="\(href)">\(text.button)</a>
        """
    }
}

/// Maintains persistent WKWebView instances for Explore (MapLibre) and Resort (Three.js 3D) tabs.
@MainActor
final class WebViewPool: NSObject, WKNavigationDelegate {
    private var exploreWebView: WKWebView?
    private var exploreBridge = WebViewBridgeHandler()
    private var exploreURL: URL?

    private var resortWebView: WKWebView?
    private var resortBridge = WebViewBridgeHandler()
    private var resortURL: URL?

    var pendingReplayTrack: ReplayTrackPayload?
    var pendingMultiReplay: BridgeMultiReplayPayload?
    var pendingNavRoute: BridgeNavOverlayPayload?
    var pendingTeammates: [BridgeTeammatePayload] = []
    var pendingWatchActive = false
    private var resortTopChrome: CGFloat = 0
    private var recovery: [WebSlot: WebProcessRecovery] = [.explore: .init(), .resort: .init()]
    var onPageFinished: ((WebSlot) -> Void)?

    func acquire(slot: WebSlot, url: URL, callbacks: WebHostCallbacks) -> WKWebView {
        switch slot {
        case .explore:
            exploreBridge.callbacks = callbacks
            if let existing = exploreWebView {
                if exploreURL != url {
                    exploreURL = url
                    existing.load(URLRequest(url: url))
                }
                return existing
            }
            let wv = makeWebView(bridge: exploreBridge)
            exploreWebView = wv
            exploreURL = url
            wv.load(URLRequest(url: url))
            return wv

        case .resort:
            resortBridge.callbacks = callbacks
            if let existing = resortWebView {
                if resortURL != url {
                    resortURL = url
                    existing.load(URLRequest(url: url))
                }
                return existing
            }
            let wv = makeWebView(bridge: resortBridge)
            resortWebView = wv
            resortURL = url
            wv.load(URLRequest(url: url))
            return wv
        }
    }

    /// Call when a screen opens again, so a map that gave up earlier gets a fresh start.
    func retryIfFailed(slot: WebSlot) {
        guard recovery[slot]?.hasGivenUp == true else { return }
        recovery[slot] = WebProcessRecovery()
        if let wv = slot == .explore ? exploreWebView : resortWebView,
           let url = slot == .explore ? exploreURL : resortURL {
            wv.load(URLRequest(url: url))
        }
    }

    /// iOS ends the web content process when it uses too much memory. Without this the map
    /// stays blank, with no message.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        let slot: WebSlot = webView === exploreWebView ? .explore : .resort
        guard let url = slot == .explore ? exploreURL : resortURL else { return }
        if recovery[slot]?.shouldReload(at: Date()) == true {
            webView.load(URLRequest(url: url))
        } else {
            webView.loadHTMLString(WebProcessRecovery.failureHTML(retry: url), baseURL: nil)
        }
    }

    func updateLocation(_ location: BridgeLocationPayload?, slot: WebSlot? = nil) {
        if slot == nil || slot == .explore, let wv = exploreWebView {
            WebViewBridgeHandler.pushUserLocation(location, to: wv)
        }
        if slot == nil || slot == .resort, let wv = resortWebView {
            WebViewBridgeHandler.pushUserLocation(location, to: wv)
        }
    }

    func pushReplay(_ payload: ReplayTrackPayload?) {
        pendingReplayTrack = payload
        if let wv = resortWebView {
            WebViewBridgeHandler.pushReplayTrack(payload, to: wv)
        }
    }

    func controlReplay(action: String, value: Double? = nil) {
        if let wv = resortWebView {
            WebViewBridgeHandler.sendReplayCommand(action: action, value: value, to: wv)
        }
    }

    func pushTeammates(_ list: [BridgeTeammatePayload]) {
        pendingTeammates = list
        if let wv = exploreWebView { WebViewBridgeHandler.pushTeammates(list, to: wv) }
        if let wv = resortWebView { WebViewBridgeHandler.pushTeammates(list, to: wv) }
    }

    func pushMultiReplay(_ payload: BridgeMultiReplayPayload?) {
        pendingMultiReplay = payload
        if let wv = resortWebView { WebViewBridgeHandler.pushMultiReplay(payload, to: wv) }
    }

    func pushNavigationRoute(_ route: BridgeNavOverlayPayload?) {
        pendingNavRoute = route
        if let wv = exploreWebView { WebViewBridgeHandler.pushNavigationRoute(route, to: wv) }
        if let wv = resortWebView { WebViewBridgeHandler.pushNavigationRoute(route, to: wv) }
    }

    func pushWatchActive(_ active: Bool) {
        pendingWatchActive = active
        if let wv = exploreWebView { WebViewBridgeHandler.pushWatchActive(active, to: wv) }
        if let wv = resortWebView { WebViewBridgeHandler.pushWatchActive(active, to: wv) }
    }

    func pushResortTopChrome(_ bottom: CGFloat) {
        guard bottom != resortTopChrome else { return }
        resortTopChrome = bottom
        if let wv = resortWebView { WebViewBridgeHandler.pushTopChrome(bottom, to: wv) }
    }

    func setPlanInteractionMode(_ mode: PlanInteractionMode) {
        if let wv = resortWebView { WebViewBridgeHandler.setPlanInteractionMode(mode, to: wv) }
    }

    func sendSkiPlanAction(_ action: String) {
        if let wv = resortWebView { WebViewBridgeHandler.sendSkiPlanAction(action, to: wv) }
    }

    func pushPickedReliveMedia(url: String, kind: String, filename: String) {
        if let wv = exploreWebView {
            WebViewBridgeHandler.pushPickedReliveMedia(url: url, kind: kind, filename: filename, to: wv)
        }
        if let wv = resortWebView {
            WebViewBridgeHandler.pushPickedReliveMedia(url: url, kind: kind, filename: filename, to: wv)
        }
    }

    private func makeWebView(bridge: WebViewBridgeHandler) -> WKWebView {
        let controller = WKUserContentController()
        let shim = WKUserScript(
            source: WebViewBridgeHandler.androidHostShimScript,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        controller.addUserScript(shim)
        controller.add(bridge, name: WebViewBridgeHandler.handlerName)

        let config = WKWebViewConfiguration()
        config.userContentController = controller
        config.setURLSchemeHandler(AssetSchemeHandler(), forURLScheme: PackRepository.assetScheme)
        config.allowsInlineMediaPlayback = true
        config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        if #available(iOS 16.4, *) {
            webView.isInspectable = true
        }
        #endif
        return webView
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        WebViewBridgeHandler.pushTeammates(pendingTeammates, to: webView)
        WebViewBridgeHandler.pushNavigationRoute(pendingNavRoute, to: webView)
        WebViewBridgeHandler.pushWatchActive(pendingWatchActive, to: webView)
        if webView === exploreWebView {
            onPageFinished?(.explore)
        } else if webView === resortWebView {
            WebViewBridgeHandler.pushTopChrome(resortTopChrome, to: webView)
            if let replay = pendingReplayTrack {
                WebViewBridgeHandler.pushReplayTrack(replay, to: webView)
            }
            if let multi = pendingMultiReplay {
                WebViewBridgeHandler.pushMultiReplay(multi, to: webView)
            }
            onPageFinished?(.resort)
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }
        let scheme = url.scheme?.lowercased()
        if scheme == PackRepository.assetScheme || scheme == "about" || scheme == "blob" || scheme == "data" {
            decisionHandler(.allow)
            return
        }
        if scheme == "http" || scheme == "https" {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }
}

struct PooledSkiResortWebView: UIViewRepresentable {
    let slot: WebSlot
    let pool: WebViewPool
    let url: URL
    let callbacks: WebHostCallbacks

    func makeUIView(context: Context) -> UIView {
        let container = UIView()
        pool.retryIfFailed(slot: slot)
        let wv = pool.acquire(slot: slot, url: url, callbacks: callbacks)
        attach(wv, to: container)
        return container
    }

    func updateUIView(_ uiView: UIView, context: Context) {
        let wv = pool.acquire(slot: slot, url: url, callbacks: callbacks)
        if wv.superview !== uiView {
            attach(wv, to: uiView)
        }
    }

    private func attach(_ webView: WKWebView, to container: UIView) {
        webView.removeFromSuperview()
        webView.translatesAutoresizingMaskIntoConstraints = false
        container.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            webView.topAnchor.constraint(equalTo: container.topAnchor),
            webView.bottomAnchor.constraint(equalTo: container.bottomAnchor),
        ])
    }
}
