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
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

var BUILD = '2026-12-07-v2-stockage-idb-coeur-001';
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0, 'SW build');
assert(ver.build === BUILD, 'version.json');
assert(sw.indexOf('daf-commercebox-v2-stockage-idb-coeur-2026-12-07-001') >= 0, 'SW cache');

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

console.log('OK stockage-idb-coeur-guard');
