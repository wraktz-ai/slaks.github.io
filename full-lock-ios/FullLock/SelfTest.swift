#if DEBUG
import UIKit
import WebKit

/// Drives the game by itself in the simulator and says what it saw: launch the app with "-selftest". Not part of the app that is sold.
@MainActor
enum SelfTest {
    private static var running = false

    static func runIfAsked(in controller: GameViewController) {
        guard ProcessInfo.processInfo.arguments.contains("-selftest"), !running else { return }
        running = true
        Task { await run(controller, controller.web) }
    }

    private static func say(_ text: String) { print("FLTEST \(text)"); fflush(stdout) }
    static func note(_ text: String) { if running { say("NOTE \(text)") } }

    /// "-only drift,online" leaves the rest out.
    private static let only = UserDefaults.standard.string(forKey: "only")?.split(separator: ",").map(String.init)
    private static func wanted(_ name: String) -> Bool { only?.contains(name) ?? true }

    private static func js(_ web: WKWebView, _ code: String) async -> String {
        do { return String(describing: try await web.callAsyncJavaScript(code, arguments: [:], in: nil, contentWorld: .page) ?? "nothing") } catch { return "ERROR \((error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? error.localizedDescription)" }
    }

    /// The script outside waits for this line, takes a picture and leaves a file with that name in Documents. Until then nothing moves on.
    /// The game stands still meanwhile, because a simulated graphics chip leaves the computer no time for anything else.
    private static func shot(_ web: WKWebView, _ name: String) async {
        _ = await js(web, "self.__hold?.(true); return 1")
        let done = URL.documentsDirectory.appending(path: "shot-\(name)")
        try? FileManager.default.createDirectory(at: .documentsDirectory, withIntermediateDirectories: true)
        try? FileManager.default.removeItem(at: done)
        say("shot \(name)")
        for _ in 0..<150 where !FileManager.default.fileExists(atPath: done.path(percentEncoded: false)) { try? await Task.sleep(for: .milliseconds(600)) }
        _ = await js(web, "self.__hold?.(false); return 1")
    }

    /// What the graphics chip holds, to see whether something piles up.
    private static func load(_ web: WKWebView, _ when: String) async {
        _ = await js(web, hold)
        say("held \(when) " + (await js(web, "if (!self.__eye) { self.__eye = 1; FL.canvas.addEventListener('webglcontextlost', () => sessionStorage.setItem('lost', (sessionStorage.getItem('lost') ?? '') + Math.round(performance.now() / 1000) + 's ')); } const m = FL.r.info; return JSON.stringify({ shapes: m.memory.geometries, pictures: m.memory.textures, programs: m.programs.length, up: Math.round(performance.now() / 1000) })")))
    }

    /// "-calm YES" leaves a pause between two pictures. The computer that plays the phone has to do everything else as well.
    private static let hold = "if (self.__hold) return 0; const own = requestAnimationFrame.bind(self), R = \(UserDefaults.standard.bool(forKey: "calm")) ? (f) => own(() => setTimeout(() => f(performance.now()), 70)) : own; self.__q = null; self.requestAnimationFrame = (f) => (self.__q ? (self.__q.push(f), 0) : R((t) => (self.__q ? self.__q.push(f) : f(t)))); self.__hold = (on) => { if (on) self.__q ??= []; else { const L = self.__q ?? []; self.__q = null; for (const f of L) R(f); } }; return 1"

    private static func turn(_ controller: UIViewController, _ way: UIInterfaceOrientationMask) async {
        controller.view.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: way)) { say("turning failed: \($0.localizedDescription)") }
        try? await Task.sleep(for: .seconds(2))
    }

    private static func run(_ controller: GameViewController, _ web: WKWebView) async {
        _ = await js(web, "window.__bad = []; addEventListener('error', (e) => __bad.push(String(e.message))); addEventListener('unhandledrejection', (e) => __bad.push('promise ' + e.reason)); const w = console.error; console.error = (...a) => { __bad.push(a.map(String).join(' ')); w(...a); };")
        say("facts " + (await js(web, """
        const g = FL.r.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'), s = getComputedStyle(document.documentElement);
        const peer = new RTCPeerConnection({ iceServers: [] }); peer.createDataChannel('x'); const offer = await peer.createOffer(); peer.close();
        return JSON.stringify({ secure: isSecureContext, subtle: !!crypto.subtle, peer: offer.sdp.length > 100, socket: typeof WebSocket, pack: typeof CompressionStream, gl: g instanceof WebGL2RenderingContext, gpu: x && g.getParameter(x.UNMASKED_RENDERER_WEBGL), size: [innerWidth, innerHeight, devicePixelRatio], edges: ['--st', '--sr', '--sb', '--sl'].map((k) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;height:var(${k})`; document.body.append(d); const h = d.offsetHeight; d.remove(); return h; }), ram: FLPhone.ram, quality: FL.q.id, sound: navigator.audioSession?.type, audio: FL.snd.ctx?.state, song: FL.snd.now?.title, buzz: typeof navigator.vibrate, agent: navigator.userAgent });
        """)))
        await load(web, "at the start")
        if wanted("home") { await shot(web, "home") }
        await turn(controller, .landscapeRight)
        if wanted("home") { await shot(web, "home_wide") }
        for page in ["garage", "tune", "paint", "career", "quick", "roam", "moto", "meet", "settings", "credits"] where wanted(page) {
            _ = await js(web, "FL.ui.go('\(page)', {}, true); return 1")
            try? await Task.sleep(for: .seconds(2))
            await shot(web, page)
        }
        for (name, plan) in [("drift", "{ mode: 'free', track: 'sakura' }"), ("race", "{ mode: 'race', track: 'neon', laps: 1, rivals: [] }"), ("snow", "{ mode: 'free', track: 'snow' }"), ("crash", "{ mode: 'lab', track: 'lab', test: 'offset', kmh: 95 }"), ("bay", "{ mode: 'roam', track: 'roam', rivals: [] }"), ("ride", "(FL.store.addCar('scarlatta', null, true), { mode: 'free', track: 'park' })")] where wanted(name) {
            await load(web, "before \(name)")
            say("\(name) " + (await js(web, """
            // how long the graphics chip takes to learn the scene: [materials, all] for each part, in milliseconds
            const learnt = [], own = FL.__proto__.warm.bind(FL); FL.warm = async (a, b, c, on) => { const t = performance.now(); let half = 0; await own(a, b, c, async (k) => { if (k >= 0.5 && !half) half = performance.now(); return on ? on(k) : new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); }); learnt.push([Math.round((half || performance.now()) - t), Math.round(performance.now() - t)]); };
            const t0 = performance.now(); await FL.drive(\(plan)); const load = Math.round(performance.now() - t0), s = FL.session, { DriftBot, Racer } = await import('./js/ai.js'); if (s.look2) { s.view1 = 2; s.go(); } else if (s.jobs) FL.input.keys.add('ArrowUp'); else if (s.bike) s.auto = new Racer(s.me.car, s.track, { skill: 0.7 }); else if ('\(name)' !== 'race') s.auto = new DriftBot(s.me.car, s.track);
            await new Promise((r) => setTimeout(r, 6000)); let n = 0, on = true; const t1 = performance.now(), f = () => { n++; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); await new Promise((r) => setTimeout(r, 5000)); on = false; FL.input.keys.clear();
            return JSON.stringify({ load, learnt, fps: +(n / (performance.now() - t1) * 1000).toFixed(1), scale: +FL.scale.toFixed(2), speed: +s.me.car.speed.toFixed(1), state: s.state, crash: s.report?.(), traffic: s.traffic?.flow.cars.length });
            """)))
            await shot(web, name)
            _ = await js(web, "FL.leave('home'); return 1")
            try? await Task.sleep(for: .seconds(1))
        }
        if wanted("online") {
            _ = await js(web, "FL.store.pick(FL.store.kind(false)); return 1")
            say("online " + (await js(web, """
            const { meetCfg } = await import('./js/lobby.js'), p = FL.toMeet(null, meetCfg(FL, 'code')); FL.net.open('code', 'SELFTEST'); await p; const seen = new Set(); for (let i = 0; i < 40; i++) { seen.add(FL.net.status + (FL.net.why ? ':' + FL.net.why : '')); await new Promise((r) => setTimeout(r, 500)); } return JSON.stringify({ states: [...seen], cars: FL.session.others.length });
            """)))
            await shot(web, "lot")
        }
        await load(web, "at the end")
        say("graphics lost " + (await js(web, "return sessionStorage.getItem('lost') ?? 'never'")))
        say("kept " + (await js(web, "FL.leave('home'); FL.store.earn(1234); FL.store.flush(); return JSON.stringify({ cash: FL.store.cash, stored: localStorage.getItem('fulllock.v1')?.length })")))
        Vault.set("test"); say("keychain \(Vault.get() == "test")"); Vault.set(nil)
        say("errors " + (await js(web, "return JSON.stringify(window.__bad ?? ['the page was reloaded'])")))
        // The web view loses everything it has stored. The garage has to come back from the file.
        try? await Task.sleep(for: .seconds(1))
        _ = await js(web, "localStorage.clear(); FL.store.flush = FL.store.write = () => {}; return 1")
        controller.load()
        try? await Task.sleep(for: .seconds(12))
        say("restored " + (await js(web, "return JSON.stringify({ cash: FL.store.cash })")))
        say("done")
    }
}
#endif
