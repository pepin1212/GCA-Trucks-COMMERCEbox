/**
 * Garde structurelle — bouton TENDANCE PLAN + bump version.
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

var BUILD = '2026-12-10-v2-plan-tendance-003';
var CACHE = 'daf-commercebox-v2-plan-tendance-2026-12-10-003';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW bump');
assert(/plan-tendance\\.js/.test(sw) || sw.indexOf('plan-tendance') >= 0, 'SW critical plan-tendance.js');
assert(html.indexOf('plan-tendance.js') >= 0, 'script plan-tendance');
assert(html.indexOf('id="plan-tendance-toggle"') >= 0, 'bouton TENDANCE');
assert(html.indexOf('id="plan-tendance-legend"') >= 0, 'légende');
assert(html.indexOf('plan-tendance-yellow') >= 0 && html.indexOf('plan-tendance-red') >= 0, 'CSS couleurs');
assert(html.indexOf('togglePlanTendance') >= 0, 'togglePlanTendance');
assert(html.indexOf('SORT_BEFORE_TENDANCE') >= 0, 'restauration tri');
assert(html.indexOf('UI.tendance') >= 0, 'état session');
assert(html.indexOf('Commentaire tendance') >= 0, 'colonne commentaire');
assert(html.indexOf('plan-hdr-actions') >= 0, 'barre actions');
assert(html.indexOf('plan-hdr-title-row') >= 0, 'titre sur ligne dédiée');
assert(html.indexOf('padding-right:max(14px, min(220px, 56vw))') >= 0, 'réserve jauge 56vw');
assert(html.indexOf('plan-hdr-actions') >= 0 && html.indexOf('position:relative;z-index:1') >= 0, 'actions dans le flux');
assert(logic.indexOf('computeRowTendance') >= 0, 'logic compute');
assert(logic.indexOf('tendanceYearsWindow') >= 0, 'logic window');
// Pas d’écriture cloud liée à l’activation
assert(html.indexOf('togglePlanTendance') >= 0
  && html.indexOf('toast(\'TENDANCE activée') >= 0, 'activation toast');
assert(html.indexOf('workViews.tendance') < 0 && html.indexOf('planTendance') < 0, 'pas de persist cloud tendance');

console.log('OK plan-tendance-guard');
