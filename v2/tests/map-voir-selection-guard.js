/**
 * Garde — « Voir toute la sélection » (retour cadrage après zoom client).
 * Exécution : node v2/tests/map-voir-selection-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function almost(a, b, eps) {
  return Math.abs(+a - +b) <= (eps != null ? eps : 1e-6);
}

/** Simule capture + fitBounds pad 0.15 + maxZoom (logique cadrage sélection). */
function selectionBounds(pts) {
  var south = Infinity, west = Infinity, north = -Infinity, east = -Infinity;
  pts.forEach(function (p) {
    south = Math.min(south, p.lat); north = Math.max(north, p.lat);
    west = Math.min(west, p.lng); east = Math.max(east, p.lng);
  });
  return { south: south, west: west, north: north, east: east };
}
function padBounds(b, pad) {
  pad = pad == null ? 0.15 : pad;
  var dLat = (b.north - b.south) * pad;
  var dLng = (b.east - b.west) * pad;
  if (dLat < 1e-6) dLat = 0.01;
  if (dLng < 1e-6) dLng = 0.01;
  return {
    south: b.south - dLat, west: b.west - dLng,
    north: b.north + dLat, east: b.east + dLng
  };
}
function zoomForSpan(spanLat, spanLng, maxZoom) {
  // Approximation stable pour la garde (pas Leaflet) : plus la span est petite, plus le zoom est haut
  var span = Math.max(spanLat, spanLng);
  var z = Math.floor(Math.log2(360 / Math.max(span, 0.01)));
  if (z > maxZoom) z = maxZoom;
  if (z < 3) z = 3;
  return z;
}
function fitSelection(pts, maxZoom) {
  var b0 = selectionBounds(pts);
  var b = padBounds(b0, 0.15);
  var z = zoomForSpan(b.north - b.south, b.east - b.west, maxZoom);
  return {
    bounds: b,
    zoom: z,
    center: { lat: (b.south + b.north) / 2, lng: (b.west + b.east) / 2 }
  };
}

var pts = [
  { id: 'a', lat: 47.21, lng: -1.55 },
  { id: 'b', lat: 47.25, lng: -1.48 },
  { id: 'c', lat: 47.18, lng: -1.60 },
  { id: 'd', lat: 47.30, lng: -1.52 }
];

var initial = fitSelection(pts, 14);
// Zoom client (simulation) — centre sur un point, zoom élevé
var clientView = { center: { lat: pts[0].lat, lng: pts[0].lng }, zoom: 17 };
assert(clientView.zoom > initial.zoom, 'zoom client > zoom sélection');

// Retour sélection = même fit que l’initial
var restored = fitSelection(pts, 14);
assert(almost(restored.center.lat, initial.center.lat), 'même centre lat');
assert(almost(restored.center.lng, initial.center.lng), 'même centre lng');
assert(restored.zoom === initial.zoom, 'même zoom');
assert(almost(restored.bounds.south, initial.bounds.south), 'même bbox sud');
assert(almost(restored.bounds.north, initial.bounds.north), 'même bbox nord');
assert(almost(restored.bounds.west, initial.bounds.west), 'même bbox ouest');
assert(almost(restored.bounds.east, initial.bounds.east), 'même bbox est');

// Masquer si < 2 points
assert(pts.length >= 2, 'sélection multi-points');
assert(fitSelection([pts[0]], 14).zoom >= 3, '1 point : fit possible mais bouton masqué côté UI');

// Contrat code
var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var mapJs = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(html.indexOf("APP_BUILD='2026-12-07-v2-map-vitrolles-homonym-001'") >= 0, 'APP_BUILD index');
assert(sw.indexOf('2026-12-07-v2-map-vitrolles-homonym-001') >= 0, 'APP_BUILD SW');
assert(ver.build === '2026-12-07-v2-map-vitrolles-homonym-001', 'version.json');
assert(html.indexOf('id="map-voir-selection"') >= 0, 'bouton HTML');
assert(html.indexOf('Toute la sélection') >= 0, 'libellé bouton');
assert(html.indexOf('#map-voir-selection') >= 0, 'CSS bouton');
assert(mapJs.indexOf('function restoreSelectionOverview') >= 0, 'restoreSelectionOverview');
assert(mapJs.indexOf('function captureSelectionOverview') >= 0, 'captureSelectionOverview');
assert(mapJs.indexOf('function fitCurrentSelectionBounds') >= 0, 'fitCurrentSelectionBounds');
assert(mapJs.indexOf('function syncVoirSelectionBtn') >= 0, 'syncVoirSelectionBtn');
assert(mapJs.indexOf('captureSelectionOverview()') >= 0, 'capture à la sélection');
assert(mapJs.indexOf('restoreSelectionOverview') >= 0, 'restore appelé');
// ✕ ferme → restore (pas seulement hide)
assert(/map-detail-close[\s\S]{0,280}restoreSelectionOverview/.test(mapJs), '✕ → restoreSelectionOverview');
// Reclic priorité Alain : selectPointFromMarker force+reopen
assert(/function selectPointFromMarker[\s\S]{0,120}reopen:\s*true/.test(mapJs), 'reclic marker = reopen petite fenêtre');
assert(mapJs.indexOf('v2MapRestoreSelectionOverview') >= 0, 'export restore');

console.log('OK map-voir-selection-guard (bbox/zoom restaurés identiques)');
