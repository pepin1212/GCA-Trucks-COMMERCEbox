/**
 * Garde — filtre type ne masque plus les pins (retour pré-#111).
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(cond, msg) { if (!cond) throw new Error('FAIL: ' + msg); }
var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
assert(
  ver.build.indexOf('repair-diag') >= 0
    || ver.build.indexOf('repair-cloud-integrity') >= 0
    || ver.build.indexOf('fix-boot-cloud-err') >= 0
    || ver.build.indexOf('fix-r1725') >= 0,
  'build'
);
assert(map.indexOf("|t:' + ((typeof GF === 'object' && GF.toursTypeFilter)") < 0, 'pas de clé pin |t:');
assert(!/function passesUnifiedMapClient\(c\)\{[\s\S]{0,1200}?toursTypeFilter[\s\S]{0,400}?getVehiclesForCalc/.test(html),
  'passesUnified sans type véhicules');
console.log('OK map-type-guard (pins non masqués par type) ' + ver.build);
