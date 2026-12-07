/**
 * Garde — emphase score ↔ km selon le tri MAP.
 * Score : score gros / km petit ; autres : km gros / score petit.
 * Exécution : node v2/tests/map-score-dist-swap-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(html.indexOf("APP_BUILD='2026-12-07-v2-map-vitrolles-homonym-001'") >= 0, 'APP_BUILD index');
assert(sw.indexOf('2026-12-07-v2-map-vitrolles-homonym-001') >= 0, 'APP_BUILD SW');
assert(ver.build === '2026-12-07-v2-map-vitrolles-homonym-001', 'version.json');

assert(html.indexOf('function _toursScoreDistBlockHtml') >= 0, '_toursScoreDistBlockHtml');
assert(html.indexOf('data-emph="dist"') >= 0, 'emph dist');
assert(html.indexOf('data-emph="score"') >= 0, 'emph score');
assert(html.indexOf('renderClientRow(c,true,true,toursSort)') >= 0, 'passe toursSort');
assert(/width:64px;min-width:64px;max-width:64px/.test(html), 'largeur colonne stable');

// Simulation logique du helper
function block(sort, distLbl, score) {
  var emphDist = sort !== 'score' && !!distLbl;
  if (emphDist) {
    return { emph: 'dist', pri: distLbl, sec: score + ' pts' };
  }
  return { emph: 'score', pri: String(score), sec: distLbl || null };
}

var scoreMode = block('score', '1,4 km', 36);
assert(scoreMode.emph === 'score' && scoreMode.pri === '36' && scoreMode.sec === '1,4 km',
  'tri Score : score gros / km petit');

['proximite', 'parc_desc', 'nom_asc', 'renew_desc'].forEach(function (s) {
  var m = block(s, '1,4 km', 36);
  assert(m.emph === 'dist' && m.pri === '1,4 km' && m.sec === '36 pts',
    'tri ' + s + ' : km gros / score petit');
});

// Repli sans distance
var fallback = block('proximite', '', 36);
assert(fallback.emph === 'score' && fallback.pri === '36' && !fallback.sec,
  'sans distance : score reste gros (repli)');

console.log('OK map-score-dist-swap-guard');
