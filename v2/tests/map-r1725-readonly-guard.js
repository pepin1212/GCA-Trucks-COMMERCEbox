/**
 * Garde — R#### = révision cloud ; restore JSON ne coince plus en lecture seule.
 * Exécution : node v2/tests/map-r1725-readonly-guard.js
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
assert(/autofill-toutes-fiches|promote-atomicity|autofill-introuvables|repair-diag|repair-cloud-integrity|fix-boot-cloud-err|fix-r1725|cloud-first-boot|force-update-boot|plus-rangement/.test(BUILD), 'build lineage');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(ver.build === BUILD && ver.cache === CACHE, 'version.json');

// R#### = révision (syncRevLabel / localRev), pas un code métier 1725
assert(html.indexOf("return 'R'+rev+' · '+suffix;") >= 0 || html.indexOf("return 'R'+rev") >= 0, 'syncRevLabel R+rev');
assert(html.indexOf("function localRev()") >= 0, 'localRev');
assert(html.indexOf("'R'+localRev()+' · erreur'") >= 0, 'short erreur = R+rev');

// Restore : FlushAfterRestore + pas flush(true) immédiat
assert(html.indexOf('v2CloudFlushAfterRestore') >= 0, 'FlushAfterRestore');
assert(html.indexOf('v2CloudFlushAfterRestore()') >= 0, 'restore appelle FlushAfterRestore');
assert(/restoreJSON[\s\S]{0,1200}?v2CloudFlush\(true\)/.test(html) === false
  || html.indexOf('Ne pas utiliser flush(true)') >= 0, 'plus de flush(true) agressif sur restore');

// Retour réseau : recharger le cloud, plus d’envoi local prioritaire
assert(html.indexOf("_readOnlyReason!=='other-tab'") >= 0, 'garde other-tab');
assert(html.indexOf('Retour réseau : recharger le cloud d’abord') >= 0, 'online → pull cloud');
assert(html.indexOf('envoi après restore') < 0, 'plus de flush dirty au retour réseau');

// V1 intacte
var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée');

console.log('OK map-r1725-readonly-guard ' + BUILD);
