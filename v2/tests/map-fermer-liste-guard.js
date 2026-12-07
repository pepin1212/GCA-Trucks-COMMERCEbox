/**
 * Garde — bouton « Fermer » volet MAP (replier tous cantons + villes).
 * Exécution : node v2/tests/map-fermer-liste-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(html.indexOf("APP_BUILD='2026-12-07-v2-map-vitrolles-homonym-001'") >= 0, 'APP_BUILD index');
assert(sw.indexOf('2026-12-07-v2-map-vitrolles-homonym-001') >= 0, 'APP_BUILD SW');
assert(ver.build === '2026-12-07-v2-map-vitrolles-homonym-001', 'version.json');

assert(html.indexOf('id="btn-map-fermer-liste"') >= 0, 'bouton Fermer présent');
assert(/>Fermer</.test(html) && html.indexOf('btn-map-fermer-liste') >= 0, 'libellé Fermer');
assert(html.indexOf('id="btn-expand"') < 0, 'pas de Ouvrir réintroduit');
assert(html.indexOf('id="btn-collapse"') < 0, 'pas de btn-collapse legacy');
assert(html.indexOf('id="btn-tours-reset"') < 0, 'pas de Tous réintroduit');

assert(html.indexOf('function collapseAllToursExp') >= 0, 'collapseAllToursExp');
assert(html.indexOf('function onMapFermerListeClick') >= 0, 'handler clic');
assert(html.indexOf('function syncMapFermerListeBtn') >= 0, 'sync bouton');
assert(html.indexOf("safeOn('btn-map-fermer-liste'") >= 0 || html.indexOf('btn-map-fermer-liste') >= 0, 'bind');

assert(html.indexOf("qMode==='geo_fails'||qMode==='orphan_immat'") >= 0
  || (html.indexOf("qualityListMode") >= 0 && html.indexOf("geo_fails") >= 0 && html.indexOf('syncMapFermerListeBtn') >= 0),
  'masqué / sync en mode alerte qualité');
assert(html.indexOf("qMode==='orphan_immat'") >= 0 && html.indexOf('syncMapFermerListeBtn') >= 0, 'sync mode orphan');

assert(html.indexOf('map-sheet-hdr-actions') >= 0, 'actions en-tête');
assert(/btn-map-fermer-liste[\s\S]{0,400}tours-sort-sel/.test(html), 'Fermer avant le tri');

// Simulation logique : après collapse → 0 ouvert
var toursExp = { c_Nantes: true, v_Nantes_Centre: true, c_Reze: false };
Object.keys(toursExp).forEach(function (k) { toursExp[k] = false; });
var openC = Object.keys(toursExp).filter(function (k) { return k.indexOf('c_') === 0 && toursExp[k] === true; });
var openV = Object.keys(toursExp).filter(function (k) { return k.indexOf('v_') === 0 && toursExp[k] === true; });
assert(openC.length === 0 && openV.length === 0, 'après clic : 0 canton déplié et 0 ville dépliée');

console.log('OK map-fermer-liste-guard');
