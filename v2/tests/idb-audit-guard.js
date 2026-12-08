/**
 * Garde — audit IDB : plus de lectures stubs LS pour cœur / geo / bases.
 * Exécution : node v2/tests/idb-audit-guard.js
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
assert(ver.cache === 'daf-commercebox-v2-revue-complete-2026-12-08-001', 'version cache');

// APIs bases IDB-aware
assert(html.indexOf('copyCoreToBase') >= 0, 'copyCoreToBase');
assert(html.indexOf('purgeCoreForBase') >= 0, 'purgeCoreForBase');
assert(html.indexOf('wipeIdbStore') >= 0, 'wipeIdbStore');
assert(html.indexOf('Copier via mem/IDB') >= 0 || html.indexOf('copyCoreToBase(id, newId)') >= 0, 'dup utilise copyCore');

// migrateCommerceStorage ne tourne plus au parse sans ready
assert(html.indexOf('DB.isCoreReady && !DB.isCoreReady()') >= 0, 'migrateCommerce gate ready');
assert(!/window\.migrateCommerceStorage\(\);\s*\}\)\(\);/.test(html.replace(/\s+/g, ' '))
  || html.indexOf('NE PAS appeler au parse') >= 0,
  'pas d’appel parse non gardé');

// getDeliveriesFinal sans LS brut préfixé
assert(html.indexOf("localStorage.getItem('daf_v2_'+((DB&&DB.getBase&&DB.getBase())||'base1')+'_deliveries'") < 0, 'plus de LS deliveries brut');

// fallback réécrit mem → LS
assert(html.indexOf('réécrire les vraies valeurs depuis la mémoire') >= 0
  || html.indexOf('Avant de repasser en mode LS') >= 0, 'fallback réécrit mem');

// geo distance liste via v2GeoCacheGet
assert(html.indexOf("window.v2GeoCacheGet()") >= 0, 'tours dist via v2GeoCacheGet');

// contours : pas de relecture LS si off
assert(map.indexOf('if (_contourLsOff)') >= 0, 'contour LsOff court-circuit');

// export injecte geo IDB
assert(html.indexOf('v2GeoCacheGetAll') >= 0 && html.indexOf('getBackupData') >= 0, 'backup + geo');

// remigration : ne pas écraser IDB avec null (stubs LS)
assert(html.indexOf('keptIdb') >= 0, 'copyOne conserve IDB si LS stub');
assert(html.indexOf('memLive') >= 0, 'priorité mémoire live');
assert(html.indexOf('NE PAS vider LS._mem') >= 0, 'loadLeafFromLs ne wipe plus mem');

console.log('OK idb-audit-guard ' + BUILD);
