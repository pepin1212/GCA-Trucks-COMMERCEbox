/**
 * Garde — mode PDM MAP (part de marché Bouches-du-Rhône).
 * Exécution : node v2/tests/map-pdm-guard.js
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

var BUILD = '2026-12-08-v2-map-pdm2-001';
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf(BUILD) >= 0, 'APP_BUILD SW');
assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === 'daf-commercebox-v2-map-pdm2-2026-12-08-001', 'version cache');

assert(html.indexOf('id="map-btn-pdm"') >= 0, 'bouton PDM');
assert(html.indexOf('id="map-pdm-panel"') >= 0, 'panneau PDM');
assert(html.indexOf('id="map-pdm-mode"') >= 0, 'sélecteur cantons/villes');
assert(html.indexOf('id="map-pdm-brand"') >= 0, 'sélecteur marque');
assert(html.indexOf('id="map-pdm-year"') >= 0, 'sélecteur année');
assert(html.indexOf('id="map-pdm-type"') >= 0, 'sélecteur type');
assert(html.indexOf('id="map-pdm-min"') >= 0, 'seuil min');
assert(html.indexOf('id="map-pdm-legend"') >= 0, 'légende');

assert(html.indexOf('window.v2MapPdmCompute') >= 0, 'calcul PDM partagé');
assert(html.indexOf('window.v2MarchePdmPct') >= 0, 'parité Marché');
assert(html.indexOf('passesUnifiedMapClient') >= 0 && html.indexOf('v2MapPdmCompute') >= 0, 'filtres MAP');
assert(html.indexOf('Pivot = PDM global') >= 0 || html.indexOf('pivot = globalTotal') >= 0, 'pivot pondéré');
assert(html.indexOf('_vehiclesForClientRows') >= 0, 'réutilise véhicules clients');
assert(html.indexOf('marketBrand') >= 0 && html.indexOf('marketYearKey') >= 0, 'helpers Marché');

assert(map.indexOf('togglePdmMode') >= 0, 'toggle PDM');
assert(map.indexOf('refreshPdmMode') >= 0, 'refresh PDM');
assert(map.indexOf('paintPdmZones') >= 0, 'paint choropleth');
assert(map.indexOf("fetchDeptCommunesFc('13')") >= 0, 'contours dept 13');
assert(map.indexOf('pdmFillColor') >= 0, 'dégradé divergent');
assert(map.indexOf('disablePdmMode') >= 0, 'désactivation propre');
assert(map.indexOf('window.v2MapTogglePdm') >= 0, 'API toggle');
assert(html.indexOf('v2PdmPct1') >= 0, 'PDM 1 décimale');
assert(map.indexOf('clearPdmClientOverlays') >= 0, 'pins off PDM2');
assert(map.indexOf('Toutes') >= 0, 'option Toutes');

console.log('OK map-pdm-guard ' + BUILD);
