/**
 * Garde — page Plus rangée par groupes, stockage dans Qualité.
 * node v2/tests/plus-rangement-guard.js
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
var BUILD = ver.build;
var CACHE = ver.cache;

assert(BUILD === '2027-01-01-v2-map-toute-selection-008', 'build');
assert(CACHE === 'daf-commercebox-v2-map-toute-selection-2027-01-01-008', 'cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest');

assert(html.indexOf('function arrangeMorePage') >= 0, 'rangement Plus');
assert(html.indexOf("moreGroupTitle('Cloud')") >= 0, 'groupe Cloud');
assert(html.indexOf("moreGroupTitle('Fichiers')") >= 0, 'groupe Fichiers');
assert(html.indexOf("moreGroupTitle('Clients et parc')") >= 0, 'groupe Clients et parc');
assert(html.indexOf("moreGroupTitle('Qualité')") >= 0, 'groupe Qualité');
assert(html.indexOf("moreGroupTitle('Aide')") >= 0, 'groupe Aide');
assert(html.indexOf("moreGroupTitle('Danger', true)") >= 0, 'groupe Danger');
assert(html.indexOf('Le stockage de l’appareil se trouve maintenant dans Qualité.') >= 0, 'renvoi stockage');
assert(html.indexOf('function renderStockageAppareilCard') >= 0, 'carte stockage');
assert(html.indexOf('data-more-group="Stockage appareil"') >= 0, 'stockage en bas de Qualité');
assert(html.indexOf("if(typeof renderQualite === 'function') renderQualite();") >= 0, 'pastille ouvre Qualité');

var moreFn = html.slice(html.indexOf('function renderMore(){'), html.indexOf('function renderMore(){') + 2200);
assert(moreFn.indexOf('Stockage appareil') < 0, 'Plus sans carte stockage');
assert(moreFn.indexOf('btn-open-qualite') >= 0, 'bouton Qualité sur Plus');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée');
assert(v1.indexOf('arrangeMorePage') < 0, 'V1 inchangée');
console.log('OK plus-rangement-guard ' + BUILD);
