/**
 * Garde — date projet futur, colonne DATE PROJET FUTUR, recherche commissions.
 * node v2/tests/affaires-date-futur-guard.js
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
var man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
var BUILD = '2026-12-31-v2-affaires-colonnes-swap-001';
var CACHE = 'daf-commercebox-v2-affaires-colonnes-swap-2026-12-31-001';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest');

assert(html.indexOf("{k:'projectDate',l:'DATE PROJET FUTUR'}") >= 0, 'colonne date projet futur');
assert(html.indexOf('id="v32-proj-date"') >= 0, 'date dans Modifier');
assert(html.indexOf('function saveProjectFutureDate(') >= 0, 'date enregistrée sur le projet');
assert(html.indexOf('function projectFutureDateValue(') >= 0, 'lecture date projet');
assert(html.indexOf('id="comm-search-sticky"') >= 0, 'barre commissions existante');
assert((html.match(/id="comm-search-sticky"/g) || []).length === 1, 'pas de second champ commissions');
assert(html.indexOf('var rowsSearched=q?rows.filter') >= 0, 'recherche appliquée au tableau');
assert(html.indexOf("created:date,status:type") < 0, 'création AFFAIRES sans recopier la date future');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée');
assert(v1.indexOf('DATE PROJET FUTUR') < 0, 'V1 inchangée');
console.log('OK affaires-date-futur-guard ' + BUILD);
