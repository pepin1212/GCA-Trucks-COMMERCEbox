/**
 * Tests unitaires — règle TENDANCE PLAN (jaune / rouge / retour / même année).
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

function V(date, marque) {
  return { date: date, marque: marque, plaque: 'X-' + date + '-' + marque };
}

// Fenêtre 10 ans à partir du max des données
(function windowTest() {
  var w = PT.tendanceYearsWindow([
    V('2015-01-01', 'DAF'),
    V('2026-10-30', 'VOLVO')
  ]);
  assert(w.years[0] === 2017 && w.years[9] === 2026, 'fenêtre 2017–2026');
  assert(w.partialLatestYear === true, '2026 partielle (oct)');
  assert(w.lastImmatISO === '2026-10-30', 'dernière immat');
})();

// Aucun DAF
(function noDaf() {
  var r = PT.computeRowTendance([V('2020-05-01', 'VOLVO'), V('2024-01-01', 'MAN')], YEARS);
  assert(r.comment === 'Aucun DAF observé sur la période', 'comment sans DAF');
  assert(r.color === '', 'pas de couleur sans DAF');
  assert(r.totDaf === 0 && r.totHors === 2, 'totaux');
  assert(r.coloredYears.length === 0, 'pas d’années colorées');
})();

// Jaune : dernier DAF 2022, rien après
(function yellow() {
  var r = PT.computeRowTendance([
    V('2019-03-01', 'DAF'),
    V('2022-06-15', 'DAF')
  ], YEARS);
  assert(r.color === 'yellow', 'jaune');
  assert(r.lastDafYear === 2022, 'last 2022');
  assert(r.byYear[2022] === 1, 'case 2022 = 1');
  assert(r.coloredYears.join(',') === '2023,2024,2025,2026', 'années vides jaunes');
  // Gap 2019→2022 = retour DAF (interruptions antérieures neutres)
  assert(r.comment === 'Retour DAF en 2022' || (r.comment.indexOf('Dernier DAF 2022') >= 0 && r.comment.indexOf('Aucune immat') >= 0), 'comment jaune: ' + r.comment);
})();

// Jaune strict : un seul DAF puis silence
(function yellowStrict() {
  var r = PT.computeRowTendance([V('2022-06-15', 'DAF')], YEARS);
  assert(r.color === 'yellow', 'jaune strict');
  assert(r.comment === 'Premier DAF observé en 2022' || r.comment === 'Dernier DAF 2022 · Aucune immat. depuis', 'comment: ' + r.comment);
})();

// Rouge avec année creuse : DAF 2022, hors 2024, vides 2023/25/26
(function redGap() {
  var r = PT.computeRowTendance([
    V('2022-04-01', 'DAF'),
    V('2024-08-01', 'VOLVO')
  ], YEARS);
  assert(r.color === 'red', 'rouge');
  // Cases annuelles = DAF only → 2024 (hors only) est vide et colorée rouge, comme 2023/25/26
  assert(r.coloredYears.join(',') === '2023,2024,2025,2026', 'années vides rouges: ' + r.coloredYears.join(','));
  assert(r.comment === 'Dernier DAF 2022 · Hors DAF depuis 2024', 'comment rouge: ' + r.comment);
})();

// Retour DAF : interruption puis DAF 2025, rien après → seule 2026 jaune
(function returnDaf() {
  var r = PT.computeRowTendance([
    V('2020-01-01', 'DAF'),
    V('2022-01-01', 'VOLVO'),
    V('2025-05-01', 'DAF')
  ], YEARS);
  assert(r.lastDafYear === 2025, 'last DAF 2025');
  assert(r.color === 'yellow', 'jaune après retour');
  assert(r.coloredYears.join(',') === '2026', 'seule 2026 colorée');
  assert(r.comment === 'Retour DAF en 2025' || r.comment.indexOf('Retour DAF') >= 0 || r.comment.indexOf('Aucune immat') >= 0, 'comment retour: ' + r.comment);
  // interruptions antérieures neutres : 2021-2024 not forced red
  assert(r.coloredYears.indexOf(2023) < 0, 'pas de rouge sur interruption antérieure');
})();

// Hors DAF même année après DAF
(function sameYear() {
  var r = PT.computeRowTendance([
    V('2026-03-01', 'DAF'),
    V('2026-09-01', 'MAN')
  ], YEARS);
  assert(r.byYear[2026] === 1, 'DAF count 2026');
  assert(r.horsSameYearAfterDaf === true, 'hors same year');
  assert(r.comment === 'DAF puis hors DAF en 2026', 'comment même année: ' + r.comment);
  // no years after 2026 in window
  assert(r.coloredYears.length === 0, 'pas d’année suivante à colorer');
})();

// Premier DAF
(function premier() {
  var r = PT.computeRowTendance([V('2026-02-01', 'DAF')], YEARS);
  assert(r.comment === 'Premier DAF observé en 2026', 'premier: ' + r.comment);
  assert(r.color === 'yellow', 'jaune premier (rien après)');
})();

// Marque manquante après dernier DAF
(function marqueManquante() {
  var r = PT.computeRowTendance([
    V('2022-01-01', 'DAF'),
    V('2024-01-01', '')
  ], YEARS);
  assert(r.marqueAVerifier === true, 'marque à vérifier');
  assert(r.color === '', 'pas de couleur');
  assert(r.comment === 'Marque à vérifier', 'comment marque');
})();

// Tri volume = DAF + Hors
(function volume() {
  var r = PT.computeRowTendance([
    V('2020-01-01', 'DAF'),
    V('2021-01-01', 'VOLVO'),
    V('2022-01-01', 'MAN')
  ], YEARS);
  assert(r.totVolume === 3 && r.totDaf === 1 && r.totHors === 2, 'volume tri');
})();

// Cases annuelles : seulement DAF
(function dafOnlyCells() {
  var r = PT.computeRowTendance([
    V('2023-01-01', 'DAF'),
    V('2023-06-01', 'VOLVO'),
    V('2024-01-01', 'MAN')
  ], YEARS);
  assert(r.byYear[2023] === 1, '2023 DAF only count');
  assert(r.byYear[2024] === 0, '2024 hors → case vide');
})();

// Guard : fichier présent + export API
(function guardFile() {
  var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert(html.indexOf('plan-tendance.js') >= 0, 'index charge plan-tendance.js');
  assert(html.indexOf('plan-tendance-toggle') >= 0, 'bouton TENDANCE');
  assert(html.indexOf('plan-tendance-yellow') >= 0 || html.indexOf('tendance-yellow') >= 0, 'CSS jaune');
})();

console.log('OK plan-tendance-unit');
