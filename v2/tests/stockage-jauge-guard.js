/**
 * Garde — jauge stockage, bandeau QuotaExceeded, geoCache → IndexedDB,
 * probe d’écriture après load cloud, mini-jauge header toutes pages.
 * Exécution : node v2/tests/stockage-jauge-guard.js
 * Puis Playwright (profil vierge, données synthétiques) :
 *   node v2/tests/stockage-jauge-playwright.mjs
 *   node v2/tests/stockage-hdr-pill-playwright.mjs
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

var BUILD = '2026-12-07-v2-stockage-idb-coeur-002';
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf(BUILD) >= 0, 'APP_BUILD SW');
assert(ver.build === BUILD, 'version.json');
assert(sw.indexOf('daf-commercebox-v2-stockage-idb-coeur-2026-12-07-002') >= 0, 'SW CACHE');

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

// Mini-jauge header (toutes pages, à côté du n° de sauvegarde)
assert(html.indexOf('id="v2-hdr-tools"') >= 0, 'hdr tools DOM');
assert(html.indexOf('id="v2-storage-pill"') >= 0, 'storage pill DOM');
assert(html.indexOf('id="save-lbl"') >= 0, 'save-lbl dans hdr tools');
assert(/#v2-hdr-tools[\s\S]{0,200}position:\s*fixed/.test(html) || html.indexOf('#v2-hdr-tools{position:fixed') >= 0, 'hdr tools fixed');
assert(html.indexOf('updateStoragePill') >= 0, 'updateStoragePill');
assert(html.indexOf('openStorageDetail') >= 0, 'openStorageDetail');
assert(html.indexOf('v2ShowHdrTools') >= 0, 'v2ShowHdrTools export');
assert(html.indexOf('v2-sync-banner-on') >= 0, 'décalage sous sync banner');
assert(html.indexOf('v2-update-banner-on') >= 0, 'décalage sous update banner');
assert(html.indexOf('padding-right:max(14px, min(220px, 56vw))') >= 0, 'padding header anti-chevauchement');
// Pill avant save-bar dans le cluster
var toolsBlock = html.slice(html.indexOf('id="v2-hdr-tools"'), html.indexOf('id="v2-hdr-tools"') + 450);
assert(toolsBlock.indexOf('v2-storage-pill') < toolsBlock.indexOf('save-lbl'), 'pill à gauche du n° sauvegarde');
assert(html.indexOf('Marché') >= 0 && toolsBlock.indexOf('save-bar') >= 0, 'save-bar global (plus seulement Marché)');

// Diag 004 : mesure calibrée + breakdown + purge
assert(html.indexOf('LS_LIMIT_BYTES') >= 0, 'limite bytes WebKit');
assert(html.indexOf('probeRemainingCapacity') >= 0, 'probe capacité restante');
assert(html.indexOf('_calibratedLimitBytes') >= 0, 'jauge calibrée');
assert(html.indexOf('Ce qui prend de la place') >= 0, 'tableau breakdown');
assert(html.indexOf('buildStorageBreakdown') >= 0, 'buildStorageBreakdown');
assert(html.indexOf('v2PurgeObsoleteStorage') >= 0, 'purge obsolètes');
assert(html.indexOf('v2-storage-help-contours') >= 0, 'aide contours bandeau');
assert(html.indexOf('Vider contours MAP') >= 0, 'action contours');
assert(map.indexOf('purgeLegacyContourKeys') >= 0, 'purge contours v1-v4');
assert(map.indexOf('migrateContourLsToIdb') >= 0, 'migration contours LS→IDB');
assert(map.indexOf('_contourLsOff') >= 0, 'stop écriture LS contours si IDB');
// Purge legacy même si v5 présent (pas seulement if (!raw))
assert(map.indexOf('purgeLegacyContourKeys()') >= 0, 'appel purge legacy');

console.log('OK stockage-jauge-guard');
