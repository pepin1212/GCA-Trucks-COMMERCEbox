/**
 * Garde — démarrage sans flash multi-écrans (Alain).
 * Exécution : node v2/tests/startup-flash-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(html.indexOf("APP_BUILD='2026-12-07-v2-map-vitrolles-homonym-001'") >= 0, 'APP_BUILD index');
assert(sw.indexOf('2026-12-07-v2-map-vitrolles-homonym-001') >= 0, 'APP_BUILD SW');
assert(ver.build === '2026-12-07-v2-map-vitrolles-homonym-001', 'version.json');
assert(html.indexOf('id="v2-boot-splash"') >= 0, 'splash DOM');
assert(html.indexOf('html.v2-booting') >= 0 || html.indexOf('v2-booting') >= 0, 'booting class');
assert(html.indexOf('function v2RevealBootUI') >= 0, 'v2RevealBootUI');
assert(html.indexOf("v2BootLog('reveal'") >= 0 || html.indexOf('v2BootLog("reveal"') >= 0 || /v2BootLog\(\s*'reveal'/.test(html), 'log reveal');
assert(html.indexOf('showScreen-suppressed') >= 0, 'suppress nav pendant boot');
assert(html.indexOf('Ne PAS hideGate/reveal ici') >= 0 || html.indexOf('v2RevealBootUI') >= 0 && html.indexOf('finishBoot') >= 0, 'finishBoot différé');
assert(html.indexOf("v2GetBootTargetScreen") >= 0 && html.indexOf("return 'marche'") >= 0, 'cible Marché (comportement actuel)');

// Simu journal : une seule entrée reveal / navigations boot suppressées
function simulateBootNav(events) {
  var log = [];
  var booting = true;
  var revealed = false;
  function bootLog(kind, detail) {
    log.push({ kind: kind, detail: detail });
  }
  events.forEach(function (name) {
    bootLog('showScreen', name);
    if (booting && !revealed) {
      bootLog('showScreen-suppressed', name);
      return;
    }
    bootLog('navigate', name);
  });
  bootLog('reveal', 'marche');
  revealed = true;
  booting = false;
  return log;
}
var log = simulateBootNav(['map', 'affaires', 'marche']);
var reveals = log.filter(function (e) { return e.kind === 'reveal'; });
var navigates = log.filter(function (e) { return e.kind === 'navigate'; });
assert(reveals.length === 1, 'journal = 1 reveal');
assert(navigates.length === 0, 'aucune nav visible pendant boot');
assert(log.filter(function (e) { return e.kind === 'showScreen-suppressed'; }).length === 3, '3 nav suppressées');

console.log('OK startup-flash-guard');
