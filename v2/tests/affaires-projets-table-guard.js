/**
 * Garde — tableau projets clients en tête d’AFFAIRES.
 * node v2/tests/affaires-projets-table-guard.js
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
var BUILD = '2026-12-30-v2-affaires-projets-table-001';
var CACHE = 'daf-commercebox-v2-affaires-projets-table-2026-12-30-001';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest');

assert(html.indexOf('id="affaires-projets-table"') >= 0, 'tableau projets présent');
assert(html.indexOf("HEADS=['DATE CREATION','Résultat Projet','NOM CLIENT','Qté','VN/VO','Type','Modèle','Contrat','PACCAR Finance','STATUT ACTUEL']") >= 0, 'colonnes dans l’ordre demandé');
assert(html.indexOf('aff-proj-qty') >= 0, 'Qté éditable');
assert(html.indexOf('aff-proj-suivi') >= 0, 'STATUT ACTUEL éditable');
assert(html.indexOf('lines[idx].qty=q') >= 0, 'Qté écrit seulement la quantité de la ligne');
assert(html.indexOf('d.suiviStatus=val') >= 0, 'statut écrit suiviStatus');
assert(html.indexOf('window.saveDeal(d)') >= 0, 'enregistrement via saveDeal affaire');
assert(html.indexOf("insertBefore(tmp.firstChild, cont.firstChild)") >= 0, 'tableau placé en tête du contenu AFFAIRES');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée');
assert(v1.indexOf('affaires-projets-table') < 0, 'V1 inchangée');
console.log('OK affaires-projets-table-guard ' + BUILD);
