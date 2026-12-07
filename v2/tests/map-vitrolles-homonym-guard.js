/**
 * Garde — homonymes de communes (Vitrolles 05 vs 13, etc.).
 * Toujours contraindre par CP / département / INSEE.
 * Exécution : node v2/tests/map-vitrolles-homonym-guard.js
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
assert(ver.build === BUILD, 'version.json');
assert(sw.indexOf('daf-commercebox-v2-map-vitrolles-homonym-2026-12-07-001') >= 0, 'SW CACHE');

assert(map.indexOf('daf_v2_map_contours_v5') >= 0, 'cache contours v5');
assert(map.indexOf('function pickBestCommuneCandidate') >= 0, 'pickBestCommuneCandidate');
assert(map.indexOf('function deptCodeFromCp') >= 0, 'deptCodeFromCp');
assert(map.indexOf('codeDepartement=') >= 0, 'API contrainte département');
assert(map.indexOf('banFeatureMatchesDept') >= 0, 'filtre BAN département');
assert(map.indexOf("postcode=") >= 0 || map.indexOf("'&postcode='") >= 0, 'BAN postcode');
assert(map.indexOf('geocodeQuery(q, { postcode:') >= 0 || map.indexOf('geocodeQuery(q, {') >= 0, 'geocodeOne passe dept');
assert(html.indexOf('resolveVilleFromBan') >= 0 && html.indexOf('limit=5') >= 0, 'resolveVilleFromBan contraint');

// --- Unité : classement Vitrolles ---
function deptCodeFromCp(cp) {
  var cp5 = String(cp || '').replace(/\s/g, '').slice(0, 5);
  if (cp5.length < 2) return null;
  if (/^97[1-8]/.test(cp5) || /^98\d/.test(cp5)) return cp5.slice(0, 3);
  return cp5.slice(0, 2);
}
function communeDeptOf(c) {
  if (!c) return null;
  var d = String(c.codeDepartement || c.dept || '').trim().toUpperCase();
  if (d) return d;
  var code = String(c.code || '').trim();
  if (code.length >= 2) return code.slice(0, 2);
  return null;
}
function contourNormName(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[''`´]/g, '').replace(/[-–—_/]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
}
function pickBestCommuneCandidate(arr, opts) {
  opts = opts || {};
  arr = Array.isArray(arr) ? arr.filter(Boolean) : [];
  if (!arr.length) return null;
  var want = contourNormName(opts.nom || '');
  var cp5 = String(opts.cp || '').replace(/\s/g, '').slice(0, 5);
  var dept = String(opts.dept || deptCodeFromCp(cp5) || '').toUpperCase() || null;
  function inDept(c) {
    if (!dept) return true;
    var d = communeDeptOf(c);
    if (d && d === dept) return true;
    var cps = c.codesPostaux || [];
    for (var i = 0; i < cps.length; i++) if (deptCodeFromCp(cps[i]) === dept) return true;
    return false;
  }
  function exactName(c) { return want && contourNormName(c.nom) === want; }
  function hasCp(c) {
    if (!cp5 || cp5.length !== 5) return false;
    return (c.codesPostaux || []).indexOf(cp5) >= 0;
  }
  var i;
  if (cp5.length === 5) for (i = 0; i < arr.length; i++) if (hasCp(arr[i])) return arr[i];
  var pool = dept ? arr.filter(inDept) : arr.slice();
  if (!pool.length) pool = arr.slice();
  for (i = 0; i < pool.length; i++) if (exactName(pool[i])) return pool[i];
  return pool[0] || arr[0] || null;
}

var vitrollesApi = [
  { nom: 'Vitrolles', code: '05184', codeDepartement: '05', codesPostaux: ['05110'] },
  { nom: 'Vitrolles', code: '13117', codeDepartement: '13', codesPostaux: ['13127'] },
  { nom: 'Vitrolles-en-Lubéron', code: '84151', codeDepartement: '84', codesPostaux: ['84240'] }
];

// Sans contrainte : API classe 05 en premier — comportement à NE PAS reproduire côté app
assert(vitrollesApi[0].code === '05184', 'fixture API ordre 05 first');

// Avec CP 13127 → 13117
assert(pickBestCommuneCandidate(vitrollesApi, { nom: 'Vitrolles', cp: '13127' }).code === '13117', 'CP 13127 → 13117');
// CEDEX 13741 → dept 13 → 13117
assert(deptCodeFromCp('13741') === '13', 'CEDEX 13741 → dept 13');
assert(pickBestCommuneCandidate(vitrollesApi, { nom: 'Vitrolles', cp: '13741', dept: '13' }).code === '13117', 'CEDEX 13741+dept → 13117');
// Dept seul
assert(pickBestCommuneCandidate(vitrollesApi, { nom: 'Vitrolles', dept: '13' }).code === '13117', 'dept 13 → 13117');
assert(pickBestCommuneCandidate(vitrollesApi, { nom: 'Vitrolles', dept: '05' }).code === '05184', 'dept 05 → 05184');

// Homonyme Saint-Martin (extrait)
var saints = [
  { nom: 'Saint-Martin-de-Crau', code: '13097', codeDepartement: '13', codesPostaux: ['13310'] },
  { nom: 'Saint-Martin', code: '67261', codeDepartement: '67', codesPostaux: ['67350'] }
];
assert(pickBestCommuneCandidate(saints, { nom: 'Saint-Martin-de-Crau', cp: '13310' }).code === '13097', 'St-Martin-de-Crau');
assert(pickBestCommuneCandidate(saints, { nom: 'Saint-Martin', dept: '67' }).code === '67261', 'St-Martin 67');

console.log('OK map-vitrolles-homonym-guard');
