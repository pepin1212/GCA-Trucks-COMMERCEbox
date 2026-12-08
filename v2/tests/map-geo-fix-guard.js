/**
 * Garde — régression Alain pdm2 : faux « N introuvables » + anti-wipe geoCache IDB
 * + libellés PDM 0,0 % orphelins en mode cantons.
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

var BUILD = '2026-12-08-v2-geo-fix-001';
var CACHE = 'daf-commercebox-v2-geo-fix-2026-12-08-001';

assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0, 'SW build');
assert(ver.build === BUILD && ver.cache === CACHE, 'version.json');

// 1) failedAddresses tolère l’appel sans args (bug bandeau depuis map-hdr-alerts, exposé pdm2)
assert(/function failedAddresses\(points\)\s*\{[\s\S]*?collectMapPoints/.test(map), 'failedAddresses défaut collectMapPoints');
assert(map.indexOf('failedAddresses(collectMapPoints())') >= 0, 'countFailedAddresses lit les vrais fails');
assert(!/geocodeProgress\.fails\)\s*\|\|\s*0[\s\S]{0,40}fails = progF/.test(map)
  || map.indexOf('pas le compteur de batch') >= 0, 'plus de repli aveugle sur progF');

// 2) Anti-wipe IDB pendant migration
assert(html.indexOf('flagged && !_geoReady') >= 0 && html.indexOf('v2GeoCacheSetEntry') >= 0, 'setEntry bloque si !ready');
assert(html.indexOf('anti-wipe') >= 0 || html.indexOf('Protection anti-wipe') >= 0, 'persist refuse {}');
assert(html.indexOf('idb-read-empty-keep') >= 0, 'migrate ne wipe pas si flag IDB');
assert(html.indexOf("indexedDB.open('daf_v2_commercebox_db')") >= 0, 'open IDB sans version forcée');

// 3) Géocode n’écrit pas sur cache vide flagué
assert(map.indexOf('daf_v2_geocache_idb_ready') >= 0 && map.indexOf('Cache adresses IDB') >= 0, 'batch attend IDB');

// 4) Pdm2 : pas de libellés 0,0 % sur orphelines canton
assert(map.indexOf('z.meta.orphan') >= 0 && map.indexOf('ne pas étiqueter') >= 0, 'skip labels orphan canton');

// 5) Garde validité coords (écriture + lecture) + réparation
assert(map.indexOf('function geoCoordsInFrance') >= 0, 'geoCoordsInFrance');
assert(map.indexOf('function geoCoordsMatchDept') >= 0, 'geoCoordsMatchDept');
assert(map.indexOf('GEO_DEPT_BBOX') >= 0 && map.indexOf("'13'") >= 0, 'bbox dept 13');
assert(map.indexOf('Garde anti-corruption') >= 0, 'writeGeoResult rejette hors zone');
assert(map.indexOf('ignorer coords aberrantes') >= 0, 'lecture ignore hors zone');
assert(map.indexOf('countrycodes=fr&') >= 0, 'Nominatim FR only');
assert(map.indexOf('ne plus accepter !pc') >= 0 || map.indexOf('Exiger un CP du bon département') >= 0, 'Nominatim CP requis');
assert(map.indexOf('function auditRepairGeoCache') >= 0, 'repair audit');
assert(html.indexOf('map-btn-geo-repair') >= 0, 'bouton réparation');
assert(html.indexOf('invalid-zone') >= 0 && html.indexOf('refuser d’écrire des coords hors France') >= 0, 'setEntry France guard');

// V1 intacte
var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('v2-geo-fix-001') < 0, 'V1 non bumpée');
assert(v1.indexOf('failedAddresses(collectMapPoints())') < 0, 'V1 sans fix');

console.log('OK map-geo-fix-guard ' + BUILD);
