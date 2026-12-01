const CACHE_NAME = 'aegis-cmd-v6';
const APP_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './env.js',
  './css/styles.css',
  './js/demo-data.js',
  './js/geo-math.js',
  './js/state.js',
  './js/gemini-client.js',
  './js/charts.js',
  './js/video-analytics.js',
  './js/map-engine.js',
  './js/agents.js',
  './js/tabs-core.js',
  './js/tabs-ops.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-First so local updates appear immediately, falling back to cache when offline
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url;
  if (url.includes('generativelanguage.googleapis.com')) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html')))
  );
});
