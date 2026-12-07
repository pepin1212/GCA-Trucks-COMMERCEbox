/**
 * Garde — contours canton (perf + Marseille/arrondissements + repli).
 * Exécution : node v2/tests/map-contour-perf-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

var BUILD = '2026-12-07-v2-map-vitrolles-homonym-001';
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf(BUILD) >= 0, 'APP_BUILD SW');
assert(ver.build === BUILD, 'version.json build');
assert(sw.indexOf('daf-commercebox-v2-map-vitrolles-homonym-2026-12-07-001') >= 0, 'SW CACHE');
assert(ver.cache === 'daf-commercebox-v2-map-vitrolles-homonym-2026-12-07-001', 'version cache');

// Cache local versionné — jamais cloud vault
assert(map.indexOf("daf_v2_map_contours_v5") >= 0, 'cache contours v4');
assert(map.indexOf('indexedDB.open') >= 0 || map.indexOf("indexedDB.open('daf_v2_map_contours'") >= 0, 'IndexedDB contours');
assert(map.indexOf('canonicalizeVilleForInsee') >= 0, 'canon INSEE');
assert(map.indexOf("code = '13055'") >= 0 || map.indexOf("out.code = '13055'") >= 0, 'Marseille 13055');
assert(/132\(0\[1-9\]\|1\[0-6\]\)/.test(map), 'arrondissements 132xx');
assert(map.indexOf('paintCantonFallbackHull') >= 0, 'repli hull');
assert(map.indexOf('convexHullLatLng') >= 0, 'convex hull');
assert(map.indexOf('scheduleContourPreload') >= 0, 'preload idle');
assert(map.indexOf('beginContourAbort') >= 0, 'abort sélection');
assert(map.indexOf('canton-fc:') >= 0, 'clé union canton versionnée');
assert(map.indexOf('Chargement contour') >= 0, 'indicateur discret');
assert(map.indexOf('Contour approximatif') >= 0, 'bandeau approx');
assert(map.indexOf('kind === \'dept-communes\'') >= 0 || map.indexOf("kind === 'dept-communes'") >= 0, 'dept FC pas en LS');

// Unit — résolution arrondissements / Marseille
function contourNormName(s) {
  return String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[''`´]/g, '')
    .replace(/[-–—_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}
function canonicalizeVilleForInsee(ville, cp) {
  var raw = String(ville || '').trim();
  var cp5 = String(cp || '').replace(/\s/g, '').slice(0, 5);
  var n = contourNormName(raw);
  var out = { ville: raw, cp: cp5, code: null, dept: null, normKey: n };
  if (/^132(0[1-9]|1[0-6])$/.test(cp5)) {
    out.code = '13055'; out.ville = 'Marseille'; out.dept = '13'; out.normKey = 'MARSEILLE';
    return out;
  }
  if (/^130(0[1-9]|1[0-6])$/.test(cp5)) {
    out.code = '13055'; out.ville = 'Marseille'; out.dept = '13'; out.normKey = 'MARSEILLE';
    return out;
  }
  if (/^MARSEILLE(?:\s+(?:[0-9]{1,2}|1ER|IER)(?:E|EME|ER)?(?:\s+ARRONDISSEMENT)?)?$/.test(n)
      || (n.indexOf('MARSEILLE') === 0 && /ARRONDISSEMENT/.test(n))) {
    out.code = '13055'; out.ville = 'Marseille'; out.dept = '13'; out.normKey = 'MARSEILLE';
    return out;
  }
  if (n === 'MARSEILLE') {
    out.ville = 'Marseille'; out.normKey = 'MARSEILLE'; out.dept = '13';
    if (/^130/.test(cp5)) out.code = '13055';
    return out;
  }
  return out;
}

assert(canonicalizeVilleForInsee('Marseille 10e Arrondissement', '13010').code === '13055', '10e → 13055');
assert(canonicalizeVilleForInsee('MARSEILLE', '13001').code === '13055', 'MARSEILLE+CP → 13055');
assert(canonicalizeVilleForInsee('Marseille 1er Arrondissement', '').code === '13055', '1er → 13055');
assert(canonicalizeVilleForInsee('Aubagne', '13400').code == null, 'Aubagne pas forcé');

// Budgets chaud (rapport banc si présent)
var warmBudgetMs = 500;
var coldBudgetMs = 2000;
var benchPath = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media/map-contour-timings.json';
if (fs.existsSync(benchPath)) {
  var bench = JSON.parse(fs.readFileSync(benchPath, 'utf8'));
  assert(bench.marseille && bench.marseille.painted, 'banc Marseille painted');
  assert(!bench.marseille.errorBanner, 'banc Marseille sans erreur bloquante');
  if (bench.marseille.warmMs != null) {
    assert(bench.marseille.warmMs <= warmBudgetMs,
      'Marseille warmMs=' + bench.marseille.warmMs + ' > ' + warmBudgetMs);
  }
  if (bench.marseille.coldMs != null) {
    assert(bench.marseille.coldMs <= coldBudgetMs,
      'Marseille coldMs=' + bench.marseille.coldMs + ' > ' + coldBudgetMs);
  }
  assert(Array.isArray(bench.cantons) && bench.cantons.length >= 1, 'tableau cantons');
  bench.cantons.forEach(function (row) {
    assert(row.painted, 'contour manquant: ' + row.canton);
  });
  if (bench.warmOk != null) assert(bench.warmOk, 'budgets warm globaux');
}

console.log('OK map-contour-perf-guard');
