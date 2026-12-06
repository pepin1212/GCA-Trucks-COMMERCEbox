/**
 * Garde — option Rayon « 50 km et + » (anneau distance ≥ 50 km).
 * Exécution : node v2/tests/map-radius-50plus-guard.js
 */
'use strict';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function haversineKm(lat1, lng1, lat2, lng2) {
  var R = 6371;
  var toRad = Math.PI / 180;
  var dLat = (lat2 - lat1) * toRad;
  var dLng = (lng2 - lng1) * toRad;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad)
    * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

function distMatchesRadius(dKm, km, mode) {
  if (!isFinite(dKm) || dKm < 0 || !isFinite(km) || km <= 0) return false;
  if (mode === 'beyond') return dKm >= km;
  return dKm <= km;
}

function filterClients(clients, origin, km, mode) {
  return clients.filter(function (c) {
    if (c.lat == null || c.lng == null) return false; // sans coords = exclus
    var d = haversineKm(origin.lat, origin.lng, c.lat, c.lng);
    c._d = d;
    return distMatchesRadius(d, km, mode);
  });
}

var origin = { lat: 43.175, lng: 5.608 }; // La Ciotat
var clients = [
  { id: 'near5', lat: 43.20, lng: 5.62 },     // ~3 km
  { id: 'near20', lat: 43.30, lng: 5.70 },    // ~20 km
  { id: 'near45', lat: 43.50, lng: 5.90 },    // ~45 km
  { id: 'at50', lat: 43.55, lng: 6.05 },      // ~50+ km
  { id: 'far80', lat: 43.80, lng: 6.40 },     // ~90 km
  { id: 'far200', lat: 45.0, lng: 5.0 },      // loin
  { id: 'nocoords', lat: null, lng: null }
];

// Annotate exact distances
clients.forEach(function (c) {
  if (c.lat != null) c._d = haversineKm(origin.lat, origin.lng, c.lat, c.lng);
});

var within50 = filterClients(clients, origin, 50, 'within');
assert(within50.every(function (c) { return c._d <= 50; }), 'within: tous ≤ 50');
assert(within50.some(function (c) { return c.id === 'near5'; }), 'within: proche inclus');
assert(!within50.some(function (c) { return c.id === 'far80'; }), 'within: loin exclu');
assert(!within50.some(function (c) { return c.id === 'nocoords'; }), 'within: sans coords exclu');

var beyond50 = filterClients(clients, origin, 50, 'beyond');
assert(beyond50.length > 0, 'beyond: au moins 1 client');
assert(beyond50.every(function (c) { return c._d >= 50; }), 'beyond: tous ≥ 50 km');
assert(!beyond50.some(function (c) { return c._d < 50; }), 'beyond: aucun client < 50 km affiché');
assert(!beyond50.some(function (c) { return c.id === 'near5' || c.id === 'near20' || c.id === 'near45'; }), 'beyond: proches exclus');
assert(beyond50.some(function (c) { return c.id === 'far80' || c.id === 'far200' || c.id === 'at50'; }), 'beyond: loin inclus');
assert(!beyond50.some(function (c) { return c.id === 'nocoords'; }), 'beyond: sans coords exclu');

// Chip / labels
function chipLabel(km, mode) {
  if (mode === 'beyond') return 'Rayon · ' + km + ' km et +';
  return 'Rayon · ' + km + ' km';
}
assert(chipLabel(50, 'beyond') === 'Rayon · 50 km et +', 'chip 50+');
assert(chipLabel(10, 'within') === 'Rayon · 10 km', 'chip 10');

// DOM / contrat code
var fs = require('fs');
var path = require('path');
var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var mapJs = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(html.indexOf("APP_BUILD='2026-12-06-v2-radius-50plus-001'") >= 0, 'APP_BUILD index');
assert(sw.indexOf('2026-12-06-v2-radius-50plus-001') >= 0, 'APP_BUILD SW');
assert(ver.build === '2026-12-06-v2-radius-50plus-001', 'version.json');

assert(mapJs.indexOf("radiusMode: 'within'") >= 0, 'MAP_STATE.radiusMode');
assert(mapJs.indexOf("mode: 'beyond'") >= 0 && mapJs.indexOf("50 km et +") >= 0, 'option beyond dans RADIUS_KM_OPTS');
assert(mapJs.indexOf('function isRadiusBeyond') >= 0, 'isRadiusBeyond');
assert(mapJs.indexOf('function distMatchesRadius') >= 0, 'distMatchesRadius');
assert(mapJs.indexOf('radiusMode') >= 0 && mapJs.indexOf("radiusMode: MAP_STATE.radiusMode") >= 0, 'persist radiusMode');
assert(mapJs.indexOf('map-radius-opt-wide') >= 0, 'classe wide 50+');
assert(html.indexOf('map-radius-opt-wide') >= 0, 'CSS wide');
assert(mapJs.indexOf("data-radius-mode") >= 0, 'data-radius-mode dans popover');

console.log('OK map-radius-50plus-guard');
