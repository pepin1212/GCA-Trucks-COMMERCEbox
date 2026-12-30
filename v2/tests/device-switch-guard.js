/**
 * Garde — autre appareil actif : pas de reprise auto, bouton de prise de main.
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
var BUILD = '2026-12-30-v2-affaires-qty-tri-filtre-001';
var CACHE = 'daf-commercebox-v2-affaires-qty-tri-filtre-2026-12-30-001';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');

var after = html.match(/function afterAuth\(\)\{[\s\S]*?\n  function wireImport/);
assert(after, 'afterAuth');
assert(after[0].indexOf('claimDeviceLock(s.access_token, uid, false)') >= 0, 'connexion refuse si autre appareil actif');
assert(after[0].indexOf('claimDeviceLock(s.access_token, uid, true)') < 0, 'pas de reprise automatique à la connexion');
assert(after[0].indexOf('showDeviceLockGate(res.blocked)') >= 0, 'écran Autre appareil actif');
assert(html.indexOf('id="v2-device-takeover"') >= 0, 'bouton présent dans le HTML');
assert(html.indexOf('Utiliser cet appareil à la place') >= 0, 'libellé du bouton');
assert(html.indexOf("take.style.display='block'") >= 0, 'bouton rendu visible');
assert(html.indexOf("lockHide.style.display='none'") >= 0, 'panneau verrou refermé après entrée');

var wire = html.match(/function wireDeviceLock\(\)\{[\s\S]*?\n  function consumeEjectNotice/);
assert(wire, 'wireDeviceLock');
assert(wire[0].indexOf('claimDeviceLock(s.access_token, uid, true)') >= 0, 'le bouton force la prise');
assert(wire[0].indexOf('continueAfterLock({afterTakeover:true})') >= 0, 'après le bouton, recharge cloud');
assert(html.indexOf('Session reprise ailleurs') >= 0, 'ancien appareil prévenu');
assert(html.indexOf('function handleSessionStolen') >= 0, 'éjection conservée');
assert(html.indexOf('Mémoire déjà hydratée') >= 0, 'correctif sync immat conservé');
assert(html.indexOf('if(!_lockHeld){return Promise.resolve();}') >= 0, 'pas de push sans verrou');
assert(html.indexOf('if(!_lockHeld)return;') >= 0, 'pas d’éjection sans verrou');
assert(html.indexOf('ne pas masquer le gate') >= 0, 'filet 16s ne cache pas le bouton');
assert(html.indexOf('id="suppr-immat-card"') >= 0, 'suppression immat conservée');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('claimDeviceLock') < 0, 'V1 sans verrou V2');
assert(v1.indexOf('sync-appareil-003') < 0, 'V1 intacte');
console.log('OK device-switch-guard ' + BUILD);
