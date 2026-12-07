/**
 * Garde — migration cœur localStorage → IndexedDB (non destructive).
 * node v2/tests/stockage-idb-coeur-guard.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(cond, msg){ if(!cond) throw new Error('FAIL: ' + msg); }

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

var BUILD = '2026-12-07-v2-stockage-idb-coeur-003';
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0, 'SW build');
assert(ver.build === BUILD, 'version.json');
assert(sw.indexOf('daf-commercebox-v2-stockage-idb-coeur-2026-12-07-003') >= 0, 'SW cache');

assert(html.indexOf('CORE_KEYS') >= 0, 'CORE_KEYS');
assert(html.indexOf('migrateCoreToIdb') >= 0, 'migrateCoreToIdb');
assert(html.indexOf('daf_v2_core_idb_ready') >= 0, 'flag ready');
assert(html.indexOf('daf_v2_core_idb_migrating') >= 0, 'flag migrating');
assert(html.indexOf('daf_v2_core_idb_lightened') >= 0, 'flag lightened');
assert(html.indexOf('verify-fail') >= 0, 'verify fail path');
assert(html.indexOf('fallbackCoreToLs') >= 0, 'fallback LS');
assert(html.indexOf('_v2idb') >= 0, 'stubs allègement');
assert(html.indexOf('stableHash') >= 0, 'hash');
assert(html.indexOf('refuse empty overwrite') >= 0 || html.indexOf('refusedEmpty') >= 0, 'cloud empty guard');
assert(html.indexOf("'clients'") >= 0 && html.indexOf("'crm'") >= 0 && html.indexOf("'history'") >= 0, 'core leaves');
assert(html.indexOf("'hotDeals'") >= 0 && html.indexOf("'deliveries'") >= 0, 'affaires/livraisons');
assert(html.indexOf('v2CoreIdbStatus') >= 0, 'status API');
assert(html.indexOf('rollbackCoreToLs') >= 0, 'rollback API');
assert(html.indexOf('v2CoreIdbRollbackToLs') >= 0, 'rollback window API');
assert(html.indexOf('Stockage optimisé') >= 0, 'message confirmation');
assert(html.indexOf('Revenir au stockage classique') >= 0, 'bouton retour Plus');
assert(html.indexOf('v2-core-idb-panel') >= 0, 'panel Plus');
assert(html.indexOf('v2PaintCoreIdbPanel') >= 0, 'paint panel');

// Vérification données (avant / après / cloud lecture seule)
assert(html.indexOf('Vérifier mes données') >= 0, 'bouton vérifier');
assert(html.indexOf('v2VerifyRun') >= 0, 'API verify run');
assert(html.indexOf('v2VerifyCaptureBefore') >= 0, 'capture before');
assert(html.indexOf('daf_v2_core_verify_before') >= 0, 'LS before');
assert(html.indexOf('daf_v2_core_verify_after') >= 0, 'LS after');
assert(html.indexOf('daf_v2_core_verify_report') >= 0, 'LS report');
assert(html.indexOf('daf_v2_core_verify_validated') >= 0, 'LS validated');
assert(html.indexOf('v2VerifyCaptureAfter') >= 0, 'capture after');
assert(html.indexOf('Tout est identique') >= 0, 'verdict ok');
assert(html.indexOf('Télécharger le rapport') >= 0, 'download report');
assert(html.indexOf('v2CloudPeekPayload') >= 0, 'cloud peek readonly');
assert(html.indexOf('v2VerifyInjectMismatchForTest') >= 0, 'inject mismatch test');

// Étape A conservée après rebase
assert(html.indexOf('Ce qui prend de la place') >= 0, 'breakdown A');
assert(html.indexOf('LS_LIMIT_BYTES') >= 0, 'mesure A');
assert(html.indexOf('v2PurgeObsoleteStorage') >= 0, 'purge A');
assert(map.indexOf('purgeLegacyContourKeys') >= 0, 'contours A');

console.log('OK stockage-idb-coeur-guard');
