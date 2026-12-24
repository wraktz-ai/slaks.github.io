// Writes CREDITS.md from js/credits.js. Run: node tools/credits.mjs
import { writeFileSync } from 'node:fs';
import { CREDITS, LICENCE } from '../js/credits.js';

const MIT = (who) => `Copyright (c) ${who}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
const cell = (s) => s.replace(/\|/g, '\\|'), out = ['# Credits', '', 'Full Lock uses work by the people below. Each entry links to the original page and its licence. Entries without a link were made for this game or belong to its owner, and may not be reused.', ''];
for (const [title, changed, rows] of CREDITS) out.push(`## ${title}`, '', `${changed}`, '', '| Title | By | Licence |', '| --- | --- | --- |', ...rows.map(([t, who, l, url]) => `| ${url ? `[${cell(t)}](https://${url})` : cell(t)} | ${cell(who)} | ${LICENCE[l][1] ? `[${LICENCE[l][0]}](https://${LICENCE[l][1]})` : LICENCE[l][0]} |`), '');
out.push('## Paper for the people', '', 'Gonzalez-Franco, M., Ofek, E., Pan, Y., Antley, A., Steed, A., Spanlang, B., Maselli, A., Banakou, D., Pelechano, N., Orts-Escolano, S., Orvalho, V., Trutoiu, L., Wojcik, M., Sanchez-Vives, M. V., Bailenson, J., Slater, M., and Lanier, J. "The Rocketbox Library and the Utility of Freely Available Rigged Avatars." Frontiers in Virtual Reality, 2020. https://doi.org/10.3389/frvir.2020.561558', '', '## MIT License for the Rocketbox people', '', MIT('2020 Microsoft'), '', '## MIT License for the hands in VR', '', MIT('2019 Amazon'), '', '## Code and fonts', '', 'The game draws with three.js (MIT License). Players on the website meet through Trystero by Dan Motzenbecker, which contains noble-secp256k1 by Paul Miller (both MIT License). The roads of the open world are filled in with Delaunator by Mapbox (ISC License). The licences of the code libraries are in `vendor/`, those of the fonts in `fonts/LICENSES.txt`.', '');
writeFileSync(new URL('../CREDITS.md', import.meta.url), out.join('\n')); console.log('CREDITS.md', CREDITS.reduce((n, c) => n + c[2].length, 0), 'entries');
