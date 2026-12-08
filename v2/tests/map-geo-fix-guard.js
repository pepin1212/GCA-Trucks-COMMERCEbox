/**
 * Garde — gardes géo / anti-wipe (conservés après retour pré-PDM).
 * Exécution : node v2/tests/map-geo-fix-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var repo = path.join(root, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

var BUILD = '2026-12-08-v2-retour-map-001';
var CACHE = 'daf-commercebox-v2-retour-map-2026-12-08-001';

assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0, 'SW build');
assert(ver.build === BUILD && ver.cache === CACHE, 'version.json');

assert(/function failedAddresses\(points\)\s*\{[\s\S]*?collectMapPoints/.test(map), 'failedAddresses défaut collectMapPoints');
assert(html.indexOf('flagged && !_geoReady') >= 0 && html.indexOf('v2GeoCacheSetEntry') >= 0, 'setEntry bloque si !ready');
assert(html.indexOf('anti-wipe') >= 0 || html.indexOf('Protection anti-wipe') >= 0, 'persist refuse {}');
assert(html.indexOf('idb-read-empty-keep') >= 0, 'migrate ne wipe pas si flag IDB');
assert(map.indexOf('GEO_DEPT_BBOX') >= 0 && map.indexOf('auditRepairGeoCache') >= 0, 'gardes + réparation');
assert(html.indexOf('map-btn-geo-repair') >= 0, 'bouton réparation');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('v2-retour-map-001') < 0, 'V1 non bumpée');

console.log('OK map-geo-fix-guard ' + BUILD);
