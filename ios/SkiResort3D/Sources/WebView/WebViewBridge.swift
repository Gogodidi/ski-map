import Foundation
import WebKit

struct WebHostCallbacks {
    var onRequestOpenResort: (String, String?) -> Void = { _, _ in }
    var onRequestOpenExplore: () -> Void = {}
    var onRequestOpenPortal: () -> Void = {}
    var onOpenSkiPlan: () -> Void = {}
    var onSkiPlanChanged: (String) -> Void = { _ in }
    var onSkiPlanImported: (String, String) -> Void = { _, _ in }
    var onCloseReplay: () -> Void = {}
    var onOpenWatch: () -> Void = {}
    var onOpenSos: () -> Void = {}
    var onSaveReliveProject: (String) -> Void = { _ in }
    var onDeleteReliveProject: (String) -> Void = { _ in }
    var onPickReliveMedia: () -> Void = {}
    var onReliveExportStart: (String) -> Void = { _ in }
    var onReliveExportChunk: (String) -> Void = { _ in }
    var onReliveExportFinish: () -> Void = {}
    /// Bridge v2: the web page's back button. Always leaves the map page.
    var onBack: () -> Void = {}
    /// Bridge v2: the web page's "AR 找山" button.
    var onOpenAr: () -> Void = {}
    /// The team list on the map: leave for the app's own team page.
    var onOpenTeam: () -> Void = {}
    /// The place to stay chosen after `WebViewBridgeHandler.pickStay`, as JSON; empty when nothing was chosen.
    var onStayPicked: (String) -> Void = { _ in }
    /// Resort id and the stay saved on this phone as JSON, empty without one. Sent when the map opens and after each change.
    var onStayChanged: (String, String) -> Void = { _, _ in }
    /// The person wants to plan a meeting point; the page waits for `MapRequest.pickMeetup`.
    var onMeetupNew: () -> Void = {}
    /// The place chosen for it, as JSON; empty when nothing was chosen.
    var onMeetupPicked: (String) -> Void = { _ in }
    var onMeetupTapped: (String) -> Void = { _ in }
    /// Bridge v2: true once the web page has drawn its own back and SOS buttons.
    var onChromeReady: (Bool) -> Void = { _ in }
    /// The planned routes, or the one being skied, changed on the map page.
    var onDayRoutesChanged: (String) -> Void = { _ in }
    /// A day as JSON after something was filled in by hand, nil when they are done with it.
    var onSkied: (String?) -> Void = { _ in }
}

/// What the map page does first after it opens.
enum MapRequest: Equatable {
    /// Show the route being skied.
    case dayRoute
    /// Start a new route.
    case dayPlanner
    /// Show this route, which need not be one of the saved ones.
    case route(json: String)
    /// Show where someone skied. See `SkiedView`.
    case skied(json: String)
    /// Choose a place to stay; the answer comes through `onStayPicked`. With `save` it also becomes
    /// the stay saved on this phone.
    case pickStay(save: Bool)
    /// Choose where to meet; the answer comes through `onMeetupPicked`.
    case pickMeetup
    case showPlace(lat: Double, lon: Double)

    var script: String {
        switch self {
        case .dayRoute: return Self.call("openDayRoute", "")
        case .dayPlanner: return Self.call("openDayPlanner", "")
        case .pickStay(let save): return Self.call("pickStay", "\(save)")
        case .pickMeetup: return Self.call("pickMeetup", "")
        case .showPlace(let lat, let lon): return Self.call("showPlace", "{lat:\(lat),lon:\(lon)}")
        case .route(let json): return Self.call("showDayRoute", Self.text(json))
        case .skied(let json): return Self.call("showSkied", Self.text(json))
        }
    }

    /// The page parses the text itself, so it travels as one JavaScript string.
    private static func text(_ json: String) -> String {
        (try? JSONEncoder().encode(json)).flatMap { String(data: $0, encoding: .utf8) } ?? "\"\""
    }

    private static func call(_ name: String, _ argument: String) -> String {
        "(function(){var b=window.SkiResortBridge;if(!b||!b.\(name))return false;b.\(name)(\(argument));return true;})()"
    }
}

/// Native panels that the resort page must keep clear of (bridge v2 `window.skiResortApp`).
struct ResortChromeLayout: Equatable {
    enum Sheet: String {
        case auto
        case hidden
    }

    /// Bottom edge of the native top panel (navigation hint), CSS px; 0 when there is none.
    var top: CGFloat = 0
    /// Height of the native bottom panel (ski plan, replay controls) including the safe area; 0 when none.
    var bottom: CGFloat = 0
    var sheet: Sheet = .auto
    /// Old pages (no `v`) read only `content`: where their toolbar starts. Kept so they still work.
    var legacyContent: CGFloat = 0

    static let none = ResortChromeLayout()
}

/// Injects `window.AndroidHost` shim so `3d_ski_resort_map_web` works unmodified inside `WKWebView`.
final class WebViewBridgeHandler: NSObject, WKScriptMessageHandler {
    static let handlerName = "iosHost"
    var callbacks = WebHostCallbacks()

    static var androidHostShimScript: String {
        """
        (function() {
          if (window.AndroidHost) return;
          function post(type, payload) {
            try {
              if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.iosHost) {
                window.webkit.messageHandlers.iosHost.postMessage(Object.assign({ type: type }, payload || {}));
              }
            } catch (e) {}
          }
          window.AndroidHost = {
            openView: function(view, resortId) { post('openView', { view: view || '', resortId: resortId || '' }); },
            onOpenSkiPlan: function() { post('onOpenSkiPlan'); },
            onSkiPlanChanged: function(json) { post('onSkiPlanChanged', { json: String(json || '[]') }); },
            onSkiPlanImported: function(title, json) { post('onSkiPlanImported', { title: String(title || ''), json: String(json || '[]') }); },
            onPickReliveMedia: function() { post('onPickReliveMedia'); },
            onSaveReliveProject: function(projectJson) { post('onSaveReliveProject', { projectJson: String(projectJson || '{}') }); },
            onLoadReliveProjects: function() { return '[]'; },
            onDeleteReliveProject: function(id) { post('onDeleteReliveProject', { id: String(id || '') }); },
            onReliveExportStart: function(metaJson) { post('onReliveExportStart', { metaJson: String(metaJson || '{}') }); },
            onReliveExportChunk: function(base64Chunk) { post('onReliveExportChunk', { base64Chunk: String(base64Chunk || '') }); },
            onReliveExportFinish: function() { post('onReliveExportFinish'); },
            onCloseReplay: function() { post('onCloseReplay'); },
            onOpenWatch: function() { post('onOpenWatch'); },
            onOpenSos: function() { post('onOpenSos'); },
            onBack: function() { post('onBack'); },
            onOpenAr: function() { post('onOpenAr'); },
            onOpenTeam: function() { post('onOpenTeam'); },
            onStayPicked: function(json) { post('onStayPicked', { json: String(json || '') }); },
            onStayChanged: function(resortId, json) { post('onStayChanged', { resortId: String(resortId || ''), json: String(json || '') }); },
            onChromeReady: function(ready) { post('onChromeReady', { ready: ready === true }); },
            onMeetupNew: function() { post('onMeetupNew', {}); },
            onMeetupPicked: function(json) { post('onMeetupPicked', { json: String(json || '') }); },
            onMeetupTapped: function(id) { post('onMeetupTapped', { id: String(id || '') }); },
            onDayRoutesChanged: function(json) { post('onDayRoutesChanged', { json: String(json || '') }); },
            onSkiedChanged: function(json) { post('onSkiedChanged', { json: String(json || '') }); },
            onSkiedClosed: function() { post('onSkiedClosed'); }
          };
        })();
        """
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let type = body["type"] as? String else {
            return
        }
        DispatchQueue.main.async { [weak self] in
            self?.handle(type: type, body: body)
        }
    }

    /// Routes one message from the shim to its callback. Call on the main thread.
    func handle(type: String, body: [String: Any]) {
        switch type {
        case "openView":
            let view = body["view"] as? String ?? ""
            let resortId = body["resortId"] as? String ?? ""
            if view == "resort", !resortId.isEmpty {
                self.callbacks.onRequestOpenResort(resortId, "explore")
            } else if view == "explore" {
                self.callbacks.onRequestOpenExplore()
            } else if view == "portal" {
                self.callbacks.onRequestOpenPortal()
            }
        case "onOpenSkiPlan":
            self.callbacks.onOpenSkiPlan()
        case "onSkiPlanChanged":
            self.callbacks.onSkiPlanChanged(body["json"] as? String ?? "[]")
        case "onSkiPlanImported":
            self.callbacks.onSkiPlanImported(body["title"] as? String ?? "", body["json"] as? String ?? "[]")
        case "onCloseReplay":
            self.callbacks.onCloseReplay()
        case "onOpenWatch":
            self.callbacks.onOpenWatch()
        case "onOpenSos":
            self.callbacks.onOpenSos()
        case "onSaveReliveProject":
            self.callbacks.onSaveReliveProject(body["projectJson"] as? String ?? "{}")
        case "onDeleteReliveProject":
            self.callbacks.onDeleteReliveProject(body["id"] as? String ?? "")
        case "onPickReliveMedia":
            self.callbacks.onPickReliveMedia()
        case "onReliveExportStart":
            self.callbacks.onReliveExportStart(body["metaJson"] as? String ?? "{}")
        case "onReliveExportChunk":
            self.callbacks.onReliveExportChunk(body["base64Chunk"] as? String ?? "")
        case "onReliveExportFinish":
            self.callbacks.onReliveExportFinish()
        case "onBack":
            self.callbacks.onBack()
        case "onOpenAr":
            self.callbacks.onOpenAr()
        case "onOpenTeam":
            self.callbacks.onOpenTeam()
        case "onStayPicked":
            self.callbacks.onStayPicked(body["json"] as? String ?? "")
        case "onStayChanged":
            self.callbacks.onStayChanged(body["resortId"] as? String ?? "", body["json"] as? String ?? "")
        case "onChromeReady":
            self.callbacks.onChromeReady((body["ready"] as? Bool) ?? false)
        case "onMeetupNew":
            self.callbacks.onMeetupNew()
        case "onMeetupPicked":
            self.callbacks.onMeetupPicked(body["json"] as? String ?? "")
        case "onMeetupTapped":
            self.callbacks.onMeetupTapped(body["id"] as? String ?? "")
        case "onDayRoutesChanged":
            self.callbacks.onDayRoutesChanged(body["json"] as? String ?? "")
        case "onSkiedChanged":
            self.callbacks.onSkied(body["json"] as? String ?? "")
        case "onSkiedClosed":
            self.callbacks.onSkied(nil)
        default:
            break
        }
    }

    static func pushUserLocation(_ location: BridgeLocationPayload?, to webView: WKWebView) {
        guard let location else {
            webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setUserLocation(null);", completionHandler: nil)
            return
        }
        guard let data = try? JSONEncoder().encode(location),
              let json = String(data: data, encoding: .utf8) else {
            return
        }
        webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setUserLocation(\(json));", completionHandler: nil)
    }

    /// Marks where the members of a ski trip stay. An empty list brings back the stay saved on this phone.
    static func pushStays(_ stays: [BridgeStayPayload], to webView: WKWebView) {
        guard let data = try? JSONEncoder().encode(stays),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setStays && window.SkiResortBridge.setStays(\(json));", completionHandler: nil)
    }

    /// Flags of meeting points.
    static func pushMeetups(_ meetups: [BridgeMeetupPayload], to webView: WKWebView) {
        guard let data = try? JSONEncoder().encode(meetups),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setMeetups && window.SkiResortBridge.setMeetups(\(json));", completionHandler: nil)
    }

    static func pushReplayTrack(_ track: ReplayTrackPayload?, to webView: WKWebView) {
        guard let track else {
            webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setReplayTrack(null);", completionHandler: nil)
            return
        }
        guard let data = try? JSONEncoder().encode(track),
              let json = String(data: data, encoding: .utf8) else {
            return
        }
        webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setReplayTrack(\(json));", completionHandler: nil)
    }

    static func sendReplayCommand(action: String, value: Double? = nil, to webView: WKWebView) {
        let valuePart = value.map { ",value:\($0)" } ?? ""
        let js = "window.SkiResortBridge && window.SkiResortBridge.controlReplay({action:'\(action)'\(valuePart)});"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    static func pushTeammates(_ list: [BridgeTeammatePayload], to webView: WKWebView) {
        guard let data = try? JSONEncoder().encode(list),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setTeammates(\(json));", completionHandler: nil)
    }

    /// Everyone in the team for the list on the map; nil without a team.
    static func pushTeam(_ team: BridgeTeamPayload?, to webView: WKWebView) {
        guard let data = try? JSONEncoder().encode(team),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setTeam && window.SkiResortBridge.setTeam(\(json));", completionHandler: nil)
    }

    static func pushMultiReplay(_ payload: BridgeMultiReplayPayload?, to webView: WKWebView) {
        guard let payload else {
            webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setMultiReplay(null);", completionHandler: nil)
            return
        }
        guard let data = try? JSONEncoder().encode(payload),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setMultiReplay(\(json));", completionHandler: nil)
    }

    static func pushNavigationRoute(_ route: BridgeNavOverlayPayload?, to webView: WKWebView) {
        guard let route else {
            webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setNavigationRoute(null);", completionHandler: nil)
            return
        }
        guard let data = try? JSONEncoder().encode(route),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setNavigationRoute(\(json));", completionHandler: nil)
    }

    /// Bridge v2 layout script. One object carries both the v2 fields and the old ones
    /// (row, side, content, inline), so pages that do not know `v: 2` keep working.
    /// Old pages drop the whole object unless top, row, side and content are all 0...300.
    static func chromeLayoutScript(_ layout: ResortChromeLayout) -> String {
        func px(_ value: CGFloat, max upper: CGFloat) -> Int {
            guard value.isFinite else { return 0 }
            return Int(min(max(value, 0), upper).rounded(.up))
        }
        let top = px(layout.top, max: 600)
        let bottom = px(layout.bottom, max: 2000)
        let content = px(layout.legacyContent, max: 300)
        return "window.skiResortApp = { v: 2, top: \(top), bottom: \(bottom), sheet: '\(layout.sheet.rawValue)', "
            + "row: 0, side: 0, content: \(content), inline: false }; "
            + "window.dispatchEvent(new Event('skiresort:chrome'));"
    }

    /// Tells the resort page which native panels cover the map (bridge v2).
    static func pushChromeLayout(_ layout: ResortChromeLayout, to webView: WKWebView) {
        webView.evaluateJavaScript(chromeLayoutScript(layout), completionHandler: nil)
    }

    static func pushWatchActive(_ active: Bool, to webView: WKWebView) {
        webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setWatchActive(\(active ? "true" : "false"));", completionHandler: nil)
    }

    /// The page parses the text itself, so it travels as one JavaScript string.
    static func dayRoutesScript(_ json: String) -> String? {
        guard let data = try? JSONEncoder().encode(json), let literal = String(data: data, encoding: .utf8) else { return nil }
        return "window.SkiResortBridge && window.SkiResortBridge.setDayRoutes && window.SkiResortBridge.setDayRoutes(\(literal));"
    }

    static func pushDayRoutes(_ json: String?, to webView: WKWebView) {
        guard let json, let script = dayRoutesScript(json) else { return }
        webView.evaluateJavaScript(script, completionHandler: nil)
    }

    /// True in `done` when the page took the request.
    static func send(_ request: MapRequest, to webView: WKWebView, done: @escaping (Bool) -> Void) {
        webView.evaluateJavaScript(request.script) { result, _ in done((result as? Bool) == true) }
    }

    static func setPlanInteractionMode(_ mode: PlanInteractionMode, to webView: WKWebView) {
        webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.setPlanInteractionMode('\(mode.rawValue)');", completionHandler: nil)
    }

    static func sendSkiPlanAction(_ action: String, to webView: WKWebView) {
        let fn: String
        switch action {
        case "undo": fn = "undoSkiPlan"
        case "reverse": fn = "reverseSkiPlan"
        case "clear": fn = "clearSkiPlan"
        default: return
        }
        webView.evaluateJavaScript("window.SkiResortBridge && window.SkiResortBridge.\(fn)();", completionHandler: nil)
    }

    static func pushPickedReliveMedia(url: String, kind: String, filename: String, to webView: WKWebView) {
        let payload: [String: String] = ["url": url, "kind": kind, "filename": filename]
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        webView.evaluateJavaScript(
            "window.dispatchEvent(new CustomEvent('relive-media-picked', { detail: \(json) }));",
            completionHandler: nil
        )
    }
}
