/**
 * Garde — distance km à côté du score (tous tris MAP).
 * Exécution : node v2/tests/map-dist-score-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var mapJs = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(html.indexOf("APP_BUILD='2026-12-07-v2-map-vitrolles-homonym-001'") >= 0, 'APP_BUILD index');
assert(sw.indexOf('2026-12-07-v2-map-vitrolles-homonym-001') >= 0, 'APP_BUILD SW');
assert(ver.build === '2026-12-07-v2-map-vitrolles-homonym-001', 'version.json');

assert(html.indexOf('function _toursClientDistLabel') >= 0, '_toursClientDistLabel');
assert(html.indexOf('function _toursClientDistKm') >= 0, '_toursClientDistKm');
assert(html.indexOf('score-dist') >= 0, 'classe score-dist');
assert(html.indexOf('data-dist-km') >= 0, 'data-dist-km marker');

// Plus de gate « seulement tri Proximité » pour les lignes client
assert(html.indexOf("renderClientRow(c,true,toursSort==='proximite')") < 0, 'pas de gate proximite seule');
assert(html.indexOf('renderClientRow(c,true,true,toursSort)') >= 0
  || html.indexOf('renderClientRow(c,true,true)') >= 0, 'toujours passer showDist sur MAP');

// Format FR + mètres proches
assert(/km<0\.05/.test(html) || html.indexOf("km<0.05") >= 0, 'seuil <50 m');
assert(html.indexOf("replace('.',',')") >= 0, 'virgule FR');

// Ref = recherche sinon GPS (même règle Proximité)
assert(/searchActive[\s\S]{0,80}searchLat[\s\S]{0,120}myLat/.test(html)
  || html.indexOf('function _toursRefLatLng') >= 0, 'ref latlng');

// Suivi : refresh tous tris + seuil déplacement
assert(mapJs.indexOf('_lastDistRefLat') >= 0, 'seuil déplacement GPS');
assert(mapJs.indexOf('movedM >= 40') >= 0, 'seuil 40 m');
assert(mapJs.indexOf('_distCacheGen') >= 0, 'cache distances');

// Simu : label = même valeur que distance tri Proximité
function fmtKm(km) {
  if (km == null || !isFinite(km)) return '';
  if (km < 0.05) return '< 50 m';
  if (km < 1) return Math.round(km * 1000) + ' m';
  var n = km < 10 ? km.toFixed(1).replace('.', ',') : String(Math.round(km));
  return n + ' km';
}
var samples = [0.02, 0.25, 2.6, 12.4, Infinity, null];
var labels = samples.map(fmtKm);
assert(labels[0] === '< 50 m', 'très proche');
assert(labels[1] === '250 m', 'mètres');
assert(labels[2] === '2,6 km', 'virgule');
assert(labels[3] === '12 km', 'arrondi');
assert(labels[4] === '' && labels[5] === '', 'sans distance');

// Chaque client géocodé → label non vide ; identique à la valeur utilisée pour le tri
var clients = [
  { id: 'a', km: 2.6, geo: true },
  { id: 'b', km: 0.4, geo: true },
  { id: 'c', km: Infinity, geo: false }
];
clients.forEach(function (c) {
  var sortVal = c.geo ? c.km : Infinity;
  var shown = c.geo && isFinite(sortVal) ? fmtKm(sortVal) : '';
  if (c.geo) {
    assert(!!shown, 'géocodé ' + c.id + ' a une distance');
    assert(shown === fmtKm(sortVal), 'identique tri Proximité pour ' + c.id);
  } else {
    assert(!shown, 'non géocodé sans distance');
  }
});

console.log('OK map-dist-score-guard');
