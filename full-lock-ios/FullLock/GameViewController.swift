import AVFoundation
import UIKit
import WebKit

/// One full-screen web view with the game in it, and the ties between the game and the phone.
final class GameViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let bridge = Bridge()
    private let files = GameFiles()
    private(set) var web: WKWebView!

    override var prefersStatusBarHidden: Bool { true }
    /// The pedals are at the bottom edge, so the first swipe there belongs to the game and only the second one leaves it.
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { traitCollection.userInterfaceIdiom == .pad ? .all : .allButUpsideDown }
    /// Whatever is in front right now, so that sheets open on top of it.
    var top: UIViewController { var c: UIViewController = self; while let next = c.presentedViewController, !next.isBeingDismissed { c = next }; return c }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "LaunchDark")
        try? AVAudioSession.sharedInstance().setCategory(.ambient)
        bridge.controller = self

        let setup = WKWebViewConfiguration()
        setup.setURLSchemeHandler(files, forURLScheme: GameFiles.scheme)
        setup.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "fulllock")
        setup.allowsInlineMediaPlayback = true
        setup.mediaTypesRequiringUserActionForPlayback = []
        setup.allowsAirPlayForMediaPlayback = false
        setup.allowsPictureInPictureMediaPlayback = false
        setup.dataDetectorTypes = []
        setup.defaultWebpagePreferences.preferredContentMode = .mobile

        web = WKWebView(frame: view.bounds, configuration: setup)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.backgroundColor = .clear
        web.scrollView.isScrollEnabled = false
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsLinkPreview = false
        web.allowsBackForwardNavigationGestures = false
        #if DEBUG
        web.isInspectable = true
        #endif
        view.addSubview(web)

        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(otherMusicChanged), name: AVAudioSession.silenceSecondaryAudioHintNotification, object: nil)
        center.addObserver(self, selector: #selector(otherMusicChanged), name: UIApplication.didBecomeActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(heatChanged), name: ProcessInfo.thermalStateDidChangeNotification, object: nil)
        center.addObserver(self, selector: #selector(keyboardGone), name: UIResponder.keyboardWillHideNotification, object: nil)
        load()
    }

    /// Starts the game, with the newest copy of the garage at hand in case the web view has lost its own.
    func load() {
        ready = false
        setScripts(saves: true)
        web.load(URLRequest(url: GameFiles.start))
    }

    private func setScripts(saves: Bool) {
        let content = web.configuration.userContentController
        content.removeAllUserScripts()
        let memory = Double(ProcessInfo.processInfo.physicalMemory) / 1_073_741_824
        let phone = "globalThis.FLPhone = { ram: \(String(format: "%.1f", memory)) };"
        content.addUserScript(WKUserScript(source: saves ? phone + "\n" + SaveFile.restoreScript() : phone, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    /// After "Delete all my data" the old save must not come back with the next page.
    func dropSavedCopy() { setScripts(saves: false) }

    // MARK: - The game is running

    private var ready = false

    func gameIsReady() {
        ready = true
        otherMusicChanged()
        heatChanged()
        #if DEBUG
        SelfTest.runIfAsked(in: self)
        #endif
    }

    private func tell(_ call: String) {
        guard ready else { return }
        web.evaluateJavaScript("globalThis.FLApp?.\(call); null", completionHandler: nil)
    }

    /// The radio in the game stays quiet while the player listens to something else.
    @objc private func otherMusicChanged() {
        DispatchQueue.main.async { self.tell("music(\(!AVAudioSession.sharedInstance().secondaryAudioShouldBeSilencedHint))") }
    }

    @objc private func heatChanged() {
        DispatchQueue.main.async { self.tell("hot(\(ProcessInfo.processInfo.thermalState.rawValue))") }
    }

    @objc private func keyboardGone() { web.scrollView.setContentOffset(.zero, animated: true) }

    // MARK: - Web view

    /// The game stays inside its own files. Links open in the browser or in Mail.
    // The selectors are spelled out, so that the web view finds these whatever the SDK thinks of the types of the closures.
    @objc(webView:decidePolicyForNavigationAction:decisionHandler:)
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        if url.scheme == GameFiles.scheme, action.targetFrame?.isMainFrame ?? true { return decisionHandler(.allow) }
        decisionHandler(.cancel)
        openOutside(url, by: action)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { openOutside(url, by: action) }
        return nil
    }

    private func openOutside(_ url: URL, by action: WKNavigationAction) {
        guard action.navigationType == .linkActivated, let scheme = url.scheme?.lowercased(), ["https", "mailto"].contains(scheme) else { return }
        UIApplication.shared.open(url)
    }

    /// iOS may close the page while the app is in the background. It simply starts again; the garage has been saved.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        #if DEBUG
        SelfTest.note("the page was closed by the system")
        #endif
        load()
    }

    @objc(webView:requestDeviceOrientationAndMotionPermissionForOrigin:initiatedByFrame:decisionHandler:)
    func webView(_ webView: WKWebView, requestDeviceOrientationAndMotionPermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, decisionHandler: @escaping @MainActor @Sendable (WKPermissionDecision) -> Void) {
        decisionHandler(origin.protocol == GameFiles.scheme ? .grant : .deny)
    }

    @objc(webView:requestMediaCapturePermissionForOrigin:initiatedByFrame:type:decisionHandler:)
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping @MainActor @Sendable (WKPermissionDecision) -> Void) {
        decisionHandler(.deny)
    }
}
