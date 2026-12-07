/**
 * Garde — fluidité MAP + virtualisation liste (budgets banc iPhone 390×844 / CPU×6 / 2500).
 * Exécution : node v2/tests/map-perf-fluidite-guard.js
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

// Leviers perf précédents
assert(html.indexOf('function ensureMapUnifiedPassCache') >= 0, 'cache ensemble filtré unifié');
assert(html.indexOf('window.ensureMapUnifiedPassCache') >= 0, 'export ensureMapUnifiedPassCache');
assert(html.indexOf('_prospectAddrCache') >= 0, 'cache prospection adresse');
assert(map.indexOf('ensureCantonCommunesIndex') >= 0, 'index communes 1 passe');
assert(map.indexOf('invalidateExtentCaches') >= 0, 'cache étendue séparé des filtres');
assert(map.indexOf('window.v2MapRefreshMarkers = refreshMapMarkers') >= 0, 'export refreshMarkers');
assert(map.indexOf('detail.skipSheet') >= 0, 'skipSheet pins-only path');

// Virtualisation liste MAP
assert(html.indexOf('function _mapBuildVirtModel') >= 0, 'modèle virtuel');
assert(html.indexOf('function _mapPaintVirtWindow') >= 0, 'fenêtre virtuelle');
assert(html.indexOf('function _mapVirtEnsureClientVisible') >= 0, 'reveal client virtuel');
assert(html.indexOf('map-virt-root') >= 0, 'DOM virt root');
assert(html.indexOf('MAP_VIRT_H') >= 0, 'hauteurs stables');
assert(html.indexOf('translate3d') >= 0, 'transform fenêtre');
assert(html.indexOf('_mapListDelegatedClick') >= 0 || html.indexOf('function _mapListDelegatedClick') >= 0, 'délégation clic');
assert(html.indexOf("toursExp['c_'+myCanton]===undefined") >= 0
  || html.indexOf('toursExp[\'c_\'+myCanton]===undefined') >= 0
  || /toursExp\['c_'\+myCanton\]===undefined/.test(html), 'auto-open mon canton conservé');
assert(map.indexOf('_mapVirtEnsureClientVisible') >= 0, 'reveal appelle virt');

// Budgets
var BUDGETS = {
  markersAllColdMs: 309,
  markersRadiusColdMs: 120,
  markersHors13ColdMs: 250,
  searchKeyMs: 280,
  sortScoreMs: 120,
  filterActifsMs: 650,
  lastMarkerMsAll: 50,
  cantonsRenderMs: 150
};

var benchPaths = [
  '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media/map-perf-virt-after.json',
  '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media/map-perf-after-final.json',
  '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media/map-perf-after-perf2.json'
];
var bench = null;
for (var i = 0; i < benchPaths.length; i++) {
  if (fs.existsSync(benchPaths[i])) {
    bench = JSON.parse(fs.readFileSync(benchPaths[i], 'utf8'));
    break;
  }
}
if (bench) {
  if (bench.markersAllColdMs != null) {
    assert(bench.markersAllColdMs <= BUDGETS.markersAllColdMs, 'banc markersAllColdMs');
  }
  if (bench.markersRadiusColdMs != null) {
    assert(bench.markersRadiusColdMs <= BUDGETS.markersRadiusColdMs, 'banc markersRadiusColdMs');
  }
  if (bench.cantonsRenderMs != null) {
    assert(bench.cantonsRenderMs <= BUDGETS.cantonsRenderMs,
      'banc cantonsRenderMs=' + bench.cantonsRenderMs + ' > ' + BUDGETS.cantonsRenderMs);
  }
  if (bench.searchKeyMs != null) assert(bench.searchKeyMs <= BUDGETS.searchKeyMs, 'banc searchKeyMs');
  if (bench.sortScoreMs != null) assert(bench.sortScoreMs <= BUDGETS.sortScoreMs, 'banc sortScoreMs');
  console.log('OK map-perf-fluidite-guard (static + banc ' + bench.label + ')');
} else {
  console.log('OK map-perf-fluidite-guard (static only — pas de JSON banc)');
}
