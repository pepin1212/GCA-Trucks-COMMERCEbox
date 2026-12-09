/**
 * Garde — preuve build + repair.html + ?repair=1 + erreur mémorisée explicite.
 * node v2/tests/repair-diag-guard.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }
var root = path.join(__dirname, '..');
var repo = path.join(root, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
var repair = fs.readFileSync(path.join(root, 'repair.html'), 'utf8');
var BUILD = '2026-12-09-v2-repair-diag-001';
var CACHE = 'daf-commercebox-v2-repair-diag-2026-12-09-001';
assert(ver.build === BUILD && ver.cache === CACHE, 'version');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(sw.indexOf('repair.html') >= 0 || /repair\\.html/.test(sw), 'SW network-first repair.html');
assert(html.indexOf('Preuve build') >= 0, 'preuve build UI');
assert(html.indexOf('mémorisée — peut être ancienne') >= 0 || html.indexOf('(mémorisée') >= 0, 'erreur mémorisée');
assert(html.indexOf('window.v2CloudDiagSnapshot') >= 0, 'diag snapshot');
assert(html.indexOf('window.v2CloudClearLastError') >= 0, 'clear last error');
assert(html.indexOf('scheduleRepairFromUrl') >= 0 && html.indexOf('repair=1') >= 0, '?repair=1');
assert(repair.indexOf('version.json') >= 0 && repair.indexOf('daf_v2_cloud_last_error') >= 0, 'repair.html diag');
assert(repair.indexOf('repair=1') >= 0, 'repair.html ouvre ?repair=1');
assert(repair.indexOf('v2CloudDiagSnapshot') >= 0, 'console recipe');
var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('repair-diag-001') < 0, 'V1 intacte');
console.log('OK repair-diag-guard ' + BUILD);
