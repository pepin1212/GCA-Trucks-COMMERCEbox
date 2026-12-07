/**
 * Garde — jauge stockage, bandeau QuotaExceeded, geoCache → IndexedDB,
 * probe d’écriture après load cloud.
 * Exécution : node v2/tests/stockage-jauge-guard.js
 * Puis Playwright (profil vierge, données synthétiques) :
 *   node v2/tests/stockage-jauge-playwright.mjs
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

var BUILD = '2026-12-07-v2-stockage-jauge-002';
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf(BUILD) >= 0, 'APP_BUILD SW');
assert(ver.build === BUILD, 'version.json');
assert(sw.indexOf('daf-commercebox-v2-stockage-jauge-2026-12-07-002') >= 0, 'SW CACHE');

assert(html.indexOf('v2-storage-gauge') >= 0, 'jauge DOM');
assert(html.indexOf('v2-storage-banner') >= 0, 'bandeau DOM');
assert(html.indexOf('v2StorageSnapshot') >= 0, 'snapshot API');
assert(html.indexOf('v2StorageNoteWrite') >= 0, 'hook écriture');
assert(html.indexOf('QuotaExceeded') >= 0 || html.indexOf('QuotaExceededError') >= 0, 'QuotaExceeded mention');
assert(html.indexOf('Vider le journal') >= 0, 'aide journal');
assert(html.indexOf("Vider le cache d'adresses") >= 0 || html.indexOf('Vider le cache d’adresses') >= 0, 'aide geocache');
assert(html.indexOf('Exporter JSON') >= 0, 'aide export');
assert(html.indexOf('0.70') >= 0 || html.indexOf('WARN_PCT = 0.70') >= 0, 'alerte 70%');
assert(html.indexOf('0.90') >= 0 || html.indexOf('CRIT_PCT = 0.90') >= 0, 'alerte 90%');
assert(html.indexOf('5 * 1024 * 1024') >= 0, 'limite 5 Mo');
assert(html.indexOf('utf16Bytes') >= 0 || html.indexOf('UTF-16') >= 0, 'mesure UTF-16');
assert(html.indexOf('navigator.storage.estimate') >= 0, 'estimate IDB');
assert(html.indexOf('v2GeoCacheMigrate') >= 0, 'migration geoCache');
assert(html.indexOf('FLAG_GEO_IDB') >= 0 || html.indexOf('daf_v2_geocache_idb_ready') >= 0, 'flag migration');
assert(html.indexOf('verify-fail') >= 0, 'vérif relecture');
assert(html.indexOf('geocache_') >= 0, 'clé IDB geocache');
assert(map.indexOf('v2GeoCacheGet') >= 0, 'map lit v2GeoCache');
assert(map.indexOf('v2GeoCacheSetEntry') >= 0, 'map écrit v2GeoCache');
assert(html.indexOf('v2GeoCacheGetAll') >= 0 && html.indexOf('getBackupData') >= 0, 'backup injecte geoCache');

// Probe au démarrage après cloud
assert(html.indexOf('v2StorageProbeAfterCloudBoot') >= 0, 'API probe after cloud boot');
assert(html.indexOf("_probeAllowed") >= 0, 'gate probe avant cloud');
assert(html.indexOf('finishBoot') >= 0 && html.indexOf('v2StorageProbeAfterCloudBoot') >= 0, 'hook finishBoot');
assert(/v2StorageProbeAfterCloudBoot\(\{readOnly:false/.test(html) || html.indexOf("source:'finishBoot'") >= 0, 'appel depuis finishBoot');
assert(html.indexOf('daf_v2_storage_probe') >= 0, 'clé probe synthétique');
assert(html.indexOf('finally') >= 0 && html.indexOf('removeItem(key)') >= 0, 'probe retiré aussitôt');
assert(html.indexOf('skipped: true') >= 0, 'probe skippable avant boot / readonly');

console.log('OK stockage-jauge-guard');
