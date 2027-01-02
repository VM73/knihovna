// Ukládá jen soubory appky, nikdy data ze Supabase. Verzi zvyšuj spolu s VERZE v api.js.
// Adresu vm73.github.io sdílí víc appek: mazat se smí jen cache s předponou knihovna-.
const CACHE = 'knihovna-v10';
const SHELL = ['./', 'app.css', 'vendor/supabase.js', 'vendor/barcode-detector.js', 'isbn.js', 'vypocty.js', 'demo.js', 'api.js', 'knihovny.js', 'skener.js', 'fotka.js', 'police.js', 'fotky.js', 'hrbety.js', 'pocitac.js', 'seznam.js', 'zanry.js', 'app.js', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'favicon-32.png',
  'fonts/eb-garamond-latin-600-normal.woff2', 'fonts/eb-garamond-latin-ext-600-normal.woff2',
  'fonts/alegreya-sans-latin-400-normal.woff2', 'fonts/alegreya-sans-latin-ext-400-normal.woff2',
  'fonts/alegreya-sans-latin-500-normal.woff2', 'fonts/alegreya-sans-latin-ext-500-normal.woff2',
  'fonts/alegreya-sans-latin-700-normal.woff2', 'fonts/alegreya-sans-latin-ext-700-normal.woff2'];
const WASM = new URL('vendor/zxing_reader.wasm', self.registration.scope).href; // čtečka kódů, 1 MB: uloží se až při prvním skenování
const ADRESY = SHELL.map(function (x) { return new URL(x, self.registration.scope).href; });

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(ADRESY.map(function (u) { return new Request(u, { cache: 'no-cache' }); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (klice) {
    return Promise.all(klice.filter(function (k) { return k.startsWith('knihovna-') && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  const u = new URL(e.request.url), adresa = u.origin + u.pathname.replace(/index\.html$/, '');
  if (e.request.method === 'GET' && adresa === WASM) return e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(WASM).then(function (ulozeny) {
      return ulozeny || fetch(WASM).then(function (r) { if (r.ok) e.waitUntil(c.put(WASM, r.clone())); return r; });
    });
  }));
  if (e.request.method !== 'GET' || !ADRESY.includes(adresa)) return;
  // Nejdřív síť, ať se nová verze projeví hned a soubory se nemíchají; uložená kopie je záloha bez připojení
  e.respondWith(fetch(adresa, { cache: 'no-cache' }).then(function (r) {
    if (r.ok) { const kopie = r.clone(); e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(adresa, kopie); })); }
    return r;
  }).catch(function () {
    return caches.open(CACHE).then(function (c) { return c.match(adresa); }).then(function (r) { return r || Response.error(); });
  }));
});
