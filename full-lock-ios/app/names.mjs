// What the App Store edition takes from the web game, and what its files are called inside the app. Makers, models and notes are the web game's
// own: they are invented there. The key is what the web game calls a car or motorcycle in its files, the value what the app calls it.
// A vehicle that is in neither list stops the build, so a new one has to be looked at first.
export const CARS = {
  ae86: 'kaede', rx7: 'tonbo', m3: 'kay6', supra: 'kagura', r34: 'tenrai', mustang: 'outlaw', hellcat: 'brawler', gt3: 'sechs', c8: 'kestrel', huracan: 'saetta', p720: 'peregrine', chiron: 'seize',
  ghost: 'whisper', cullinan: 'summit', wraith: 'nocturne', s600: 'kanzler', g63: 'berg', urus: 'colosso', db11: 'regent', mcs: 'lido', sl300: 'fluegel', huayra: 'aliseo', sian: 'astrale',
  nsx: 'tsurugi', mx5: 'mikan', delta: 'fango', ek9: 'kobushi', camaro: 'catamount', evo9: 'naginata', rs5: 'anzug', r35: 'oni5', gt3rs: 'sprinter9', sv: 'spavento', p1: 'shrike',
};
export const BIKES = { vespa: 'nonna', yz250: 'doro', r3: 'kodama', vfr400: 'kiba', iron: 'anvil', mt09: 'trio', z1000: 'kamae', gsxr: 'hayase', ssport: 'domenica', panigale: 'scarlatta' };
// Left out, with the reason. 'gone': the page the model came from no longer exists or shows no licence. 'nc': it now says non-commercial. See store/RIGHTS.md.
export const OUT = { s15: 'gone', f40: 'gone', phantom: 'gone', laferrari: 'gone', testa: 'gone', diablo: 'gone', svj: 'nc', sarthe: 'nc', s30: 'nc', e30: 'nc', r32: 'nc' };
export const NO_BIKE = { cb500: 'gone', r1: 'gone', xdiavel: 'gone', imola: 'gone', h2r: 'gone' };
// Cars that look different here. The white and black one is best known from a comic.
export const LOOKS = { ae86: { color: '#a32a22', colors: ['#a32a22', '#17181b', '#f4f4f1', '#ffd400'] } };
// Engines, and the recordings they sound like. Those only the vehicles left out have go too.
export const ENGINES = {
  '4AGE': 'I4', SR20: 'I4T', '13B': 'ROT', S54: 'I6', '2JZ': 'I6T', RB26: 'I6R', COYOTE: 'V8A', HEMI: 'V8S', LT2: 'V8B', M840: 'V8C', N74: 'V12Q', N74S: 'V12U', M279: 'V12K', M157: 'V8K', EA825: 'V8G', AE31: 'V12R', F136: 'V8L', M198: 'I6C', M158: 'V12O',
  C30A: 'V6A', B6: 'I4L', F2L: 'I4D', B16B: 'I4H', LT1: 'V8D', '4G63': 'I4R', EA839: 'V6T', VR38: 'V6R', MA176: 'F6N', L539: 'V12S', M838: 'V8H',
  V150: 'ONE', YZ2T: 'ONE2', R3: 'TWO3', NC30: 'V4S', XL883: 'V2A', CP3: 'TRI', Z1K: 'FOUR10', GSXR: 'FOUR7', L937: 'V2L', DV4: 'V4R',
};
export const VOICES = { vespa: 'scoot', harley: 'bigtwin' };
export const NO_ENGINE = ['F120', 'N73', 'W12', 'F140', 'L24', 'S14', 'F113', 'L522', 'CB5', 'R1', 'L1262', 'L750', 'H2'], NO_VOICE = ['F120', 'cross4'];
