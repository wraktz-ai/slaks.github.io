// Lists every file the game needs in sw.js, each with a mark made from its contents and its size in kB. Usage: node tools/stamp.mjs
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url), skip = /^(sw\.js|accounts\.rules\.json|tools\/)|\.(txt|md)$/;
const walk = (d) => readdirSync(new URL(d, root), { withFileTypes: true }).flatMap((e) => (e.name.startsWith('.') ? [] : e.isDirectory() ? walk(`${d}${e.name}/`) : [d + e.name]));
const list = {}; let kb = 0; for (const f of walk('').filter((x) => !skip.test(x)).sort()) { const b = readFileSync(new URL(f, root)), n = Math.ceil(b.length / 1000); kb += n; list[f] = [createHash('sha256').update(b).digest('hex').slice(0, 8), n]; }
const sw = new URL('sw.js', root); writeFileSync(sw, readFileSync(sw, 'utf8').replace(/^const FILES = .*$/m, () => `const FILES = ${JSON.stringify(list)};`)); console.log(Object.keys(list).length, 'files', (kb / 1000).toFixed(1), 'MB');
