/**
 * Garde anti-régression — Adresse de prospection + épingles MAP.
 * Exécution : node v2/tests/prospection-pins-guard.js
 *
 * Couvre :
 * 1) absence de valeur = OUI (fail-open)
 * 2) NON explicite masque
 * 3) notify prospection ne doit PAS utiliser kinds address/client (sinon wipe geoCache)
 * 4) SVG épingle a des dimensions px explicites
 */
'use strict';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function isAdresseProspectionOui(val) {
  if (val === true || val === 1) return true;
  if (val === false || val === 0) return false;
  if (val == null) return true;
  var s = String(val).trim().toLowerCase();
  if (!s) return true;
  if (s === 'oui' || s === 'yes' || s === 'true' || s === 'on' || s === '1') return true;
  if (s === 'non' || s === 'no' || s === '0' || s === 'false' || s === 'off') return false;
  return true;
}

function getSiteAdresseProspectionFromMap(map, sk) {
  if (!sk) return true;
  if (!map || typeof map !== 'object' || Array.isArray(map)) return true;
  if (!Object.prototype.hasOwnProperty.call(map, sk)) return true;
  return isAdresseProspectionOui(map[sk]);
}

function collectVisible(clients, prospMap) {
  var out = [];
  for (var i = 0; i < clients.length; i++) {
    var c = clients[i];
    var sk = c.sk;
    if (getSiteAdresseProspectionFromMap(prospMap, sk)) out.push(c);
  }
  return out;
}

function pinSvgHtml(color, w, h) {
  var fill = /^#[0-9a-fA-F]{3,8}$/.test(String(color || '')) ? color : '#3ab87a';
  return '<div class="map-pin-wrap" style="width:' + w + 'px;height:' + h + 'px;">'
    + '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 26 38">'
    + '<path d="M13 0C5.8 0 0 5.8 0 13c0 9.8 13 25 13 25S26 22.8 26 13C26 5.8 20.2 0 13 0z" fill="' + fill + '"/>'
    + '<circle cx="13" cy="13" r="5.2" fill="#fff"/>'
    + '</svg></div>';
}

/** Simule la règle notify : kinds prospection ne doivent pas invalider le geo. */
function notifyWouldInvalidateGeo(kinds) {
  kinds = kinds || [];
  return kinds.indexOf('address') >= 0 || kinds.indexOf('delete') >= 0 || kinds.indexOf('extra') >= 0;
}

var clients = [
  { sk: 'a', nom: 'A' },
  { sk: 'b', nom: 'B' },
  { sk: 'c', nom: 'C' }
];

// 1) absence / vide / tableau → tous visibles
assert(collectVisible(clients, null).length === 3, 'null map → 3');
assert(collectVisible(clients, undefined).length === 3, 'undefined map → 3');
assert(collectVisible(clients, {}).length === 3, 'empty map → 3');
assert(collectVisible(clients, []).length === 3, 'array map → 3');
assert(isAdresseProspectionOui(undefined) === true, 'undef = OUI');
assert(isAdresseProspectionOui(null) === true, 'null = OUI');
assert(isAdresseProspectionOui('') === true, 'empty = OUI');
assert(isAdresseProspectionOui('OUI') === true, 'OUI string');
assert(isAdresseProspectionOui('weird') === true, 'unknown = OUI fail-open');

// 2) NON explicite
assert(isAdresseProspectionOui(false) === false, 'false = NON');
assert(isAdresseProspectionOui('NON') === false, 'NON string');
var half = collectVisible(clients, { b: false });
assert(half.length === 2, 'one NON → 2 left');
assert(half.every(function (c) { return c.sk !== 'b'; }), 'b filtered');
assert(collectVisible(clients, { a: false, b: false, c: false }).length === 0, 'all NON → 0');

// 3) notify kinds
assert(notifyWouldInvalidateGeo(['prospection']) === false, 'prospection must not wipe geo');
assert(notifyWouldInvalidateGeo(['client', 'address']) === true, 'legacy address wipes geo');
assert(notifyWouldInvalidateGeo(['visit']) === false, 'visit ok');

// 4) SVG pin dimensions
var svg = pinSvgHtml('#4a90d9', 26, 38);
assert(/width="26"/.test(svg) && /height="38"/.test(svg), 'explicit px on svg');
assert(/map-pin-wrap/.test(svg) && /<path /.test(svg), 'teardrop path present');
assert(/fill="#4a90d9"/.test(svg), 'color applied');
assert(/fill="#3ab87a"/.test(pinSvgHtml('var(--green)', 26, 38)), 'bad color → fallback');

console.log('prospection-pins-guard: OK');
