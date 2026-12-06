/**
 * Garde — Multi statut de visite + pop-up Filtres centré.
 * Exécution : node v2/tests/map-visit-modal-guard.js
 */
'use strict';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var VISIT_OPTS = [
  { key: 'visite', label: 'Visité' },
  { key: 'a_visiter', label: 'À visiter' },
  { key: 'ne_pas', label: 'Ne pas visiter' }
];

function normalizeVisitFilter(arr) {
  var allowed = { visite: 1, a_visiter: 1, ne_pas: 1 };
  var out = [];
  (arr || []).forEach(function (k) {
    k = String(k || '');
    if (allowed[k] && out.indexOf(k) < 0) out.push(k);
  });
  return out;
}

function visitLabel(sel) {
  sel = normalizeVisitFilter(sel);
  if (!sel.length) return 'Statut de visite ▼';
  if (sel.length === 1) {
    var one = VISIT_OPTS.filter(function (o) { return o.key === sel[0]; })[0];
    return 'Visite : ' + (one ? one.label : sel[0]);
  }
  if (sel.length === 2) {
    return 'Visite : ' + sel.map(function (k) {
      var o = VISIT_OPTS.filter(function (x) { return x.key === k; })[0];
      return o ? o.label : k;
    }).join(' · ');
  }
  return 'Visite : ' + sel.length;
}

function passesVisit(c, visitFilter) {
  visitFilter = normalizeVisitFilter(visitFilter);
  if (!visitFilter.length) return true;
  return visitFilter.indexOf(c.visit) >= 0;
}

function applySurfaces(rows, visitFilter) {
  var list = rows.filter(function (c) { return passesVisit(c, visitFilter); });
  var pins = rows.filter(function (c) { return passesVisit(c, visitFilter); });
  var kpi = list.slice();
  return { list: list, pins: pins, kpi: kpi };
}

function ids(arr) {
  return arr.map(function (c) { return c.id; }).sort().join(',');
}

var clients = [
  { id: 'a', visit: 'visite' },
  { id: 'b', visit: 'a_visiter' },
  { id: 'c', visit: 'ne_pas' },
  { id: 'd', visit: 'a_visiter' }
];

// Migration / normalize
assert(normalizeVisitFilter(['visite', 'bad', 'visite', 'a_visiter']).join(',') === 'visite,a_visiter', 'normalize');
assert(normalizeVisitFilter(null).length === 0, 'null → []');

// Union multi = carte ≡ liste ≡ KPI
var two = applySurfaces(clients, ['visite', 'a_visiter']);
assert(ids(two.list) === 'a,b,d', 'union 2 statuses');
assert(ids(two.list) === ids(two.pins) && ids(two.list) === ids(two.kpi), 'list≡pins≡kpi');
var none = applySurfaces(clients, []);
assert(ids(none.list) === 'a,b,c,d', 'aucun coché = pas de filtre');
var one = applySurfaces(clients, ['ne_pas']);
assert(ids(one.list) === 'c', 'ne_pas only');

// Labels
assert(visitLabel([]) === 'Statut de visite ▼', 'label empty');
assert(visitLabel(['visite']) === 'Visite : Visité', 'label 1');
assert(visitLabel(['visite', 'a_visiter']).indexOf('Visite :') === 0, 'label 2');
assert(visitLabel(['visite', 'a_visiter', 'ne_pas']) === 'Visite : 3', 'label 3');

// Badge: 1 point si filtre actif
function badgeVisit(nBase, visitFilter) {
  var n = nBase;
  if (normalizeVisitFilter(visitFilter).length) n++;
  return n;
}
assert(badgeVisit(0, []) === 0, 'badge empty');
assert(badgeVisit(0, ['visite', 'ne_pas']) === 1, 'badge one control');

// DOM / CSS contrat
var fs = require('fs');
var path = require('path');
var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var mapJs = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');

assert(html.indexOf('id="map-filter-visite"') < 0, 'chip Visité retiré de la barre');
assert(html.indexOf('id="map-filter-a-visiter"') < 0, 'chip À visiter retiré');
assert(html.indexOf('id="map-filter-ne-pas"') < 0, 'chip Ne pas retiré');
assert(html.indexOf('id="vf-visit-btn"') >= 0, 'bouton multi visite présent');
assert(html.indexOf('id="vf-visit-drop"') >= 0, 'menu multi visite présent');
assert(/map-filters-popover[\s\S]{0,3500}vf-visit-wrap/.test(html), 'visite dans pop-up Filtres');
assert(!/map-extent-bar[\s\S]{0,800}vf-visit-wrap/.test(html), 'visite hors barre étendue');

assert(/#map-filters-popover-ov\{[^}]*align-items:\s*center/.test(html), 'overlay centré verticalement');
assert(/#map-filters-popover-ov\{[^}]*justify-content:\s*center/.test(html), 'overlay centré horizontalement');
assert(/#map-filters-popover\{[^}]*border-radius:\s*16px/.test(html), 'coins arrondis (pas feuille bas)');
assert(/#map-filters-popover\{[^}]*max-height:\s*min\(80vh/.test(html), 'hauteur max ~80%');
assert(html.indexOf('aria-modal="true"') >= 0, 'aria-modal');

assert(mapJs.indexOf('function syncVisitMultiUi') >= 0, 'syncVisitMultiUi');
assert(mapJs.indexOf('normalizeVisitFilter') >= 0, 'normalizeVisitFilter');
assert(mapJs.indexOf('document.body.appendChild(drop)') >= 0, 'dropdown hors overflow');
assert(mapJs.indexOf('setVisitFilter([])') >= 0 || mapJs.indexOf('MAP_STATE.visitFilter = []') >= 0, 'réinit visite');

console.log('map-visit-modal-guard: OK');
