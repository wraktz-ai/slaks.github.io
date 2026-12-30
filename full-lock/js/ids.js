// A garage in an account is written with the names the App Store edition uses inside, so that both editions can read it.
const CARS = { ae86: 'kaede', rx7: 'tonbo', m3: 'kay6', supra: 'kagura', r34: 'tenrai', mustang: 'outlaw', hellcat: 'brawler', gt3: 'sechs', c8: 'kestrel', huracan: 'saetta', p720: 'peregrine', chiron: 'seize', ghost: 'whisper', cullinan: 'summit', wraith: 'nocturne', s600: 'kanzler', g63: 'berg', urus: 'colosso', db11: 'regent', mcs: 'lido', sl300: 'fluegel', huayra: 'aliseo', sian: 'astrale' };
const MOTORS = { '4AGE': 'I4', SR20: 'I4T', '13B': 'ROT', S54: 'I6', '2JZ': 'I6T', RB26: 'I6R', COYOTE: 'V8A', HEMI: 'V8S', LT2: 'V8B', M840: 'V8C', N74: 'V12Q', N74S: 'V12U', M279: 'V12K', M157: 'V8K', EA825: 'V8G', AE31: 'V12R', F136: 'V8L', M198: 'I6C', M158: 'V12O' };
const turn = (o) => Object.fromEntries(Object.entries(o).map(([a, b]) => [b, a])), of = (o) => (k) => (typeof k === 'string' && Object.hasOwn(o, k) ? o[k] : k);
// Swaps every name of a car, a wheel or an engine in a save. Names that only one edition knows stay as they are.
const swap = (d, car, motor) => {
  const wheel = (s) => (typeof s === 'string' && s.startsWith('m:') ? 'm:' + car(s.slice(2)) : s), item = (s) => (typeof s !== 'string' ? s : s.startsWith('rim:') ? 'rim:' + wheel(s.slice(4)) : s.startsWith('swap:') ? 'swap:' + motor(s.slice(5)) : s);
  const setup = (s) => ({ ...s, ...(s.id ? { id: car(s.id) } : {}), ...(s.rim ? { rim: { ...s.rim, style: wheel(s.rim.style) } } : {}), ...(s.swap ? { swap: motor(s.swap) } : {}), ...(s.own ? { own: { ...s.own, items: (s.own.items ?? []).map(item), swaps: (s.own.swaps ?? []).map(motor) } } : {}) });
  return { ...d, cur: car(d.cur), cars: Object.fromEntries(Object.entries(d.cars ?? {}).map(([k, s]) => [car(k), setup(s)])), best: Object.fromEntries(Object.entries(d.best ?? {}).map(([k, b]) => [k, b && b.car ? { ...b, car: car(b.car) } : b])) };
};
export const shared = (d) => swap(d, of(CARS), of(MOTORS)), own = (d) => swap(d, of(turn(CARS)), of(turn(MOTORS)));
