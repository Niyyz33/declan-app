// C4P HQ for the Mac: HQ in its own window with a Dock icon. It shows the same online app as the phone,
// so there is one database and nothing to sync. Build with build.sh.
import AppKit
import WebKit

let home = URL(string: "https://niyyz33.github.io/declan-app/hq.html")!
// the price calculator's rules are private: they live on this Mac only and are handed to the page here
let calcFolder = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Cash4Phones/web-calculator")
func calcScript() -> String? { try? String(contentsOf: calcFolder.appendingPathComponent("calc-mac.js"), encoding: .utf8) }

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var saved: [ObjectIdentifier: URL] = [:]
    var lastCalcRefresh = Date.distantPast

    func installCalculator() {
        let controller = web.configuration.userContentController
        controller.removeAllUserScripts()
        if let js = calcScript() { controller.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
    }
    // fetch the iPhone's current settings in the background, then update the open page
    func refreshCalculator() {
        let script = calcFolder.appendingPathComponent("refresh-calc.sh")
        if Date().timeIntervalSince(lastCalcRefresh) < 600 || !FileManager.default.fileExists(atPath: script.path) { return }
        lastCalcRefresh = Date()
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/bin/bash")
        task.arguments = [script.path]
        task.terminationHandler = { _ in
            DispatchQueue.main.async {
                self.installCalculator()
                if self.web.url?.host == home.host, let js = calcScript() { self.web.evaluateJavaScript(js + "\nwindow.dispatchEvent(new Event('c4pcalc'));", completionHandler: nil) }
            }
        }
        try? task.run()
    }
    func applicationDidBecomeActive(_ note: Notification) { if web != nil { refreshCalculator() } }

    func applicationDidFinishLaunching(_ note: Notification) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()                       // keeps him signed in
        config.applicationNameForUserAgent = "Version/26.0 Safari/605.1.15 C4PDesk"
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.underPageBackgroundColor = NSColor(red: 0.027, green: 0.051, blue: 0.102, alpha: 1)
        web.setValue(false, forKey: "drawsBackground")

        let screen = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let size = NSSize(width: min(1320, screen.width - 40), height: min(880, screen.height - 20))
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "C4P HQ"
        window.appearance = NSAppearance(named: .darkAqua)
        window.titlebarAppearsTransparent = true
        window.backgroundColor = NSColor(red: 0.027, green: 0.051, blue: 0.102, alpha: 1)
        window.contentView = web
        window.contentMinSize = NSSize(width: 960, height: 600)
        window.isReleasedWhenClosed = false
        window.center()
        window.setFrameAutosaveName("main")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        installCalculator()
        load()
        refreshCalculator()
    }

    func load() { web.load(URLRequest(url: home, cachePolicy: .reloadRevalidatingCacheData)) }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }

    // no internet: say so, with a button, instead of a blank window
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        webView.loadHTMLString("<body style=\"background:#070d1a;color:#eef2fa;font:16px -apple-system;display:flex;height:90vh;align-items:center;justify-content:center;text-align:center\"><div><h2>Can’t reach HQ</h2><p>Check the internet, then try again.</p><p><a style=\"color:#5b94ea\" href=\"\(home.absoluteString)\">Try again</a></p></div></body>", baseURL: nil)
    }

    // texts and calls go to Messages and FaceTime; other websites open in the normal browser
    func openOutside(_ url: URL) {
        if url.scheme == "sms", compose(url) { return }
        NSWorkspace.shared.open(url)
    }

    // a Messages window with the number and words filled in; he presses send himself
    func compose(_ url: URL) -> Bool {
        let rest = String(url.absoluteString.dropFirst(4))
        let cut = rest.firstIndex(where: { $0 == "&" || $0 == "?" })
        let number = String(cut.map { rest[..<$0] } ?? rest[...])
        var body = ""
        if let c = cut, let r = rest.range(of: "body=", range: c..<rest.endIndex) {
            body = String(rest[r.upperBound...]).removingPercentEncoding ?? ""
        }
        guard let service = NSSharingService(named: .composeMessage) else { return false }
        let items: [Any] = [body]
        guard service.canPerform(withItems: items) else { return false }
        service.recipients = number.isEmpty ? [] : [number.removingPercentEncoding ?? number]
        service.perform(withItems: items)
        return true
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.allow) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        let scheme = url.scheme ?? ""
        if ["about", "blob", "data"].contains(scheme) { return decisionHandler(.allow) }
        if scheme != "https" && scheme != "http" { openOutside(url); return decisionHandler(.cancel) }
        let mainFrame = action.targetFrame?.isMainFrame ?? true
        if mainFrame && (url.host != home.host || !url.path.hasPrefix("/declan-app/")) { openOutside(url); return decisionHandler(.cancel) }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { openOutside(url) }
        return nil
    }

    // files (spreadsheets and the like) land in Downloads and are shown in Finder
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let name = (suggestedFilename as NSString).lastPathComponent as NSString
        var file = folder.appendingPathComponent(name as String), n = 2
        while FileManager.default.fileExists(atPath: file.path) {
            file = folder.appendingPathComponent("\(name.deletingPathExtension) \(n).\(name.pathExtension)"); n += 1
        }
        saved[ObjectIdentifier(download)] = file
        completionHandler(file)
    }
    func downloadDidFinish(_ download: WKDownload) {
        if let file = saved.removeValue(forKey: ObjectIdentifier(download)) { NSWorkspace.shared.activateFileViewerSelecting([file]) }
    }

    // the app's own questions ("What did it sell for?", "Are you sure?") and photo picking
    func ask(_ message: String, buttons: [String], field: NSTextField? = nil) -> Bool {
        let alert = NSAlert()
        alert.messageText = message
        alert.accessoryView = field
        buttons.forEach { alert.addButton(withTitle: $0) }
        if let f = field { alert.window.initialFirstResponder = f }
        return alert.runModal() == .alertFirstButtonReturn
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        _ = ask(message, buttons: ["OK"]); completionHandler()
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        completionHandler(ask(message, buttons: ["OK", "Cancel"]))
    }
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 260, height: 24))
        field.stringValue = defaultText ?? ""
        completionHandler(ask(prompt, buttons: ["OK", "Cancel"], field: field) ? field.stringValue : nil)
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
    }

    // menu actions
    func js(_ code: String) { web.evaluateJavaScript(code, completionHandler: nil) }
    @objc func go(_ item: NSMenuItem) { if let view = item.representedObject as? String { js("window.C4PDesk && C4PDesk.go('\(view)')") } }
    @objc func book() { js("window.C4PDesk && C4PDesk.book()") }
    @objc func reload() { web.url?.host == home.host ? (_ = web.reload()) : load() }
    @objc func bigger() { web.pageZoom = min(web.pageZoom + 0.1, 1.6) }
    @objc func smaller() { web.pageZoom = max(web.pageZoom - 0.1, 0.7) }
    @objc func normal() { web.pageZoom = 1 }

    func menu() -> NSMenu {
        let bar = NSMenu()
        func add(_ title: String, _ build: (NSMenu) -> Void) {
            let item = NSMenuItem(), sub = NSMenu(title: title)
            build(sub); item.submenu = sub; bar.addItem(item)
        }
        func row(_ m: NSMenu, _ title: String, _ action: Selector, _ key: String, mine: Bool = false) {
            let item = m.addItem(withTitle: title, action: action, keyEquivalent: key)
            if mine { item.target = self }
        }
        add("C4P HQ") { m in
            row(m, "Hide C4P HQ", #selector(NSApplication.hide(_:)), "h")
            m.addItem(.separator())
            row(m, "Quit C4P HQ", #selector(NSApplication.terminate(_:)), "q")
        }
        add("Edit") { m in
            row(m, "Undo", Selector(("undo:")), "z")
            row(m, "Redo", Selector(("redo:")), "Z")
            m.addItem(.separator())
            row(m, "Cut", #selector(NSText.cut(_:)), "x")
            row(m, "Copy", #selector(NSText.copy(_:)), "c")
            row(m, "Paste", #selector(NSText.paste(_:)), "v")
            row(m, "Select All", #selector(NSText.selectAll(_:)), "a")
        }
        add("Go") { m in
            let screens = [("Today", "otoday"), ("My meetups", "omine"), ("Partners", "omeetups"), ("Calendar", "ocal"), ("My stock", "ostock"), ("Price calculator", "ocalc"), ("Partner phones", "phones"), ("Parcels", "oship"), ("Deals", "odeals"), ("Search", "osearch")]
            for (i, s) in screens.enumerated() {
                let item = m.addItem(withTitle: s.0, action: #selector(go(_:)), keyEquivalent: s.1 == "osearch" ? "f" : String(i + 1))
                item.target = self; item.representedObject = s.1
                if i > 8 { item.keyEquivalent = s.1 == "osearch" ? "f" : "" }
            }
            m.addItem(.separator())
            row(m, "Book a meetup", #selector(book), "n", mine: true)
        }
        add("View") { m in
            row(m, "Reload", #selector(reload), "r", mine: true)
            row(m, "Bigger", #selector(bigger), "=", mine: true)
            row(m, "Smaller", #selector(smaller), "-", mine: true)
            row(m, "Actual Size", #selector(normal), "0", mine: true)
        }
        add("Window") { m in
            row(m, "Minimise", #selector(NSWindow.miniaturize(_:)), "m")
            row(m, "Close", #selector(NSWindow.performClose(_:)), "w")
            NSApp.windowsMenu = m
        }
        return bar
    }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.mainMenu = delegate.menu()
app.run()
