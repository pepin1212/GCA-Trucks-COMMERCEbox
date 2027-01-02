// COMMERCEbox V2 — Service Worker (cache shell distinct de V1)
// Incrémenter CACHE + version.json à chaque release V2.
// Stratégie: network-first (timeout court → cache) pour HTML/JS/CSS principaux
// afin de ne jamais afficher une ancienne UI quand le réseau répond.
const CACHE = 'daf-commercebox-v2-tableau-bord-2027-01-02-018';
const APP_BUILD = '2027-01-02-v2-tableau-bord-018';
const NET_TIMEOUT_MS = 2800;

function bustUrl(url) {
  if (!url || url.indexOf('http') !== 0) return url;
  var base = url.split('?')[0].split('#')[0];
  return base + '?cb=' + encodeURIComponent(CACHE);
}

function pathOnly(url) {
  return String(url || '').split('?')[0].split('#')[0];
}

function isVersionJson(url) {
  return /\/v2\/version\.json$/.test(pathOnly(url));
}

/** Shell + scripts/styles critiques : network-first. */
function isCriticalShell(url) {
  var path = pathOnly(url);
  return /\/v2\/index\.html$/.test(path)
    || /\/v2\/?$/.test(path)
    || /\/v2\/service-worker\.js$/.test(path)
    || /\/v2\/map-clients\.js$/.test(path)
    || /\/v2\/plan-tendance\.js$/.test(path)
    || /\/v2\/plan-cp-group\.js$/.test(path)
    || /\/v2\/dashboard\.js$/.test(path)
    || /\/v2\/vendor\/exceljs\.min\.js$/.test(path)
    || /\/v2\/version\.json$/.test(path)
    || /\.css$/i.test(path) && /\/v2\//.test(path) && !/\/vendor\//.test(path);
}

function isAppAsset(url) {
  var path = pathOnly(url);
  return /\/v2\/data\/departements-1000m\.geojson$/.test(path)
    || /\/v2\/map-clients\.js$/.test(path)
    || /\/v2\/index\.html$/.test(path);
}

function v2Base() {
  return self.location.origin + self.location.pathname.replace(/service-worker\.js.*$/, '');
}

function networkFirst(req, cacheKeys, timeoutMs) {
  timeoutMs = timeoutMs == null ? NET_TIMEOUT_MS : timeoutMs;
  var keys = Array.isArray(cacheKeys) ? cacheKeys : [cacheKeys];
  return new Promise(function (resolve) {
    var done = false;
    function finish(resp) {
      if (done) return;
      done = true;
      resolve(resp);
    }
    function fromCache() {
      return caches.match(keys[0]).then(function (c) {
        if (c) return c;
        if (keys[1]) return caches.match(keys[1]);
        return null;
      }).then(function (c) {
        return c || caches.match('./index.html');
      });
    }
    var timer = setTimeout(function () {
      fromCache().then(function (cached) {
        if (cached) finish(cached);
      });
    }, timeoutMs);

    fetch(req, { cache: 'no-store' }).then(function (resp) {
      clearTimeout(timer);
      if (resp && resp.status === 200 && resp.type === 'basic') {
        var clone = resp.clone();
        caches.open(CACHE).then(function (cache) {
          keys.forEach(function (k) {
            try { cache.put(k, clone.clone()); } catch (e) {}
          });
        });
      }
      finish(resp);
    }).catch(function () {
      clearTimeout(timer);
      fromCache().then(function (cached) {
        finish(cached || new Response('Hors-ligne — COMMERCEbox V2', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        }));
      });
    });
  });
}

self.addEventListener('message', function (e) {
  if (e && e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(function (cache) {
      var base = v2Base();
      var assets = [
        'index.html',
        'map-clients.js',
        'plan-tendance.js',
        'plan-cp-group.js',
        'dashboard.js',
        'version.json',
        'vendor/exceljs.min.js',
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
      return Promise.all(assets.map(function (rel) {
        var url = bustUrl(base + rel);
        return fetch(url, { cache: 'no-store' }).then(function (resp) {
          if (resp && resp.status === 200) return cache.put('./' + rel, resp);
        }).catch(function () {});
      }));
    })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) {
        return caches.delete(k);
      }));
    }).then(function () {
      return self.clients.claim();
    }).then(function () {
      return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
        clients.forEach(function (client) {
          try {
            client.postMessage({
              type: 'SW_ACTIVATED',
              cache: CACHE,
              build: APP_BUILD
            });
          } catch (err) {}
        });
      });
    })
  );
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var req = e.request;

  // Jamais intercepter le cross-origin (geo.api, tuiles, ODS…)
  try {
    if (new URL(req.url).origin !== self.location.origin) return;
  } catch (eOrig) { return; }

  // Ne toucher que /v2/ (V1 intouchable)
  if (!/\/v2\//.test(pathOnly(req.url)) && !/\/v2$/.test(pathOnly(req.url))) return;

  // version.json : toujours réseau, jamais servi depuis un vieux cache
  if (isVersionJson(req.url)) {
    e.respondWith(
      fetch(bustUrl(req.url), { cache: 'no-store' }).then(function (resp) {
        if (resp && resp.status === 200) {
          var clone = resp.clone();
          caches.open(CACHE).then(function (cache) {
            cache.put('./version.json', clone);
          });
        }
        return resp;
      }).catch(function () {
        return caches.match('./version.json').then(function (c) {
          return c || new Response(JSON.stringify({ build: APP_BUILD, cache: CACHE }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        });
      })
    );
    return;
  }

  if (isCriticalShell(req.url) || isAppAsset(req.url)) {
    var clean = pathOnly(req.url);
    var rel = clean.indexOf('/v2/') >= 0 ? './' + clean.split('/v2/')[1] : clean;
    e.respondWith(networkFirst(
      new Request(bustUrl(req.url), { method: 'GET', headers: req.headers }),
      [clean, rel],
      NET_TIMEOUT_MS
    ));
    return;
  }

  // Vendor Leaflet : cache-first (hors ligne)
  if (/\/v2\/vendor\/leaflet\//.test(req.url)) {
    e.respondWith(
      caches.match(req).then(function (cached) {
        if (cached) return cached;
        return fetch(req).then(function (resp) {
          if (resp && resp.status === 200) {
            var clone = resp.clone();
            caches.open(CACHE).then(function (cache) { cache.put(req, clone); });
          }
          return resp;
        }).catch(function () {
          return caches.match(pathOnly(req.url)) || new Response('', { status: 503 });
        });
      })
    );
    return;
  }

  // Autres assets v2/ : network-first léger (évite stale CSS/JS oubliés)
  e.respondWith(networkFirst(req, [pathOnly(req.url), req], NET_TIMEOUT_MS));
});
