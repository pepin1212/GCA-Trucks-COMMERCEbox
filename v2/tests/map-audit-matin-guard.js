/**
 * Garde — audit MAP (geoCache IDB → pins, pas de storm géocode au boot).
 * Exécution : node v2/tests/map-audit-matin-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

var BUILD = '2026-12-08-v2-revue-complete-001';
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf(BUILD) >= 0, 'APP_BUILD SW');
assert(ver.build === BUILD, 'version.json build');
assert(sw.indexOf('daf-commercebox-v2-revue-complete-2026-12-08-001') >= 0, 'SW CACHE');
assert(ver.cache === 'daf-commercebox-v2-revue-complete-2026-12-08-001', 'version cache');

// collectMapPoints lit getGeoCache / GEO_WRITE.geoCache — pas seulement settings.geoCache
assert(map.indexOf('getGeoCache()') >= 0, 'getGeoCache présent');
assert(map.indexOf('GEO_WRITE.geoCache') >= 0, 'GEO_WRITE.geoCache');
assert(
  /cache = getGeoCache\(\)/.test(map) || map.indexOf('cache = getGeoCache()') >= 0,
  'collectMapPoints utilise getGeoCache'
);
assert(map.indexOf("Ne jamais lire uniquement st.geoCache") >= 0, 'commentaire anti-régression st.geoCache');

// Garde migration IDB avant batch
assert(map.indexOf('v2GeoCacheIsReady') >= 0, 'wait geo ready dans batch');
assert(html.indexOf('v2GeoCacheIsReady') >= 0, 'API v2GeoCacheIsReady');
assert(html.indexOf("flagged && !_geoReady") >= 0, 'pas de _geoMem={} prématuré si IDB');

// Vitrolles / dept : filtre conservé (pas de boucle force auto)
assert(map.indexOf('banFeatureMatchesDept') >= 0, 'filtre BAN dept');
assert(map.indexOf("g.status === 'fail' && g.addrKey === p.addrKey") >= 0, 'skip fail stable');
assert(map.indexOf('geocodeForceQueued') >= 0, 'force queue unique');

console.log('OK map-audit-matin-guard ' + BUILD);
