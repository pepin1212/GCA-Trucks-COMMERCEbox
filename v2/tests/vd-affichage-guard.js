/**
 * Garde — suivi commissions : VD à part des VN. Portefeuille et AVANCEMENT inchangés.
 * node v2/tests/vd-affichage-guard.js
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
var BUILD = '2027-01-02-v2-plan-liste-colonnes-014';
var CACHE = 'daf-commercebox-v2-plan-liste-colonnes-2027-01-02-014';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest');

assert(html.indexOf("esc(lineVnvoKind(l))") >= 0, 'cartes d’affaire montrent VN/VO/VD');
assert(html.indexOf("<th>VN/VO/VD</th>") >= 0, 'colonne cartes');
assert(html.indexOf("b.vnvo==='VD'") >= 0, 'résumé fiche client écrit VD');
assert(html.indexOf("'VN/VO/VD'") >= 0 && html.indexOf('reportVnvo(l)') >= 0, 'export reporting projets');
assert(html.indexOf('d&&d.vnvo].join') >= 0, 'recherche commissions lit le type');
assert(html.indexOf("cmdVD:0") >= 0 && html.indexOf('commBlankZero(row.cmdVD)') >= 0, 'récap VD à part');
assert(html.indexOf('commBlankZero(mrow.cmdVD)') >= 0 && html.indexOf('commBlankZero(crow.cmdVD)') >= 0, 'détail mois et client VD');
assert(html.indexOf("VD : '+fmt(c)") >= 0, 'TOTAL montre VD');
assert(html.indexOf('priceVd') >= 0, 'TOTAL prix VD');
assert(html.indexOf('else if(isVdRow(d)){vd++; priceVd+=num(d.salePrice);}') >= 0, 'VD hors total VN, hors marge');
assert(html.indexOf('function primeCommission(d){var pct=marginPctOf(d); if(pct==null||pct<7)return 0; return primeFromMargeEuro(marginEuroOf(d));}') >= 0, 'prime marge sans filtre VD');
assert(html.indexOf('Dans le suivi des commissions, un VD se compte à part des VN') >= 0, 'mode d’emploi suivi à part');
assert(html.indexOf('Elle n’entre ni dans le total de marge, ni dans la moyenne') >= 0, 'mode d’emploi marge hors total');
assert(html.indexOf('Dans le portefeuille Marché, dans l’objectif du Plan et dans AVANCEMENT, un VD compte comme un VN') >= 0, 'mode d’emploi portefeuille et objectif');
assert(html.indexOf('Un modèle marqué DEMO reste VN') >= 0, 'mode d’emploi DEMO');
assert(html.indexOf("['2026-07-01','459284','JTI','XG530 DEMO','','VN'") >= 0, 'DEMO reste VN');
assert(html.indexOf('function lineIsVoForAvancement') >= 0, 'AVANCEMENT inchangé dans sa règle');
assert(html.indexOf('window.getPortfolioVehicules=function()') < 0, 'ancien calcul Portefeuille retiré');
assert(html.indexOf('window.getALivrerVehicules=function()') >= 0, 'formule du chiffre conservée');
assert(html.indexOf("Portefeuille: <strong style=\"color:var(--green);\">'+camPortefeuille+'</strong>") >= 0, 'Marché affiche Portefeuille');
assert(html.indexOf('À livrer:') < 0, 'ancien libellé À livrer retiré de Marché');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée');
assert(v1.indexOf('>VD</option>') < 0, 'V1 sans VD');
console.log('vd-affichage-guard OK');
