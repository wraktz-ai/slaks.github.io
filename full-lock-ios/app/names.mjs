// The made-up makers, cars and engines of the App Store edition. The key is what the web game calls the car.
// Each car: [id in the app, maker, model, note, { plate, color, colors, price }]. Cars that are not listed are left out.
export const CARS = {
  ae86: ['kaede', 'Tomoe', 'Kaede 1600', 'Light, simple and rear-driven. It does not take corners, it dances through them.', { plate: 'TK 1600', color: '#a32a22', colors: ['#a32a22', '#17181b', '#f4f4f1', '#ffd400'] }],
  rx7: ['tonbo', 'Suisei', 'Tonbo R', 'Two turbos, one after the other, on a rotary that weighs almost nothing.', { price: 22000 }],
  m3: ['kay6', 'Brandauer', 'K6 Coupé', 'A straight six that sings to eight thousand.'],
  supra: ['kagura', 'Tomoe', 'Kagura Twin Turbo', 'The straight six up front will take nearly anything you bolt to it.'],
  r34: ['tenrai', 'Shirogane', 'Tenrai AWD', 'All-wheel drive and a twin-turbo six. The one from the bedroom wall.'],
  mustang: ['outlaw', 'Halloran', 'Outlaw V8', 'Five litres of V8 and a tail that wants to play.'],
  hellcat: ['brawler', 'Stroud', 'Brawler 717', 'Seven hundred and seventeen horsepower. Two driven wheels.'],
  gt3: ['sechs', 'Falkenried', 'Sechs Turbo', 'Two turbos hung out behind the axle, all four wheels pulling. Grips on anything.'],
  c8: ['kestrel', 'Merrick', 'Kestrel V8', 'An old V8 recipe, now served from behind the seats.'],
  huracan: ['saetta', 'Torriani', 'Saetta V10', 'A V10 with no turbos, driving all four wheels.'],
  p720: ['peregrine', 'Wexcombe', 'Peregrine', 'A carbon tub, doors cut into the roof and a twin-turbo V8.'],
  chiron: ['seize', 'Delacourt', 'Seize', 'Sixteen cylinders, four turbos, nearly fifteen hundred horsepower.'],
  ghost: ['whisper', 'Ashcombe', 'Whisper', 'Two and a half tonnes of silence, with a V12 that only clears its throat when asked.', { plate: 'AC 1' }],
  cullinan: ['summit', 'Ashcombe', 'Summit', 'A limousine that climbs mountains. The umbrellas are still in the doors.', { plate: 'AC 7' }],
  wraith: ['nocturne', 'Ashcombe', 'Nocturne', 'The fast one. Twin-turbo V12, two long doors and a ceiling full of stars.', { plate: 'AC 624' }],
  s600: ['kanzler', 'Hohenfels', 'Kanzler 12', 'The boss sits in the back. Tonight the boss drives.', { plate: 'HK 12' }],
  g63: ['berg', 'Hohenfels', 'Berg V8', 'A brick with a V8 and side pipes. Drifts on its door handles.', { plate: 'HB 8' }],
  urus: ['colosso', 'Torriani', 'Colosso', 'Six hundred and forty horsepower and room for the shopping.'],
  db11: ['regent', 'Ravensholt', 'Regent V12', 'Long nose, twin-turbo V12, immaculate manners.', { plate: 'RV 12' }],
  mcs: ['lido', 'Vassari', 'Lido S', 'The best-sounding way to miss an apex.'],
  sl300: ['fluegel', 'Hohenfels', 'Flügel', 'Doors that open to the sky. Worth more than the street it is parked on.', { plate: 'HF 1955' }],
  huayra: ['aliseo', 'Orsini', 'Aliseo', 'Named after a wind. Seven hundred and twenty horsepower, four tailpipes, one signature.', { plate: 'OA 720' }],
  sian: ['astrale', 'Torriani', 'Astrale V12', 'Fifty built. The name means starlight, and the price is up there with it.', { plate: 'TA 50' }],
};
// Left out, with the reason. See RIGHTS.md.
export const OUT = { s15: 'gone', svj: 'nc', f40: 'gone', phantom: 'gone', laferrari: 'gone', sarthe: 'nc' };
// Engines of the cars that are left out go too.
export const NO_ENGINE = ['F120', 'N73', 'W12', 'F140'];
// Engines: [id in the app, name, or null where the name is already plain].
export const ENGINES = {
  '4AGE': ['I4', '1.6 Twin Cam'], SR20: ['I4T', '2.0 Turbo Four'], '13B': ['ROT', 'Twin Turbo Rotary'], S54: ['I6', '3.2 Six'], '2JZ': ['I6T', '3.0 Twin Turbo Six'], RB26: ['I6R', '2.6 Twin Turbo Six'], COYOTE: ['V8A', '5.0 V8'], HEMI: ['V8S', '6.2 Supercharged V8'], LT2: ['V8B', '6.2 V8'],
  M840: ['V8C', null], N74: ['V12Q', null], N74S: ['V12U', null], M279: ['V12K', null], M157: ['V8K', null], EA825: ['V8G', null], AE31: ['V12R', null], F136: ['V8L', null], M198: ['I6C', null], M158: ['V12O', null],
};
