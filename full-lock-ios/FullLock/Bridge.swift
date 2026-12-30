import AVFoundation
import MessageUI
import UIKit
import WebKit

/// What the game asks the phone to do. The other half is app/edition.js.
@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply, MFMailComposeViewControllerDelegate {
    weak var controller: GameViewController?
    private let light = UIImpactFeedbackGenerator(style: .light)
    private let medium = UIImpactFeedbackGenerator(style: .medium)
    private let heavy = UIImpactFeedbackGenerator(style: .heavy)
    private var lastBuzz = CACurrentMediaTime()

    func userContentController(_ content: WKUserContentController, didReceive message: WKScriptMessage, replyHandler reply: @escaping @MainActor (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == GameFiles.scheme, let ask = message.body as? [String: Any], let name = ask["name"] as? String, let controller else { return reply(nil, "not allowed") }
        switch name {
        case "ready": controller.gameIsReady(); reply(true, nil)
        case "buzz": buzz(ms: ask["ms"] as? Double ?? 10, times: ask["n"] as? Int ?? 1); reply(true, nil)
        case "awake": UIApplication.shared.isIdleTimerDisabled = ask["on"] as? Bool ?? false; reply(true, nil)
        case "keep": SaveFile.keep(ask["text"] as? String ?? "", for: ask["key"] as? String ?? ""); reply(true, nil)
        case "forget": SaveFile.forget(); controller.dropSavedCopy(); reply(true, nil)
        case "vault": if let value = ask["v"] as? String { Vault.set(value); reply(true, nil) } else { reply(Vault.get(), nil) }
        case "share": share(ask["text"] as? String ?? "", from: controller); reply(true, nil)
        case "mail": mail(to: ask["to"] as? String ?? "", subject: ask["subject"] as? String ?? "", body: ask["body"] as? String ?? "", from: controller) { reply($0, nil) }
        case "age": Task { reply(await AgeCheck.ask(in: controller.top), nil) }
        default: reply(nil, "unknown")
        }
    }

    private func buzz(ms: Double, times: Int) {
        let now = CACurrentMediaTime()
        guard now - lastBuzz > 0.03 else { return }
        lastBuzz = now
        let (motor, strength): (UIImpactFeedbackGenerator, CGFloat) = times > 1 || ms > 40 ? (heavy, 1) : ms > 20 ? (medium, 0.9) : (light, ms > 10 ? 1 : 0.6)
        motor.impactOccurred(intensity: strength)
        motor.prepare()
    }

    private func share(_ text: String, from controller: GameViewController) {
        let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = controller.view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: controller.view.bounds.midX, y: controller.view.bounds.midY, width: 1, height: 1)
        sheet.popoverPresentationController?.permittedArrowDirections = []
        controller.top.present(sheet, animated: true)
    }

    /// Answers false when there is no way to write mail on this device. The game then shows the text to copy.
    private func mail(to address: String, subject: String, body: String, from controller: GameViewController, done: @escaping @MainActor (Bool) -> Void) {
        guard !address.isEmpty else { return done(false) }
        if MFMailComposeViewController.canSendMail() {
            let letter = MFMailComposeViewController()
            letter.mailComposeDelegate = self
            letter.setToRecipients([address])
            letter.setSubject(subject)
            letter.setMessageBody(body, isHTML: false)
            controller.top.present(letter, animated: true)
            return done(true)
        }
        var link = URLComponents()
        link.scheme = "mailto"
        link.path = address
        link.queryItems = [URLQueryItem(name: "subject", value: subject), URLQueryItem(name: "body", value: body)]
        guard let url = link.url else { return done(false) }
        UIApplication.shared.open(url, options: [:]) { opened in Task { @MainActor in done(opened) } }
    }

    nonisolated func mailComposeController(_ controller: MFMailComposeViewController, didFinishWith result: MFMailComposeResult, error: (any Error)?) {
        Task { @MainActor in controller.dismiss(animated: true) }
    }
}
