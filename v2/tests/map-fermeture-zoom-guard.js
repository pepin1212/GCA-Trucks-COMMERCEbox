/**
 * Garde — croix de la petite fenêtre : cacher sans dézoomer ni désélectionner.
 * node v2/tests/map-fermeture-zoom-guard.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }

var root = path.join(__dirname, '..');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(ver.build === '2027-01-01-v2-marche-portefeuille-010', 'build');
assert(/map-detail-close[\s\S]{0,320}hideMapDetailPanel/.test(map), 'croix cache la fenêtre');
assert(!/map-detail-close[\s\S]{0,320}restoreSelectionOverview/.test(map), 'croix ne restaure pas la vue');
assert(/function selectClientFromSheet[\s\S]{0,180}reopen:\s*true/.test(map), 'reclic liste rouvre');
assert(/function selectPointFromMarker[\s\S]{0,120}reopen:\s*true/.test(map), 'reclic point rouvre');
assert(/map-voir-selection[\s\S]{0,180}restoreSelectionOverview/.test(map), 'bouton garde la vue entière');
assert(map.indexOf('Clic espace vide carte') >= 0, 'clic carte vide conservé');

console.log('map-fermeture-zoom-guard: OK');
