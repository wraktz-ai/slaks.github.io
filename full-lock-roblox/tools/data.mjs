// Copies the tables of the web game (cars, engines, parts, courses, career) into Luau modules, so both games share one set of numbers.
// Run: node tools/data.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const WEB = new URL('../../full-lock/js/', import.meta.url), OUT = new URL('../src/shared/Data/', import.meta.url); mkdirSync(OUT, { recursive: true });
const { CARS } = await import(new URL('cars.js', WEB)), { ENGINES, SWAPS, PARTS, CLASSES } = await import(new URL('physics.js', WEB));
const src = (f) => readFileSync(new URL(f, WEB), 'utf8');
// Takes one `const NAME = …;` out of a module that needs a browser, and runs just that.
const grab = (f, name, env = {}) => { const s = src(f), m = new RegExp(`(?:export )?const ${name} = `).exec(s); let i = m.index + m[0].length, d = 0, q = null; const a = i; for (; ; i++) { const c = s[i]; if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; } if (c === "'" || c === '"' || c === '`') { q = c; continue; } if (c === '/' && s[i + 1] === '/') { while (s[i] !== '\n') i++; continue; } if ('[{('.includes(c)) d++; if (']})'.includes(c)) d--; if ((c === ';' || c === ',') && d === 0) break; } return new Function(...Object.keys(env), `return (${s.slice(a, i)});`)(...Object.values(env)); };
const id = /^[A-Za-z_]\w*$/, KW = new Set('and break do else elseif end false for function if in local nil not or repeat return then true until while'.split(' '));
export function lua(v, ind = '', wide = 150) {
  if (v === null || v === undefined) return 'nil'; if (typeof v === 'number') return v === Infinity ? 'math.huge' : String(v); if (typeof v === 'boolean') return String(v); if (typeof v === 'string') return JSON.stringify(v).replace(/\u2019/g, '’'); if (typeof v === 'function') return 'nil';
  const arr = Array.isArray(v), next = ind + '\t', E = arr ? v.map((x) => lua(x, next, wide)) : Object.entries(v).filter(([, x]) => x !== undefined && x !== null && typeof x !== 'function').map(([k, x]) => `${id.test(k) && !KW.has(k) ? k : `[${JSON.stringify(k)}]`} = ${lua(x, next, wide)}`);
  if (!E.length) return '{}'; const one = `{ ${E.join(', ')} }`; return one.length + ind.length < wide && !one.includes('\n') ? one : `{\n${E.map((e) => next + e + ',').join('\n')}\n${ind}}`;
}
const put = (f, note, body) => writeFileSync(new URL(f, OUT), `--!strict\n-- ${note}\n-- Made by tools/data.mjs from the web game. Change the numbers there, or edit here if you no longer need the two to match.\n${body}\n`);

put('Cars.luau', 'Every car: real sizes in metres, power, weight, price.', `local Cars: { any } = ${lua(CARS)}\n\nreturn Cars`);
put('Engines.luau', 'Engines, engine swaps and tuning parts.', `return {\n\tENGINES = ${lua(ENGINES, '\t')} :: { [string]: any },\n\tSWAPS = ${lua(SWAPS, '\t')} :: { [string]: number },\n\tPARTS = ${lua(PARTS, '\t')} :: { [string]: any },\n\tPART_ORDER = ${lua(Object.keys(PARTS), '\t')},\n\tSWAP_ORDER = ${lua(Object.keys(SWAPS), '\t')},\n\tCLASSES = ${lua(CLASSES, '\t')} :: { any },\n}`);
const TR = grab('tracks.js', 'TRACKS'), STRIP = grab('tracks.js', 'STRIP'), MEET = grab('tracks.js', 'MEET', { LAMPS: [] }); delete MEET.lot;
put('Courses.luau', 'The courses as straights {length} and bends {radius, degrees}; elev is height along the lap.', `return {\n\tTRACKS = ${lua(TR, '\t')} :: { any },\n\tSTRIP = ${lua(STRIP, '\t')} :: any,\n\tMEET = ${lua(MEET, '\t')} :: any,\n}`);
const SERIES = grab('career.js', 'SERIES'), C = Object.fromEntries(['GOALS', 'KINDS', 'PAR', 'NAMES', 'PAINT'].map((k) => [k, grab('career.js', k)])), DL = { park: 3, minami: 2, harbor: 2, snow: 2 };
put('Series.luau', 'The career: every event, its rival and what it pays.', `return {\n\tSERIES = ${lua(SERIES, '\t')} :: { any },\n${Object.entries(C).map(([k, v]) => `\t${k} = ${lua(v, '\t')} :: any,`).join('\n')}\n\tDLAPS = ${lua(DL)} :: { [string]: number },\n}`);
const RIMS = grab('carparts.js', 'RIMS'), WINGS = grab('carparts.js', 'WINGS'), KITS = grab('carparts.js', 'KITS'), FIN = grab('livery.js', 'FINISHES'), DS = [...src('livery.js').split('export const DESIGNS')[1].split('\n};')[0].matchAll(/^  (\w+): \{ name: '([^']+)', n: (\d)/gm)].map((m) => [m[1], { name: m[2], n: +m[3] }]);
put('Looks.luau', 'Wheels, wings, body parts, paint finishes and designs.', `return {\n\tRIMS = ${lua(RIMS, '\t')} :: { [string]: any },\n\tRIM_ORDER = ${lua(Object.keys(RIMS), '\t')},\n\tWINGS = ${lua(WINGS, '\t')} :: { [string]: any },\n\tWING_ORDER = ${lua(Object.keys(WINGS), '\t')},\n\tKITS = ${lua(KITS, '\t')} :: { [string]: any },\n\tFINISHES = ${lua(FIN, '\t')} :: { [string]: any },\n\tFINISH_ORDER = ${lua(Object.keys(FIN), '\t')},\n\tDESIGNS = ${lua(Object.fromEntries(DS), '\t')} :: { [string]: any },\n\tDESIGN_ORDER = ${lua(DS.map((d) => d[0]), '\t')},\n}`);
console.log(CARS.length, 'cars', Object.keys(ENGINES).length, 'engines', TR.length, 'tracks', SERIES.reduce((a, s) => a + s.ev.length, 0), 'events', Object.keys(RIMS).length, 'rims', DS.length, 'designs');
