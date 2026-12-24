// The people who are always at the meet: who they are, what they bring, and what they say.
import { CAR } from './cars.js';
import { rivalSetup, SERIES } from './career.js';
import { BAYS } from './lotplan.js';
import { rng } from './util.js';

// say: when you walk up, when you show respect, when you ask for a race.
const boss = (id) => SERIES.find((s) => s.id === id).boss.look, plain = (color, rim, o = {}) => ({ design: 'none', colors: [color, '#111214', '#ffffff', '#ffd400'], finish: 'metallic', rim: ['stock', rim], wing: undefined, clean: 1, ...o });
const biker = (id) => SERIES.find((s) => s.bike).ev.find((e) => e.who?.car === id).who.look;
const RICH = [
  { name: 'Vivienne', car: 'phantom', look: plain('#101114', '#d3d6da', { finish: 'gloss' }), say: ['You may look. You may not lean on it.', 'Taste. How rare.', 'The Dowager does not race. But I do.'] },
  { name: 'Sterling', car: 'wraith', look: plain('#2b1240', '#d3d6da'), say: ['It does not accelerate. It wafts.', 'You are very kind.', 'Six hundred horses under all that leather. Try me.'] },
  { name: 'Idris', car: 'cullinan', look: plain('#3b0d16', '#d3d6da'), say: ['Umbrellas in the doors, picnic in the boot.', 'Come by, there is tea.', 'Two and a half tonnes against you. This will be funny.'] },
  { name: 'Amara', car: 'ghost', look: plain('#e9e6df', '#d3d6da', { finish: 'pearl' }), say: ['Listen. Exactly. Nothing.', 'Thank you. There are stars in the roof. Really.', 'Quietly, then.'] },
  { name: 'Luca', car: 'laferrari', look: plain('#c8101e', '#2a2b2f', { finish: 'gloss' }), say: ['Yes, it is red. What else?', 'Grazie. Wait until you hear it.', 'Nine thousand revs. Cover your ears.'] },
  { name: 'Ottavia', car: 'huayra', look: plain('#b9bdc4', '#7d8087'), say: ['The mirrors alone took a month.', 'You noticed the titanium. Good eye.', 'Named after the north-west wind. Hold on to your hat.'] },
  { name: 'Sienna', car: 'sian', look: plain('#4a5a2c', '#b08a3c'), say: ['Nineteen were built. Do not ask what it cost.', 'Lightning under the lightning sign. I planned that.', 'It means lightning. You will see why.'] },
  { name: 'Edmund', car: 'db11', look: plain('#24435f', '#1b1c1f'), say: ['No ejector seat. Everyone asks.', 'Much obliged.', 'Very well. Shaken it is.'] },
  { name: 'Bruno', car: 'g63', look: plain('#17181b', '#3a3b3f', { finish: 'matte' }), say: ['It is a brick. A fast brick.', 'My neighbours do not say that.', 'I will need the whole road.'] },
  { name: 'Greta', car: 'sl300', look: plain('#b9bdc2', '#a9adb3'), say: ['Mind the doors. They go up.', 'Fast in 1955. Fast tonight.', 'Gently. It is older than both of us.'] },
  { name: 'Marlowe', car: 'mcs', look: plain('#e9e6df', '#141416'), say: ['Press the sport button and the whole lot turns round.', 'Wait, I will start it for you.', 'Win or lose, it will sound right.'] },
  { name: 'Perrin', car: 'sarthe', look: plain('#0f3d2a', '#141416'), say: ['Somebody shaped that roof with a hammer.', 'You should see the paperwork.', 'All right. Mind the bodywork.'] },
  { name: 'Kaminari', car: 'chiron', look: { ...boss('drag'), clean: 1 }, say: ['That is my name on the roof.', 'Drinks are on the house. One drink.', 'Sixteen cylinders. Think again. No? Fine.'] },
];
const LOCAL = [
  { name: 'Daiki', car: 'ae86', look: boss('lot'), say: ['Still runs. Still loud.', 'It is only paint and stubbornness.', 'You and me. Now.'] },
  { name: 'Rena', car: 's15', look: boss('minami'), say: ['Have you found the skid pad yet?', 'Pink is faster. Everyone knows.', 'Finally. I was getting bored.'] },
  { name: 'Old Hoshi', car: 'rx7', look: boss('sakura'), say: ['I come for the noodles.', 'Forty years, and it still makes me smile.', 'One more run before bed.'] },
  { name: 'Volkov', car: 'm3', look: boss('harbor'), say: ['Do not touch the dents. I earned them.', 'Hm. You have manners.', 'Good. Try to keep up.'] },
  { name: 'Kage', car: 'r34', look: boss('neon'), say: ['You again.', 'Noted.', 'Follow my lights. While you can see them.'] },
  { name: 'Dallas', car: 'hellcat', look: boss('canyon'), say: ['Smell that? Breakfast, lunch and dinner.', 'Well, thank you kindly.', 'Say when.'] },
  { name: 'Mei', car: 'f40', look: { design: 'none', colors: ['#c8102e', '#14151a', '#ffffff', '#ffd400'], rim: ['m:hellcat', '#d8b04a'], clean: 1 }, say: ['Turbo lag builds character.', 'It bites. That is why I like it.', 'No traction control. No excuses.'] },
  { name: 'Big Sho', car: 'supra', look: { design: 'none', colors: ['#f2f2ee', '#14151a', '#e0102c', '#ffd400'], rim: ['m:supra', '#d8b04a'], wing: 'street', front: 'split', hood: 'vent' }, say: ['Is that the three-litre? It is always the three-litre.', 'Respect. Real respect.', 'I was hoping you would ask.'] },
  { name: 'Marlene', car: 'mustang', look: SERIES.find((s) => s.id === 'drag').ev[2].who.look, say: ['Best noodles are at the far end.', 'Aw, thanks!', 'Loser buys dinner.'] },
  { name: 'Rico', car: 'huracan', look: SERIES.find((s) => s.id === 'drag').ev[7].who.look, say: ['Loud paint, louder engine.', 'You get it. You get it.', 'Ten cylinders say no.'] },
  { name: 'Freja', car: 'gt3', look: boss('snow'), say: ['Warm out tonight. Only two degrees.', 'You have good eyes.', 'I will not brake. I am telling you now.'] },
  { name: 'Suki', car: 'ssport', look: biker('ssport'), say: ['It leans further than your car does.', 'She heard that. She is blushing.', 'Watch my knee. That is your braking marker.'] },
  { name: 'Hana', car: 'mt09', look: biker('mt09'), say: ['Front wheel? Optional.', 'Ha! Thank you.', 'Two wheels against you. Unfair, I know.'] },
  { name: 'Uncle Taro', car: 'vespa', look: { colors: ['#c8102e', '#f2f2ee', '#f2f2ee', '#f2f2ee'], rim: ['stock', '#d9dadd'], suit: '#3f4a34' }, say: ['A hundred and fifty cubes of pure menace.', 'Good manners. Your mother did well.', 'A race? Let me finish my coffee.'] },
].filter((p) => CAR[p.car]);
// The order bays fill up in. Every other one is left free for visitors.
const SPOTS = ['A5', 'A7', 'B2', 'A9', 'C3', 'A11', 'B5', 'A3', 'C6', 'A13', 'B8', 'D5', 'C9', 'A15', 'D8', 'B10'];
export const bayOf = Object.fromEntries(BAYS.map((b) => [b.id, b]));

// n regulars for tonight. The same seed gives everyone in a meet the same crowd in the same places.
export function regulars(n, seed, target) {
  const r = rng(seed * 101 + 5), deal = (L) => { const a = [...L]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }, rich = deal(RICH), local = deal(LOCAL), out = [];
  for (let k = 0; k < Math.min(n, SPOTS.length); k++) {
    const p = (k % 5 < 3 ? rich : local).shift() ?? rich.shift() ?? local.shift(); if (!p) break; const def = CAR[p.car], setup = rivalSetup(def, target, seed + k, p.look); if (p.look?.clean) { setup.livery.decals = []; setup.kit = { front: 'stock', sides: 'stock', rear: 'stock', hood: 'stock', wide: 'stock', roof: 'paint', wing: def.wing ?? 'none' }; setup.stance = { height: 0.012, camber: 1, offset: 0.004 }; setup.livery.plate = p.name.toUpperCase().slice(0, 8); }
    out.push({ name: p.name, id: p.car, setup, skill: 0.35 + r() * 0.4, say: p.say, still: true, bay: bayOf[SPOTS[k]], lit: r() < 0.42, reg: true });
  }
  return out;
}
