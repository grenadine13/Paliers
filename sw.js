// Garde l'app utilisable hors connexion. Changer VERSION à chaque mise en ligne.
const PREFIXE = 'paliers-';
const VERSION = PREFIXE + '1';
const FICHIERS = ['./', 'styles.css', 'manifest.webmanifest', 'js/app.js', 'js/calcul.js', 'js/donnees.js', 'js/graphiques.js',
  'icones/icone-180.png', 'icones/icone-192.png', 'icones/icone-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION)
    .then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

// L'adresse est partagée avec d'autres apps : n'effacer que nos anciennes versions.
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(noms => Promise.all(noms.filter(n => n.startsWith(PREFIXE) && n !== VERSION).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const cle = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(VERSION).then(c => c.match(cle, { ignoreSearch: true }).then(r => r ||
    fetch(e.request).then(rep => { if (rep.ok) c.put(cle, rep.clone()); return rep; }))));
});
