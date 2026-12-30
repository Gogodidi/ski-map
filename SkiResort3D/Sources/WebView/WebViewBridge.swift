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
            onReliveExportChunk: function(base64Chunk) {},
            onReliveExportFinish: function() { post('onReliveExportFinish'); },
            onCloseReplay: function() { post('onCloseReplay'); },
            onOpenWatch: function() { post('onOpenWatch'); },
            onOpenSos: function() { post('onOpenSos'); }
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
            guard let self else { return }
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
            default:
                break
            }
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
}
