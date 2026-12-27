// Hors ligne : tout est mis en réserve à l'installation. Changer VERSION à chaque mise en ligne.
const VERSION = 'calque-1';
const FILES = ['./', 'index.html', 'style.css', 'engine.js', 'models.js', 'app.js', 'manifest.json', 'playwrite.woff2', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n.startsWith('calque-') && n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method === 'GET') e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
