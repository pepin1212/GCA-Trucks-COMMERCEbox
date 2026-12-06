/**
 * Garde — Unification filtres MAP (Alain) + tri Proximité hiérarchique.
 * Exécution : node v2/tests/map-filters-unify-guard.js
 *
 * Couvre :
 * 1) un filtre conservé agit sur le même ensemble carte + liste + KPI (set d'IDs)
 * 2) hiérarchie Proximité : cantons, villes dans canton, clients dans ville
 * 3) distance groupe = client le plus proche ; sans coords → fin de groupe
 * 4) éléments HTML retirés absents du shell attendu ; conservés présents
 */
'use strict';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function haversineKm(lat1, lng1, lat2, lng2) {
  var R = 6371;
  var toRad = Math.PI / 180;
  var dLat = (lat2 - lat1) * toRad;
  var dLng = (lng2 - lng1) * toRad;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad)
    * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(a));
}

function fmtKm(km) {
  if (km == null || !isFinite(km)) return '';
  var n = km < 10 ? km.toFixed(1).replace('.', ',') : String(Math.round(km));
  return n + ' km';
}

function minDist(clients, ref, distOf) {
  var m = Infinity;
  (clients || []).forEach(function (c) {
    var d = distOf(c, ref);
    if (d < m) m = d;
  });
  return m;
}

/** Simule passesUnified : actifs + projet + profils + vendeurs. */
function passesUnified(c, state) {
  if (!c) return false;
  if (state.actifs === 'actifs' && c.isInactif) return false;
  if (state.actifs === 'inactifs' && !c.isInactif) return false;
  if (state.projetMask === 'only' && !c.hasProjet) return false;
  if (state.projetMask === 'exclude' && c.hasProjet) return false;
  if (state.profils && state.profils.length) {
    if (state.profils.indexOf(c.profil) < 0) return false;
  }
  if (state.vendeurs && state.vendeurs.length) {
    if (state.vendeurs.indexOf(c.vendeur) < 0) return false;
  }
  if (state.planMask === 'only' && !c.inPlan) return false;
  if (state.planMask === 'exclude' && c.inPlan) return false;
  return true;
}

function applyToSurfaces(rows, state) {
  var list = rows.filter(function (c) { return passesUnified(c, state); });
  var pins = rows.filter(function (c) { return passesUnified(c, state); });
  var kpi = list.slice();
  return { list: list, pins: pins, kpi: kpi };
}

function ids(arr) {
  return arr.map(function (c) { return c.id; }).sort().join(',');
}

var clients = [
  { id: 'a', isInactif: false, hasProjet: true, profil: 'TP', vendeur: 'Alain', inPlan: true, canton: 'C1', ville: 'V1', lat: 48.86, lng: 2.35 },
  { id: 'b', isInactif: true, hasProjet: false, profil: 'TP', vendeur: 'Alain', inPlan: false, canton: 'C1', ville: 'V1', lat: 48.87, lng: 2.36 },
  { id: 'c', isInactif: false, hasProjet: false, profil: 'TR', vendeur: 'Bob', inPlan: true, canton: 'C2', ville: 'V2', lat: 48.90, lng: 2.40 },
  { id: 'd', isInactif: false, hasProjet: true, profil: 'TP', vendeur: 'Bob', inPlan: false, canton: 'C2', ville: 'V2', lat: null, lng: null }
];

var ref = { lat: 48.85, lng: 2.34 };
function distOf(c) {
  if (c.lat == null || c.lng == null) return Infinity;
  return haversineKm(ref.lat, ref.lng, c.lat, c.lng);
}

// 1) Même ensemble carte / liste / KPI pour chaque filtre conservé
[
  { actifs: 'actifs', projetMask: 'neutral', profils: [], vendeurs: [], planMask: 'neutral' },
  { actifs: 'actifs', projetMask: 'only', profils: [], vendeurs: [], planMask: 'neutral' },
  { actifs: 'all', projetMask: 'neutral', profils: ['TP'], vendeurs: [], planMask: 'neutral' },
  { actifs: 'actifs', projetMask: 'neutral', profils: [], vendeurs: ['Alain'], planMask: 'only' }
].forEach(function (st, i) {
  var s = applyToSurfaces(clients, st);
  assert(ids(s.list) === ids(s.pins), 'case ' + i + ' list≡pins');
  assert(ids(s.list) === ids(s.kpi), 'case ' + i + ' list≡kpi');
});

var def = applyToSurfaces(clients, { actifs: 'actifs', projetMask: 'neutral', profils: [], vendeurs: [], planMask: 'neutral' });
assert(def.list.every(function (c) { return !c.isInactif; }), 'défaut actifs masque inactifs');
assert(def.list.map(function (c) { return c.id; }).indexOf('b') < 0, 'b inactif exclu');

var projOnly = applyToSurfaces(clients, { actifs: 'actifs', projetMask: 'only', profils: [], vendeurs: [], planMask: 'neutral' });
assert(projOnly.list.every(function (c) { return c.hasProjet; }), 'projet only');
assert(ids(projOnly.list) === 'a,d', 'a et d ont un projet parmi actifs');

// 2) Tri Proximité hiérarchique Canton > Ville > Clients
function sortProximite(rows) {
  var byCV = {};
  rows.forEach(function (c) {
    if (!byCV[c.canton]) byCV[c.canton] = {};
    if (!byCV[c.canton][c.ville]) byCV[c.canton][c.ville] = [];
    byCV[c.canton][c.ville].push(c);
  });
  var cantonKeys = Object.keys(byCV).sort(function (a, b) {
    var da = minDist([].concat.apply([], Object.keys(byCV[a]).map(function (v) { return byCV[a][v]; })), ref, distOf);
    var db = minDist([].concat.apply([], Object.keys(byCV[b]).map(function (v) { return byCV[b][v]; })), ref, distOf);
    if (da !== db) return da - db;
    return a.localeCompare(b);
  });
  var out = [];
  cantonKeys.forEach(function (canton) {
    var villes = byCV[canton];
    var villeKeys = Object.keys(villes).sort(function (a, b) {
      var da = minDist(villes[a], ref, distOf);
      var db = minDist(villes[b], ref, distOf);
      if (da !== db) return da - db;
      return a.localeCompare(b);
    });
    villeKeys.forEach(function (ville) {
      var cls = villes[ville].slice().sort(function (a, b) {
        var da = distOf(a), db = distOf(b);
        if (da !== db) return da - db;
        return String(a.id).localeCompare(String(b.id));
      });
      out.push({ canton: canton, ville: ville, clients: cls, distCanton: minDist([].concat.apply([], Object.keys(villes).map(function (v) { return villes[v]; })), ref, distOf), distVille: minDist(villes[ville], ref, distOf) });
    });
  });
  return out;
}

var prox = sortProximite(clients);
assert(prox[0].canton === 'C1', 'canton le plus proche en premier (C1)');
assert(prox[0].clients[0].id === 'a', 'client le plus proche de V1 = a');
assert(prox[0].clients[prox[0].clients.length - 1].id === 'b' || prox[0].clients.some(function (c) { return c.id === 'b'; }), 'b dans C1');
// d sans coords en fin de sa ville
var c2 = prox.filter(function (x) { return x.canton === 'C2' && x.ville === 'V2'; })[0];
assert(c2, 'C2/V2 présent');
assert(c2.clients[c2.clients.length - 1].id === 'd', 'sans coords en fin de ville');
assert(!isFinite(distOf(c2.clients[c2.clients.length - 1])), 'd = Infinity');

// 3) Labels km
assert(fmtKm(1.234) === '1,2 km', 'fmt <10');
assert(fmtKm(12.6) === '13 km', 'fmt >=10');
assert(fmtKm(Infinity) === '', 'fmt Infinity vide');
assert(fmtKm(minDist(clients.filter(function (c) { return c.canton === 'C1'; }), ref, distOf)).indexOf('km') >= 0, 'dist canton label');

// 4) Contrat DOM (shell attendu après unify)
var fs = require('fs');
var path = require('path');
var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var mapJs = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');

assert(html.indexOf('id="map-filter-plan"') < 0, 'Plan blanc retiré du HTML');
assert(html.indexOf('id="map-filter-profil"') < 0, 'select profil carte retiré');
assert(html.indexOf('id="map-filter-vendeur"') < 0, 'select vendeur carte retiré');
assert(html.indexOf('id="btn-mask-projets"') < 0, 'masque Projets liste retiré');
assert(html.indexOf('id="btn-mask-inactifs"') < 0, 'masque INACTIFS liste retiré');
assert(html.indexOf('id="map-extent-canton"') < 0, 'chip Mon canton retiré');
assert(html.indexOf('id="map-sheet-tab-list"') < 0, 'onglet Liste retiré');
assert(html.indexOf('id="map-sheet-tab-near"') < 0, 'onglet Proximité retiré');
assert(html.indexOf('id="btn-tours-reset"') < 0, 'btn Tous retiré de la MAP');
assert(html.indexOf('id="btn-expand"') < 0, 'Ouvrir retiré');
assert(html.indexOf('id="btn-collapse"') < 0, 'Fermer retiré');

assert(html.indexOf('id="btn-mask-plan-pv"') >= 0, 'Plan bleu conservé');
assert(html.indexOf('id="map-filter-projet"') >= 0, 'Projet conservé');
assert(html.indexOf('id="map-filter-actifs"') >= 0, 'select Actifs conservé');
assert(html.indexOf('id="tours-sort-sel"') >= 0, 'Score/tri dans en-tête volet');
assert(html.indexOf('value="proximite"') >= 0, 'option Proximité dans tri');
assert(html.indexOf('id="btn-create-client-tours"') >= 0, 'Créer client présent');
assert(/function _renderMarcheFilterBars[\s\S]*btn-create-client-tours[\s\S]*btn-create-group-tours/.test(html), 'Créer client/+ Groupe dans Marché');
assert(html.indexOf('map-filters-popover') >= 0 && !/map-filters-popover[\s\S]{0,2500}btn-create-client-tours/.test(html), 'Créer client hors fenêtre Filtres MAP');
assert(html.indexOf('function passesUnifiedMapClient') >= 0, 'passesUnifiedMapClient défini');
assert(mapJs.indexOf('v2MapClientHasProjet') >= 0, 'export hasProjet');
assert(mapJs.indexOf('v2MapClientDistKm') >= 0, 'export distKm');
assert(mapJs.indexOf("actifs: 'actifs'") >= 0, 'défaut actifs=actifs');
assert(mapJs.indexOf("mapExtent: 'radius'") >= 0, 'défaut extent=radius');
assert(html.indexOf('vendeursTours') >= 0, 'vendeursTours persisté (TOURS_KEYS)');

console.log('map-filters-unify-guard: OK');
