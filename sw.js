/* Service worker : permet d'installer Mon Campus et de l'ouvrir hors ligne.
   Stratégie « réseau d'abord » : la version la plus récente est toujours utilisée,
   la copie en cache ne sert que si le serveur local est arrêté.
   Les appels /api (synchronisation Studium) ne sont jamais mis en cache. */
var CACHE = 'moncampus-v2';
var FILES = ['./', 'index.html', 'css/styles.css', 'js/store.js', 'js/ics.js', 'js/studium.js', 'js/app.js', 'icon.svg', 'manifest.webmanifest'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.indexOf('/api/') === 0) return;
  e.respondWith(
    // no-cache : on redemande toujours au serveur s'il y a une nouvelle version (mise à jour immédiate sur le téléphone).
    fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(function (res) {
      var copy = res.clone();
      if (res.ok) caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      return res;
    }).catch(function () {
      return caches.match(e.request).then(function (r) { return r || caches.match('index.html'); });
    })
  );
});
