/**
 * Garde — clic liste MAP ouvre le point réellement affiché.
 * node v2/tests/map-liste-fenetre-guard.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }

var root = path.join(__dirname, '..');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(ver.build === '2027-01-01-v2-map-toute-selection-008', 'build');
assert(map.indexOf('function displayedPointKeyForSite') >= 0, 'clé du point affiché');
assert(/function selectClientFromSheet\(sk\) \{[\s\S]*?displayedPointKeyForSite\(sk\)/.test(map), 'clic liste utilise le point affiché');
assert(map.indexOf("raw.indexOf('extra:') === 0") >= 0, 'selectPoint garde une clé extra:');
assert(map.indexOf('function siteKeyFromPointKey') >= 0, 'clé site depuis extra:');
assert(html.indexOf("replace(/^extra:/") >= 0, 'liste reconnaît une sélection extra:');

function siteKeyFromPointKey(key) {
  key = String(key || '');
  if (key.indexOf('site:') === 0) return key.slice(5);
  if (key.indexOf('extra:') === 0) {
    var rest = key.slice(6);
    var cut = rest.lastIndexOf(':');
    return cut >= 0 ? rest.slice(0, cut) : rest;
  }
  return key;
}
function displayed(sk, choice) {
  sk = siteKeyFromPointKey(sk);
  if (choice && choice.kind === 'extra' && choice.extraIdx != null) return 'extra:' + sk + ':' + choice.extraIdx;
  if (choice && choice.kind === 'none') return '';
  return 'site:' + sk;
}
assert(displayed('ABC|1', { kind: 'main' }) === 'site:ABC|1', 'principale → site:');
assert(displayed('ABC|1', { kind: 'extra', extraIdx: 0 }) === 'extra:ABC|1:0', 'supplémentaire → extra:');
assert(siteKeyFromPointKey('extra:ABC|1:0') === 'ABC|1', 'extra → clé site');
assert(displayed('site:ABC|1', { kind: 'extra', extraIdx: 2 }) === 'extra:ABC|1:2', 'clé site déjà préfixée');

console.log('map-liste-fenetre-guard: OK');
