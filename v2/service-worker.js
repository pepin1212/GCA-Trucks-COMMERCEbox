// COMMERCEbox V2 — Service Worker (cache shell distinct de V1)
// Incrémenter CACHE à chaque release V2.
const CACHE = 'daf-commercebox-v2-fusion-2026-12-05-006';

function bustUrl(url) {
  if (!url || url.indexOf('http') !== 0) return url;
  var base = url.split('?')[0].split('#')[0];
  return base + '?cb=' + encodeURIComponent(CACHE);
}

function isAppShell(url) {
  if (!url || url.indexOf('http') !== 0) return false;
  var path = url.split('?')[0].split('#')[0];
  return /\/v2\/index\.html$/.test(path)
    || /\/v2\/service-worker\.js$/.test(path)
    || /\/v2\/map-clients\.js$/.test(path)
    || /\/v2\/data\/departements-1000m\.geojson$/.test(path)
    || /\/v2\/?$/.test(path);
}

function v2Base() {
  return self.location.origin + self.location.pathname.replace(/service-worker\.js.*$/, '');
}

self.addEventListener('install', function(e) {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(function(cache) {
      var base = v2Base();
      var assets = [
        'index.html',
        'map-clients.js',
        'data/departements-1000m.geojson',
        'vendor/leaflet/leaflet.js',
        'vendor/leaflet/leaflet.css',
        'vendor/leaflet/leaflet.markercluster.js',
        'vendor/leaflet/MarkerCluster.css',
        'vendor/leaflet/MarkerCluster.Default.css',
        'vendor/leaflet/images/marker-icon.png',
        'vendor/leaflet/images/marker-icon-2x.png',
        'vendor/leaflet/images/marker-shadow.png',
        'vendor/leaflet/images/layers.png',
        'vendor/leaflet/images/layers-2x.png'
      ];
      return Promise.all(assets.map(function(rel) {
        var url = bustUrl(base + rel);
        return fetch(url, { cache: 'no-store' }).then(function(resp) {
          if (resp && resp.status === 200) return cache.put('./' + rel, resp);
        }).catch(function() {});
      }));
    })
  );
});

self.addEventListener('activate', function(e) {
  e.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(keys.filter(function(k) { return k !== CACHE; }).map(function(k) {
        return caches.delete(k);
      }));
    }).then(function() {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function(e) {
  if (e.request.method !== 'GET') return;
  var req = e.request;

  // Ne jamais intercepter le cross-origin (geo.api, ODS, tuiles…) :
  // un catch « Hors-ligne 503 » cassait les contours JSON sur iPhone.
  try {
    var reqOrigin = new URL(req.url).origin;
    if (reqOrigin !== self.location.origin) return;
  } catch (eOrig) { return; }

  if (isAppShell(req.url)) {
    e.respondWith(
      fetch(bustUrl(req.url), { cache: 'no-store' }).then(function(resp) {
        if (resp && resp.status === 200) {
          var clone = resp.clone();
          caches.open(CACHE).then(function(cache) {
            cache.put(req.url.split('?')[0], clone);
          });
        }
        return resp;
      }).catch(function() {
        return caches.match(req.url.split('?')[0]).then(function(cached) {
          return cached || caches.match('./index.html') || new Response('Hors-ligne — COMMERCEbox V2', { status: 503 });
        });
      })
    );
    return;
  }

  // Vendor Leaflet : cache-first (utile hors ligne)
  if (/\/v2\/vendor\/leaflet\//.test(req.url)) {
    e.respondWith(
      caches.match(req).then(function(cached) {
        if (cached) return cached;
        return fetch(req).then(function(resp) {
          if (resp && resp.status === 200) {
            var clone = resp.clone();
            caches.open(CACHE).then(function(cache) { cache.put(req, clone); });
          }
          return resp;
        }).catch(function() {
          return caches.match(req.url.split('?')[0]) || new Response('', { status: 503 });
        });
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(function(cached) {
      if (cached) return cached;
      return fetch(req).then(function(resp) {
        if (resp && resp.status === 200 && resp.type === 'basic') {
          var clone = resp.clone();
          caches.open(CACHE).then(function(cache) { cache.put(req, clone); });
        }
        return resp;
      }).catch(function() {
        return new Response('Hors-ligne — COMMERCEbox V2', { status: 503 });
      });
    })
  );
});
