/**
 * Garde — tableau projets clients : quantité unique, tri et filtre.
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
var BUILD = '2026-12-31-v2-affaires-colonnes-swap-001';
var CACHE = 'daf-commercebox-v2-affaires-colonnes-swap-2026-12-31-001';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest');

assert(html.indexOf('id="affaires-projets-table"') >= 0, 'tableau projets présent');
assert(html.indexOf("{k:'created',l:'DATE CREATION'}") >= 0, 'colonne date');
assert(html.indexOf("{k:'projectDate',l:'DATE PROJET FUTUR'}") >= 0, 'colonne date projet futur');
assert(html.indexOf('id="v32-proj-date"') >= 0, 'date projet futur dans Modifier');
assert(html.indexOf('function saveProjectFutureDate(') >= 0, 'enregistrement date sur le projet');
assert(html.indexOf("created:date,status:type") < 0, 'création AFFAIRES ne met plus la date future dans DATE CREATION');
assert(html.indexOf('var rowsSearched=q?rows.filter') >= 0, 'recherche commissions filtre le tableau');
assert(html.indexOf("{k:'suivi',l:'STATUT ACTUEL'}") >= 0, 'colonne statut');
assert(html.indexOf("{k:'result',l:'Résultat Projet'}") >= 0, 'colonne résultat');
assert(html.indexOf("{k:'suivi',l:'STATUT ACTUEL'}") < html.indexOf("{k:'result',l:'Résultat Projet'}"), 'STATUT ACTUEL avant Résultat Projet');
assert(html.indexOf("{k:'notes',l:'NOTES'}") >= 0, 'colonne notes');
assert(html.indexOf('aff-proj-notes') >= 0, 'bouton notes');
assert(html.indexOf('Confirmer PAS DE PROJET pour l’année') >= 0, 'bouton pas de projet');
assert(html.indexOf('masquer de Tournées') < 0, 'plus de message Tournées');
assert(html.indexOf('function resultFromSuiviStatus(') >= 0, 'statut vers résultat');
assert(html.indexOf("if(e.type==='PAS_PROJET_CREATE')return 'Sans projet';") >= 0, 'export sans projet');
assert(html.indexOf('aff-proj-qty') >= 0, 'Qté éditable');
assert(html.indexOf('aff-proj-suivi') >= 0, 'STATUT ACTUEL éditable');
assert(html.indexOf('aff-proj-sort') >= 0, 'tri depuis le titre');
assert(html.indexOf('aff-proj-filter') >= 0, 'filtre depuis le titre');
assert(html.indexOf('aff-proj-filter-cb') >= 0, 'filtre à choix multiple');
assert(html.indexOf('aucune case cochée = tout afficher') >= 0, 'aucune case = tout afficher');
assert(html.indexOf('function dealQty(') >= 0, 'quantité de l’affaire affichée');
assert(html.indexOf('function applyDealQty(') >= 0, 'règle de quantité');
assert(html.indexOf('function uniqueAffaires(') >= 0, 'une ligne par affaire');
assert(html.indexOf('Deux affaires du même client restent deux lignes') >= 0, 'pas de fusion par client');
assert(html.indexOf('d.suiviStatus=val') >= 0, 'statut écrit suiviStatus');
assert(html.indexOf('d.suiviDrivesResult=1') >= 0, 'statut pilote le résultat');
assert(html.indexOf('window.saveDeal(d)') >= 0, 'enregistrement via saveDeal affaire');
assert(html.indexOf("insertBefore(tmp.firstChild, cont.firstChild)") >= 0, 'tableau placé en tête du contenu AFFAIRES');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée');
assert(v1.indexOf('affaires-projets-table') < 0, 'V1 inchangée');
console.log('OK affaires-projets-table-guard ' + BUILD);
