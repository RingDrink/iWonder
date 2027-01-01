import SwiftUI
import WebKit
import AVFoundation
import AppIntents
import UniformTypeIdentifiers

@main
struct IWonderApp: App {
    @State private var scheme: ColorScheme?
    @State private var pageColor = Color(uiColor: .systemBackground)

    var body: some Scene {
        WindowGroup {
            ReaderView { dark, automatic in
                scheme = automatic ? nil : (dark ? .dark : .light)
                pageColor = dark ? Color(white: 30.0 / 255.0) : .white
            }
                .background(pageColor.ignoresSafeArea())
                .preferredColorScheme(scheme)
                .onOpenURL { url in
                    guard url.scheme == "iwonder", url.host == "share",
                          let value = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                            .queryItems?.first(where: { $0.name == "text" })?.value else { return }
                    ShareInbox.enqueue(value)
                }
        }
    }
}

enum ShareInbox {
    static let key = "pending-shared-text"
    static let notification = Notification.Name("iwonder.newShare")
    static func enqueue(_ value: String) {
        let text = String(value.prefix(40000))
        guard !text.isEmpty else { return }
        let defaults = UserDefaults.standard
        var items = defaults.stringArray(forKey: key) ?? []
        items.append(text)
        defaults.set(items, forKey: key)
        NotificationCenter.default.post(name: notification, object: nil)
    }
}

struct SaveToIWonder: AppIntent {
    static var title: LocalizedStringResource = "存入 iWonder 收件箱"
    static var description = IntentDescription("保存从共享表单或快捷指令传来的文字与网址。")
    static var openAppWhenRun: Bool = true

    @Parameter(title: "文字或网址") var input: String
    @MainActor func perform() async throws -> some IntentResult {
        ShareInbox.enqueue(input)
        return .result()
    }
}

final class RedirectPolicy: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

struct ReaderView: UIViewRepresentable {
    let appearance: (Bool, Bool) -> Void
    func makeCoordinator() -> Coordinator { Coordinator(appearance: appearance) }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(context.coordinator, name: "iw")
        configuration.websiteDataStore = .default()
        let web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = context.coordinator
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.allowsBackForwardNavigationGestures = false
        context.coordinator.web = web
        guard let home = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web") else {
            web.loadHTMLString("缺少本地阅读资源，请重新构建应用。", baseURL: nil)
            return web
        }
        context.coordinator.home = home
        web.loadFileURL(home, allowingReadAccessTo: home.deletingLastPathComponent())
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}

    static func dismantleUIView(_ web: WKWebView, coordinator: Coordinator) {
        web.configuration.userContentController.removeScriptMessageHandler(forName: "iw")
        web.navigationDelegate = nil
        coordinator.session.invalidateAndCancel()
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        weak var web: WKWebView?
        let narrator = AVSpeechSynthesizer()
        var home: URL?
        var ready = false
        var sending = false
        let session = URLSession(configuration: .ephemeral, delegate: RedirectPolicy(), delegateQueue: nil)

        let appearance: (Bool, Bool) -> Void
        init(appearance: @escaping (Bool, Bool) -> Void) {
            self.appearance = appearance
            super.init()
            NotificationCenter.default.addObserver(self, selector: #selector(flush),
                name: ShareInbox.notification, object: nil)
            NotificationCenter.default.addObserver(self, selector: #selector(flush),
                name: UIApplication.didBecomeActiveNotification, object: nil)
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            let allowed = navigationAction.targetFrame?.isMainFrame == true &&
                navigationAction.request.url?.standardizedFileURL == home?.standardizedFileURL
            decisionHandler(allowed ? .allow : .cancel)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            ready = false
            sending = false
            webView.reload()
        }

        @objc func flush() {
            guard ready, !sending, let web = web,
                  let first = UserDefaults.standard.stringArray(forKey: ShareInbox.key)?.first else { return }
            sending = true
            web.callAsyncJavaScript("await window.iWonderShare(value)", arguments: ["value":first],
                                    in: nil, in: .page) { [weak self] result in
                self?.sending = false
                guard case .success = result else { return }
                var queue = UserDefaults.standard.stringArray(forKey: ShareInbox.key) ?? []
                if queue.first == first { queue.removeFirst() }
                UserDefaults.standard.set(queue, forKey: ShareInbox.key)
                self?.flush()
            }
        }

        func reply(_ id: String, _ status: Int, _ text: String) {
            DispatchQueue.main.async { [weak self] in
                self?.web?.callAsyncJavaScript("window.iWonderReceive(id, status, text)",
                    arguments: ["id":id,"status":status,"text":text], in: nil, in: .page,
                    completionHandler: nil)
            }
        }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.frameInfo.isMainFrame, message.name == "iw",
                  web?.url?.standardizedFileURL == home?.standardizedFileURL,
                  let data = message.body as? [String:Any], let method = data["method"] as? String else { return }
            if method == "ready" { ready = true; flush(); return }
            guard let id = data["id"] as? String else { return }
            if method == "appearance", let dark = data["dark"] as? Bool, let automatic = data["automatic"] as? Bool {
                appearance(dark, automatic)
                reply(id, 200, "ok")
                return
            }
            if method == "speak", let text = data["text"] as? String, text.count <= 120 {
                let word = AVSpeechUtterance(string: text)
                word.voice = AVSpeechSynthesisVoice(language: "en-US")
                word.rate = AVSpeechUtteranceDefaultSpeechRate * 0.88
                narrator.stopSpeaking(at: .immediate)
                narrator.speak(word)
                reply(id, 200, "ok")
                return
            }
            if method == "export", let name = data["name"] as? String, let text = data["text"] as? String {
                export(name, text, id)
                return
            }
            guard let address = data["url"] as? String, let url = URL(string: address),
                  url.host != nil, url.user == nil, url.password == nil else {
                reply(id,0,"地址无效")
                return
            }
            if method == "open", ["https","http"].contains(url.scheme ?? "") {
                UIApplication.shared.open(url) { [weak self] success in
                    self?.reply(id, success ? 200 : 0, success ? "ok" : "无法打开此网址")
                }
                return
            }
            guard method == "fetch", url.scheme == "https" else {
                reply(id,0,"仅允许安全连接")
                return
            }
            var request = URLRequest(url: url, timeoutInterval: 90)
            request.httpShouldHandleCookies = false
            if let headers = data["headers"] as? [String:String], let auth = headers["Authorization"], auth.hasPrefix("Bearer ") {
                request.setValue(auth, forHTTPHeaderField: "Authorization")
            }
            if data["verb"] as? String == "POST", let body = data["body"] as? String {
                request.httpMethod = "POST"
                request.httpBody = Data(body.utf8)
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            }
            session.dataTask(with: request) { [weak self] content,response,error in
                guard error == nil, let http = response as? HTTPURLResponse,
                      let content = content, content.count < 4194304 else {
                    self?.reply(id,0,"网络连接失败或响应过大")
                    return
                }
                self?.reply(id,http.statusCode,String(decoding:content,as:UTF8.self))
            }.resume()
        }

        private func export(_ name: String, _ text: String, _ id: String) {
            guard let web = web, let host = web.window?.rootViewController else {
                reply(id,0,"无法打开分享表单")
                return
            }
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            do {
                try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                let file = folder.appendingPathComponent((name as NSString).lastPathComponent)
                try text.write(to: file, atomically: true, encoding: .utf8)
                let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
                sheet.popoverPresentationController?.sourceView = web
                sheet.popoverPresentationController?.sourceRect = CGRect(x: web.bounds.midX,y: web.bounds.midY,width:1,height:1)
                sheet.completionWithItemsHandler = { [weak self] _,completed,_,_ in
                    try? FileManager.default.removeItem(at: folder)
                    self?.reply(id,completed ? 200 : 0,completed ? "ok" : "已取消")
                }
                host.present(sheet,animated:true)
            } catch { reply(id,0,"导出失败") }
        }
    }
}
