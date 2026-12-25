// The system's own WebView (what the Mac app runs in) without an inspector, for `perf.mjs memory`.
//   webview <url> <user script file>
// It stands far outside the screen, takes one line of JavaScript per line of input (the body of an async
// function) and prints "= <its result>" or "! <error>". "pid <n>" is the page's process. The line "gc"
// collects the page's garbage ("= 1") when this WebKit can be asked to.
import Cocoa
import WebKit

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let config = WKWebViewConfiguration()
config.websiteDataStore = .nonPersistent()
let source = try! String(contentsOfFile: CommandLine.arguments[2], encoding: .utf8)
config.userContentController.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
let web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1440, height: 900), configuration: config)
let away = NSPoint(x: -4000, y: -4000)
let window = NSWindow(contentRect: NSRect(origin: away, size: web.frame.size), styleMask: [.borderless], backing: .buffered, defer: false)
window.contentView = web
// A window nobody can see counts as hidden, and a hidden page draws nothing.
let occlusion = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
if web.responds(to: occlusion) {
  typealias Set = @convention(c) (AnyObject, Selector, Bool) -> Void
  unsafeBitCast(web.method(for: occlusion), to: Set.self)(web, occlusion, false)
}
window.orderBack(nil)
window.setFrameOrigin(away)
web.load(URLRequest(url: URL(string: CommandLine.arguments[1])!))
setbuf(stdout, nil)
DispatchQueue.main.asyncAfter(deadline: .now() + 1) { print("pid \(web.value(forKey: "_webProcessIdentifier") ?? 0)") }
Thread.detachNewThread {
  while let line = readLine() {
    DispatchQueue.main.async {
      if line == "gc" {
        let collect = NSSelectorFromString("_garbageCollectJavaScriptObjectsForTesting")
        let pool = web.configuration.processPool
        let can = pool.responds(to: collect)
        if can { _ = pool.perform(collect) }
        return print("= \(can ? 1 : 0)")
      }
      web.callAsyncJavaScript(line, arguments: [:], in: nil, in: .page) { result in
        switch result {
        case .success(let value): print("= \(value)")
        case .failure(let error): print("! \(error.localizedDescription)")
        }
      }
    }
  }
  exit(0) // whoever started it is gone
}
app.run()
