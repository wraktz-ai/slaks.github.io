'use strict';
// Game state, turn flow, UI and main loop.

const DIFFS = {
  easy: { name: 'EASY', hp: 180, dmg: 0.7, speed: 0.86, bonus: 1, desc: 'Slower fire, more health, extra items.' },
  normal: { name: 'NORMAL', hp: 130, dmg: 1, speed: 1, bonus: 0, desc: 'The intended secret boss.' },
  hard: { name: 'HARD', hp: 100, dmg: 1.15, speed: 1.14, bonus: 0, desc: 'Faster, meaner, less forgiving.' }
};
const BOSS_HP = 3000;
const PHASES = [
  { name: 'AWAKENING', floor: 0.75, dur: 7.5, expr: 'calm' },
  { name: 'ENRAGED', floor: 0.5, dur: 8.5, expr: 'angry' },
  { name: 'DESTRUCTION', floor: 0.25, dur: 9.5, expr: 'rage' },
  { name: 'FINAL FORM', floor: 0, dur: 10, expr: 'rage' }
];
const ITEMS = [
  { id: 'pie', name: 'STAR PIE', heal: 70, qty: 2, desc: 'Restores 70 HP. Still warm.' },
  { id: 'soda', name: 'GLOW SODA', heal: 40, qty: 3, desc: 'Restores 40 HP. Fizzes with light.' },
  { id: 'hero', name: 'BIG HOAGIE', heal: 999, qty: 1, desc: 'Restores all HP. Worth the chewing.' },
  { id: 'pepper', name: 'HOT PEPPER', qty: 2, desc: 'Next attack does 60% more damage.' },
  { id: 'charm', name: 'LUCKY CHARM', qty: 1, desc: 'Halves damage for the next dragon turn.' }
];
const INTRO = [
  ['*', 'The ground shakes. Something ancient opens one eye.'],
  ['DRAGON', 'A child? They sent a CHILD to my roost?'],
  ['CORY', 'They sent CORY. Big difference.'],
  ['DRAGON', 'Hm. Show me, little red shirt. I will go easy... at first.'],
  ['*', 'FIGHT to hurt it. ACT to reach it. In its turn, steer your soul with arrows/WASD. Hold SHIFT to move slowly.']
];
const PHASE_TALK = [
  [],
  [['DRAGON', 'You SCRATCHED me. Nobody has done that in three hundred years.'], ['DRAGON', 'Now breathe in the smoke!']],
  [['DRAGON', 'Enough! I will bring this whole mountain down on you!'], ['*', 'The arena breaks apart. The dragon can attack two ways at once.']],
  [['DRAGON', 'You will not fall? Then see what I truly am.'], ['CORY', '...Okay. That is a LOT of glowing.'], ['*', 'Cory stands firm. +50 HP. Mercy can now reach 100%.']]
];
const TAUNTS = [
  ['Watch closely.', 'Just a spark.', 'Move those little feet.', 'Do try not to melt.'],
  ['BURN!', 'Faster, boy!', 'Where will you run now?', 'My patience is ash.'],
  ['THE SKY IS MINE!', 'Crumble!', 'No more games!', 'Stand there. I dare you.'],
  ['I AM THE FIRST FLAME.', 'Shine, little soul. Shine and vanish.', 'Why do you still stand?', 'SHOW ME.']
];
const ACTS = [
  { id: 'check', name: 'CHECK' }, { id: 'compliment', name: 'COMPLIMENT' }, { id: 'taunt', name: 'TAUNT' },
  { id: 'story', name: 'TELL STORY' }, { id: 'plead', name: 'REASON' }, { id: 'roar', name: 'ROAR BACK' }
];

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: records are not kept */ } }
};

let G = null; // current battle
const UI = {
  state: 'title', t: 0, clock: 0, sel: 0, diff: store.get('cvd.diff', 'normal'), records: store.get('cvd.records', {}),
  paused: false, pauseSel: 0, shake: 0, flash: 0, hot: [], fx: []
};

function go(state, sel = 0) { UI.state = state; UI.t = 0; UI.sel = sel; }

function newBattle() {
  const d = DIFFS[UI.diff];
  G = {
    d, hp: d.hp, boss: BOSS_HP, phase: 0, mercy: 0, turn: 0, nerve: 0,
    items: ITEMS.map(i => ({ ...i, qty: i.qty + (i.heal ? d.bonus : 0) })),
    mods: { atk: 1, speed: 1, guard: 1, shorter: 0 }, used: {}, bag: [], finalStarted: false, finalDone: false,
    continues: 0, diedInFinal: false, talkedLow: false, warnedLow: false, message: 'The dragon towers over you.', hurtT: 0, mouth: 0, claw: 0, roarT: 0, coryHurt: 0,
    stats: { dealt: 0, taken: 0, hits: 0, perfect: 0, graze: 0, heals: 0, time: 0 }
  };
  UI.fx = []; UI.paused = false; Sound.pause(false);
  Sound.music(null); Sound.music('boss');
  G.roarT = 1.6; Sound.play('roar'); UI.shake = 14;
  say(INTRO, toMenu);
}

function popup(x, y, str, color = '#fff', size = 3) { UI.fx.push({ kind: 'num', x, y, vy: -90, str, color, size, t: 0, life: 1.3 }); }
function sparks(x, y, color, n = 16) {
  for (let i = 0; i < n; i++) UI.fx.push({ kind: 'spark', x, y, vx: rand(-180, 180), vy: rand(-220, 80), color, t: 0, life: rand(0.3, 0.8) });
}

/* ---------- dialogue ---------- */
function say(lines, then) {
  G.talk = { lines: lines.map(([who, str]) => ({ who, str })), i: 0, n: 0, then };
  go('dialogue');
}
function updateDialogue(dt) {
  const T = G.talk, line = T.lines[T.i];
  const before = Math.floor(T.n);
  T.n = Math.min(line.str.length, T.n + dt * 45);
  if (Math.floor(T.n) > before && Math.floor(T.n) % 3 === 0) Sound.play(line.who === 'DRAGON' ? 'dragonTalk' : 'talk');
  if (line.who === 'DRAGON' && T.n < line.str.length) G.mouth = Math.max(G.mouth, 0.25 + 0.2 * Math.sin(UI.clock * 22));
  if (Input.hit.back) T.n = line.str.length;
  if (Input.hit.ok || Input.pointer) {
    if (T.n < line.str.length) { T.n = line.str.length; return; }
    if (++T.i >= T.lines.length) T.then(); else T.n = 0;
  }
}

/* ---------- player turn ---------- */
function toMenu() {
  G.turn++;
  const low = G.hp < G.d.hp * 0.3;
  G.message = G.finalDone ? 'The dragon is spent. FIGHT to finish it... or show MERCY.'
    : G.mercy >= 100 ? 'The dragon hesitates. You could SPARE it.'
      : low ? 'Your soul flickers. Maybe check your ITEMS.'
        : pick([['Smoke curls from the dragon\'s nostrils.', 'The dragon watches you with one huge eye.', 'You smell burnt stone.'],
          ['The dragon\'s tail cracks the floor.', 'Heat ripples off its scales.', 'It is breathing faster.'],
          ['Pillars drift where the floor used to be.', 'The mountain groans.', 'Ash falls like snow.'],
          ['The whole sky is humming.', 'White fire. No shadows left.', 'Cory tightens his grip.']][G.phase]);
  go('menu', UI.lastMenu || 0);
}

function chooseMenu(i) {
  UI.lastMenu = i;
  Sound.play('ok');
  if (i === 0) startFight();
  else go(['', 'act', 'item', 'mercy'][i]);
}

function diminish(id, base) { const n = G.used[id] || 0; G.used[id] = n + 1; return Math.round(base / (1 + n * 0.6)); }
function addMercy(n) {
  const cap = G.phase === 3 ? 100 : 60;
  const before = G.mercy;
  G.mercy = clamp(G.mercy + n, 0, Math.max(cap, G.mercy));
  if (G.mercy > before) popup(320, 110, '+' + (G.mercy - before) + '% MERCY', '#ffe14d', 2);
}

function doAct(id) {
  Sound.play('ok');
  const ph = G.phase;
  const lines = [];
  if (id === 'check') {
    lines.push(['*', `THE DRAGON - AT ${40 + ph * 15} DF ${30 - ph * 5}. ${['Sleepy and proud.', 'Proud and furious.', 'Would rather break the world than lose.', 'Has not had a real conversation in 300 years.'][ph]}`]);
    lines.push(['*', 'Kind words raise MERCY. It only fully trusts you in its FINAL FORM.']);
  } else if (id === 'compliment') {
    addMercy(diminish(id, 18)); G.mods.speed = 0.86; G.mods.shorter = 1.5;
    lines.push(['CORY', pick(['Those wings? Honestly? Incredible.', 'Your horns are really shiny. You polish those?', 'Best fire I have seen all week.'])]);
    lines.push(['DRAGON', ['Flattery. ...Continue.', 'Do not think that will... well. They ARE nice.', 'Stop it. I am trying to destroy you.', '...You noticed.'][ph]]);
    lines.push(['*', 'Its next attack will be gentler.']);
  } else if (id === 'taunt') {
    G.mods.speed = 1.18; G.mods.atk *= 1.5; addMercy(-8);
    lines.push(['CORY', 'Is that fire or did somebody leave a candle on?']);
    lines.push(['DRAGON', 'INSOLENT LITTLE SNACK!']);
    lines.push(['*', 'It drops its guard in rage. Your next hit is stronger, but so is its temper.']);
    G.roarT = 1; Sound.play('roar');
  } else if (id === 'story') {
    addMercy(diminish(id, 18));
    const tales = ['You tell it about the time you got a whole cake to yourself. It listens to the end.', 'You tell it about your friends waiting at home. Its tail goes still.',
      'You tell it about being scared and going anyway. The fire in its throat dims.', 'You tell it about the first sunrise you remember. It closes its eyes.'];
    lines.push(['*', tales[ph]], ['DRAGON', ['Humans and their little tales.', 'Why are you telling me this NOW?', '...And then what happened?', 'I had forgotten mornings like that.'][ph]]);
  } else if (id === 'plead') {
    if (ph < 2) {
      lines.push(['CORY', 'We do not have to do this.'], ['DRAGON', 'We have barely STARTED.'], ['*', 'It is not ready to listen yet.']);
    } else {
      addMercy(diminish(id, ph === 3 ? 34 : 20)); G.mods.shorter = 1;
      lines.push(['CORY', ph === 3 ? 'Nobody has to be alone up here anymore.' : 'You are not actually mad at me, are you?'],
        ['DRAGON', ph === 3 ? '...You would come back? Even after all this?' : 'Everyone who climbs up here wants my head.']);
    }
  } else {
    G.mods.atk *= 1.3; addMercy(-4);
    lines.push(['CORY', 'RAAAAAAAAH!'], ['*', 'It is a very small roar. The dragon is so surprised it lowers its guard.'], ['DRAGON', 'What... was that?']);
  }
  say(lines, startEnemy);
}

function useItem(n) {
  const it = G.items[n];
  if (!it || it.qty <= 0) return Sound.play('deny');
  if (it.heal && G.hp >= G.d.hp) return Sound.play('deny'); // don't waste food at full health
  it.qty--;
  let line;
  if (it.heal) {
    const gain = Math.min(it.heal, G.d.hp - G.hp);
    G.hp += gain; G.stats.heals += gain;
    Sound.play('heal'); popup(110, 250, '+' + gain, '#57ff8a'); sparks(80, 280, '#57ff8a', 24);
    line = `Cory has the ${it.name}. Recovered ${gain} HP.`;
  } else if (it.id === 'pepper') {
    G.mods.atk *= 1.6; Sound.play('fire'); line = 'SPICY! Your next attack will hit much harder.';
  } else {
    G.mods.guard = 0.5; Sound.play('spare'); line = 'The charm glows. Damage is halved for one turn.';
  }
  say([['*', line]], startEnemy);
}

function doMercy(n) {
  if (n === 1) { // defend
    Sound.play('ok');
    G.mods.guard = Math.min(G.mods.guard, 0.6); G.nerve = Math.min(100, G.nerve + 20);
    return say([['*', 'Cory braces. Less damage this turn, and NERVE rises.']], startEnemy);
  }
  if (G.phase === 3 && G.mercy >= 100) {
    Sound.play('spare');
    if (!G.finalDone) return say([['CORY', 'I am not going to hit you anymore.'], ['DRAGON', 'Then SURVIVE me. If you still mean it afterwards... I will believe you.']], startFinal);
    return win('spared');
  }
  Sound.play('deny');
  say([['*', G.phase < 3 ? 'The dragon is not ready to be spared. Its MERCY can only fill in its FINAL FORM.' : `Not yet. MERCY is at ${G.mercy}%. Try ACTing.`]], startEnemy);
}

/* ---------- FIGHT minigame ---------- */
const BAR = { x: 150, w: 420, target: 190 };
function startFight() {
  const speed = 250 + G.phase * 35;
  G.fight = { cursors: [0, 1, 2].map(i => ({ x: BAR.x + BAR.w + i * rand(95, 150), done: false, score: 0, at: 0 })), speed, end: 0, total: 0, label: '' };
  G.fight.cursors.sort((a, b) => a.x - b.x);
  for (let i = 1; i < 3; i++) G.fight.cursors[i].x = G.fight.cursors[i - 1].x + rand(80, 140);
  go('fight');
}
function updateFight(dt) {
  const F = G.fight;
  if (F.end) { if ((F.end += dt) > 0.45) strike(); return; }
  for (const c of F.cursors) if (!c.done) c.x -= F.speed * dt;
  const next = F.cursors.find(c => !c.done);
  if (next && (Input.hit.ok || Input.pointer) && UI.t > 0.15) {
    const off = Math.abs(next.x - BAR.target);
    if (off < 110) {
      next.done = true;
      next.score = off < 9 ? 1 : clamp(1 - off / 120, 0.1, 0.9);
      next.at = next.x;
      F.label = off < 9 ? 'PERFECT!' : off < 35 ? 'GREAT' : off < 70 ? 'GOOD' : 'WEAK';
      if (off < 9) { G.stats.perfect++; Sound.play('ok'); } else Sound.play('move');
    }
  }
  for (const c of F.cursors) if (!c.done && c.x < BAR.x) { c.done = true; F.label = 'MISS'; }
  if (F.cursors.every(c => c.done)) F.end = 0.001;
}

function strike() {
  const F = G.fight;
  const score = F.cursors.reduce((s, c) => s + c.score, 0);
  const allPerfect = F.cursors.every(c => c.score === 1);
  let dmg = Math.round(score * 72 * G.mods.atk * (1 + G.nerve / 200) * (allPerfect ? 1.25 : 1) * (1 + (G.phase === 3 ? 0.05 : 0)) + (score ? rand(-4, 4) : 0));
  G.strike = { dmg: Math.max(0, dmg), crit: allPerfect, done: false };
  if (dmg > 0) { G.nerve = 0; G.mods.atk = 1; Sound.play('slash'); }
  go('strike');
}
function updateStrike() {
  const S = G.strike;
  if (UI.t > 0.55 && !S.done) {
    S.done = true;
    if (!S.dmg) { popup(320, 150, 'MISS', '#aaa'); Sound.play('deny'); }
    else {
      const floor = G.phase < 3 ? Math.round(BOSS_HP * PHASES[G.phase].floor) : G.finalDone ? 0 : 1;
      const dealt = G.finalDone ? G.boss : Math.min(S.dmg, G.boss - floor);
      G.boss -= dealt; G.stats.dealt += dealt; G.hurtT = 0.8;
      if (G.phase === 3) G.mercy = Math.max(0, G.mercy - 12);
      Sound.play(S.crit ? 'crit' : 'hit');
      popup(320, 140, String(G.finalDone ? Math.max(S.dmg, dealt) : dealt), S.crit ? '#ffe14d' : '#ff5a5a', S.crit ? 6 : 5);
      sparks(320, 190, '#fff', 30);
      UI.shake = S.crit ? 16 : 10;
    }
  }
  if (UI.t > 1.45) {
    if (G.boss <= 0) return say([['DRAGON', 'Ha... struck down... by a red shirt.'], ['*', 'The great fire goes out.']], () => win('slain'));
    if (G.phase < 3 && G.boss <= Math.round(BOSS_HP * PHASES[G.phase].floor)) return startTransition();
    if (G.phase === 3 && G.boss <= 1 && !G.finalDone) return say([['DRAGON', 'No. NO. If I end here, the whole sky ends with me!'], ['*', 'This is its last attack. SURVIVE.']], startFinal);
    if (G.phase === 3 && G.boss < BOSS_HP * 0.1 && !G.talkedLow) { G.talkedLow = true; return say([['DRAGON', 'My fire... is getting... so small...']], startEnemy); }
    startEnemy();
  }
}

/* ---------- phase transition ---------- */
function startTransition() {
  G.switched = false; G.roarT = 3; Sound.play('roar'); Sound.play('phase');
  go('transition');
}
function updateTransition() {
  UI.shake = Math.max(UI.shake, 7);
  if (UI.t > 1.7 && !G.switched) {
    G.phase++; G.switched = true;
    UI.flash = 1; UI.shake = 22; Sound.play('boom');
    G.bag = []; G.used = {};
    if (G.phase === 3) { const gain = Math.min(50, G.d.hp - G.hp); G.hp += gain; G.stats.heals += gain; if (gain) Sound.play('heal'); }
  }
  if (UI.t > 3.6) say(PHASE_TALK[G.phase], startEnemy);
}

/* ---------- dragon turn ---------- */
function nextAttacks() {
  const P = PHASE_ATTACKS[G.phase];
  if (G.turn === 1) return ['rain'];
  if (!G.bag.length) G.bag = shuffle(P.pool).filter((k, i) => i || k !== G.lastAttack);
  const first = G.bag.pop();
  G.lastAttack = first;
  if (P.combo < 2 || NO_PAIR.includes(first)) return [first];
  const support = P.pool.filter(k => SUPPORT[k] && k !== first);
  return support.length ? [first, pick(support)] : [first];
}

function startEnemy() { beginAttack(nextAttacks(), Math.max(6, PHASES[G.phase].dur - G.mods.shorter), PHASE_ATTACKS[G.phase].speed, pick(TAUNTS[G.phase])); }
function startFinal() {
  G.finalStarted = true; G.phase = 3; G.mods.speed = 1; G.roarT = 2.5; Sound.play('roar'); Sound.play('phase'); UI.flash = 1;
  beginAttack(['final'], 31, 1.12, 'END OF ALL THINGS!');
}

function beginAttack(keys, dur, speed, taunt) {
  const A = makeArena();
  const s = speed * G.d.speed * G.mods.speed;
  A.dur = dur;
  A.sfx = n => Sound.play(n);
  A.shake = n => { UI.shake = Math.max(UI.shake, n); };
  keys.forEach((k, i) => {
    if (i === 0) return ATTACKS[k].run(A, s);
    const sub = Object.create(A); // second layer: same arena, slower spawn rate
    sub.every = (every, fn, start = 0.2, until = A.dur - 1.2) => A.every(every * SUPPORT[k], fn, start + 0.6, until);
    ATTACKS[k].run(sub, s * 0.85);
  });
  G.arena = A;
  G.enemy = { keys, taunt, wait: keys[0] === 'final' ? 2 : 1.3, isFinal: keys[0] === 'final', name: keys.map(k => ATTACKS[k].name).join(' + ') };
  go('enemy');
}

function updateEnemy(dt) {
  const E = G.enemy, A = G.arena, h = A.heart, b = A.box;
  let dx = (Input.held.right ? 1 : 0) - (Input.held.left ? 1 : 0), dy = (Input.held.down ? 1 : 0) - (Input.held.up ? 1 : 0);
  if (dx && dy) { dx *= Math.SQRT1_2; dy *= Math.SQRT1_2; }
  if (!dx && !dy) { dx = Input.axis.x; dy = Input.axis.y; } // joystick: tilt sets speed
  const v = Input.held.focus ? 80 : 170;
  h.x = clamp(h.x + dx * v * dt + Input.drag.x, b.x + 8, b.x + b.w - 8);
  h.y = clamp(h.y + dy * v * dt + Input.drag.y, b.y + 8, b.y + b.h - 8);
  h.inv = Math.max(0, h.inv - dt);

  if (E.wait > 0) { E.wait -= dt; return; }
  stepArena(A, dt);
  if (E.keys.some(k => ATTACKS[k].mouth)) G.mouth = 0.8 + 0.2 * Math.sin(UI.clock * 30);
  else if (A.orbs.length && E.keys.includes('aimed')) G.mouth = 0.5;
  if (E.keys.some(k => ATTACKS[k].claw)) G.claw = clamp(Math.sin(A.t * 5.5), 0, 1);

  for (const [list, isZone, live] of [[A.orbs, false, orbLive], [A.zones, true, zoneLive]]) {
    for (const o of list) {
      if (!live(o) || o.kind === 'mark' || o.kind === 'safe') continue;
      const g = gapTo(h, o, isZone);
      if (g <= 0 && h.inv <= 0) hurt();
      else if (g > 0 && g < 9 && !o.grazed && h.inv <= 0) { o.grazed = true; G.nerve = Math.min(100, G.nerve + 3); G.stats.graze++; Sound.play('graze'); }
    }
  }
  if (G.hp <= 0) return lose();
  if (A.t >= A.dur) endEnemy();
}

function hurt() {
  const A = G.arena;
  const dmg = Math.max(1, Math.round(PHASE_ATTACKS[G.phase].dmg * G.d.dmg * G.mods.guard * (G.enemy.isFinal ? 0.85 : 1)));
  G.hp = Math.max(0, G.hp - dmg);
  G.stats.taken += dmg; G.stats.hits++;
  A.heart.inv = 1.15; G.coryHurt = 0.8; UI.shake = 9;
  Sound.play('hurt');
  popup(A.heart.x, A.heart.y - 16, '-' + dmg, '#ff5a5a', 2);
}

function endEnemy() {
  const wasFinal = G.enemy.isFinal;
  G.mods.speed = 1; G.mods.guard = 1; G.mods.shorter = 0;
  G.arena = null;
  if (wasFinal) {
    G.finalDone = true; G.boss = 1;
    return say([['DRAGON', '...You are still here.'], ['*', 'The dragon collapses, breathing hard. The choice is yours.']], toMenu);
  }
  if (G.hp < G.d.hp * 0.25 && !G.warnedLow) { G.warnedLow = true; return say([['DRAGON', 'Your little light is almost out. Eat something. It is no fun otherwise.']], toMenu); }
  toMenu();
}

/* ---------- endings ---------- */
function win(ending) {
  const key = UI.diff, best = UI.records[key] || { wins: 0 };
  const run = { time: G.stats.time, turns: G.turn, taken: G.stats.taken };
  const clean = !G.continues; // best numbers only count runs without a continue
  const record = clean && (!best.time || run.time < best.time);
  UI.records[key] = {
    wins: best.wins + 1, time: record ? run.time : best.time,
    turns: clean ? Math.min(best.turns || 1e9, run.turns) : best.turns,
    taken: clean ? Math.min(best.taken ?? 1e9, run.taken) : best.taken, spared: best.spared || ending === 'spared', slain: best.slain || ending === 'slain'
  };
  store.set('cvd.records', UI.records);
  G.ending = ending; G.newRecord = record; G.arena = null;
  playEnding();
}
function playEnding() {
  const results = () => { Input.clear(); Sound.music('victory'); if (G.ending === 'spared') Sound.play('spare'); go('victory'); };
  go('cinema');
  if (!Cinema.play(G.ending, results)) results();
}
function lose() {
  G.diedInFinal = G.enemy.isFinal;
  G.arena = null;
  Sound.music('gameover'); Sound.play('boom');
  go('gameover');
}
// Get back up in the same phase: dragon HP and mercy are kept, Cory and the bag are refilled.
function continueBattle() {
  G.continues++;
  G.hp = G.d.hp;
  G.items = ITEMS.map(i => ({ ...i, qty: i.qty + (i.heal ? G.d.bonus : 0) }));
  G.mods = { atk: 1, speed: 1, guard: 1, shorter: 0 };
  G.coryHurt = 0; G.warnedLow = false; UI.fx = []; UI.flash = 1;
  Input.clear();
  Sound.music('boss'); Sound.play('heal');
  if (G.diedInFinal) return say([['CORY', 'One more time.'], ['DRAGON', 'Again? ...Very well. SURVIVE ME.']], startFinal);
  say([['CORY', 'Not done yet.'], ['DRAGON', 'You get back up? Good.']], toMenu);
}
const END_OPTIONS = () => UI.state === 'gameover'
  ? [['CONTINUE', continueBattle], ['RESTART', newBattle], ['TITLE', toTitle]]
  : [['PLAY AGAIN', newBattle], ['REPLAY ENDING', playEnding], ['TITLE', toTitle]];
function toTitle() { G = null; UI.paused = false; Sound.pause(false); Sound.music('menu'); go('title'); }

/* ---------- menus ---------- */
function navigate(count, cols = 1) {
  let s = UI.sel;
  if (Input.hit.left) s--;
  if (Input.hit.right) s++;
  if (Input.hit.up) s -= cols;
  if (Input.hit.down) s += cols;
  s = (s + count) % count;
  if (s !== UI.sel) { UI.sel = s; Sound.play('move'); }
  return Input.hit.ok;
}
const hot = (x, y, w, h, fn, sel) => UI.hot.push({ x, y, w, h, fn, sel });
const zoneAt = p => UI.hot.find(z => p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h);
// the mouse highlights whatever it is over, like the arrow keys would
function hoverHot() {
  if (!Input.hover) return;
  const z = zoneAt(Input.hover);
  cv.style.cursor = z ? 'pointer' : UI.state === 'enemy' && !UI.paused ? 'none' : 'default';
  if (!z || z.sel == null) return;
  const key = UI.paused ? 'pauseSel' : 'sel';
  if (UI[key] !== z.sel) { UI[key] = z.sel; Sound.play('move'); }
}
function clickHot() {
  const p = Input.pointer;
  if (!p) return false;
  const z = zoneAt(p);
  if (z) { z.fn(); Input.pointer = null; return true; }
  return false;
}

const TITLE = ['START BATTLE', 'DIFFICULTY', 'HOW TO PLAY', 'BEST RESULTS'];
function chooseTitle(i) {
  Sound.init(); Sound.play('ok');
  if (i === 0) newBattle();
  else go(['', 'difficulty', 'help', 'records'][i], i === 1 ? Object.keys(DIFFS).indexOf(UI.diff) : 0);
}
function chooseDiff(i) { UI.diff = Object.keys(DIFFS)[i]; store.set('cvd.diff', UI.diff); Sound.play('ok'); go('title', 1); }

const PAUSE = ['RESUME', 'RESTART', 'VOLUME', 'FULLSCREEN', 'QUIT TO TITLE'];
function setPaused(p) {
  if (p && (!G || UI.state === 'cinema' || UI.state === 'victory' || UI.state === 'gameover' || UI.state === 'title')) return;
  UI.paused = p; UI.pauseSel = 0; Sound.pause(p);
  if (!p) Input.clear();
}
function choosePause(i) {
  if (i === 0) setPaused(false);
  else if (i === 1) { setPaused(false); newBattle(); }
  else if (i === 2) Sound.volume = Sound.volume >= 1 ? 0 : Sound.volume + 0.2;
  else if (i === 3) toggleFullscreen();
  else toTitle();
}
addEventListener('blur', () => setPaused(true)); // clicking another window pauses
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

/* ---------- update ---------- */
function update(dt) {
  hoverHot();
  if (Input.hit.pause && G && !['cinema', 'victory', 'gameover'].includes(UI.state)) { setPaused(!UI.paused); return; }
  if (UI.paused) {
    if (clickHot()) return;
    if (Input.hit.up || Input.hit.down) { UI.pauseSel = (UI.pauseSel + (Input.hit.up ? PAUSE.length - 1 : 1)) % PAUSE.length; Sound.play('move'); }
    if (UI.pauseSel === 2 && (Input.hit.left || Input.hit.right)) Sound.volume += Input.hit.left ? -0.1 : 0.1;
    if (Input.hit.ok) choosePause(UI.pauseSel);
    if (Input.hit.back) setPaused(false);
    return;
  }
  UI.t += dt; UI.clock += dt;
  UI.shake = Math.max(0, UI.shake - dt * 30);
  UI.flash = Math.max(0, UI.flash - dt * 1.4);
  for (const f of UI.fx) { f.t += dt; f.x += (f.vx || 0) * dt; f.y += f.vy * dt; f.vy += 260 * dt; if (f.kind === 'num' && f.vy > 0) f.vy = 0; }
  UI.fx = UI.fx.filter(f => f.t < f.life);
  if (G) {
    G.hurtT = Math.max(0, G.hurtT - dt); G.roarT = Math.max(0, G.roarT - dt); G.coryHurt = Math.max(0, G.coryHurt - dt);
    G.mouth = Math.max(0, G.mouth - dt * 4); G.claw = Math.max(0, G.claw - dt * 3);
    if (!['cinema', 'victory', 'gameover'].includes(UI.state)) G.stats.time += dt;
  }
  if (clickHot()) return;

  switch (UI.state) {
    case 'title': if (navigate(4)) chooseTitle(UI.sel); break;
    case 'difficulty': if (navigate(3)) chooseDiff(UI.sel); else if (Input.hit.back) go('title', 1); break;
    case 'help': case 'records': if (Input.hit.ok || Input.hit.back || Input.pointer) { Sound.play('back'); go('title', UI.state === 'help' ? 2 : 3); } break;
    case 'dialogue': updateDialogue(dt); break;
    case 'menu': if (navigate(4)) chooseMenu(UI.sel); break;
    case 'act': if (navigate(6, 3)) doAct(ACTS[UI.sel].id); break;
    case 'item': if (navigate(G.items.length, 3)) useItem(UI.sel); break;
    case 'mercy': if (navigate(2)) doMercy(UI.sel); break;
    case 'fight': updateFight(dt); break;
    case 'strike': updateStrike(); break;
    case 'transition': updateTransition(); break;
    case 'enemy': updateEnemy(dt); break;
    case 'cinema': if (Input.hit.back) Cinema.skip(); break;
    case 'victory': case 'gameover':
      if (UI.t > 1) {
        if (navigate(END_OPTIONS().length)) END_OPTIONS()[UI.sel][1]();
        else if (Input.hit.back) toTitle();
      }
      break;
  }
  if (['act', 'item', 'mercy'].includes(UI.state) && Input.hit.back) { Sound.play('back'); go('menu', UI.lastMenu); }
}

/* ---------- drawing ---------- */
function bar(x, y, w, h, frac, color, back = '#4a0d12') {
  ctx.fillStyle = '#fff'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = back; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, Math.round(w * clamp(frac, 0, 1)), h);
}

function menuList(items, x, y, step, sel, fn, size = 2) {
  items.forEach((s, i) => {
    const on = i === sel;
    text(s, x, y + i * step, on ? '#ffe14d' : '#fff', size, 'center');
    if (on) drawHeart(x - textWidth(s, size) / 2 - 22, y + i * step + size * 3);
    hot(x - 150, y + i * step - 8, 300, step, () => fn(i), i);
  });
}

function drawDragonNow(extra = {}) {
  drawDragon(320, 16, {
    t: UI.clock, phase: G ? G.phase : 0, mouth: G ? Math.max(G.mouth, G.roarT > 0 ? Math.min(1, G.roarT) : 0) : 0.1,
    expr: G ? (G.mercy >= 100 || G.finalDone ? 'sad' : PHASES[G.phase].expr) : 'calm',
    hurt: G && G.hurtT > 0, claw: G ? G.claw : 0, roar: G && G.roarT > 0, flash: G && G.hurtT > 0.66, ...extra
  });
}

function drawBossBar() {
  panel(8, 4, 624, 40);
  text('THE DRAGON', 20, 12, '#ff6a6a', 2);
  text(`PHASE ${G.phase + 1}: ${PHASES[G.phase].name}`, 620, 12, '#c9b6ff', 1, 'right');
  text(`${G.boss} / ${BOSS_HP}`, 620, 24, '#fff', 1, 'right');
  bar(158, 24, 370, 9, G.boss / BOSS_HP, ['#ff3b3b', '#ff7a1a', '#ff2a80', '#46e0ff'][G.phase]);
  for (const f of [0.25, 0.5, 0.75]) { ctx.fillStyle = '#000'; ctx.fillRect(158 + 370 * f, 24, 2, 9); }
  text(`TURN ${G.turn}`, 20, 32, '#888', 1);
  if (G.mercy > 0) text(`MERCY ${G.mercy}%`, 20, 50, G.mercy >= 100 ? '#ffe14d' : '#d9c26a', 1);
}

function drawStatus(y) {
  text('CORY', 14, y + 3, '#ff5a5a', 2);
  text('HP', 82, y + 6, '#fff', 1);
  bar(100, y + 2, 170, 15, G.hp / G.d.hp, G.hp < G.d.hp * 0.3 ? '#ff9d1f' : '#ffe14d');
  text(`${G.hp} / ${G.d.hp}`, 282, y + 3, '#fff', 2);
  text('NERVE', 440, y + 6, '#fff', 1);
  bar(478, y + 5, 90, 9, G.nerve / 100, '#46e0ff', '#06283a');
  const buffs = (G.mods.atk > 1 ? 'ATK+ ' : '') + (G.mods.guard < 1 ? 'GUARD' : '');
  if (buffs) text(buffs, 628, y + 6, '#57ff8a', 1, 'right');
}

function drawBottom() {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 322, W, H - 322);
  ctx.fillStyle = '#3a2a5e'; ctx.fillRect(0, 322, W, 3);
  drawStatus(329);
  const state = UI.state;
  const menuSel = state === 'menu' ? UI.sel : ['fight', 'strike', 'act', 'item', 'mercy'].includes(state) ? (UI.lastMenu || 0) : -1;
  ['FIGHT', 'ACT', 'ITEM', 'MERCY'].forEach((s, i) => {
    const x = 14 + i * 156, on = i === menuSel;
    const color = on ? '#ffe14d' : '#ff8a1f';
    panel(x, 351, 144, 36, color);
    if (on) drawHeart(x + 24, 369);
    text(s, x + 82, 362, i === 3 && G.mercy >= 100 ? '#ffe14d' : color, 2, 'center');
    if (state === 'menu') hot(x, 351, 144, 36, () => chooseMenu(i), i);
  });
  panel(8, 390, 624, 86);
  const cell = (s, i, x, y, color, fn) => {
    text(s, x, y, UI.sel === i ? '#ffe14d' : color, 2);
    if (UI.sel === i) drawHeart(x - 16, y + 7, '#ff1744', 2);
    hot(x - 24, y - 4, 200, 22, fn, i);
  };
  if (state === 'menu') wrap(G.message, 48).slice(0, 3).forEach((l, i) => text((i ? '  ' : '* ') + l, 24, 406 + i * 20));
  else if (state === 'act') {
    ACTS.forEach((a, i) => cell(a.name, i, 46 + (i % 3) * 200, 408 + Math.floor(i / 3) * 28, '#fff', () => doAct(a.id)));
    text('X: BACK', 618, 462, '#888', 1, 'right'); hot(560, 454, 70, 22, () => go('menu', UI.lastMenu));
  } else if (state === 'item') {
    G.items.forEach((it, i) => cell(`${it.name} x${it.qty}`, i, 46 + (i % 3) * 200, 402 + Math.floor(i / 3) * 24, it.qty ? '#fff' : '#666', () => useItem(i)));
    text(G.items[UI.sel].desc, 24, 456, '#aaa', 1);
    text('X: BACK', 618, 462, '#888', 1, 'right'); hot(560, 454, 70, 22, () => go('menu', UI.lastMenu));
  } else if (state === 'mercy') {
    cell('SPARE', 0, 60, 410, G.phase === 3 && G.mercy >= 100 ? '#ffe14d' : '#888', () => doMercy(0));
    cell('DEFEND', 1, 60, 440, '#fff', () => doMercy(1));
    text(`MERCY ${G.mercy}%`, 300, 410, '#ffe14d', 2); bar(300, 432, 300, 10, G.mercy / 100, '#ffe14d', '#3a3010');
    text(G.phase < 3 ? 'CAPS AT 60% BEFORE THE FINAL FORM' : 'REACH 100% TO SPARE', 300, 452, '#aaa', 1);
  } else if (state === 'fight') {
    const F = G.fight;
    ctx.fillStyle = '#11182e'; ctx.fillRect(BAR.x, 400, BAR.w, 66);
    for (const [w, c] of [[140, '#1f3a66'], [70, '#2f6aa0'], [18, '#7fe0ff']]) { ctx.fillStyle = c; ctx.fillRect(BAR.target - w / 2, 400, w, 66); }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(BAR.x, 400, BAR.w, 66);
    for (const c of F.cursors) {
      const x = c.done ? c.at : c.x;
      if (!x || x > BAR.x + BAR.w) continue;
      ctx.fillStyle = c.done ? (c.score === 1 ? '#ffe14d' : '#57ff8a') : '#fff';
      ctx.fillRect(x - 3, 396, 6, 74);
    }
    text('PRESS Z', 80, 408, '#fff', 2, 'center');
    text(F.label, 80, 434, F.label === 'MISS' ? '#888' : '#ffe14d', 2, 'center');
    const left = Math.max(0, (Math.max(...F.cursors.map(c => c.done ? BAR.x : c.x)) - BAR.x) / F.speed);
    text(left.toFixed(1) + 'S', 600, 426, '#aaa', 2, 'center');
  }
}

function drawDialogue() {
  const T = G.talk, line = T.lines[T.i];
  const dragon = line.who === 'DRAGON', color = dragon ? '#ff8a6a' : line.who === 'CORY' ? '#ff5a5a' : '#fff';
  ctx.fillStyle = '#000'; ctx.fillRect(0, 322, W, H - 322);
  drawStatus(329);
  panel(8, 352, 624, 124, dragon ? '#ff6a3a' : '#fff');
  if (line.who !== '*') text(line.who, 28, 366, color, 2);
  let left = Math.floor(T.n);
  wrap(line.str, 48).forEach((l, i) => {
    text(l.slice(0, Math.max(0, left)), 28, 392 + i * 20, '#fff', 2);
    left -= l.length + 1;
  });
  if (T.n >= line.str.length && Math.floor(UI.clock * 3) % 2) text('Z >', 612, 454, '#ffe14d', 2, 'right');
}

function drawEnemy() {
  const A = G.arena, E = G.enemy, b = A.box;
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 44, W, H - 44);
  const grow = clamp(UI.t * 4, 0, 1);
  ctx.fillStyle = '#000';
  ctx.fillRect(320 - b.w * grow / 2, b.y + b.h / 2 - b.h * grow / 2, b.w * grow, b.h * grow);
  ctx.strokeStyle = '#2cff6a'; ctx.lineWidth = 4;
  ctx.strokeRect(320 - b.w * grow / 2 - 2, b.y + b.h / 2 - b.h * grow / 2 - 2, b.w * grow + 4, b.h * grow + 4);
  // hazards are clipped to a margin around the box so entry points stay readable
  ctx.save();
  ctx.beginPath(); ctx.rect(b.x - 60, b.y - 100, b.w + 120, b.h + 130); ctx.clip();
  for (const z of A.zones) drawZone(z, UI.clock);
  for (const o of A.orbs) drawOrb(o, UI.clock);
  ctx.restore();
  if (!(A.heart.inv > 0 && Math.floor(UI.clock * 16) % 2)) drawHeart(A.heart.x, A.heart.y, '#ff1744', 1.5);
  if (Input.held.focus) { ctx.fillStyle = '#fff'; ctx.fillRect(A.heart.x - 2, A.heart.y - 2, 4, 4); }
  if (E.wait > 0) {
    const w = Math.min(400, textWidth(E.taunt) + 40);
    panel(320 - w / 2, 180, w, 36, '#ff6a3a');
    text(E.taunt, 320, 191, '#fff', textWidth(E.taunt) > 370 ? 1 : 2, 'center');
  }
  ctx.fillStyle = '#000'; ctx.fillRect(0, 434, W, 46);
  drawStatus(440);
  text(E.wait > 0 ? 'DRAGON TURN' : E.name, 14, 468, '#c9b6ff', 1);
  bar(250, 467, 300, 7, 1 - A.t / A.dur, '#2cff6a', '#0c2a14');
  text(Math.max(0, A.dur - A.t).toFixed(1) + 'S', 628, 466, '#fff', 1, 'right');
}

function drawBattle() {
  const enemy = UI.state === 'enemy';
  drawArena(UI.clock, G.phase, Sound.beat());
  drawDragonNow(['cinema', 'victory'].includes(UI.state) && G.ending === 'spared' ? { spared: true } : {});
  if (G.phase === 3) { ctx.globalAlpha = 0.05 + Sound.beat() * 0.08; ctx.fillStyle = '#9ff'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  if (UI.state === 'victory' || UI.state === 'cinema') return; // the results screen draws over the bare arena
  if (!enemy) {
    let cx = 62, swing = null;
    if (UI.state === 'strike') { const k = clamp(UI.t / 0.5, 0, 1); cx = lerp(62, 230, Math.sin(k * Math.PI * (UI.t < 0.5 ? 0.5 : 1))); if (UI.t >= 0.5) cx = lerp(230, 62, clamp((UI.t - 0.9) / 0.4, 0, 1)); swing = clamp((UI.t - 0.4) / 0.2, 0, 1); }
    drawCory(cx, 320, { t: UI.clock, swing, flash: G.coryHurt > 0 });
    drawBottom();
  }
  if (UI.state === 'strike' && UI.t > 0.45 && UI.t < 0.9 && G.strike.dmg) {
    const k = (UI.t - 0.45) / 0.45;
    ctx.lineWidth = 12 * (1 - k) + 2; ctx.strokeStyle = G.strike.crit ? '#ffe14d' : '#fff';
    for (let i = 0; i < (G.strike.crit ? 3 : 1); i++) {
      ctx.beginPath(); ctx.moveTo(230 + i * 40, 90); ctx.lineTo(230 + i * 40 + 190 * Math.min(1, k * 3), 90 + 210 * Math.min(1, k * 3)); ctx.stroke();
    }
  }
  if (enemy) drawEnemy();
  drawBossBar();
  if (UI.state === 'dialogue') drawDialogue();
  if (UI.state === 'transition') {
    for (let i = 0; i < 4; i++) { // shockwaves from the roar
      const r = ((UI.t * 320 + i * 110) % 440);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.globalAlpha = 1 - r / 440;
      ctx.beginPath(); ctx.arc(dragonMouth.x, dragonMouth.y, r, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (UI.t > 1.8) {
      ctx.fillStyle = 'rgba(0,0,0,0.8)'; ctx.fillRect(0, 190, W, 90);
      text(`PHASE ${G.phase + 1}`, 320, 204, '#ff6a6a', 3, 'center');
      text(PHASES[G.phase].name, 320, 238, '#fff', 4, 'center');
    }
  }
}

function drawFx() {
  for (const f of UI.fx) {
    if (f.kind === 'num') { text(f.str, f.x + 3, f.y + 3, '#000', f.size, 'center'); text(f.str, f.x, f.y, f.color, f.size, 'center'); }
    else { ctx.fillStyle = f.color; ctx.fillRect(f.x, f.y, 4, 4); }
  }
}

function drawTitle() {
  drawArena(UI.clock, 1, Sound.beat());
  drawDragon(320, 30, { t: UI.clock, phase: 0, mouth: 0.15 + 0.1 * Math.sin(UI.clock * 2), expr: 'angry' });
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, W, H);
  text('CORY', 323, 37, '#000', 9, 'center'); text('CORY', 320, 34, '#ff3b3b', 9, 'center');
  text('VS. THE DRAGON', 320, 110, '#fff', 4, 'center');
  drawCory(80, 420, { t: UI.clock });
  if (UI.state === 'title') {
    menuList(TITLE, 340, 200, 40, UI.sel, chooseTitle);
    text(`DIFFICULTY: ${DIFFS[UI.diff].name}`, 340, 380, '#c9b6ff', 2, 'center');
    text('ARROWS/WASD OR MOUSE   Z: OK   X: BACK   P: PAUSE   F: FULLSCREEN', 320, 456, '#aaa', 1, 'center');
  } else if (UI.state === 'difficulty') {
    menuList(Object.values(DIFFS).map(d => d.name), 340, 210, 48, UI.sel, chooseDiff, 3);
    text(Object.values(DIFFS)[UI.sel].desc, 320, 380, '#fff', 1, 'center');
  } else {
    panel(60, 160, 520, 270);
    if (UI.state === 'help') {
      ['FIGHT: PRESS Z AS EACH BAR HITS THE TARGET.', 'ACT: TALK. SOME CHOICES CHANGE ITS ATTACKS.', 'ITEM: HEAL OR BUFF. USING ONE ENDS YOUR TURN.', 'MERCY: DEFEND, OR SPARE AT 100% IN PHASE 4.', '',
        'DRAGON TURN: MOVE THE HEART. SHIFT = SLOW.', 'RED/YELLOW BOXES WARN BEFORE THEY STRIKE.', 'NEAR MISSES FILL NERVE = MORE DAMAGE.', 'MOUSE: CLICK, DRAG TO MOVE, RIGHT CLICK BACK.'
      ].forEach((l, i) => text(l, 84, 182 + i * 24, i > 4 ? '#c9b6ff' : '#fff', 1.5));
    } else {
      text('BEST RESULTS', 320, 180, '#ffe14d', 2, 'center');
      Object.entries(DIFFS).forEach(([k, d], i) => {
        const r = UI.records[k], y = 214 + i * 66;
        text(d.name, 84, y, '#ff8a1f', 2);
        if (!r) return text('NOT YET DEFEATED', 84, y + 24, '#888', 1.5);
        text(`WINS ${r.wins}   BEST TIME ${r.time ? clock(r.time) : '--'}   FEWEST TURNS ${r.turns ?? '--'}`, 84, y + 22, '#fff', 1);
        text(`LEAST DAMAGE TAKEN ${r.taken ?? '--'}   ENDINGS: ${[r.spared && 'SPARED', r.slain && 'SLAIN'].filter(Boolean).join(', ')}`, 84, y + 36, '#fff', 1);
      });
    }
    text('PRESS Z TO RETURN', 320, 406, '#888', 1, 'center');
  }
}

const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function drawEnd() {
  const won = UI.state === 'victory', S = G.stats;
  if (won) drawBattle();
  ctx.fillStyle = won ? 'rgba(0,0,0,0.78)' : '#000'; ctx.fillRect(0, 0, W, H);
  if (won) {
    text(G.ending === 'spared' ? 'FRIENDSHIP WON!' : 'VICTORY!', 320, 40, '#ffe14d', 5, 'center');
    text(G.ending === 'spared' ? 'THE DRAGON OFFERS YOU A RIDE HOME.' : 'CORY STANDS ALONE ON THE MOUNTAIN.', 320, 92, '#fff', 1.5, 'center');
    drawCory(90, 380, { t: UI.clock });
  } else {
    text('GAME OVER', 320, 50, '#ff3b3b', 6, 'center');
    text('GET UP, CORY. THE FIGHT IS NOT OVER.', 320, 112, '#fff', 2, 'center');
    drawCory(20, 390, { down: true, t: 0 });
  }
  const rows = [['DIFFICULTY', G.d.name], ['TIME', clock(S.time)], ['TURNS', G.turn], ['PHASE REACHED', G.phase + 1], ['DAMAGE DEALT', S.dealt], ['DAMAGE TAKEN', S.taken],
    ['TIMES HIT', S.hits], ['PERFECT STRIKES', S.perfect], ['NEAR MISSES', S.graze], ['HP HEALED', S.heals], ['CONTINUES', G.continues]];
  rows.forEach(([k, v], i) => { text(k, 180, 136 + i * 23, '#aaa', 2); text(v, 500, 136 + i * 23, '#fff', 2, 'right'); });
  if (won && G.newRecord) text('NEW BEST TIME!', 320, 386, '#57ff8a', 2, 'center');
  if (UI.t > 1) {
    const opts = END_OPTIONS();
    opts.forEach(([name, fn], i) => {
      const x = 320 + (i - (opts.length - 1) / 2) * 200, on = i === UI.sel;
      text(name, x, 430, on ? '#ffe14d' : '#fff', 2, 'center');
      if (on) drawHeart(x - textWidth(name) / 2 - 18, 437);
      hot(x - 90, 418, 180, 40, fn, i);
    });
  }
}

function draw() {
  UI.hot = [];
  ctx.save();
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (UI.shake && !UI.paused) ctx.translate(Math.round(rand(-UI.shake, UI.shake) / 2), Math.round(rand(-UI.shake, UI.shake) / 2));
  if (!G) drawTitle();
  else if (UI.state === 'victory' || UI.state === 'gameover') drawEnd();
  else drawBattle();
  drawFx();
  ctx.restore();
  if (UI.flash) { ctx.globalAlpha = UI.flash; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  if (UI.t < 0.25 && ['title', 'victory', 'gameover'].includes(UI.state)) { ctx.globalAlpha = 1 - UI.t * 4; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  if (UI.paused) {
    UI.hot = [];
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(0, 0, W, H);
    panel(150, 110, 340, 300);
    text('PAUSED', 320, 132, '#fff', 4, 'center');
    menuList(PAUSE.map((p, i) => i === 2 ? `VOLUME ${Math.round(Sound.volume * 100)}%` : p), 320, 190, 40, UI.pauseSel, choosePause);
  }
}

/* ---------- loop: fixed 60 Hz simulation ---------- */
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  pollGamepad();
  acc += Math.min(0.1, (now - last) / 1000);
  last = now;
  let stepped = false;
  while (acc >= 1 / 60) { update(1 / 60); Input.endFrame(); acc -= 1 / 60; stepped = true; }
  if (stepped) draw();
}
Sound.music('menu');
draw();
requestAnimationFrame(frame);
