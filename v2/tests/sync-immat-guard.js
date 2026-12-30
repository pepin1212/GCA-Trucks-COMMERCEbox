/**
 * Garde — sync immatriculations : IDB périmé ne doit plus masquer le parc cloud.
 * node v2/tests/sync-immat-guard.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }

var root = path.join(__dirname, '..');
var repo = path.join(root, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
var BUILD = ver.build;
var CACHE = ver.cache;

assert(BUILD === '2026-12-30-v2-affaires-qty-tri-filtre-001', 'build combiné');
assert(CACHE === 'daf-commercebox-v2-affaires-qty-tri-filtre-2026-12-30-001', 'cache combiné');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');

assert(html.indexOf('Mémoire déjà hydratée') >= 0, 'initStorage garde la mémoire');
assert(html.indexOf('_memVehicles!==null && _memVehiclesBase===base') >= 0, 'pas de relecture IDB si mémoire live');
assert(html.indexOf('idbDel(_vehIdbKey(base))') >= 0, 'échec IDB : supprimer le parc périmé');
assert(html.indexOf('Un 2e initStorage relisait') >= 0, 'startApp ne réhydrate plus après cloud');
assert(html.indexOf('lsDel(LS_APPLY)') >= 0, 'boot lève un apply coincé');
assert(html.indexOf('Heal met à jour la révision sans appliquer le payload') >= 0, 'heal puis pull');
assert(html.indexOf('v2CloudFlush(false)') >= 0, 'import immat pousse le cloud');

assert(html.indexOf('function localRev()') >= 0, 'localRev');
assert(html.indexOf("var LS_REV='daf_v2_cloud_rev'") >= 0, 'R#### = révision cloud persistée');
assert(html.indexOf('cloudRev>localRev()') >= 0, 'à jour seulement si révision locale = cloud');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('sync-appareil-003') < 0, 'V1 non bumpée');
assert(v1.indexOf('Mémoire déjà hydratée') < 0, 'V1 intacte');

console.log('OK sync-immat-guard ' + BUILD);
