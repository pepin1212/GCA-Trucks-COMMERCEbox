/**
 * Garde — ville d’un point GPS et libellé de la petite fenêtre MAP.
 * node v2/tests/map-gps-fenetre-guard.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(ver.build === '2027-01-02-v2-plan-liste-colonnes-014', 'build');
assert(html.indexOf('function isGpsAddressText') >= 0, 'reconnaît un texte GPS');
assert(html.indexOf('Point GPS : ne pas reprendre silencieusement') >= 0, 'GPS sans ville ne reprend pas la fiche');
assert(map.indexOf('api-adresse.data.gouv.fr/reverse/') >= 0, 'recherche inverse BAN');
assert(map.indexOf('function resolveGpsPlaces') >= 0, 'résolution des points GPS');
assert(map.indexOf('Ville du point GPS introuvable') >= 0, 'échec annoncé');
assert(map.indexOf('Adresse de prospection : adresse supplémentaire · point affiché sur la carte') >= 0, 'fenêtre supplémentaire');
assert(map.indexOf('Adresse de prospection : adresse principale · point affiché sur la carte') >= 0, 'fenêtre principale');
assert(map.indexOf('Adresse principale') >= 0, 'adresse principale au-dessus');

function isGps(text) {
  return /^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/.test(String(text || '').trim());
}
assert(isGps('43.296482, 5.369780') === true, 'GPS virgule');
assert(isGps('12 rue test 13400 Aubagne') === false, 'adresse écrite');

console.log('map-gps-fenetre-guard: OK');
