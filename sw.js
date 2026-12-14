// Bump this version whenever a cached file changes. Updates wait for open tabs to close.
const prefix = 'rep-journal:' + self.registration.scope + ':';
const version = prefix + '0.5.0';
const files = [
  './index.html', './manifest.webmanifest', './favicon.svg', './css/style.css',
  './icon-180.png', './icon-192.png', './icon-512.png',
  './js/main.js',
  './js/modules/backup.js',
  './js/modules/bodyweight.js',
  './js/modules/calc.js',
  './js/modules/chart.js',
  './js/modules/csv.js',
  './js/modules/dates.js',
  './js/modules/journal.js',
  './js/modules/logger.js',
  './js/modules/program.js',
  './js/modules/progress.js',
  './js/modules/protein.js',
  './js/modules/schema.js',
  './js/modules/settings.js',
  './js/modules/stats.js',
  './js/modules/storage.js',
  './js/modules/ui.js',
  './js/modules/units.js',
  './js/nav.js',
  './js/views/calcView.js',
  './js/views/dialogs.js',
  './js/views/exercisesView.js',
  './js/views/logView.js',
  './js/views/moreView.js',
  './js/views/shared.js',
];
const assets = new Set(files.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll([...assets].map(url => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== version)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  const key = url.href === self.registration.scope ? new URL('index.html', url).href : url.href;
  if (!assets.has(key)) return;
  event.respondWith(caches.open(version).then(cache => cache.match(key))
    .then(hit => hit || fetch(event.request)));
});
