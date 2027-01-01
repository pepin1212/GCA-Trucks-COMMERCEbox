/**
 * Garde — COMMISSIONS : marge en montant, % calculé, moyenne sans vides.
 * node v2/tests/marge-montant-guard.js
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
var BUILD = '2027-01-01-v2-map-toute-selection-008';
var CACHE = 'daf-commercebox-v2-map-toute-selection-2027-01-01-008';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest');

assert(html.indexOf('data-field="marginEuro"') >= 0, 'saisie du montant de marge');
assert(html.indexOf('data-field="marginPct"') < 0, 'plus de saisie du pourcentage dans le suivi');
assert(html.indexOf('id="dl-marginpct"') < 0, 'plus de champ % dans Modifier livraison');
assert(html.indexOf('id="res-margin"') < 0, 'plus de champ % dans le résultat affaire');
assert(html.indexOf("inlineInput(id+'margin'") < 0 && html.indexOf("input(id+'margin'") < 0, 'plus de saisie % dans les tableaux affaire');
assert(html.indexOf('label class="form-label">Marge (€)</label>') >= 0, 'fiche affaire : marge en euros');
assert(html.indexOf('id="v32-margin"') >= 0, 'champ marge affaire');
assert(html.indexOf('function marginPctDisplay(') >= 0 && html.indexOf('function margePctDisplay(') >= 0, '% calculé pour l’affichage');
assert(html.indexOf('else if(isVdRow(d)){vd++; priceVd+=num(d.salePrice);}') >= 0, 'VD à part du total VN');
assert(html.indexOf('else{vn++; priceVn+=num(d.salePrice); if(marginFilled(d)){margVn+=marginEuroOf(d); var p=marginPctDisplay(d); if(p!=null&&!isNaN(p)){vnPctSum+=p; vnPctN++;}}}') >= 0, 'marge VN seulement dans le total et la moyenne');
assert(html.indexOf('Les lignes non modifiées restent inchangées') >= 0, 'pas de réécriture hors édition marge/prix');
assert(html.indexOf('marginEuro:(l&&l.marginEuro!==undefined&&l.marginEuro!==null)?l.marginEuro:\'\'') >= 0, 'montant recopié pour l’affichage');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée');
assert(v1.indexOf('data-field="marginEuro"') < 0, 'V1 inchangée');
console.log('OK marge-montant-guard ' + BUILD);
