// Lists every file the game needs, with a version made from their contents, in sw.js. Usage: node tools/stamp.mjs
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url), skip = /^(sw\.js|tools\/|README\.md)|\.txt$/;
const walk = (d) => readdirSync(new URL(d, root), { withFileTypes: true }).flatMap((e) => (e.name.startsWith('.') ? [] : e.isDirectory() ? walk(`${d}${e.name}/`) : [d + e.name]));
const files = walk('').filter((f) => !skip.test(f)).sort(), sum = createHash('sha256'); for (const f of files) sum.update(f).update(readFileSync(new URL(f, root)));
const version = sum.digest('hex').slice(0, 12), sw = new URL('sw.js', root), src = readFileSync(sw, 'utf8');
writeFileSync(sw, src.replace(/^const VERSION = .*$/m, `const VERSION = '${version}';`).replace(/^const FILES = .*$/m, `const FILES = ${JSON.stringify(['./', ...files])};`));
console.log(version, files.length, 'files');
