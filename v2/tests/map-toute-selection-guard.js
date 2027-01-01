/**
 * Garde — bouton « Toute la sélection » toujours visible.
 * node v2/tests/map-toute-selection-guard.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(ver.build === '2027-01-01-v2-marche-portefeuille-010', 'build');
assert(html.indexOf('#map-voir-selection{display:inline-flex;') >= 0, 'bouton visible sans sélection');
assert(map.indexOf('Toujours visible') >= 0, 'sync garde le bouton');
assert(map.indexOf('pts.length === 1') >= 0, 'un seul point : la carte se recadre');
assert(/map-detail-close[\s\S]{0,320}hideMapDetailPanel/.test(map), 'croix cache seulement la fenêtre');
assert(!/map-detail-close[\s\S]{0,320}restoreSelectionOverview/.test(map), 'croix ne recadre plus');
assert(map.indexOf('Clic espace vide carte') >= 0, 'clic carte vide conservé');
assert(map.indexOf("map-voir-selection") >= 0, 'clic bouton conservé');

console.log('map-toute-selection-guard: OK');
