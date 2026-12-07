/**
 * Garde — « Voir carte » canton (fit + contour, y compris Hors 13 / après sélection).
 * Exécution : node v2/tests/map-voir-carte-fix-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var mapJs = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(html.indexOf("APP_BUILD='2026-12-07-v2-map-vitrolles-homonym-001'") >= 0, 'APP_BUILD index');
assert(sw.indexOf('2026-12-07-v2-map-vitrolles-homonym-001') >= 0, 'APP_BUILD SW');
assert(ver.build === '2026-12-07-v2-map-vitrolles-homonym-001', 'version.json');

assert(mapJs.indexOf('function focusMapOnCanton') >= 0, 'focusMapOnCanton');
assert(mapJs.indexOf('function fitCantonPinBounds') >= 0, 'fitCantonPinBounds');
assert(mapJs.indexOf('function cancelPinEnsureRetries') >= 0, 'cancelPinEnsureRetries');
assert(mapJs.indexOf("showCantonContour(name, { fit: true, forceFit: true })") >= 0
  || /showCantonContour\(\s*name\s*,\s*\{\s*fit:\s*true\s*,\s*forceFit:\s*true/.test(mapJs),
  'forceFit sur Voir carte');
assert(mapJs.indexOf('fitCantonPinBounds(name') >= 0, 'fit pins immédiat');
assert(mapJs.indexOf('geoLat') >= 0 && /fitCantonPinBounds[\s\S]{0,1200}geoLat/.test(mapJs), 'repli geoLat si cache geo incomplet');
assert(mapJs.indexOf('allowDuringSelect: !!opts.forceFit') >= 0
  || mapJs.indexOf('allowDuringSelect:!!opts.forceFit') >= 0,
  'paintContour forceFit → allowDuringSelect');
assert(mapJs.indexOf('v2MapFocusCanton') >= 0, 'export focus');
assert(html.indexOf('data-map-canton') >= 0 && html.indexOf('v2MapFocusCanton') >= 0, 'handler bouton');

// Simu logique : hors rayon + focus → pins canton visibles (pointInMapExtent)
function pointInExtent(p, state) {
  if (state.mapFocusCanton) return p.canton === state.mapFocusCanton;
  if (state.mapExtent === 'all') return true;
  return p.inRadius;
}
var state = { mapExtent: 'radius', mapFocusCanton: null };
var pins = [
  { id: 'n', canton: 'Nantes', inRadius: true },
  { id: 'm', canton: 'Marseille', inRadius: false }
];
assert(pins.filter(function (p) { return pointInExtent(p, state); }).map(function (p) { return p.id; }).join(',') === 'n',
  'sans focus : rayon masque Marseille');
state.mapFocusCanton = 'Marseille';
assert(pins.filter(function (p) { return pointInExtent(p, state); }).map(function (p) { return p.id; }).join(',') === 'm',
  'focus Voir carte : pins Marseille même hors rayon');

console.log('OK map-voir-carte-fix-guard');
