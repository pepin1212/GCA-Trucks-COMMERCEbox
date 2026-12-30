/**
 * Garde — connexion sur un nouvel appareil : reprise de main, pas de refus.
 * node v2/tests/device-switch-guard.js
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
var BUILD = '2026-12-30-v2-device-switch-001';
var CACHE = 'daf-commercebox-v2-device-switch-2026-12-30-001';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');

var after = html.match(/function afterAuth\(\)\{[\s\S]*?\n  function wireImport/);
assert(after, 'afterAuth');
assert(after[0].indexOf('claimDeviceLock(s.access_token, uid, true)') >= 0, 'connexion reprend la main');
assert(after[0].indexOf('claimDeviceLock(s.access_token, uid, false)') < 0, 'connexion ne refuse plus');
assert(after[0].indexOf('continueAfterLock({afterTakeover: !!res.takeover})') >= 0, 'recharge cloud après reprise');
assert(html.indexOf('Cet appareil a pris la main. L’autre session va se fermer.') >= 0, 'message reprise');
assert(html.indexOf('Session reprise ailleurs') >= 0, 'ancien appareil prévenu');
assert(html.indexOf('function handleSessionStolen') >= 0, 'éjection conservée');
assert(html.indexOf('id="suppr-immat-card"') >= 0, 'suppression immat conservée');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('claimDeviceLock') < 0, 'V1 sans verrou V2');
assert(v1.indexOf('device-switch') < 0, 'V1 intacte');
console.log('OK device-switch-guard ' + BUILD);
