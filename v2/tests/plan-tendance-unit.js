/**
 * Tests unitaires — règle TENDANCE PLAN (jaune / rouge / même année / perdus / type).
 * node v2/tests/plan-tendance-unit.js
 */
'use strict';

var path = require('path');
var fs = require('fs');
var PT = require('../plan-tendance.js');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var YEARS = [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];

function V(date, marque, type) {
  return { date: date, marque: marque, type: type || 'TRACTEUR', plaque: 'X-' + date + '-' + marque };
}

(function windowTest() {
  var w = PT.tendanceYearsWindow([
    V('2015-01-01', 'DAF'),
    V('2026-10-30', 'VOLVO')
  ]);
  assert(w.years[0] === 2017 && w.years[9] === 2026, 'fenêtre 2017–2026');
  assert(w.lastImmatISO === '2026-10-30', 'dernière immat');
})();

(function noDaf() {
  var r = PT.computeRowTendance([V('2020-05-01', 'VOLVO'), V('2024-01-01', 'MAN')], YEARS);
  assert(r.comment === 'Aucun DAF observé sur la période', 'comment sans DAF');
  assert(r.color === '', 'pas de couleur sans DAF');
})();

(function yellow() {
  var r = PT.computeRowTendance([
    V('2019-03-01', 'DAF'),
    V('2022-06-15', 'DAF')
  ], YEARS);
  assert(r.color === 'yellow', 'jaune');
  assert(r.coloredYears.join(',') === '2023,2024,2025,2026', 'années vides jaunes');
  // Plus de libellé « Retour DAF » (Alain)
  assert(r.comment.indexOf('Retour DAF') < 0, 'pas Retour DAF: ' + r.comment);
  assert(r.comment === 'Dernier DAF 2022 · Aucune immat. depuis', 'comment neutre: ' + r.comment);
})();

(function yellowStrict() {
  var r = PT.computeRowTendance([V('2022-06-15', 'DAF')], YEARS);
  assert(r.color === 'yellow', 'jaune strict');
  assert(r.comment === 'Premier DAF observé en 2022', 'premier: ' + r.comment);
})();

(function redGap() {
  var r = PT.computeRowTendance([
    V('2022-04-01', 'DAF'),
    V('2024-08-01', 'VOLVO')
  ], YEARS);
  assert(r.color === 'red', 'rouge');
  assert(r.coloredYears.join(',') === '2023,2024,2025,2026', 'années vides rouges');
  assert(r.comment === 'Dernier DAF 2022 · Hors DAF depuis 2024', 'comment rouge');
})();

// Reprise DAF : nouveau point de départ → jaune après ; pas de « Retour DAF »
(function returnDaf() {
  var r = PT.computeRowTendance([
    V('2020-01-01', 'DAF'),
    V('2022-01-01', 'VOLVO'),
    V('2025-05-01', 'DAF')
  ], YEARS);
  assert(r.lastDafYear === 2025, 'last DAF 2025');
  assert(r.color === 'yellow', 'jaune après reprise');
  assert(r.coloredYears.join(',') === '2026', 'seule 2026');
  assert(r.comment.indexOf('Retour DAF') < 0, 'pas Retour DAF');
  assert(r.comment === 'Dernier DAF 2025 · Aucune immat. depuis', 'comment: ' + r.comment);
  assert(r.coloredYears.indexOf(2023) < 0, 'interruptions antérieures neutres');
})();

(function sameYear() {
  var r = PT.computeRowTendance([
    V('2026-03-01', 'DAF'),
    V('2026-09-01', 'MAN')
  ], YEARS);
  assert(r.comment === 'DAF puis hors DAF en 2026', 'même année');
})();

(function premier() {
  var r = PT.computeRowTendance([V('2026-02-01', 'DAF')], YEARS);
  assert(r.comment === 'Premier DAF observé en 2026', 'premier');
  assert(r.color === 'yellow', 'jaune premier');
})();

(function marqueManquante() {
  var r = PT.computeRowTendance([
    V('2022-01-01', 'DAF'),
    V('2024-01-01', '')
  ], YEARS);
  assert(r.marqueAVerifier === true && r.color === '', 'marque');
})();

(function typeFilter() {
  var veh = [
    V('2022-01-01', 'DAF', 'TRACTEUR'),
    V('2024-01-01', 'VOLVO', 'PORTEUR')
  ];
  var all = PT.computeRowTendance(veh, YEARS, { typeFilter: 'tous' });
  assert(all.color === 'red' && all.totHors === 1, 'tous → rouge');
  assert(all.horsByYear && all.horsByYear[2024] === 1 && all.horsByYear[2022] === 0, 'horsByYear 2024');
  assert(all.byYear[2022] === 1 && all.byYear[2024] === 0, 'byYear DAF 2022');
  var tr = PT.computeRowTendance(veh, YEARS, { typeFilter: 'tracteur' });
  assert(tr.color === 'yellow' && tr.totHors === 0, 'filtre tracteur ignore porteur hors → jaune');
  assert(tr.comment.indexOf('Retour DAF') < 0, 'pas Retour DAF');
  assert(/Premier DAF|Aucune immat/i.test(tr.comment), 'comment tracteur: ' + tr.comment);
  var po = PT.computeRowTendance(veh, YEARS, { typeFilter: 'porteur' });
  assert(po.color === '' && po.comment.indexOf('Aucun DAF') >= 0, 'filtre porteur seul → pas DAF');
})();

(function horsByYearPresence() {
  var r = PT.computeRowTendance([
    V('2020-01-01', 'DAF'),
    V('2020-06-01', 'VOLVO'),
    V('2023-01-01', 'MAN')
  ], YEARS);
  assert(r.horsByYear[2020] === 1 && r.horsByYear[2023] === 1, 'hors par année');
  assert(r.byYear[2020] === 1 && r.byYear[2023] === 0, 'DAF seul 2020');
  assert(r.totHors === 2 && r.totDaf === 1, 'totaux');
})();

(function perdus() {
  var rows = [
    { tendance: { color: 'yellow' } },
    { tendance: { color: 'red' } },
    { tendance: { color: 'red' } },
    { tendance: { color: '' } },
    { _cpSep: true, tendance: { color: 'yellow' } }
  ];
  var p = PT.countClientsPerdus(rows);
  assert(p.yellow === 1 && p.red === 2 && p.total === 3, 'perdus: ' + JSON.stringify(p));
})();

(function guardNoRetour() {
  var src = fs.readFileSync(path.join(__dirname, '..', 'plan-tendance.js'), 'utf8');
  assert(!/comment\s*=\s*['\"]Retour DAF/.test(src) && src.indexOf("'Retour DAF") < 0 && src.indexOf('"Retour DAF') < 0, 'pas d’assignation Retour DAF');
  var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert(html.indexOf('Clients perdus') >= 0, 'compteur perdus dans UI');
  assert(html.indexOf("Année '+meta.maxYear+' partielle") < 0, 'pas année partielle dans légende TENDANCE');
  assert(html.indexOf('planVehiclesForTendanceWindow') >= 0, 'fenêtre sur périmètre filtré');
})();

console.log('OK plan-tendance-unit');
