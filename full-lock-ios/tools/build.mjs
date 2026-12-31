// Makes the App Store edition of the game out of the web game: node tools/build.mjs [--store] [folder]
// It copies only what the app needs into Game/, takes out everything meant for web pages, leaves out the vehicles that may not be in a
// shop, and then reads all of it again: any real brand or web wording that is left stops the build. --store also stops when the contact details are missing.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'; import { dirname, join, posix } from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { BIKES, CARS, ENGINES, LOOKS, NO_BIKE, NO_ENGINE, NO_VOICE, OUT, VOICES } from '../app/names.mjs';
const ios = dirname(dirname(fileURLToPath(import.meta.url))), web = join(dirname(ios), 'full-lock'), args = process.argv.slice(2), STORE = args.includes('--store'), SVC = args.find((a) => a.startsWith('--service='))?.slice(10) ?? join(web, 'js/service.js'), to = args.find((a) => !a.startsWith('--')) ?? join(ios, 'Game');
const conf = JSON.parse(readFileSync(join(ios, 'app/config.json'), 'utf8')), die = (m) => { console.error('STOPPED: ' + m); process.exit(1); }, missing = ['support', 'maker'].filter((k) => !conf[k]);
if (STORE && missing.length) die(`app/config.json has no ${missing.join(' and no ')}. Both are shown to players and to Apple.`); conf.support ||= 'support@example.com'; conf.maker ||= 'the Full Lock team';
const fill = (t) => t.replace(/@(version|site|support|maker|age|rules|updated|source)@/g, (_, k) => String(conf[k])), put = (f, d) => { mkdirSync(dirname(join(to, f)), { recursive: true }); writeFileSync(join(to, f), d); }, text = (f) => readFileSync(join(web, f), 'utf8');
rmSync(to, { recursive: true, force: true }); mkdirSync(to, { recursive: true });

// /*web*/ … /*end*/ is left out, /*web*/ … /*app … end*/ is swapped, /*dev*/ is for trying things out.
const strip = (t, f) => { const s = t.replace(/\/\*(?:web|dev)\*\/(?:[\s\S]*?)(?:\/\*end\*\/|\/\*app ([\s\S]*?) end\*\/)/g, (_, app) => app ?? ''); if (/\/\*(web|dev|end)\*\/|\/\*app | end\*\//.test(s)) die(`${f}: a mark is left open`); return s; };
const lean = (t) => t.split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n').replace(/\n{3,}/g, '\n\n');
// Every change has to fit exactly once, so a change in the web game cannot slip past unnoticed.
const edit = (t, f, L) => { for (const [a, b, n = 1] of L) { const c = t.split(a).length - 1; if (c !== n) die(`${f}: found ${c} times instead of ${n}: ${a.slice(0, 90)}`); t = t.split(a).join(b); } return t; };
const ids = { ...CARS, ...BIKES }, gone = { ...OUT, ...NO_BIKE }, all = [...Object.keys(ids), ...Object.keys(gone)], WEB = await import(pathToFileURL(join(web, 'js/cars.js'))), title = (id) => `${WEB.CAR[id].make} ${WEB.CAR[id].name}`, esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Takes one piece out, which has to be there exactly once.
const without = (t, f, r, what) => { const n = [...t.matchAll(new RegExp(r, 'g'))].length; if (n !== 1) die(`${f}: found ${n} times instead of once: ${what}`); return t.replace(new RegExp(r), ''); };
for (const id of Object.keys(WEB.CAR)) if (!all.includes(id)) die(`${id} is new. Look at its licence and its badges, then put it into app/names.mjs`); for (const id of all) if (!WEB.CAR[id]) die('the web game has no ' + id);
const engines = (s) => { for (const [k, n] of Object.entries(ENGINES)) s = s.replaceAll(`engine: '${k}'`, `engine: '${n}'`); return s; };

const { SERVICE } = await import(pathToFileURL(SVC)), service = SERVICE ? [...new Set([SERVICE.auth ?? 'https://identitytoolkit.googleapis.com', SERVICE.token ?? 'https://securetoken.googleapis.com', SERVICE.db].map((u) => new URL(u).origin))].join(' ') : '';
// Both editions have to agree on the names in a saved garage.
{ const { shared } = await import(pathToFileURL(join(web, 'js/ids.js'))); for (const [k, n] of Object.entries(ids)) if (shared({ cur: k }).cur !== n) die(`js/ids.js does not call ${k} ${n}`); for (const [k, n] of Object.entries(ENGINES)) if (shared({ cars: { x: { swap: k } } }).cars.x.swap !== n) die(`js/ids.js does not call ${k} ${n}`); }

// ---------- the words in the game's lists ----------
const EDITS = {
  'js/cars.js': (t, f) => {
    let s = t; for (const id of Object.keys(OUT)) s = without(s, f, `\\n  \\{ id: '${id}',[\\s\\S]*?(?=\\n  \\{ id: |\\n\\];)`, id);
    for (const [id, o] of Object.entries(LOOKS)) { const a = s.indexOf(`\n  { id: '${id}'`), e = s.indexOf('\n  { id: ', a + 5); let b = s.slice(a, e); b = edit(b, f + ' ' + id, [[b.match(/, color: '[^']*'/)[0], `, color: '${o.color}'`], [b.match(/colors: \[[^\]]*\]/)[0], `colors: [${o.colors.map((x) => `'${x}'`).join(', ')}]`]]); s = s.slice(0, a) + b + s.slice(e); } return engines(s);
  },
  'js/bikes.js': (t, f) => engines(Object.keys(NO_BIKE).reduce((s, id) => without(s, f, `\\n  D\\('${id}',[\\s\\S]*?(?=\\n  D\\('|\\n\\];)`, id), t)),
  // Every engine under its name in the app, and only those somebody drives.
  'js/physics.js': (t, f) => motors(t, f).replace(/SWAPS = \{([^}]*)\}/, (_, l) => `SWAPS = {${l.replace(/'?(\w+)'?: /g, (m, k) => `${ENGINES[k] ?? k}: `)}}`),
  'js/bike.js': (t, f) => motors(t, f),
  'js/sounds.js': (t, f) => { let s = edit(t, f, [["  nismo: ['Nismo', '1000 Handz'],\n", ''], ["  gt3: ['GT3', '1000 Handz'],\n", ''], ['soulrun tokyo nismo', 'soulrun tokyo'], ['liveaction gt3 renegade', 'liveaction renegade']]); for (const [k, n] of Object.entries({ ...ENGINES, ...VOICES })) s = s.replace(`\n  '${k}': [[`, `\n  ${n}: [[`); for (const k of NO_VOICE) s = without(s, f, `\\n  '${k}': [^\\n]*`, k); return s; },
  'js/carparts.js': (t, f) => Object.keys(OUT).filter((id) => t.includes(`'m:${id}': {`)).reduce((s, id) => without(s, f, ` 'm:${id}': \\{[^}]*\\},`, id), t),
  'js/carview.js': (t, f) => t.replace(/static deep = \{([^}]*)\}/, (_, l) => `static deep = { ${l.trim().split(', ').map((x) => x.split(': ')).filter(([k]) => !gone[k]).map(([k, v]) => `${ids[k] ?? die(`${f}: ${k}`)}: ${v}`).join(', ')} }`),
  'js/police.js': (t, f) => edit(t, f, [["const UNIT = 'r34'", `const UNIT = '${CARS.r34}'`]]),
  // Whoever drives a car that is left out gets another one.
  'js/career.js': (t, f) => edit(t, f, [
    ["name: 'Daiki', car: 'ae86', line: 'You park here now? Prove it.', look: { design: 'panda', colors: ['#f4f4f1', '#141518',", "name: 'Daiki', car: 'ae86', line: 'You park here now? Prove it.', look: { design: 'panda', colors: ['#e9e4d4', '#1f3f6b',"], ["name: 'Rena', car: 's15'", "name: 'Rena', car: 'delta'"], 
    ["name: 'Zero', car: 'svj'", "name: 'Zero', car: 'sv'"], ["name: 'Mei', car: 'f40'", "name: 'Mei', car: 'p1'"], ["name: 'Paolo', car: 's15'", "name: 'Paolo', car: 'ek9'"],
    ["name: 'Mateo', car: 'h2r', line: 'It has a blower. You have courage. Let us see which is quicker.'", "name: 'Mateo', car: 'gsxr', line: 'Half a mile is a long time to hold your breath.'"]]).replace(/'m:(\w+)', |, 'm:(\w+)'(?=\])/g, (m, a, b) => (gone[a ?? b] ? '' : m)), // wheels of cars that are not here
  'js/regulars.js': (t, f) => edit(['phantom', 'laferrari', 'sarthe'].reduce((s, id) => without(s, f, `\\n  \\{ name: '\\w+', car: '${id}'[^\\n]*`, id), t), f, [
    ["name: 'Rena', car: 's15'", "name: 'Rena', car: 'delta'"], ["name: 'Mei', car: 'f40'", "name: 'Mei', car: 'p1'"], ["['No ejector seat. Everyone asks.', 'Much obliged.', 'Very well. Shaken it is.']", "['Yes, the leather is real. Everyone asks.', 'Much obliged.', 'Very well. After you.']"]]),
  'js/wire.js': (t, f) => edit(t, f, [["'full-lock-meet-1'", "'full-lock-app-1'"]]),
  'js/credits.js': (t, f) => {
    let s = t; for (const id of Object.keys(gone)) s = without(s, f, `\\n    \\['${esc(title(id))}', [^\\n]*`, title(id)); for (const n of ['Nismo', 'GT3']) s = without(s, f, `\\n    \\['${n}', [^\\n]*`, n); for (const id of Object.keys(ids)) if (!s.includes(`['${title(id)}', `)) die(`${f}: nobody is credited for ${title(id)}`);
    s = s.split('\n').map((l) => { const m = l.match(/^(\s+\[')((?:[^'\\]|\\.)*)(', '(?:[^'\\]|\\.)*', '(\w+)', '([^']*)'\],)$/); return !m || m[4] === 'by3' || !BRAND.test(m[2]) ? l : `${m[1]}${/tire|burnout/i.test(m[2]) ? 'Tyre recording' : /shutter/i.test(m[2]) ? 'Camera shutter' : /low.?poly|bus|van/i.test(m[2]) ? 'Everyday vehicle' : 'Engine recording'}${m[3]}`; }).join('\n');
    return edit(s.replace(/\n  \['Hands in VR'[\s\S]*?\n  \]\],/, ''), f, [['The licence text is in CREDITS.md.', 'The licence text is at the end of this page.']]);
  },
  'js/screens.js': (t, f) => edit(t, f, [["h('small', `${who}, ${LICENCE[l][0]}`))))))));", "h('small', `${who}, ${LICENCE[l][0]}`)))))), licences()));"], ["import { about } from './pages.js';", "import { about, licences } from './pages.js';"], ["sel: 'cb500'", `sel: '${BIKES.r3}'`, 3]]),
  'js/moto.js': (t, f) => edit(t, f, [["sel: 'cb500'", `sel: '${BIKES.r3}'`]]),
  // the engine bay goes by the engine's name
  'js/bay.js': (t, f) => { let s = t; for (const [k, n] of Object.entries(ENGINES)) s = s.replace(new RegExp(`([{,] )'?${k}'?: \\[`), (_, a) => `${a}${n}: [`); for (const k of NO_ENGINE) s = s.replace(new RegExp(` ${k}: \\[[^\\]]*\\],?`), ''); return s; },
  'js/session.js': (t, f) => edit(t, f, [["me.def.id === 'ae86'", `me.def.id === '${ids.ae86}'`]]),
  'js/net.js': (t, f) => edit(t, f, [["'ae86'", `'${ids.ae86}'`], ['CAR.ae86', `CAR.${ids.ae86}`]]),
  'js/store.js': (t, f) => edit(t, f, [["cars: { ae86: newSetup(CAR.ae86) }, cur: 'ae86'", `cars: { ${ids.ae86}: newSetup(CAR.${ids.ae86}) }, cur: '${ids.ae86}'`]]),
  'index.html': (t, f) => edit(t, f, [['<meta name="description" content="A drift, touge and drag racing game for your phone. Tune your cars, paint your own liveries and go sideways.">\n', `<meta http-equiv="Content-Security-Policy" content="${csp()}">\n`], ['<meta name="theme-color" content="#0b0d0e">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">\n<meta name="apple-mobile-web-app-title" content="Full Lock">\n<link rel="manifest" href="manifest.webmanifest">\n<link rel="icon" href="img/icon-192.png">\n<link rel="apple-touch-icon" href="img/icon-180.png">\n', ''], ['<noscript>Full Lock needs JavaScript to run.</noscript>\n', '']]),
};
// The table of engines of cars or of motorcycles.
function motors(t, f) { let s = t; for (const k of NO_ENGINE) if (new RegExp(`(^|[\\s{,])${k}: \\{ name: `).test(s)) s = without(s, f, f === 'js/bike.js' ? ` ${k}: \\{ name: [^}]*\\},` : `\\n  ${k}: \\{ name: [^\\n]*`, k); for (const [k, n] of Object.entries(ENGINES)) s = s.replace(new RegExp(`([\\s{,])'?${k}'?: \\{ name: `), `$1${n}: { name: `).replaceAll(`voice: '${k}'`, `voice: '${n}'`); for (const [k, n] of Object.entries(VOICES)) s = s.replaceAll(`voice: '${k}'`, `voice: '${n}'`); return s; }
const RENAME = ['js/cars.js', 'js/bikes.js', 'js/career.js', 'js/regulars.js', 'js/carparts.js', 'js/lab.js'], rename = (t) => t.replace(new RegExp(`(['":]|: |\\{ )(${Object.keys(ids).join('|')})(?=['"]|: \\{ name)`, 'g'), (_, a, id) => a + ids[id]);
// The page may only run what is inside the app, and only talk to the relays and to the list of players who are shut out.
const csp = () => { const relays = [...(text('js/wire.js').match(/const RELAYS = \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([\w.-]+)'/g)].map((m) => 'wss://' + m[1]); if (relays.length < 5) die('no relays found'); const me = "'self' fulllock:"; return `default-src 'none'; script-src ${me} 'wasm-unsafe-eval'; style-src ${me} 'unsafe-inline'; img-src ${me} blob: data:; font-src ${me}; media-src ${me} blob: data:; connect-src ${me} blob: data: ${new URL(conf.site).origin}${service ? ' ' + service : ''} ${[...new Set(relays)].join(' ')}; base-uri 'none'; form-action 'none'`; };

// ---------- what must not be in the app ----------
const BRAND = /\b(toyota|sprinter|trueno|corolla|supra|altezza|lexus|scion|fr-s|brz|gt-?86|ae-?86|4a-?ge|1g-fe|2jz\w*|two-jay|nissan|silvia|skyline|gt-?r|nismo|maxima|rb26\w*|sr20\w*|mazda|rx-?7|fd3s|13b\w*|bmw|m3|e46|s54|ford|mustang|coyote|dodge|challenger|srt|hellcat|hemi|chrysler|porsche|911|gt3|chevrolet|chevy\w*|corvette|stingray|c8|lt2|lamborghini|lambo|hurac[aá]n|evo|countach|lpi|svj|aventador|urus|si[aá]n|fkp|ferr?ari\w*|f40|laferrari|mclaren|720s?|p720|bugatti|chiron|rolls|royce|phantom|cullinan|wraith|bentley|sarthe|continental|mercedes|benz|amg|s ?600|g ?63|w12|gullwing|300 ?sl|sl300|aston|db11|maserati|granturismo|mc stradale|mcs|pagani|huayra|audi|r8|lotus|elise|mini cooper|wrx|vespa|piaggio|yamaha|yz-?250|yzf|mt-?09|honda|cb-?500f?|vfr ?400|kawasaki|ninja|h2r|z1000|harley|davidson|iron 883|sportster|ducati|panigale|xdiavel|suzuki|gsx-?r\w*|triumph|nsx|miata|mx-?5|eunos|fairlady|240z|lancia|integrale|civic|type ?r|camaro|mitsubishi|lancer|rs ?5|testarossa|gt3 ?rs|diablo|isuzu|minicab|acura|datsun|subaru|rover|vw|volkswagen|jeep|tesla|brembo|bridgestone|michelin|pirelli|dunlop|falken|recaro|sparco|momo|bbs|enkei|canon|initial d|fr legends|need for speed|forza|gran turismo|midnight club|red bull|monster energy)\b/i;
const WEBBY = /\b(claude\w*|anthropic|android|browser|chrome tab|safari|website|web page|home screen|cloud\.js|offline\.js|vr\.js|virtual reality|headset|serviceworker|sw\.js|beta version|test version|coming soon|lorem|todo|fixme|fan-made|localhost)\b/i;
// Short ones also turn up as numbers, in shader code and in drawings.
const SHORT = /^(m3|c8|r8|vw|hemi|rolls|720|911|e46|s54|evo|continental|rs5|type r|dodge)$/i;
const scan = (f, t) => {
  if (f.startsWith('vendor/') || f === 'licences.txt') return []; const bad = []; for (const [i, l0] of t.split('\n').entries()) {
    let l = l0; if (f === 'js/credits.js') { if (/'by3', '/.test(l)) continue; l = l.replace(/'[\w.-]+\.\w+\/[^']*'/g, "''"); } if (f === 'js/words.js' && i < 2) continue; if (f === 'style.css' || f === 'index.html') l = l.replace(/#[0-9a-f]{3,8}\b/gi, '');
    for (const r of [BRAND, WEBBY]) for (const m of l.matchAll(new RegExp(r, 'gi'))) {
      const w = m[0], quoted = /['"`:][\w .-]*$/.test(l.slice(Math.max(0, m.index - 24), m.index)); if (SHORT.test(w) && (f === 'style.css' || w === w.toLowerCase() && !quoted || /[<>=/]/.test(l.slice(m.index - 3, m.index)) || /^\d+$/.test(w) && !/^['"`]/.test(l[m.index - 1]))) continue; if ((/^(website|browser)$/.test(w) && f === 'js/legal.js') || (/^vw$/i.test(w) && w !== 'VW') || (f === 'js/roamplan.js' && w === 'r8')) continue; // a race in free roam is called r8
      bad.push(`${f}:${i + 1}: ${w}   … ${l.slice(Math.max(0, m.index - 40), m.index + 60)}`);
    }
  } return bad;
};

// ---------- putting it together ----------
const done = new Set(), queue = ['js/main.js'], used = new Set(), app = { 'js/ids.js': 'ids.js', 'js/edition.js': 'edition.js', 'js/legal.js': 'legal.js', 'js/pages.js': 'pages.js' }, texts = {};
while (queue.length) {
  const f = queue.shift(); if (done.has(f)) continue; done.add(f); if (f.startsWith('vendor/')) { used.add(f); put(f, readFileSync(join(web, f))); for (const m of readFileSync(join(web, f), 'utf8').matchAll(/from\s*["'](\.\/[\w.]+)["']/g)) queue.push('vendor/' + m[1].slice(2)); continue; }
  let t = f === 'js/service.js' ? readFileSync(SVC, 'utf8') : app[f] ? fill(readFileSync(join(ios, 'app', app[f]), 'utf8')) : strip(text(f), f); if (EDITS[f]) t = EDITS[f](t, f); if (RENAME.includes(f)) t = rename(t); t = lean(t); texts[f] = t; for (const m of t.matchAll(/(?:from\s*|import\s*\(\s*|import\s*)['"](\.\.?\/[\w./-]+)['"]/g)) queue.push(posix.normalize(posix.join(posix.dirname(f), m[1])));
}
texts['index.html'] = EDITS['index.html'](strip(text('index.html'), 'index.html'), 'index.html'); texts['style.css'] = strip(text('style.css'), 'style.css') + readFileSync(join(ios, 'app/app.css'), 'utf8');
for (const [f, t] of Object.entries(texts)) put(f, t);
{ const t = text('CREDITS.md'), m = t.match(/## Paper for the people\n([\s\S]*?)\n## MIT License for the Rocketbox people\n([\s\S]*?)\n## /) ?? die('CREDITS.md has changed'), lib = (n) => readFileSync(join(web, `vendor/${n}.LICENSE.txt`), 'utf8').trim(), part = (h, x) => `${h}\n${'='.repeat(h.length)}\n\n${x.trim()}`; put('licences.txt', [part('three.js', lib('three')), part('meshoptimizer', lib('meshopt')), part('Trystero and noble-secp256k1', lib('trystero')), part('Rocketbox Avatar Library', `${m[2].trim()}\n\nThe people were first described in: ${m[1].trim()}`), readFileSync(join(web, 'fonts/LICENSES.txt'), 'utf8').trim()].join('\n\n\n') + '\n'); }

// Models and pictures under the app's names. The few in ios/img show what looks different here.
const head = (b, f) => { const n = b.readUInt32LE(0), h = JSON.parse(b.subarray(4, 4 + n).toString()); f(h); let x = Buffer.from(JSON.stringify(h)); x = Buffer.concat([x, Buffer.alloc((4 - x.length % 4) % 4, 32)]); const l = Buffer.alloc(4); l.writeUInt32LE(x.length); return Buffer.concat([l, x, b.subarray(4 + n)]); };
const model = (a, b, nw) => put(`cars/${b}.bin`, head(readFileSync(join(web, 'cars', a + '.bin')), (h) => { delete h.src; if (nw && h.id) h.id = nw; const w = JSON.stringify(h).match(BRAND); if (w && !SHORT.test(w[0])) die(`cars/${a}.bin says ${w[0]}`); }));
for (const [id, nw] of Object.entries(ids)) { const b = BIKES[id] ? 'b_' : ''; for (const x of ['', '.s']) model(b + id + x, b + nw + x, nw); if (existsSync(join(web, 'cars', `w_${id}.bin`))) model('w_' + id, 'w_' + nw, nw); } for (const n of ['rider', 'rider.s', 'traffic']) model(n, n);
const pic = (d, a, b) => { const own = join(ios, 'img', d, b); put(`img/${d}/${b}`, readFileSync(existsSync(own) ? own : join(web, 'img', d, a))); };
for (const [id, nw] of Object.entries(ids)) { if (LOOKS[id] && !existsSync(join(ios, 'img/cars', nw + '.webp'))) die(`${nw} looks different here and has no picture, run tools/pictures.mjs`); pic('cars', `${id}.webp`, `${nw}.webp`); for (const m of ['', '-m']) pic('side', `${id}${m}.webp`, `${nw}${m}.webp`); if (existsSync(join(web, 'img/rims', `${id}.webp`))) pic('rims', `${id}.webp`, `${nw}.webp`); }
for (const f of readdirSync(join(web, 'img/tracks'))) pic('tracks', f, f);
{ const low = Object.fromEntries(Object.entries({ ...ENGINES, ...VOICES }).map(([k, n]) => [k.toLowerCase(), n.toLowerCase()])); for (const f of readdirSync(join(web, 'audio'))) { if (/^m_(nismo|gt3)\./.test(f) || NO_VOICE.some((k) => f === `e_${k.toLowerCase()}.mp3`)) continue; const e = f.match(/^e_(\w+)\.mp3$/); put(`audio/${e ? `e_${low[e[1]] ?? e[1]}.mp3` : f}`, readFileSync(join(web, 'audio', f))); } }
for (const d of ['fonts', 'sky', 'tex']) for (const f of readdirSync(join(web, d))) if (!/\.txt$|^hand\.bin$/.test(f)) { const own = join(ios, d, f); put(`${d}/${f}`, readFileSync(existsSync(own) ? own : join(web, d, f))); }

// What the app tells Apple about data, in the form Xcode reads. Kept in step with the privacy policy.
{ const kind = (t) => `\t\t<dict>\n\t\t\t<key>NSPrivacyCollectedDataType</key>\n\t\t\t<string>NSPrivacyCollectedDataType${t}</string>\n\t\t\t<key>NSPrivacyCollectedDataTypeLinked</key>\n\t\t\t<true/>\n\t\t\t<key>NSPrivacyCollectedDataTypeTracking</key>\n\t\t\t<false/>\n\t\t\t<key>NSPrivacyCollectedDataTypePurposes</key>\n\t\t\t<array>\n\t\t\t\t<string>NSPrivacyCollectedDataTypePurposeAppFunctionality</string>\n\t\t\t</array>\n\t\t</dict>\n`, list = (k, x) => `\t<key>${k}</key>\n${x ? `\t<array>\n${x}\t</array>` : '\t<array/>'}\n`;
  const x = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n\t<key>NSPrivacyTracking</key>\n\t<false/>\n${list('NSPrivacyTrackingDomains', '')}${list('NSPrivacyCollectedDataTypes', SERVICE ? ['EmailAddress', 'UserID', 'GameplayContent'].map(kind).join('') : '')}${list('NSPrivacyAccessedAPITypes', '')}</dict>\n</plist>\n`; if (to === join(ios, 'Game')) writeFileSync(join(ios, 'FullLock/PrivacyInfo.xcprivacy'), x); }

const bad = Object.entries(texts).flatMap(([f, t]) => scan(f, t)), names = [], PLAIN = /^(ghost|iron|delta|r1|r3|sv|p1)$/;
for (const [f, t] of Object.entries(texts)) if (!f.startsWith('vendor/') && f !== 'js/ids.js') for (const m of t.matchAll(new RegExp(`['"\`](?:m:|b_|w_)?(${[...all, ...Object.keys(ENGINES), ...NO_ENGINE, ...Object.keys(VOICES)].join('|')})['"\`]`, 'g'))) if (!PLAIN.test(m[1])) bad.push(`${f}: still says ${m[0]}   … ${t.slice(Math.max(0, m.index - 40), m.index + 50).replace(/\n/g, ' ')}`); const walk = (d) => readdirSync(join(to, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(posix.join(d, e.name)) : [posix.join(d, e.name)])), files = walk('.'); for (const f of files) if (all.some((id) => new RegExp(`(^|[/_])${id}[.-]`).test(f)) || /nismo|gt3/.test(f)) names.push(f);
if (bad.length || names.length) die(`left in the app:\n${[...bad, ...names].join('\n')}`);
console.log(`${files.length} files, ${(files.reduce((a, f) => a + statSync(join(to, f)).size, 0) / 1e6).toFixed(1)} MB in ${to}`); if (missing.length) console.log(`Not ready for the store yet: ${missing.join(' and ')} missing in app/config.json. Stand-ins are in this copy.`);
