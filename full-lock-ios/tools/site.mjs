// Writes the public pages the App Store asks for: help and contact, privacy policy, house rules, and the list of players who are shut out.
// node tools/site.mjs   Writes ../full-lock-app/. The list itself is left alone once it exists.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { dirname, join } from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ios = dirname(dirname(fileURLToPath(import.meta.url))), out = join(dirname(ios), 'full-lock-app'), conf = JSON.parse(readFileSync(join(ios, 'app/config.json'), 'utf8')); const missing = ['support', 'maker'].filter((k) => !conf[k]); if (missing.length) console.log(`app/config.json has no ${missing.join(' and no ')} yet. The pages say so.`);
const fill = (t) => t.replace(/@(version|site|support|maker|age|rules|updated|source)@/g, (_, k) => String(conf[k] || { support: 'ADDRESS TO COME', maker: 'NAME TO COME' }[k])), dir = mkdtempSync(join(tmpdir(), 'fl-')); writeFileSync(join(dir, 'package.json'), '{"type":"module"}'); writeFileSync(join(dir, 'service.js'), readFileSync(join(dirname(ios), 'full-lock/js/service.js'))); writeFileSync(join(dir, 'legal.js'), fill(readFileSync(join(ios, 'app/legal.js'), 'utf8'))); const { TEXT } = await import(pathToFileURL(join(dir, 'legal.js'))); rmSync(dir, { recursive: true });
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), line = (t) => t.split(/(https:\/\/[^\s]+[^\s.,]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/).map((s, i) => (i % 2 ? `<a href="${s.includes('://') ? s : 'mailto:' + s}">${esc(s)}</a>` : esc(s))).join('');
const body = (k) => TEXT[k][1].map(([h, ...p]) => `<section>${h ? `<h2>${esc(h)}</h2>` : ''}${p.map((x) => (Array.isArray(x) ? `<ul>${x.map((y) => `<li>${line(y)}</li>`).join('')}</ul>` : `<p>${line(x)}</p>`)).join('')}</section>`).join('\n'), FILE = { help: 'index', privacy: 'privacy', rules: 'rules' }, NAV = { help: 'Help and contact', privacy: 'Privacy policy', rules: 'House rules' };
const CSS = `@font-face{font-family:BC;font-style:italic;font-weight:900;font-display:swap;src:url(../full-lock/fonts/bc9i.woff2) format("woff2")}@font-face{font-family:S;font-weight:500;font-display:swap;src:url(../full-lock/fonts/ss5.woff2) format("woff2")}@font-face{font-family:S;font-weight:700;font-display:swap;src:url(../full-lock/fonts/ss7.woff2) format("woff2")}
:root{color-scheme:dark}*{box-sizing:border-box;margin:0}body{font:500 1.08rem/1.6 S,"Arial Narrow",sans-serif;background:#0b0d0e;color:#eef1f0;padding-bottom:3rem}header{border-bottom:1px solid #363c3f;padding:1.3rem max(1.2rem,calc(50vw - 23rem)) 0}header b{font:italic 900 2.2rem/1 BC,"Arial Narrow",sans-serif;text-transform:uppercase}nav{display:flex;flex-wrap:wrap;gap:.2rem 1.6rem;margin-top:.8rem}nav a{color:#a5adaf;padding:.6rem 0 .75rem;text-decoration:none}nav a[aria-current]{color:#eef1f0;box-shadow:inset 0 -3px 0 #ff4b27}nav a:hover{color:#eef1f0}
main{padding:1.8rem max(1.2rem,calc(50vw - 23rem))}h1{font-size:2rem;line-height:1.15;margin-bottom:1rem}h2{font-size:1.25rem;line-height:1.25;margin:1.8rem 0 .4rem}p,ul{margin-bottom:.7rem}ul{padding-left:1.3rem}li{margin-bottom:.4rem}a{color:#eef1f0;text-decoration-color:#ff4b27;text-underline-offset:3px;overflow-wrap:anywhere}:focus-visible{outline:2px solid #eef1f0;outline-offset:3px}`;
mkdirSync(out, { recursive: true }); for (const k of Object.keys(FILE)) writeFileSync(join(out, FILE[k] + '.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Full Lock: ${esc(TEXT[k][0])}</title>
<style>${CSS}</style>
</head>
<body>
<header><b>Full Lock</b><nav aria-label="Pages">${Object.keys(FILE).map((n) => `<a href="${FILE[n] === 'index' ? './' : FILE[n] + '.html'}"${n === k ? ' aria-current="page"' : ''}>${NAV[n]}</a>`).join('')}</nav></header>
<main>
<h1>${esc(TEXT[k][0])}</h1>
${body(k)}
</main>
</body>
</html>
`); if (!existsSync(join(out, 'bans.json'))) writeFileSync(join(out, 'bans.json'), '[]\n'); console.log('pages in ' + out);
