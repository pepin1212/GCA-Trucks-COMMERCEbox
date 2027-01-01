/**
 * Garde — au lancement, version ancienne → mise à jour forcée avant cloud et affichage.
 * node v2/tests/force-update-boot-guard.js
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

assert(html.indexOf('function dafEnsureCurrentBuildThen') >= 0, 'contrôle version au lancement');
assert(html.indexOf('dafEnsureCurrentBuildThen(startCloudBoot)') >= 0, 'cloud seulement après version');
assert(html.indexOf('Mise à jour obligatoire avant d’ouvrir les données') >= 0, 'message mise à jour');
assert(html.indexOf("if(window.__v2VersionReady===false)return Promise.resolve();") >= 0, 'pas d’envoi avant version');
assert(html.indexOf("if(window.__v2VersionReady===false)return;") >= 0, 'pas de scheduleSave avant version');

var boot = html.match(/document\.addEventListener\('DOMContentLoaded',function\(\)\{[\s\S]*?\n\}\);/);
assert(boot, 'DOMContentLoaded');
assert(boot[0].indexOf('dafEnsureCurrentBuildThen(startCloudBoot)') >= 0, 'lancement attend la version');
assert(boot[0].indexOf('v2CloudBoot(startApp)') >= 0, 'cloud boot conservé');
assert(boot[0].indexOf('dafEnsureCurrentBuildThen(startCloudBoot)') < boot[0].indexOf('v2CloudBoot(startApp)')
  || boot[0].indexOf('function startCloudBoot') >= 0, 'ordre version puis cloud');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf(BUILD) < 0, 'V1 intacte');
assert(v1.indexOf('dafEnsureCurrentBuildThen') < 0, 'V1 sans garde V2');

console.log('OK force-update-boot-guard ' + BUILD);
