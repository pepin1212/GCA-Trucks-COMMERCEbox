/**
 * Garde — à l’ouverture, toujours charger le cloud d’abord.
 * Un appareil ne renvoie plus sa copie locale par-dessus.
 * node v2/tests/cloud-first-boot-guard.js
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
var BUILD = ver.build;
var CACHE = ver.cache;

assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');

var boot = html.match(/function continueAfterLock\(opts\)\{[\s\S]*?\n  function afterAuth/);
assert(boot, 'continueAfterLock');
assert(boot[0].indexOf('pullCloudAlways') >= 0, 'boot charge le cloud');
assert(boot[0].indexOf('local dirty — envoi cloud') < 0, 'boot ne saute plus le pull');
assert(boot[0].indexOf('flush(false)') < 0, 'boot dirty ne flush plus');
assert(boot[0].indexOf("readOnlyReason:'cloud-boot'") >= 0, 'échec boot → lecture seule');
assert(boot[0].indexOf('clearLocalDirtyPersist()') >= 0, 'après pull, drapeau local levé');

assert(html.indexOf('continueAfterLock({afterTakeover:true})') >= 0, 'bouton reprise passe par continueAfterLock');
assert(html.indexOf('Retour réseau : recharger le cloud d’abord') >= 0, 'retour réseau recharge le cloud');
assert(html.indexOf('if(!cloudReadyForWrite())return;') >= 0, 'scheduleSave bloqué si cloud non chargé');
assert(html.indexOf('Chargement du cloud d’abord — nouvel essai') >= 0, 'Forcer sync réessaie le pull');
assert(html.indexOf('Jamais renvoyer la copie locale par-dessus') >= 0, 'cloud en avance = pull');
assert(html.indexOf('la copie locale ne remplace pas le cloud') >= 0, 'réparer ne pousse plus le local');
assert(html.indexOf('retryCloudLoad') >= 0, 'reprise / retry pull');
assert(html.indexOf('Chargez d’abord le cloud, puis restaurez le JSON.') >= 0, 'restore après cloud');
assert(html.indexOf('REFUSE_EMPTY_OVERWRITE') >= 0, 'copie vide refusée');
assert(html.indexOf('window.v2CloudHasLoaded') >= 0, 'API cloud chargé');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf(BUILD) < 0, 'V1 intacte');
assert(v1.indexOf('cloudReadyForWrite') < 0, 'V1 sans garde V2');

console.log('OK cloud-first-boot-guard ' + BUILD);
