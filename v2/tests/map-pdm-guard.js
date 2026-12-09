'use strict';
var fs = require('fs');
var path = require('path');
function assert(cond, msg) { if (!cond) throw new Error('FAIL: ' + msg); }
var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
assert(/autofill-ambigus|autofill-toutes-fiches|promote-atomicity|autofill-introuvables|repair-diag|repair-cloud-integrity|fix-boot-cloud-err|fix-r1725/.test(ver.build), 'build');
assert(html.indexOf('map-btn-pdm') < 0, 'PDM UI retirée');
assert(map.indexOf('pdmOn') < 0 && map.indexOf('enablePdmMode') < 0, 'PDM JS retiré');
console.log('OK map-pdm-guard (PDM absent) ' + ver.build);
