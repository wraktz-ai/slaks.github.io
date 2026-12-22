// Keeps a whole copy of the game on the device, so it opens at once and plays offline.
// Run "node tools/stamp.mjs" after changing any file: it rewrites the next two lines, and players get the new copy on their next visit.
const VERSION = 'c4bae990379a';
const FILES = ["./","audio/drift.mp3","audio/menu.mp3","audio/race.mp3","fonts/anton.woff2","fonts/bc7.woff2","fonts/bc9i.woff2","fonts/bs6.woff2","fonts/dela.woff2","fonts/kanji.woff2","fonts/marker.woff2","fonts/monoton.woff2","fonts/ops.woff2","fonts/pixel.woff2","fonts/sprint.woff2","img/cars/ae86.webp","img/cars/c8.webp","img/cars/chiron.webp","img/cars/f40.webp","img/cars/gt3.webp","img/cars/hellcat.webp","img/cars/huracan.webp","img/cars/m3.webp","img/cars/mustang.webp","img/cars/p720.webp","img/cars/r34.webp","img/cars/rx7.webp","img/cars/s15.webp","img/cars/supra.webp","img/cars/svj.webp","img/icon-180.png","img/icon-192.png","img/icon-512.png","img/icon-mask.png","img/tracks/canyon.webp","img/tracks/harbor.webp","img/tracks/minami.webp","img/tracks/neon.webp","img/tracks/park.webp","img/tracks/sakura.webp","img/tracks/snow.webp","index.html","js/ai.js","js/audio.js","js/carbody.js","js/career.js","js/carparts.js","js/cars.js","js/carview.js","js/cloud.js","js/dom.js","js/editor.js","js/fx.js","js/hud.js","js/input.js","js/livery.js","js/main.js","js/physics.js","js/scenery.js","js/score.js","js/screens.js","js/session.js","js/sky.js","js/stage.js","js/store.js","js/tracks.js","js/tune.js","js/ui.js","js/util.js","js/widgets.js","js/world.js","manifest.webmanifest","style.css","vendor/three.core.min.js","vendor/three.module.min.js"];
const CACHE = 'fulllock-' + VERSION;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('fulllock-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const { request: q } = e; if (q.method !== 'GET' || !q.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(q, { ignoreSearch: true })) ?? (q.mode === 'navigate' ? await c.match('./') : null) ?? fetch(q)));
});
