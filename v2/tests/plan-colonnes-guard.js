/**
 * Garde — PLAN : bouton Colonnes, mémoire locale, CLIENT toujours visible.
 * node v2/tests/plan-colonnes-guard.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }

var root = path.join(__dirname, '..');
var repo = path.join(root, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
var man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
var BUILD = '2027-01-02-v2-plan-memoire-012';
var CACHE = 'daf-commercebox-v2-plan-memoire-2027-01-02-012';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest');

assert(html.indexOf('id="plan-hide-cols"') >= 0, 'bouton Colonnes');
assert(html.indexOf('id="plan-hide-pop"') >= 0, 'liste Colonnes');
assert(html.indexOf('hiddenCols:hiddenColsList()') >= 0, 'colonnes masquées dans la vue PLAN');
assert(html.indexOf('tendance:!!UI.tendance') >= 0, 'TENDANCE dans la vue PLAN');
assert(html.indexOf('scrollTop:top') >= 0, 'défilement dans la vue PLAN');
assert(html.indexOf('function flushPlanWorkView') >= 0, 'dernier état gardé en quittant PLAN');
assert(html.indexOf("if(!id || id==='client')return false;") >= 0, 'CLIENT non masquable');
assert(html.indexOf('CLIENT reste visible') >= 0, 'aide CLIENT');
assert(html.indexOf('Cochez une colonne pour la masquer') >= 0, 'aide cases');
assert(html.indexOf('planViewSnapshot') >= 0, 'workViews PLAN toujours là');

assert(v1.indexOf('plan-hide-cols') < 0, 'V1 sans bouton Colonnes PLAN');
assert(v1.indexOf('daf_v2_plan_hidden_cols') < 0, 'V1 sans mémoire colonnes');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée');

console.log('plan-colonnes-guard OK');
