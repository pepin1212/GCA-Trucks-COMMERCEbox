/**
 * Garde — option Rayon « Hors 13 » (hors Bouches-du-Rhône).
 * Exécution : node v2/tests/map-hors-13-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function deptCodeFromClient(c) {
  if (!c) return null;
  var raw = String(c.departement || c.dept || c.codeDepartement || c.departementCode || '').trim().toUpperCase();
  if (/^(2A|2B)$/.test(raw)) return raw;
  if (/^\d{2,3}$/.test(raw)) {
    if (raw.indexOf('97') === 0 && raw.length >= 3) return raw.slice(0, 3);
    return raw.slice(0, 2);
  }
  var cp = String(c.cp || c.codePostal || '').replace(/\s/g, '');
  if (cp.length < 2) return null;
  if (/^97[1-8]/.test(cp) || /^98\d/.test(cp)) return cp.slice(0, 3);
  if (cp.indexOf('20') === 0) {
    var pref = cp.slice(0, 3);
    if (pref === '200' || pref === '201') return '2A';
    if (pref === '202' || pref === '206') return '2B';
    return '2A';
  }
  return cp.slice(0, 2);
}

function deptIs13(code) {
  return !!(code && String(code) === '13');
}

function pointInLngLatRing(lng, lat, ring) {
  if (!ring || ring.length < 3) return false;
  var inside = false;
  for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    var xi = +ring[i][0], yi = +ring[i][1];
    var xj = +ring[j][0], yj = +ring[j][1];
    var intersect = ((yi > lat) !== (yj > lat))
      && (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInDeptGeometry(lng, lat, geom) {
  if (!geom || lat == null || lng == null) return false;
  var polys = geom.type === 'Polygon' ? [geom.coordinates]
    : (geom.type === 'MultiPolygon' ? geom.coordinates : []);
  for (var p = 0; p < polys.length; p++) {
    var rings = polys[p];
    if (!rings || !rings.length) continue;
    if (!pointInLngLatRing(lng, lat, rings[0])) continue;
    var inHole = false;
    for (var h = 1; h < rings.length; h++) {
      if (pointInLngLatRing(lng, lat, rings[h])) { inHole = true; break; }
    }
    if (!inHole) return true;
  }
  return false;
}

function clientInDept13(c, geom) {
  var dept = deptCodeFromClient(c);
  if (dept) return deptIs13(dept);
  if (c.lat == null || c.lng == null || !geom) return null;
  return pointInDeptGeometry(c.lng, c.lat, geom) ? true : false;
}

function clientIsHors13(c, geom) {
  return clientInDept13(c, geom) === false;
}

function filterHors13(clients, geom) {
  return clients.filter(function (c) { return clientIsHors13(c, geom); });
}

var root = path.join(__dirname, '..');
var geoPath = path.join(root, 'data', 'departements-1000m.geojson');
assert(fs.existsSync(geoPath), 'geojson départements présent');
var fc = JSON.parse(fs.readFileSync(geoPath, 'utf8'));
var feat13 = (fc.features || []).find(function (f) {
  return f && f.properties && String(f.properties.code) === '13';
});
assert(!!feat13 && !!feat13.geometry, 'feature département 13');
var geom13 = feat13.geometry;

var clients = [
  { id: 'marseille', cp: '13001', lat: 43.2965, lng: 5.3698 },
  { id: 'aix', cp: '13100', lat: 43.5297, lng: 5.4474 },
  { id: 'salon', departement: '13', lat: 43.6400, lng: 5.0970 },
  { id: 'toulon', cp: '83000', lat: 43.1242, lng: 5.9280 },
  { id: 'nice', cp: '06000', lat: 43.7102, lng: 7.2620 },
  { id: 'lyon', cp: '69001', lat: 45.7640, lng: 4.8357 },
  { id: 'paris', cp: '75001', lat: 48.8566, lng: 2.3522 },
  { id: 'ajaccio', cp: '20000', lat: 41.9267, lng: 8.7369 },
  { id: 'bastia', cp: '20200', lat: 42.6973, lng: 9.4509 },
  { id: 'fort_de_france', cp: '97200', lat: 14.6037, lng: -61.0690 },
  { id: 'nocp_in13', lat: 43.40, lng: 5.45 }, // intérieur simplifié (pas Vieux-Port)
  { id: 'nocp_out', lat: 45.75, lng: 4.85 },
  { id: 'noloc', nom: 'Sans adresse' }
];

var shown = filterHors13(clients, geom13);
var shownIds = shown.map(function (c) { return c.id; });

assert(!shownIds.some(function (id) {
  return id === 'marseille' || id === 'aix' || id === 'salon' || id === 'nocp_in13';
}), 'aucun client du 13 affiché');
assert(['toulon', 'nice', 'lyon', 'paris', 'ajaccio', 'bastia', 'fort_de_france', 'nocp_out']
  .every(function (id) { return shownIds.indexOf(id) >= 0; }), 'tous les clients hors 13 affichés');
assert(shownIds.indexOf('noloc') < 0, 'sans localisation fiable exclu');
assert(clientInDept13({ id: 'noloc' }, geom13) === null, 'noloc → null');
assert(deptCodeFromClient({ cp: '13001' }) === '13', 'CP Marseille → 13');
assert(deptCodeFromClient({ cp: '20000' }) === '2A', 'CP Corse 20000 → 2A');
assert(deptCodeFromClient({ cp: '20200' }) === '2B', 'CP Corse 20200 → 2B');
assert(deptCodeFromClient({ cp: '97200' }) === '972', 'CP DOM → 972');
assert(deptIs13('13') && !deptIs13('83') && !deptIs13('06'), 'deptIs13 strict');

// Fallback polygone (geojson ~1000 m) : intérieur fiable + limite hors 13
assert(pointInDeptGeometry(5.45, 43.40, geom13) === true, 'intérieur 13 via polygone');
assert(pointInDeptGeometry(5.9280, 43.1242, geom13) === false, 'Toulon hors polygone 13');
assert(clientInDept13({ id: 'mrs_cp', cp: '13008', lat: 43.2965, lng: 5.3698 }, geom13) === true,
  'CP prioritaire même si coords côtières hors polygone simplifié');

function chipLabel(mode, km) {
  if (mode === 'hors_13') return 'Rayon · Hors 13';
  return 'Rayon · ' + km + ' km';
}
assert(chipLabel('hors_13', 0) === 'Rayon · Hors 13', 'chip Hors 13');
assert(chipLabel('within', 10) === 'Rayon · 10 km', 'chip 10 km');

var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var mapJs = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(html.indexOf("APP_BUILD='2026-12-08-v2-revue-complete-001'") >= 0, 'APP_BUILD index');
assert(sw.indexOf('2026-12-08-v2-revue-complete-001') >= 0, 'APP_BUILD SW');
assert(ver.build === '2026-12-08-v2-revue-complete-001', 'version.json build');
assert(typeof ver.cache === 'string' && ver.cache.indexOf('daf-commercebox-v2-') === 0, 'version.json cache');

assert(mapJs.indexOf("mode: 'hors_13'") >= 0 && mapJs.indexOf("label: 'Hors 13'") >= 0, 'option Hors 13 dans RADIUS_KM_OPTS');
assert(mapJs.indexOf("50 km et +") < 0 && mapJs.indexOf("mode: 'beyond'") < 0, 'option 50+ / beyond retirée');
assert(mapJs.indexOf('Hors PACA') < 0 && mapJs.indexOf('hors_paca') >= 0, 'libellé PACA absent ; migration hors_paca OK');
assert(html.indexOf('Hors PACA') < 0, 'index sans Hors PACA');
assert(html.indexOf('Hors 13') >= 0, 'index libellé Hors 13');
assert(mapJs.indexOf("Rayon · Hors 13") >= 0, 'chip label Hors 13');
assert(mapJs.indexOf('function isHors13Mode') >= 0, 'isHors13Mode');
assert(mapJs.indexOf('function clientIsHors13') >= 0, 'clientIsHors13');
assert(mapJs.indexOf('function ensureDept13Geom') >= 0, 'ensureDept13Geom');
assert(mapJs.indexOf('departements-1000m.geojson') >= 0, 'charge geojson départements');
assert(mapJs.indexOf("radiusMode === 'beyond'") >= 0 && mapJs.indexOf("radiusMode === '50plus'") >= 0, 'migration douce 50plus/beyond');
assert(mapJs.indexOf("radiusMode === 'hors_paca'") >= 0, 'migration douce hors_paca → hors_13');
assert(mapJs.indexOf('fitHors13Bounds') >= 0, 'cadrage Hors 13');
assert(mapJs.indexOf('map-radius-opt-wide') >= 0, 'classe wide');
assert(html.indexOf('map-radius-opt-wide') >= 0, 'CSS wide');
assert(mapJs.indexOf('data-radius-mode') >= 0, 'data-radius-mode');

console.log('OK map-hors-13-guard (' + shown.length + ' hors 13 / ' + clients.length + ' fixtures)');
