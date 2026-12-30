// node render.mjs --out frames [--w 1920 --h 1080 --fps 30 --spp 16 --part 0/3 | --at 1.7,3.2]
import { createRequire } from 'module'; import { execSync } from 'child_process'; import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const o = { out: 'frames', w: 1920, h: 1080, fps: 30, spp: 16 }; for (let i = 2; i < process.argv.length; i += 2) o[process.argv[i].slice(2)] = process.argv[i + 1];
const root = path.dirname(fileURLToPath(import.meta.url)), mime = { '.js': 'text/javascript', '.html': 'text/html', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg' };
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire(execSync('npm root -g').toString().trim() + '/')('playwright'); }
const srv = http.createServer((q, r) => { const p = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(p, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': mime[path.extname(p)] || 'application/octet-stream' }); r.end(e ? '' : d); }); }); await new Promise(r => srv.listen(0, r));
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), pg = await b.newPage({ viewport: { width: +o.w, height: +o.h } });
pg.on('console', m => { if (m.type() === 'error' || m.type() === 'warning' && !/GPU stall|ReadPixels/.test(m.text())) console.log('[page]', m.text().slice(0, 1500)); }); pg.on('pageerror', e => console.log('[error]', e.message));
await pg.goto(`http://localhost:${srv.address().port}/studio.html?w=${o.w}&h=${o.h}`); await pg.waitForFunction('window.ready||window.failed', null, { timeout: 60000 }); if (await pg.evaluate('window.failed')) { await b.close(); process.exit(1); }
fs.mkdirSync(o.out, { recursive: true }); const n = Math.round(await pg.evaluate('DUR') * o.fps), [k, of] = (o.part || '0/1').split('/').map(Number), t0 = Date.now(); let c = 0;
const list = o.at ? String(o.at).split(',').map(t => [+t, `t${(+t).toFixed(2)}`]) : Array.from({ length: n }, (_, i) => [i / o.fps, `f${String(i).padStart(4, '0')}`]).filter((_, i) => i % of === k);
for (const [t, name] of list) { const f = path.join(o.out, name + '.png'); if (!o.at && fs.existsSync(f)) continue; const d = await pg.evaluate(([t, s]) => window.frame(t, s), [t, +o.spp]); fs.writeFileSync(f + '.tmp', Buffer.from(d, 'base64')); fs.renameSync(f + '.tmp', f); c++; }
console.log(`${c} frames, ${((Date.now() - t0) / max(c, 1) / 1000).toFixed(2)}s each`); function max(a, b) { return a > b ? a : b; } await b.close(); srv.close();
