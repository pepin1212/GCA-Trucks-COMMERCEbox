/**
 * Garde — Forcer MAJ même dirty / RO / erreur sync ; données IDB conservées.
 * node v2/tests/force-update-ro-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var repo = path.join(root, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

var BUILD = '2026-12-09-v2-force-update-ro-001';
var CACHE = 'daf-commercebox-v2-force-update-ro-2026-12-09-001';

assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(ver.build === BUILD && ver.cache === CACHE, 'version.json');

assert(html.indexOf('__dafAllowUnloadForUpdate') >= 0, 'allow unload flag');
assert(html.indexOf('v2CloudPauseForAppUpdate') >= 0, 'pause sync before update');
assert(html.indexOf("if(window.__dafAllowUnloadForUpdate) return;") >= 0
  || html.indexOf('__dafAllowUnloadForUpdate') >= 0 && html.indexOf('beforeunload') >= 0,
  'beforeunload respecte allow unload');

assert(html.indexOf('Ne PAS location.reload() seul') >= 0
  || html.indexOf('dafManualForceUpdate({fromBanner:true') >= 0,
  'banner appelle force update réel');

assert(html.indexOf('Fonctionne même en lecture seule') >= 0, 'UI Plus explique RO OK');
assert(html.indexOf('Tes données locales (JSON restauré) sont conservées') >= 0, 'modal dirty note');
assert(html.indexOf('fetch(\'./version.json?t=\'') >= 0
  || html.indexOf('fetch("./version.json?t="') >= 0
  || /dafManualForceUpdate[\s\S]{0,800}?version\.json/.test(html),
  'manual force lit version.json distant');

assert(!/function dafShowUpdateBanner[\s\S]{0,600}?location\.reload\(\)/.test(html)
  || html.indexOf('dafManualForceUpdate({fromBanner') >= 0,
  'plus de reload nu comme chemin principal banner');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('v2-force-update-ro-001') < 0, 'V1 intacte');

console.log('OK force-update-ro-guard ' + BUILD);
