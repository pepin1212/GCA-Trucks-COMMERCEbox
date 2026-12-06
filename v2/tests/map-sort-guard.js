/**
 * Garde — Tri liste MAP (Score / Proximité / Parc / Nom / Renouv.) aux 3 niveaux.
 * Exécution : node v2/tests/map-sort-guard.js
 */
'use strict';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var TOURS_SORT_OPTS = ['score', 'proximite', 'parc_desc', 'nom_asc', 'renew_desc'];
var TOURS_SORT_DEFAULT = 'score';
function normalizeToursSort(v) {
  v = String(v == null ? '' : v);
  if (v === 'parc_asc') return TOURS_SORT_DEFAULT;
  if (TOURS_SORT_OPTS.indexOf(v) >= 0) return v;
  return TOURS_SORT_DEFAULT;
}

function compareNames(a, b) {
  return String(a || '').localeCompare(String(b || ''), 'fr', { sensitivity: 'base' });
}

function minDist(clients, distOf) {
  var m = Infinity;
  (clients || []).forEach(function (c) {
    var d = distOf(c);
    if (d < m) m = d;
  });
  return m;
}

function groupAgg(clients, toursSort, distOf) {
  var parc = 0, scoreSum = 0, renew = 0;
  (clients || []).forEach(function (c) {
    parc += +(c.parc) || 0;
    scoreSum += +(c.score) || 0;
    renew += (+(c.dafRenew) || 0) + (+(c.horsRenew) || 0);
  });
  if (toursSort === 'proximite') return { kind: 'asc', val: minDist(clients, distOf) };
  if (toursSort === 'parc_desc') return { kind: 'desc', val: parc };
  if (toursSort === 'renew_desc') return { kind: 'desc', val: renew };
  if (toursSort === 'nom_asc') return { kind: 'name', val: 0 };
  return { kind: 'desc', val: scoreSum };
}

function compareGroups(aClients, aName, bClients, bName, toursSort, distOf) {
  toursSort = normalizeToursSort(toursSort);
  if (toursSort === 'nom_asc') return compareNames(aName, bName);
  var ga = groupAgg(aClients, toursSort, distOf);
  var gb = groupAgg(bClients, toursSort, distOf);
  if (ga.kind === 'asc') {
    if (ga.val !== gb.val) return ga.val < gb.val ? -1 : 1;
  } else if (ga.kind === 'desc') {
    if (ga.val !== gb.val) return gb.val - ga.val;
  }
  return compareNames(aName, bName);
}

function compareClients(a, b, toursSort, distOf) {
  toursSort = normalizeToursSort(toursSort);
  if (toursSort === 'parc_desc') {
    var dp = (+(b.parc) || 0) - (+(a.parc) || 0);
    if (dp) return dp;
  } else if (toursSort === 'renew_desc') {
    var ra = (+(a.dafRenew) || 0) + (+(a.horsRenew) || 0);
    var rb = (+(b.dafRenew) || 0) + (+(b.horsRenew) || 0);
    if (rb !== ra) return rb - ra;
  } else if (toursSort === 'nom_asc') {
    var cn = compareNames(a.nom, b.nom);
    if (cn) return cn;
  } else if (toursSort === 'proximite') {
    var da = distOf(a), db = distOf(b);
    if (da !== db) return da < db ? -1 : 1;
    var ds = (+(b.score) || 0) - (+(a.score) || 0);
    if (ds) return ds;
  } else {
    var sc = (+(b.score) || 0) - (+(a.score) || 0);
    if (sc) return sc;
  }
  var byNom = compareNames(a.nom, b.nom);
  if (byNom) return byNom;
  return String(a.id || '').localeCompare(String(b.id || ''));
}

function sortHierarchy(rows, toursSort, distOf) {
  var byCV = {};
  rows.forEach(function (c) {
    if (!byCV[c.canton]) byCV[c.canton] = {};
    if (!byCV[c.canton][c.ville]) byCV[c.canton][c.ville] = [];
    byCV[c.canton][c.ville].push(c);
  });
  function flat(cant) {
    var all = [];
    Object.keys(byCV[cant]).forEach(function (v) { all = all.concat(byCV[cant][v]); });
    return all;
  }
  var cantonKeys = Object.keys(byCV).sort(function (a, b) {
    return compareGroups(flat(a), a, flat(b), b, toursSort, distOf);
  });
  return cantonKeys.map(function (canton) {
    var villes = byCV[canton];
    var villeKeys = Object.keys(villes).sort(function (a, b) {
      return compareGroups(villes[a], a, villes[b], b, toursSort, distOf);
    });
    return {
      canton: canton,
      villes: villeKeys.map(function (ville) {
        return {
          ville: ville,
          clients: villes[ville].slice().sort(function (a, b) {
            return compareClients(a, b, toursSort, distOf);
          })
        };
      })
    };
  });
}

var clients = [
  { id: 'a1', canton: 'C-Haut', ville: 'V-A', nom: 'Alpha', score: 90, parc: 2, dafRenew: 0, horsRenew: 1, km: 5 },
  { id: 'a2', canton: 'C-Haut', ville: 'V-A', nom: 'Beta', score: 10, parc: 20, dafRenew: 5, horsRenew: 0, km: 2 },
  { id: 'a3', canton: 'C-Haut', ville: 'V-B', nom: 'Gamma', score: 40, parc: 1, dafRenew: 0, horsRenew: 0, km: 8 },
  { id: 'b1', canton: 'C-Bas', ville: 'V-Z', nom: 'Zulu', score: 5, parc: 50, dafRenew: 0, horsRenew: 0, km: 1 },
  { id: 'b2', canton: 'C-Bas', ville: 'V-Z', nom: 'Yankee', score: 5, parc: null, dafRenew: 2, horsRenew: 3, km: null },
  { id: 'c1', canton: 'C-Mid', ville: 'V-M', nom: 'Mike', score: 70, parc: 8, dafRenew: 1, horsRenew: 1, km: 3 }
];
function distOf(c) { return c.km == null ? Infinity : c.km; }

// normalize / migration parc_asc
assert(normalizeToursSort('parc_asc') === 'score', 'parc_asc → score');
assert(normalizeToursSort('parc_desc') === 'parc_desc', 'parc_desc ok');
assert(normalizeToursSort('weird') === 'score', 'unknown → score');
assert(normalizeToursSort('') === 'score', 'empty → score');

// Score : cantons par somme de scores desc
var byScore = sortHierarchy(clients, 'score', distOf);
assert(byScore[0].canton === 'C-Haut', 'score: C-Haut first (90+10+40=140)');
assert(byScore[1].canton === 'C-Mid', 'score: C-Mid second (70)');
assert(byScore[2].canton === 'C-Bas', 'score: C-Bas last (5+5=10)');
var hautVA = byScore[0].villes.find(function (v) { return v.ville === 'V-A'; });
assert(hautVA.clients[0].id === 'a1', 'score clients: Alpha 90 before Beta 10');
assert(byScore[0].villes[0].ville === 'V-A', 'score villes: V-A (100) before V-B (40)');

// Parc desc
var byParc = sortHierarchy(clients, 'parc_desc', distOf);
assert(byParc[0].canton === 'C-Bas', 'parc: C-Bas first (50+0)');
assert(byParc[0].villes[0].clients[0].id === 'b1', 'parc clients: 50 before null→0');
assert(byParc[0].villes[0].clients[1].id === 'b2', 'null parc treated as 0 → last on desc');

// Nom A→Z
var byNom = sortHierarchy(clients, 'nom_asc', distOf);
assert(byNom[0].canton === 'C-Bas', 'nom: C-Bas first');
assert(byNom[1].canton === 'C-Haut', 'nom: C-Haut');
assert(byNom[2].canton === 'C-Mid', 'nom: C-Mid');
var hautClients = byNom[1].villes.find(function (v) { return v.ville === 'V-A'; }).clients;
assert(hautClients[0].nom === 'Alpha' && hautClients[1].nom === 'Beta', 'nom clients A→Z');

// Renouv desc
var byRenew = sortHierarchy(clients, 'renew_desc', distOf);
assert(byRenew[0].canton === 'C-Haut' || byRenew[0].canton === 'C-Bas', 'renew top is Haut(5+1=6) or Bas(5)');
// C-Haut renew = a2:5 + a1:1 = 6; C-Bas b2:5; C-Mid c1:2 → Haut first
assert(byRenew[0].canton === 'C-Haut', 'renew: C-Haut first (6)');
assert(byRenew[1].canton === 'C-Bas', 'renew: C-Bas second (5)');

// Proximité
var byProx = sortHierarchy(clients, 'proximite', distOf);
assert(byProx[0].canton === 'C-Bas', 'prox: C-Bas (min 1)');
assert(byProx[1].canton === 'C-Haut' || byProx[1].canton === 'C-Mid', 'prox mid');
assert(byProx[0].villes[0].clients[byProx[0].villes[0].clients.length - 1].id === 'b2', 'prox: sans coords en fin');
assert(byProx[0].villes[0].clients[0].id === 'b1', 'prox: plus proche first');

// DOM contrat
var fs = require('fs');
var path = require('path');
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
assert(html.indexOf('value="parc_asc"') < 0, 'parc_asc absent du menu');
assert(html.indexOf('value="parc_desc"') >= 0, 'parc_desc présent');
assert(html.indexOf('value="proximite"') >= 0, 'proximite présent');
assert(html.indexOf('value="score"') >= 0, 'score présent');
assert(html.indexOf('value="nom_asc"') >= 0, 'nom_asc présent');
assert(html.indexOf('value="renew_desc"') >= 0, 'renew_desc présent');
assert(html.indexOf('function normalizeToursSort') >= 0, 'normalizeToursSort');
assert(html.indexOf('function _toursCompareGroups') >= 0, 'compare groups');
assert(html.indexOf('function _toursCompareClients') >= 0, 'compare clients');
assert(/parc_asc/.test(html) && html.indexOf("v==='parc_asc'") >= 0, 'migration parc_asc → défaut');

console.log('map-sort-guard: OK');
