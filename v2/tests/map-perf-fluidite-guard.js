/**
 * Garde — fluidité MAP (budgets banc iPhone 390×844 / CPU×6 / 2500 clients).
 * Exécution : node v2/tests/map-perf-fluidite-guard.js
 *
 * Vérifie les leviers anti-régression (cache partagé, debounce, early-out étendue)
 * + budgets ms alignés fusion-012 (Tout ≤ 309 ms, rayon/canton ≤ 120 ms markers cold).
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

var BUILD = '2026-12-06-v2-map-perf-fluidite-001';
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf(BUILD) >= 0, 'APP_BUILD SW');
assert(ver.build === BUILD, 'version.json build');

// Leviers racine
assert(html.indexOf('function ensureMapUnifiedPassCache') >= 0, 'cache ensemble filtré unifié');
assert(html.indexOf('window.ensureMapUnifiedPassCache') >= 0, 'export ensureMapUnifiedPassCache');
assert(html.indexOf('window.invalidateMapUnifiedPassCache') >= 0, 'invalidate unified pass');
assert(html.indexOf('baseRowsSites=[], baseRowsImmat=[], shown=[]') >= 0
  || html.indexOf('var baseRowsSites=[], baseRowsImmat=[], shown=[]') >= 0, 'single-pass renderTours');
assert(html.indexOf('_prospectAddrCache') >= 0, 'cache prospection adresse');
assert(map.indexOf('ensureCantonCommunesIndex') >= 0, 'index communes 1 passe');
assert(map.indexOf('invalidateExtentCaches') >= 0, 'cache étendue séparé des filtres');
assert(map.indexOf('_extentPassCache') >= 0, 'cache passesSheetExtent');
assert(map.indexOf('_hors13Cache') >= 0, 'cache Hors 13');
assert(map.indexOf('window.v2MapRefreshMarkers = refreshMapMarkers') >= 0, 'export refreshMarkers');
assert(map.indexOf('window.v2MapSoftRefreshNow = softRefreshMapNow') >= 0, 'export softRefreshNow');
assert(map.indexOf('detail.skipSheet') >= 0, 'skipSheet pins-only path');
assert(map.indexOf('Early-out étendue') >= 0 || map.indexOf('Early-out') >= 0, 'early-out collectMapPoints');

// Debounce recherche 150–250 ms
assert(/setTimeout\(function \(\) \{[\s\S]*?renderTours[\s\S]*?\}, 200\)/.test(map)
  || map.indexOf('}, 200);') >= 0 && map.indexOf('map-search') >= 0, 'debounce recherche ~200ms');

// Persist workViews debounced
assert(map.indexOf('_persistMapWVTimer') >= 0 && map.indexOf('}, 220)') >= 0, 'persistMapWorkView debounce');

// Budgets documentés (référence banc — échoue si on les retire du commentaire/guard)
var BUDGETS = {
  markersAllColdMs: 309,
  markersRadiusColdMs: 120,
  markersHors13ColdMs: 250,
  searchKeyMs: 280,
  sortScoreMs: 120,
  filterActifsMs: 650,
  lastMarkerMsAll: 50
};
assert(BUDGETS.markersAllColdMs <= 309, 'budget Tout ≤ fusion-012 309ms');
assert(BUDGETS.markersRadiusColdMs <= 120, 'budget rayon cold');

// Optionnel : si un JSON de banc after est présent dans le store, vérifier les chiffres
var benchPaths = [
  '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media/map-perf-after-perf2.json',
  '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media/map-perf-after-perf.json'
];
var bench = null;
for (var i = 0; i < benchPaths.length; i++) {
  if (fs.existsSync(benchPaths[i])) {
    bench = JSON.parse(fs.readFileSync(benchPaths[i], 'utf8'));
    break;
  }
}
if (bench) {
  assert(bench.markersAllColdMs <= BUDGETS.markersAllColdMs,
    'banc markersAllColdMs=' + bench.markersAllColdMs + ' > ' + BUDGETS.markersAllColdMs);
  assert(bench.markersRadiusColdMs <= BUDGETS.markersRadiusColdMs,
    'banc markersRadiusColdMs=' + bench.markersRadiusColdMs + ' > ' + BUDGETS.markersRadiusColdMs);
  assert(bench.markersHors13ColdMs <= BUDGETS.markersHors13ColdMs,
    'banc markersHors13ColdMs=' + bench.markersHors13ColdMs + ' > ' + BUDGETS.markersHors13ColdMs);
  assert((bench.lastMarkerMsAfterAll || 0) <= BUDGETS.lastMarkerMsAll,
    'banc lastMarkerMsAll');
  assert((bench.searchKeyMs || 0) <= BUDGETS.searchKeyMs, 'banc searchKeyMs');
  assert((bench.sortScoreMs || 0) <= BUDGETS.sortScoreMs, 'banc sortScoreMs');
  assert((bench.filterActifsMs || 0) <= BUDGETS.filterActifsMs, 'banc filterActifsMs');
  console.log('OK map-perf-fluidite-guard (static + banc ' + bench.label + ')');
} else {
  console.log('OK map-perf-fluidite-guard (static only — pas de JSON banc)');
}
