/**
 * Garde — boot cloud : toujours charger le cloud d’abord ; échec = lecture seule.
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

var BUILD = ver.build;
var CACHE = ver.cache;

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

assert(html.indexOf("lsGet(LS_LOCAL_DIRTY)==='1'") >= 0, 'lit dirty LS');
assert(html.indexOf('local dirty — envoi cloud') < 0, 'plus de skip-pull dirty');
assert(html.indexOf('Données locales prioritaires (restore)') < 0, 'plus de local prioritaire au boot');
assert(html.indexOf('toujours charger le cloud avant d’afficher, même si un drapeau local est présent') >= 0,
  'boot pull même si dirty');

assert(/continueAfterLock[\s\S]{0,4500}?rememberCloudError\(err, 'boot-pull'\)/.test(html), 'boot-pull remember');
assert(/rememberCloudError\(err, 'boot-pull'\)[\s\S]{0,1200}?finishBoot\(\{readOnly:true, readOnlyReason:'cloud-boot'\}\)/.test(html),
  'online pull fail → lecture seule');
assert(html.indexOf('Cloud non chargé — lecture seule') >= 0, 'toast lecture seule');
assert(html.indexOf('Cloud illisible — données locales gardées. Touche') < 0, 'plus de writable après échec');

assert(/v2CloudNoteManualRestore[\s\S]{0,400}?markLocalDirtyPersist\(\)/.test(html), 'restore → dirty session');
assert(/clearLocalDirtyPersist\(\)/.test(html), 'clear dirty après pull ou upsert ok');
assert(html.indexOf('push-rev-conflict-keep-local') < 0, 'conflit ne garde plus le local');
assert(html.indexOf('REFUSE_EMPTY_OVERWRITE') >= 0, 'refuse vide');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('fix-boot-cloud-err-001') < 0, 'V1 non bumpée');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée build');

console.log('OK boot-cloud-err-guard ' + BUILD);
