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

var BUILD = '2026-12-10-v2-plan-tendance-005';
var CACHE = 'daf-commercebox-v2-plan-tendance-2026-12-10-005';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW bump');
assert(html.indexOf('plan-tendance.js') >= 0, 'script plan-tendance');
assert(html.indexOf('plan-cp-group.js') >= 0, 'script plan-cp-group');
assert(html.indexOf('id="plan-tendance-toggle"') >= 0, 'bouton TENDANCE');
assert(html.indexOf('id="plan-cp-group-toggle"') >= 0, 'bouton C→P');
assert(html.indexOf('Clients perdus') >= 0, 'compteur perdus');
assert(html.indexOf("Année '+meta.maxYear+' partielle") < 0, 'pas année partielle légende');
assert(html.indexOf('planVehiclesForTendanceWindow') >= 0, 'filtres avant fenêtre');
assert(!/['\"]Retour DAF/.test(logic), 'pas de libellé Retour DAF');
assert(logic.indexOf('countClientsPerdus') >= 0, 'countClientsPerdus');
assert(cpLogic.indexOf('groupRowsByCp') >= 0, 'cp group');
assert(html.indexOf('workViews.tendance') < 0 && html.indexOf('workViews.groupCp') < 0, 'pas persist cloud');

console.log('OK plan-tendance-guard');
