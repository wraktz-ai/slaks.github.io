import Foundation
import WebKit

/// Hands the files of the game, which are all inside the app, to the web view. Nothing is loaded from the internet.
final class GameFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "fulllock"
    /// "localhost" makes WebKit treat the page as a secure one, which the encrypted connections between players need.
    static let start = URL(string: "fulllock://localhost/index.html")!

    private static let types = [
        "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "txt": "text/plain; charset=utf-8",
        "webp": "image/webp", "png": "image/png", "woff2": "font/woff2", "mp3": "audio/mpeg", "bin": "application/octet-stream",
    ]
    private let root = Bundle.main.bundleURL.appendingPathComponent("Game", isDirectory: true).standardizedFileURL
    private let reader = DispatchQueue(label: "game.files", qos: .userInitiated, attributes: .concurrent)
    /// Requests that are still wanted. Only touched on the main thread; answering one that was called off would crash.
    private var open = Set<ObjectIdentifier>()

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        let id = ObjectIdentifier(task as AnyObject)
        open.insert(id)
        guard let url = task.request.url, let file = file(for: url) else { return answer(task, id, status: 404, type: "text/plain", data: Data()) }
        reader.async { [weak self] in
            let data = try? Data(contentsOf: file, options: .mappedIfSafe)
            DispatchQueue.main.async {
                self?.answer(task, id, status: data == nil ? 404 : 200, type: Self.types[file.pathExtension.lowercased()] ?? "application/octet-stream", data: data ?? Data())
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {
        open.remove(ObjectIdentifier(task as AnyObject))
    }

    private func answer(_ task: any WKURLSchemeTask, _ id: ObjectIdentifier, status: Int, type: String, data: Data) {
        guard open.remove(id) != nil, let url = task.request.url else { return }
        let headers = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-cache"]
        guard let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) else { return }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    private func file(for url: URL) -> URL? {
        guard url.scheme == Self.scheme, url.host == Self.start.host else { return nil }
        let path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        return file.path.hasPrefix(root.path + "/") ? file : nil
    }
}
