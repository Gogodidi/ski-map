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

/// Notices a page that stopped responding while its process is still alive: one question at a
/// time, and no answer within `timeout` means the page's own buttons cannot be trusted.
struct WebPageHeartbeat {
    static let timeout: TimeInterval = 3

    private var askedAt: Date?
    private var question = 0
    private(set) var isResponsive = true

    /// Returns the number of a new question to send, or nil while one is still open.
    mutating func tick(at now: Date) -> Int? {
        if let askedAt {
            if now.timeIntervalSince(askedAt) >= Self.timeout { isResponsive = false }
            return nil
        }
        askedAt = now
        question += 1
        return question
    }

    mutating func answered(_ number: Int) {
        guard number == question else { return }
        askedAt = nil
        isResponsive = true
    }

    /// Forget the open question, for example after the app was in the background.
    mutating func restart() {
        askedAt = nil
        question += 1
    }
}

/// Keeps the 3D map page where it is while someone types. The page fills the screen and its drawer already
/// moves the field above the keyboard; iOS would also scroll the whole page up, and push the field, SOS and
/// back off the top of the screen.
final class PinnedPageScroll: NSObject, UIScrollViewDelegate {
    func scrollViewDidScroll(_ scrollView: UIScrollView) {
        // A page the rider zoomed in on can still be moved around
        guard scrollView.zoomScale < 1.01, scrollView.contentOffset != .zero else { return }
        scrollView.contentOffset = .zero
    }
}

/// Maintains persistent WKWebView instances for Explore (MapLibre) and Resort (Three.js 3D) tabs.
@MainActor
final class WebViewPool: NSObject, ObservableObject, WKNavigationDelegate {
    private var exploreWebView: WKWebView?
    private var exploreBridge = WebViewBridgeHandler()
    private var exploreURL: URL?

    private var resortWebView: WKWebView?
    private let resortScroll = PinnedPageScroll()
    private(set) var resortBridge = WebViewBridgeHandler()
    private var resortURL: URL?

    var pendingReplayTrack: ReplayTrackPayload?
    var pendingMultiReplay: BridgeMultiReplayPayload?
    var pendingNavRoute: BridgeNavOverlayPayload?
    var pendingTeammates: [BridgeTeammatePayload] = []
    var pendingWatchActive = false
    /// The app's copy of the planned routes, for a page that lost its own.
    var savedDayRoutes: () -> String? = { nil }
    /// Set before the map opens: what it then does first.
    var mapRequest: MapRequest?
    private var stays: [BridgeStayPayload] = []
    private var meetups: [BridgeMeetupPayload] = []
    private var team: BridgeTeamPayload?
    private var resortLayout = ResortChromeLayout.none
    /// One per web view: only the newest page load may receive the pending state.
    private var bridgeWaitTokens: [ObjectIdentifier: UUID] = [:]
    /// True while the resort page shows its own back and SOS buttons (bridge v2 onChromeReady).
    /// Goes back to false whenever a new page starts loading, the failure page is shown,
    /// or iOS ends the web process, so the native fallback buttons come back.
    @Published private(set) var resortChromeReady = false
    /// False while the resort page does not answer. The native back and SOS show then too.
    @Published private(set) var resortPageResponsive = true
    private var heartbeat = WebPageHeartbeat()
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
            var wrapped = callbacks
            wrapped.onChromeReady = { [weak self] ready in
                self?.setResortChromeReady(ready)
                callbacks.onChromeReady(ready)
            }
            resortBridge.callbacks = wrapped
            if let existing = resortWebView {
                if resortURL != url {
                    resortURL = url
                    resetResortChromeReadySoon()
                    existing.load(URLRequest(url: url))
                } else if !existing.isLoading {
                    sendMapRequest(to: existing)
                }
                return existing
            }
            let wv = makeWebView(bridge: resortBridge)
            wv.scrollView.delegate = resortScroll
            resortWebView = wv
            resortURL = url
            resetResortChromeReadySoon()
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
            if slot == .resort { resetResortChromeReadySoon() }
            wv.load(URLRequest(url: url))
        }
    }

    /// iOS ends the web content process when it uses too much memory. Without this the map
    /// stays blank, with no message.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        let slot: WebSlot = webView === exploreWebView ? .explore : .resort
        // The page and its buttons are gone; show the native back and SOS until it says otherwise.
        if slot == .resort { setResortChromeReady(false) }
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

    /// Photos make this large and positions change often, so it is sent only when it differs.
    func pushTeam(_ payload: BridgeTeamPayload?) {
        guard payload != team else { return }
        team = payload
        if let wv = resortWebView { WebViewBridgeHandler.pushTeam(payload, to: wv) }
    }

    func pushStays(_ list: [BridgeStayPayload]) {
        guard list != stays else { return }
        stays = list
        if let wv = resortWebView { WebViewBridgeHandler.pushStays(list, to: wv) }
    }

    func pushMeetups(_ list: [BridgeMeetupPayload]) {
        guard list != meetups else { return }
        meetups = list
        if let wv = resortWebView { WebViewBridgeHandler.pushMeetups(list, to: wv) }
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

    /// Updates the parts given and sends bridge v2 `window.skiResortApp` when anything changed.
    func updateResortLayout(
        top: CGFloat? = nil,
        bottom: CGFloat? = nil,
        sheet: ResortChromeLayout.Sheet? = nil,
        legacyContent: CGFloat? = nil
    ) {
        var next = resortLayout
        if let top { next.top = top }
        if let bottom { next.bottom = bottom }
        if let sheet { next.sheet = sheet }
        if let legacyContent { next.legacyContent = legacyContent }
        guard next != resortLayout else { return }
        resortLayout = next
        if let wv = resortWebView { WebViewBridgeHandler.pushChromeLayout(next, to: wv) }
    }

    var currentResortLayout: ResortChromeLayout { resortLayout }

    func setResortChromeReady(_ ready: Bool) {
        guard resortChromeReady != ready else { return }
        resortChromeReady = ready
    }

    /// Runs while the 3D map is on screen; ends when the calling task is cancelled.
    func monitorResortPage() async {
        heartbeat.restart()
        while !Task.isCancelled {
            if UIApplication.shared.applicationState == .active {
                if let wv = resortWebView, let number = heartbeat.tick(at: Date()) {
                    // An error also counts as an answer: it means the page is not stuck.
                    wv.evaluateJavaScript("1") { [weak self] _, _ in
                        self?.heartbeat.answered(number)
                        self?.publishResponsiveness()
                    }
                }
                publishResponsiveness()
            } else {
                heartbeat.restart()
            }
            try? await Task.sleep(nanoseconds: 1_000_000_000)
        }
    }

    private func publishResponsiveness() {
        guard resortPageResponsive != heartbeat.isResponsive else { return }
        resortPageResponsive = heartbeat.isResponsive
    }

    /// acquire() and retryIfFailed() run inside SwiftUI view updates, where publishing is not
    /// allowed; reset on the next main-queue turn, long before the new page can report ready.
    private func resetResortChromeReadySoon() {
        DispatchQueue.main.async { [weak self] in
            self?.setResortChromeReady(false)
        }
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

    /// Safari does not tell web pages about Reduce Transparency, so the map pages hear it from here.
    func pushGlass(reduceTransparency: Bool) {
        let value = reduceTransparency ? "off" : "on"
        for webView in [resortWebView, exploreWebView] {
            webView?.evaluateJavaScript(
                "document.documentElement.dataset.glass='\(value)';", completionHandler: nil
            )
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
        if webView === resortWebView {
            WebViewBridgeHandler.pushChromeLayout(resortLayout, to: webView)
        }
        pushGlass(reduceTransparency: UIAccessibility.isReduceTransparencyEnabled)
        let token = UUID()
        bridgeWaitTokens[ObjectIdentifier(webView)] = token
        pushPendingStateWhenBridgeExists(to: webView, token: token, attemptsLeft: 150)
        if webView === exploreWebView {
            onPageFinished?(.explore)
        } else if webView === resortWebView {
            onPageFinished?(.resort)
        }
    }

    /// The page creates `window.SkiResortBridge` shortly after the load event. Anything pushed
    /// before that is silently lost, so wait for it (up to about 15 s) before sending the state.
    private func pushPendingStateWhenBridgeExists(to webView: WKWebView, token: UUID, attemptsLeft: Int) {
        guard attemptsLeft > 0, bridgeWaitTokens[ObjectIdentifier(webView)] == token else { return }
        webView.evaluateJavaScript("!!window.SkiResortBridge") { [weak self, weak webView] result, _ in
            guard let self, let webView, self.bridgeWaitTokens[ObjectIdentifier(webView)] == token else { return }
            if (result as? Bool) == true {
                self.pushPendingState(to: webView)
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self, weak webView] in
                    guard let self, let webView else { return }
                    self.pushPendingStateWhenBridgeExists(to: webView, token: token, attemptsLeft: attemptsLeft - 1)
                }
            }
        }
    }

    /// A page that is still starting does not answer. It gets the request with the pending state.
    private func sendMapRequest(to webView: WKWebView) {
        guard let request = mapRequest else { return }
        mapRequest = nil
        WebViewBridgeHandler.send(request, to: webView) { [weak self] taken in
            if !taken, self?.mapRequest == nil { self?.mapRequest = request }
        }
    }

    /// For a request made while the page was loading, which may not have arrived.
    func sendAgain(_ request: MapRequest) {
        mapRequest = request
        if let wv = resortWebView { sendMapRequest(to: wv) }
    }

    private func pushPendingState(to webView: WKWebView) {
        WebViewBridgeHandler.pushTeammates(pendingTeammates, to: webView)
        WebViewBridgeHandler.pushNavigationRoute(pendingNavRoute, to: webView)
        WebViewBridgeHandler.pushWatchActive(pendingWatchActive, to: webView)
        WebViewBridgeHandler.pushDayRoutes(savedDayRoutes(), to: webView)
        guard webView === resortWebView else { return }
        WebViewBridgeHandler.pushStays(stays, to: webView)
        WebViewBridgeHandler.pushMeetups(meetups, to: webView)
        WebViewBridgeHandler.pushTeam(team, to: webView)
        sendMapRequest(to: webView)
        if let replay = pendingReplayTrack {
            WebViewBridgeHandler.pushReplayTrack(replay, to: webView)
        }
        if let multi = pendingMultiReplay {
            WebViewBridgeHandler.pushMultiReplay(multi, to: webView)
        }
    }

    /// Any new document in the resort view (including the failure page and its reload link)
    /// starts without web chrome until the page calls onChromeReady(true).
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        if webView === resortWebView { setResortChromeReady(false) }
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        if webView === resortWebView { setResortChromeReady(false) }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if webView === resortWebView { setResortChromeReady(false) }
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
        // WKWebView does nothing with a phone number by itself
        if scheme == "http" || scheme == "https" || scheme == "tel" {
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
