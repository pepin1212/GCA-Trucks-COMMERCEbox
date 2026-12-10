/**
 * Garde structurelle — TENDANCE + C→P PLAN + bump version.
 * node v2/tests/plan-tendance-guard.js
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
var logic = fs.readFileSync(path.join(root, 'plan-tendance.js'), 'utf8');
var cpLogic = fs.readFileSync(path.join(root, 'plan-cp-group.js'), 'utf8');

var BUILD = '2026-12-10-v2-plan-tendance-004';
var CACHE = 'daf-commercebox-v2-plan-tendance-2026-12-10-004';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW bump');
assert(/plan-tendance\\.js/.test(sw) || sw.indexOf('plan-tendance') >= 0, 'SW critical plan-tendance.js');
assert(/plan-cp-group\\.js/.test(sw) || sw.indexOf('plan-cp-group') >= 0, 'SW critical plan-cp-group.js');
assert(html.indexOf('plan-tendance.js') >= 0, 'script plan-tendance');
assert(html.indexOf('plan-cp-group.js') >= 0, 'script plan-cp-group');
assert(html.indexOf('id="plan-tendance-toggle"') >= 0, 'bouton TENDANCE');
assert(html.indexOf('id="plan-cp-group-toggle"') >= 0, 'bouton C→P');
assert(html.indexOf('id="plan-tendance-legend"') >= 0, 'légende');
assert(html.indexOf('plan-tendance-yellow') >= 0 && html.indexOf('plan-tendance-red') >= 0, 'CSS couleurs');
assert(html.indexOf('plan-cp-sep') >= 0, 'CSS séparateur C/P');
assert(html.indexOf('togglePlanTendance') >= 0, 'togglePlanTendance');
assert(html.indexOf('togglePlanCpGroup') >= 0, 'togglePlanCpGroup');
assert(html.indexOf('UI.groupCp') >= 0, 'état session groupCp');
assert(html.indexOf('SORT_BEFORE_TENDANCE') >= 0, 'restauration tri');
assert(html.indexOf('UI.tendance') >= 0, 'état session tendance');
assert(html.indexOf('Commentaire tendance') >= 0, 'colonne commentaire');
assert(html.indexOf('plan-hdr-actions') >= 0, 'barre actions');
assert(html.indexOf('plan-hdr-title-row') >= 0, 'titre sur ligne dédiée');
assert(html.indexOf('padding-right:max(14px, min(220px, 56vw))') >= 0, 'réserve jauge 56vw');
assert(logic.indexOf('computeRowTendance') >= 0, 'logic compute');
assert(cpLogic.indexOf('groupRowsByCp') >= 0, 'cp group logic');
assert(html.indexOf('workViews.tendance') < 0 && html.indexOf('workViews.groupCp') < 0, 'pas de persist cloud');
assert(html.indexOf('toast(\'TENDANCE activée') >= 0, 'activation toast');

console.log('OK plan-tendance-guard');
