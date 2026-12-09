/**
 * Garde — boot cloud échoué : dirty persisté, pas de faux hors-ligne, erreur lisible.
 * Exécution : node v2/tests/boot-cloud-err-guard.js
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

var BUILD = '2026-12-09-v2-fix-boot-cloud-err-001';
var CACHE = 'daf-commercebox-v2-fix-boot-cloud-err-2026-12-09-001';

assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(ver.build === BUILD && ver.cache === CACHE, 'version.json');

assert(html.indexOf("LS_LOCAL_DIRTY='daf_v2_cloud_local_dirty'") >= 0, 'LS dirty');
assert(html.indexOf("LS_LAST_ERR='daf_v2_cloud_last_error'") >= 0, 'LS last err');
assert(html.indexOf('function markLocalDirtyPersist') >= 0, 'mark dirty persist');
assert(html.indexOf('function rememberCloudError') >= 0, 'rememberCloudError');
assert(html.indexOf('window.v2CloudGetLastError') >= 0, 'expose getLastError');
assert(html.indexOf('Dernière erreur cloud') >= 0, 'modal statut montre erreur');
assert(html.indexOf('[COMMERCEbox cloud]') >= 0, 'console tag');

// Skip pull si dirty local
assert(html.indexOf("lsGet(LS_LOCAL_DIRTY)==='1'") >= 0, 'lit dirty LS');
assert(html.indexOf('local dirty — envoi cloud') >= 0, 'boot skip pull dirty');

// Online pull fail → writable (pas finishBoot RO)
assert(/continueAfterLock[\s\S]{0,3500}?rememberCloudError\(err, 'boot-pull'\)/.test(html), 'boot-pull remember');
assert(/rememberCloudError\(err, 'boot-pull'\)[\s\S]{0,800}?finishBoot\(\{readOnly:false\}\)/.test(html),
  'online pull fail → writable');
assert(html.indexOf('Cloud illisible — données locales gardées') >= 0, 'toast local gardé');

// Dirty après restore JSON
assert(/v2CloudNoteManualRestore[\s\S]{0,400}?markLocalDirtyPersist\(\)/.test(html), 'restore → dirty LS');
assert(/clearLocalDirtyPersist\(\)/.test(html), 'clear dirty après upsert ok');

// Conflit révision : ne pas pull-écraser dirty
assert(html.indexOf('push-rev-conflict-keep-local') >= 0, 'REV_CONFLICT garde dirty');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('fix-boot-cloud-err-001') < 0, 'V1 non bumpée');

console.log('OK boot-cloud-err-guard ' + BUILD);
