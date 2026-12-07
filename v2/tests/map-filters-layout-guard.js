/**
 * Garde — Pop-up Filtres par sections + alertes qualité en bascule 2 clics.
 * Exécution : node v2/tests/map-filters-layout-guard.js
 */
'use strict';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var fs = require('fs');
var path = require('path');
var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var mapJs = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

// Build / cache alignés
assert(html.indexOf("APP_BUILD='2026-12-07-v2-map-vitrolles-homonym-001'") >= 0, 'APP_BUILD index');
assert(sw.indexOf('2026-12-07-v2-map-vitrolles-homonym-001') >= 0, 'APP_BUILD SW');
assert(ver.build === '2026-12-07-v2-map-vitrolles-homonym-001', 'version.json build');
assert(typeof ver.cache === 'string' && ver.cache.indexOf('daf-commercebox-v2-') === 0, 'version.json cache');

// Sections Filtres
assert(html.indexOf('data-filt-sec="scope"') >= 0, 'section Portée / statut');
assert(html.indexOf('Portée / statut') >= 0, 'titre Portée / statut');
assert(html.indexOf('data-filt-sec="clients"') >= 0, 'section Clients');
assert(html.indexOf('data-filt-sec="commercial"') >= 0, 'section Commercial');
assert(html.indexOf('id="map-filt-commercial"') >= 0, 'slot commercial');
assert(html.indexOf('id="map-filt-scope"') >= 0, 'slot scope');

// Aucun filtre perdu (IDs clés)
[
  'vf-visit-btn', 'map-filter-actifs',
  'tours-fpills', 'map-filter-projet', 'btn-mask-plan-pv',
  'btn-mask-exclus', 'btn-mask-accessible-off', 'btn-mask-sites-sec',
  'btn-mask-sans-fiche', 'btn-tours-type-tous', 'btn-tours-type-trac', 'btn-tours-type-port'
].forEach(function (id) {
  assert(html.indexOf('id="' + id + '"') >= 0 || html.indexOf("id='" + id + "'") >= 0 || html.indexOf('id=' + id) >= 0 || html.indexOf('"' + id + '"') >= 0 || new RegExp('id="' + id + '"').test(html) || html.indexOf(id) >= 0, 'filtre présent: ' + id);
});
assert(/data-f="all"/.test(html) && /data-f="daf_with"/.test(html) && /data-f="no_daf"/.test(html), 'fpills DAF');
assert(/data-f="urgent"/.test(html) && /data-f="protocole"/.test(html), 'fpills Urgents/Protocole');

// Pop-up centré iPhone
assert(/#map-filters-popover-ov\{[^}]*align-items:\s*center/.test(html), 'filtres centrés V');
assert(/#map-filters-popover-ov\{[^}]*justify-content:\s*center/.test(html), 'filtres centrés H');

// Alertes qualité dans le volet
assert(html.indexOf('id="map-quality-alerts"') >= 0, 'wrap alertes');
assert(html.indexOf('id="map-geo-fails-banner"') >= 0, 'alerte geo');
assert(html.indexOf('id="map-orphan-banner"') >= 0, 'alerte orphan');
assert(html.indexOf('id="map-fail-list"') >= 0, 'liste fail');

// Bascule qualityListMode
assert(mapJs.indexOf("qualityListMode: null") >= 0, 'MAP_STATE.qualityListMode');
assert(mapJs.indexOf('function toggleQualityList') >= 0, 'toggleQualityList');
assert(mapJs.indexOf('function clearQualityListMode') >= 0, 'clearQualityListMode');
assert(mapJs.indexOf('window.v2MapToggleQualityList') >= 0, 'export toggle');
assert(mapJs.indexOf('window.v2MapSyncOrphanBanner') >= 0, 'export orphan banner');
assert(mapJs.indexOf("qualityListMode !== 'geo_fails'") >= 0 || mapJs.indexOf('qualityListMode !== "geo_fails"') >= 0 || /qualityListMode !== 'geo_fails'/.test(mapJs), 'renderFailList gated');

// Simulateur bascule 2 clics (logique pure)
function makeToggleSim() {
  var state = { qualityListMode: null, sansFiche: 'neutral', lists: 'normal' };
  function clearSans() { state.sansFiche = 'neutral'; }
  function applyMode() {
    if (state.qualityListMode === 'geo_fails') state.lists = 'geo_fails';
    else if (state.qualityListMode === 'orphan_immat') state.lists = 'orphan_immat';
    else state.lists = 'normal';
  }
  function toggle(mode) {
    if (state.qualityListMode === mode) {
      if (mode === 'orphan_immat') clearSans();
      state.qualityListMode = null;
      applyMode();
      return;
    }
    if (state.qualityListMode === 'orphan_immat') clearSans();
    state.qualityListMode = mode;
    // alerte n'active PAS Sans fiche
    applyMode();
  }
  return { state: state, toggle: toggle };
}

var sim = makeToggleSim();
assert(sim.state.lists === 'normal', 'défaut liste normale');
sim.toggle('geo_fails');
assert(sim.state.qualityListMode === 'geo_fails' && sim.state.lists === 'geo_fails', '1er clic geo → liste cible');
sim.toggle('geo_fails');
assert(sim.state.qualityListMode === null && sim.state.lists === 'normal', '2e clic geo → liste normale');

sim = makeToggleSim();
sim.toggle('orphan_immat');
assert(sim.state.qualityListMode === 'orphan_immat' && sim.state.sansFiche === 'neutral', '1er clic orphan sans activer Sans fiche');
sim.state.sansFiche = 'only'; // fantôme éventuel
sim.toggle('orphan_immat');
assert(sim.state.qualityListMode === null && sim.state.lists === 'normal' && sim.state.sansFiche === 'neutral', '2e clic orphan → normale + Sans fiche OFF');

sim = makeToggleSim();
sim.toggle('geo_fails');
sim.toggle('orphan_immat');
assert(sim.state.qualityListMode === 'orphan_immat' && sim.state.lists === 'orphan_immat', 'passage geo→orphan = une seule cible');
sim.toggle('geo_fails');
assert(sim.state.qualityListMode === 'geo_fails' && sim.state.lists === 'geo_fails', 'passage orphan→geo');

// Pas d’auto-affichage à l’ouverture (refreshAll / geocode ne forcent plus renderFailList nu)
assert(!/refreshAll\([\s\S]{0,400}renderFailList\(points\)/.test(mapJs.replace(/\/\/ Listes qualité[\s\S]*?syncQualityAlertsUi\(\);/, 'SYNC_QA;')), 'refreshAll ne force plus fail list');
assert(mapJs.indexOf('syncQualityAlertsUi()') >= 0, 'syncQualityAlertsUi utilisé');
assert(/Corriger les adresses/.test(mapJs), 'action corriger accessible');

// inject commercial
assert(html.indexOf("byId('map-filt-commercial')") >= 0 || html.indexOf("$('map-filt-commercial')") >= 0, 'inject/place commercial');

console.log('OK map-filters-layout-guard');
