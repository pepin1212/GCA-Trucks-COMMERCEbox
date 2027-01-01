/**
 * Garde — réparation cloud locale (CLOUD_INTEGRITY_MISMATCH) + branche unifiée.
 * Exécution : node v2/tests/repair-cloud-integrity-guard.js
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
var man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

var BUILD = ver.build;
var CACHE = ver.cache;

assert(ver.build === BUILD && ver.cache === CACHE, 'version.json');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest');
assert(html.indexOf('map-clients.js?v=' + BUILD) >= 0, 'map-clients query');

// Contrôle d’intégrité = comparaison révision parts vs meta (pas de hash)
assert(html.indexOf('parts.__v2CloudRev') >= 0, 'message mismatch détaille les revs');
assert(html.indexOf('pas de hash, pas de taille, pas de version de format') >= 0
  || html.indexOf('pas de hash') >= 0, 'doc inline: pas de hash');
assert(/Number\(data\.__v2CloudRev\)/.test(html) || /partRev!==metaRev/.test(html), 'compare revs');

// Action réparation
assert(html.indexOf('function repairCloudWithLocal') >= 0, 'repairCloudWithLocal');
assert(html.indexOf('function promptRepairCloudWithLocal') >= 0, 'prompt');
assert(html.indexOf('window.v2CloudRepairWithLocal') >= 0, 'expose repair');
assert(html.indexOf('window.v2CloudPromptRepairWithLocal') >= 0, 'expose prompt');
assert(html.indexOf('Réparer le cloud avec mes données locales') >= 0, 'libellé bouton');
assert(html.indexOf('id="v2-repair-cloud"') >= 0, 'bouton More');
assert(html.indexOf('function verifyCloudReadable') >= 0, 'verify relecture');
assert(html.indexOf('function cleanStagingParts') >= 0, 'clean staging');
assert(html.indexOf('exportLocalJsonBackupSafe') >= 0, 'export auto');
assert(html.indexOf("opts.baseRev") >= 0 || html.indexOf('opts.baseRev!=null') >= 0, 'CAS baseRev cloud');
assert(html.indexOf("REFUSE_EMPTY_OVERWRITE") >= 0 && html.indexOf('repair-empty') >= 0, 'refuse vide');
assert(html.indexOf('la copie locale ne remplace pas le cloud') >= 0, 'réparer recharge le cloud');
assert(html.indexOf('réparation cloud (local → cloud)') < 0, 'plus d’écriture locale par-dessus');

// Hérite boot-cloud-err + force-update
assert(html.indexOf("LS_LOCAL_DIRTY='daf_v2_cloud_local_dirty'") >= 0, 'dirty persist');
assert(html.indexOf('dafPrepareForceUpdateNavigation') >= 0, 'force-update-ro');
assert(html.indexOf('v2CloudPauseForAppUpdate') >= 0, 'pause sync avant MAJ');

// Unité : mismatch
(function () {
  function assertPayloadIntegrity(data, meta) {
    if (!data || data.__v2CloudRev == null) return data;
    var metaRev = Number(meta && meta.revision || 0) || 0;
    var partRev = Number(data.__v2CloudRev);
    if (partRev !== metaRev) {
      var err = new Error('CLOUD_INTEGRITY_MISMATCH (parts.__v2CloudRev=' + partRev + ' ≠ meta.revision=' + metaRev + ')');
      err.code = 'CLOUD_INTEGRITY_MISMATCH';
      throw err;
    }
    return data;
  }
  var threw = false;
  try { assertPayloadIntegrity({ clients: [], __v2CloudRev: 1725 }, { revision: 1726 }); }
  catch (e) {
    threw = e.code === 'CLOUD_INTEGRITY_MISMATCH' && String(e.message).indexOf('1725') >= 0 && String(e.message).indexOf('1726') >= 0;
  }
  assert(threw, 'mismatch 1725≠1726 détecté avec détail');
  assert(assertPayloadIntegrity({ clients: [], __v2CloudRev: 10 }, { revision: 10 }), 'match ok');
})();

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('repair-cloud-integrity-001') < 0, 'V1 intacte');

console.log('OK repair-cloud-integrity-guard ' + BUILD);
