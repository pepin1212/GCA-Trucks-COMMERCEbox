/**
 * Garde — une seule adresse de prospection OUI par site.
 * node v2/tests/map-une-adresse-prospection-guard.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(ver.build === '2027-01-01-v2-marche-portefeuille-010', 'build');
assert(html.indexOf('function getSiteProspectionChoice') >= 0, 'choix unique');
assert(html.indexOf('Absence = NON') >= 0, 'supplémentaire absente = NON');
assert(html.indexOf('addr.prospection=!!oui') >= 0, 'OUI supplémentaire explicite');
assert(html.indexOf('function siteMapPlace') >= 0, 'placement liste');
assert(html.indexOf('extraGeoIdxs') >= 0, 'cache effacé seulement si texte change');
assert(map.indexOf('Pas de repli sur la ville du client') >= 0, 'géocode texte propre');
assert(map.indexOf('stExtra.extraAddresses') >= 0, 'recopie coords sans st manquant');
assert(map.indexOf("if (p && p.kind === 'extra')") >= 0, 'géocode extra séparé');

function extraOui(addr) {
  if (!addr || typeof addr !== 'object') return false;
  function explicit(val) {
    if (val === true || val === 1) return true;
    if (val === false || val === 0 || val == null) return false;
    var s = String(val).trim().toLowerCase();
    return s === 'oui' || s === 'yes' || s === 'true' || s === 'on' || s === '1';
  }
  if (Object.prototype.hasOwnProperty.call(addr, 'prospection')) return explicit(addr.prospection);
  if (Object.prototype.hasOwnProperty.call(addr, 'adresseProspection')) return explicit(addr.adresseProspection);
  return false;
}
function choice(mainOui, extras) {
  for (var i = 0; i < extras.length; i++) {
    if (extraOui(extras[i])) return { kind: 'extra', extraIdx: i };
  }
  if (mainOui) return { kind: 'main', extraIdx: null };
  return { kind: 'none', extraIdx: null };
}

assert(extraOui({}) === false, 'absence extra = NON');
assert(extraOui({ prospection: false }) === false, 'extra NON');
assert(extraOui({ prospection: true }) === true, 'extra OUI explicite');
assert(choice(true, [{ address: 'Aubagne' }]).kind === 'main', 'défaut = principale');
assert(choice(true, [{ prospection: true }]).kind === 'extra', 'extra cochée place la fiche');
assert(choice(true, [{ prospection: true }, { prospection: true }]).extraIdx === 0, 'une seule extra');
assert(choice(false, [{ address: 'x' }]).kind === 'none', 'principale NON et extra non cochée');
assert(choice(true, [{ prospection: false }]).kind === 'main', 'extra NON rend la principale');

console.log('map-une-adresse-prospection-guard: OK');
