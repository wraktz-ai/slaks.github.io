// Takes the people whose car models are in the game out of the web game's credits, for the credits page of the Roblox version.
// Run: node tools/credits.mjs
import { writeFileSync } from 'node:fs'; import { lua } from './data.mjs';
const { CREDITS, LICENCE } = await import(new URL('../../full-lock/js/credits.js', import.meta.url)), L = CREDITS.find(([t]) => /^cars?\b/i.test(t) || /car models/i.test(t)); if (!L) throw new Error('no car section');
const rows = L[2].map(([name, who, l, url]) => [name, who, LICENCE[l][0], url]);
writeFileSync(new URL('../src/shared/Data/Credits.luau', import.meta.url), `--!strict\n-- Whose work is in the game: { what, who, licence, where }. Made by tools/credits.mjs from the web game.\nreturn {\n\tLICENCES = ${lua(Object.fromEntries([...new Set(L[2].map((r) => r[2]))].map((k) => [LICENCE[k][0], LICENCE[k][1]])))} :: { [string]: string },\n\tCARS = {\n${rows.map((r) => '\t\t' + lua(r, '\t\t', 900) + ',').join('\n')}\n\t} :: { any },\n}\n`); console.log(rows.length, 'cars credited');
