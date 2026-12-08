/**
 * Garde — PDM2 MAP (pins off, année Toutes, libellés %, contours 13 complets).
 * Exécution : node v2/tests/map-pdm2-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var repo = path.join(root, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

var BUILD = '2026-12-08-v2-map-pdm2-001';
var CACHE = 'daf-commercebox-v2-map-pdm2-2026-12-08-001';

assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf(BUILD) >= 0, 'APP_BUILD SW');
assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version cache');

// 1) Pins masqués en mode PDM
assert(map.indexOf('clearPdmClientOverlays') >= 0, 'clear overlays');
assert(map.indexOf('if (MAP_STATE.pdmOn)') >= 0 && map.indexOf('clearPdmClientOverlays') >= 0, 'refreshMapMarkers court-circuite PDM');
assert(map.indexOf('if (MAP_STATE.pdmOn) return; // pas de halo en mode PDM') >= 0
  || /paintSelHalo[\s\S]{0,120}pdmOn/.test(map), 'halo off en PDM');
assert(map.indexOf('Restaure pins') >= 0 || /disablePdmMode[\s\S]{0,400}refreshAll/.test(map), 'restore pins à l’off');

// 2) Année Toutes
assert(html.indexOf("year === 'all'") >= 0 || html.indexOf('year === "all"') >= 0, 'year=all dans compute');
assert(map.indexOf("value=\"all\"") >= 0 || map.indexOf("value=\"all\"") >= 0 || map.indexOf("'>Toutes</option>") >= 0, 'option Toutes UI');
assert(html.indexOf('v2PdmPct1') >= 0 && html.indexOf('v2PdmFormatFr') >= 0, 'helpers 1 décimale FR');
assert(html.indexOf('noteYearAll') >= 0, 'doc Moy. Marché ≠ cumul Toutes');
assert(html.indexOf("year === 'all'") >= 0 && html.indexOf('v2MarchePdmPct') >= 0, 'Marché year=all cumul');

// 3) Libellés %
assert(map.indexOf('pdmRingInteriorPoint') >= 0, 'centre intérieur polygone');
assert(map.indexOf('map-pdm-label') >= 0, 'classe libellé');
assert(map.indexOf('syncPdmLabelVisibility') >= 0, 'visibilité zoom');
assert(map.indexOf('is-zoom-hidden') >= 0 || html.indexOf('is-zoom-hidden') >= 0, 'masque zoom');
assert(html.indexOf('map-pdm-label-inner') >= 0, 'style libellé iPhone');

// 4) Contours complets + 0,0 %
assert(map.indexOf('pdmEmptyZone') >= 0, 'zones vides 0,0%');
assert(map.indexOf('contourAudit') >= 0 || map.indexOf('_pdmContourAudit') >= 0, 'audit contours');
assert(map.indexOf("fcByCode['13055']") >= 0 || map.indexOf('13055') >= 0, 'Marseille 13055');
assert(map.indexOf("fcByCode['13117']") >= 0 || map.indexOf('13117') >= 0, 'Vitrolles 13117');
assert(map.indexOf('orphans') >= 0, 'communes orphelines peintes');
assert(/maxPts >= 70/.test(map), 'Marseille MultiPolygon complet en PDM');

// 5) Rapport compact clic ville/canton
assert(html.indexOf('id="map-pdm-rapport"') >= 0, 'overlay rapport');
assert(html.indexOf('id="map-pdm-rapport-close"') >= 0, 'bouton fermer rapport');
assert(map.indexOf('showPdmRapport') >= 0, 'showPdmRapport');
assert(map.indexOf('findCantonsForPdmVille') >= 0, 'lookup canton via index MAP');
assert(map.indexOf('ambiguous') >= 0, 'signale ambiguïté canton');
assert(map.indexOf('pdmGapHtml') >= 0 || map.indexOf('map-pdm-rap-gap') >= 0, 'écarts pts');
assert(html.indexOf('map-pdm-rap-gap') >= 0, 'styles écart verts/rouges');

// V1 intacte
var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('v2MapPdmCompute') < 0, 'V1 sans PDM V2');
assert(v1.indexOf('clearPdmClientOverlays') < 0, 'V1 sans overlays PDM2');
assert(v1.indexOf('map-pdm-rapport') < 0, 'V1 sans rapport PDM');

console.log('OK map-pdm2-guard ' + BUILD);
