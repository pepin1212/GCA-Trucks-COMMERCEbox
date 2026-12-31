/**
 * Garde — commissions V2 en euros entiers, prix et marges inchangés.
 * node v2/tests/commissions-euros-guard.js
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
var BUILD = '2026-12-31-v2-affaires-colonnes-swap-001';
var CACHE = 'daf-commercebox-v2-affaires-colonnes-swap-2026-12-31-001';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest');

assert(html.indexOf('function euroComm(') >= 0, 'affichage commission euros entiers');
assert(html.indexOf('function primeFromMargeEuro(') >= 0, 'prime marge arrondie à l’euro');
assert(html.indexOf("return primeFromMargeEuro(marginEuroOf(d));") >= 0, 'suivi : prime marge en euros entiers');
assert(html.indexOf('function extraCommission(d){return commEuroRound(d&&d.exceptionalPrime);}') >= 0, 'prime exceptionnelle arrondie à l’affichage');
assert(html.indexOf("data-field=\"salePrice\"") >= 0 && html.indexOf('step="0.01"') >= 0, 'prix conserve les centimes');
assert(html.indexOf('data-field="marginEuro"') >= 0, 'marge saisissable au centime');
assert(html.indexOf("td(margVn?euro(margVn):'—','right')") >= 0, 'total marge encore formaté au centime');
assert(html.indexOf('l.exceptionalPrime=val===\'\'?0:commEuroRound(val);') >= 0, 'édition prime exceptionnelle enregistre l’euro entier');
assert(html.indexOf('centimes stock') < 0, 'pas de migration au chargement');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée');
assert(v1.indexOf('function euroComm(') < 0, 'V1 inchangée');
console.log('OK commissions-euros-guard ' + BUILD);
