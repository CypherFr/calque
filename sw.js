// Hors ligne : tout est mis en réserve à l'installation. Changer VERSION à chaque mise en ligne.
const VERSION = 'calque-20';
const FILES = ['./', 'index.html', 'couche.html', 'style.css', 'recompenses.css', 'accueil.css', 'importer.css', 'boutique.css', 'engine.js', 'pinceaux.js', 'models.js', 'pointes.js', 'couleurs.js', 'view.js', 'hud.js', 'loupe.js', 'pot.js', 'sons.js', 'musique.js', 'fete.js', 'galerie.js', 'boutique.js', 'accueil.js', 'importer.js', 'app.js', 'manifest.json', 'playwrite.woff2', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
// Une ancienne version vient d'être remplacée : les pages ouvertes se rechargent, sinon elles la montreraient encore une fois. Le dessin en cours est déjà enregistré.
self.addEventListener('activate', e => e.waitUntil((async () => {
  const old = (await caches.keys()).filter(n => n.startsWith('calque-') && n !== VERSION);
  await Promise.all(old.map(n => caches.delete(n))); await self.clients.claim();
  if (old.length) for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
})()));
self.addEventListener('fetch', e => { if (e.request.method === 'GET') e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request))); });
