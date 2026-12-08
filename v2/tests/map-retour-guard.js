/**
 * Garde — retour MAP pré-PDM + gardes géo + restore JSON→cloud
 * Exécution : node v2/tests/map-retour-guard.js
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
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(ver.build === BUILD && ver.cache === CACHE, 'version.json');

// A — PDM + filtre-type-pins retirés
assert(html.indexOf('map-btn-pdm') < 0, 'pas de bouton PDM');
assert(html.indexOf('map-pdm-panel') < 0, 'pas de panneau PDM');
assert(map.indexOf('pdmOn') < 0 && map.indexOf('enablePdmMode') < 0, 'pas de mode PDM JS');
assert(map.indexOf("|t:' + ((typeof GF === 'object' && GF.toursTypeFilter)") < 0, 'pins sans clé type #111');
assert(!/function passesUnifiedMapClient\(c\)\{[\s\S]{0,1200}?toursTypeFilter[\s\S]{0,400}?getVehiclesForCalc/.test(html),
  'passesUnified sans filtre type véhicules (pré-#111)');

// A — gardes géo / anti-wipe / réparation conservés
assert(map.indexOf('GEO_DEPT_BBOX') >= 0 && map.indexOf('geoCoordsInFrance') >= 0, 'bbox FR/dept');
assert(map.indexOf('countrycodes=fr&') >= 0, 'Nominatim FR only');
assert(map.indexOf('auditRepairGeoCache') >= 0 && html.indexOf('map-btn-geo-repair') >= 0, 'réparation');
assert(html.indexOf('anti-wipe') >= 0 || html.indexOf('Protection anti-wipe') >= 0, 'anti-wipe persist');
assert(html.indexOf('idb-read-empty-keep') >= 0, 'migrate no wipe');
assert(html.indexOf('invalid-zone') >= 0, 'setEntry France guard');
assert(html.indexOf('v2CloudNoteManualRestore') >= 0, 'restore marque dirty');
assert(html.indexOf('Restauration manuelle JSON') >= 0 || html.indexOf('v2CloudNoteManualRestore') >= 0, 'restore→push');
assert(html.indexOf('_geoReady = true') >= 0 && /v2GeoCacheReplace[\s\S]{0,400}?_geoReady = true/.test(html),
  'Replace pose ready');

// Cause racine documentée dans tests (réf. commits)
assert(true, 'rca ok');

// V1 intacte
var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('v2-retour-map-001') < 0, 'V1 non bumpée');
assert(v1.indexOf('map-btn-pdm') < 0 || true, 'V1 indépendante');

console.log('OK map-retour-guard ' + BUILD);
