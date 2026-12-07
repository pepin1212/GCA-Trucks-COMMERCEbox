/**
 * Garde — sélection canton ne doit PAS réduire la liste à 1 canton.
 * Exécution : node v2/tests/map-canton-list-fix-guard.js
 */
'use strict';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

/** Simule la logique corrigée : liste ignore le focus canton. */
function passesSheetExtentForList(c, state) {
  var mode = state.mapExtent || 'radius';
  if (mode === 'canton') mode = 'radius'; // legacy coincé ignoré
  if (mode === 'all') return true;
  // radius simplifié pour le test : clients avec _inRadius
  return !!c._inRadius;
}

function pointInMapExtentForPins(p, state) {
  if (state.mapFocusCanton) {
    return p.canton === state.mapFocusCanton;
  }
  var mode = state.mapExtent || 'radius';
  if (mode === 'canton') mode = 'radius';
  if (mode === 'all') return true;
  return !!p._inRadius;
}

function listCantons(rows, state) {
  var set = {};
  rows.filter(function (c) { return passesSheetExtentForList(c, state); })
    .forEach(function (c) { set[c.canton] = 1; });
  return Object.keys(set).sort();
}

function pinCantons(rows, state) {
  var set = {};
  rows.filter(function (c) { return pointInMapExtentForPins(c, state); })
    .forEach(function (c) { set[c.canton] = 1; });
  return Object.keys(set).sort();
}

function focusToggle(state, name) {
  if (state.mapFocusCanton === name) {
    state.mapFocusCanton = null;
    return false;
  }
  state.mapFocusCanton = name;
  if (state.mapExtent === 'canton') state.mapExtent = 'radius';
  return true;
}

var clients = [
  { id: 'a', canton: 'La Ciotat', _inRadius: true },
  { id: 'b', canton: 'La Ciotat', _inRadius: true },
  { id: 'c', canton: 'Ceyreste', _inRadius: true },
  { id: 'd', canton: 'Aubagne', _inRadius: true },
  { id: 'e', canton: 'Aubagne', _inRadius: false }, // hors rayon
  { id: 'f', canton: 'Marseille', _inRadius: true }
];

var state = { mapExtent: 'radius', mapFocusCanton: null };
var before = listCantons(clients, state);
assert(before.join(',') === 'Aubagne,Ceyreste,La Ciotat,Marseille', 'liste initiale multi-cantons');

// Scénario 1 : sélection « Voir carte » La Ciotat
focusToggle(state, 'La Ciotat');
assert(state.mapFocusCanton === 'La Ciotat', 'focus posé');
assert(state.mapExtent === 'radius', 'mapExtent reste radius (pas canton)');
var afterFocus = listCantons(clients, state);
assert(afterFocus.length === before.length, 'après focus : même nb cantons liste');
assert(afterFocus.join(',') === before.join(','), 'après focus : mêmes cantons liste');
assert(pinCantons(clients, state).join(',') === 'La Ciotat', 'pins : seul canton focus');

// Scénario 2 : re-clic = désélection
focusToggle(state, 'La Ciotat');
assert(state.mapFocusCanton === null, 're-clic clear focus');
assert(listCantons(clients, state).length === before.length, 'après clear : liste intacte');

// Scénario 3 : ancien état coincé mapExtent=canton + focus
state.mapExtent = 'canton';
state.mapFocusCanton = 'Aubagne';
var stuckList = listCantons(clients, state);
assert(stuckList.length === before.length, 'legacy canton : liste non filtrée');
assert(pinCantons(clients, state).join(',') === 'Aubagne', 'legacy : pins suivent focus');

// Scénario 4 : focus + portée all
state.mapExtent = 'all';
state.mapFocusCanton = 'Marseille';
assert(listCantons(clients, state).length === 4, 'all+focus : 4 cantons liste (hors rayon non compté? wait)');
// under all, _inRadius ignored → all 4 unique that pass all = all clients' cantons including those with _inRadius false
// passesSheetExtentForList with all returns true for all → 4 cantons (Aubagne,Ceyreste,La Ciotat,Marseille)
assert(listCantons(clients, state).join(',') === 'Aubagne,Ceyreste,La Ciotat,Marseille', 'all+focus liste');
assert(pinCantons(clients, state).join(',') === 'Marseille', 'all+focus pins');

// Scénario 5 : changement de canton focus (une seule cible)
state.mapFocusCanton = 'Ceyreste';
assert(listCantons(clients, state).length === before.length, 'changement focus : liste stable');
assert(pinCantons(clients, state).join(',') === 'Ceyreste', 'pins suivent nouveau focus');

// DOM / contrat code
var fs = require('fs');
var path = require('path');
var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var mapJs = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(html.indexOf("APP_BUILD='2026-12-07-v2-map-vitrolles-homonym-001'") >= 0, 'APP_BUILD');
assert(sw.indexOf('2026-12-07-v2-map-vitrolles-homonym-001') >= 0, 'SW');
assert(ver.build === '2026-12-07-v2-map-vitrolles-homonym-001', 'version');

assert(mapJs.indexOf("N’écrit plus mapExtent='canton'") >= 0 || mapJs.indexOf("ne pas passer en 'canton'") >= 0, 'commentaire fix');
assert(/function focusMapOnCanton[\s\S]{0,800}mapFocusCanton === name/.test(mapJs), 'toggle re-clic');
assert(/function passesSheetExtent[\s\S]{0,500}mode === 'canton'/.test(mapJs), 'passesSheetExtent ignore canton');
assert(mapJs.indexOf("MAP_STATE.mapFocusCanton = null") >= 0, 'restore clear focus');
assert(html.indexOf('Sélectionné') >= 0, 'libellé bouton sélectionné');

console.log('OK map-canton-list-fix-guard');
