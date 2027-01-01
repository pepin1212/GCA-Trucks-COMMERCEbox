/**
 * Garde — VD comme VN, type visible sur la ligne, marge hors moyenne.
 * Pas de colonnes VD séparées dans les totaux.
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
var BUILD = '2027-01-01-v2-vd-affichage-003';
var CACHE = 'daf-commercebox-v2-vd-affichage-2027-01-01-003';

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
assert(html.indexOf('placeholder="Client, N° production, modèle, carrossier, VN, VO, VD…"') >= 0, 'aide recherche');
assert(html.indexOf('cmdVD') < 0 && html.indexOf('livVD') < 0 && html.indexOf('priceVd') < 0, 'pas de colonnes VD dans les totaux');
assert(html.indexOf("return 'VN : '+fmt(a)+'<br>VO : '+fmt(b);") >= 0, 'TOTAL VN et VO seulement');
assert(html.indexOf('if(!isVdRow(d)){var p=marginPctDisplay(d); if(p!=null&&!isNaN(p)){vnPctSum+=p; vnPctN++;}}') >= 0, 'VD hors moyenne');
assert(html.indexOf('margVn+=marginEuroOf(d); if(!isVdRow(d))') >= 0, 'total de marge compte le VD comme un VN');
assert(html.indexOf('function primeCommission(d){var pct=marginPctOf(d); if(pct==null||pct<7)return 0; return primeFromMargeEuro(marginEuroOf(d));}') >= 0, 'prime marge sans filtre VD');
assert(html.indexOf('Un VD se comporte comme un VN dans les totaux des commissions') >= 0, 'mode d’emploi VD comme VN');
assert(html.indexOf('Elle n’entre pas dans la moyenne') >= 0, 'mode d’emploi marge hors moyenne');
assert(html.indexOf('Un modèle marqué DEMO reste VN') >= 0, 'mode d’emploi DEMO');
assert(html.indexOf("['2026-07-01','459284','JTI','XG530 DEMO','','VN'") >= 0, 'DEMO reste VN');
assert(html.indexOf('function lineIsVoForAvancement') >= 0, 'AVANCEMENT inchangé dans sa règle');
assert(html.indexOf('MAP, Marché, IMMAT et TENDANCE ne changent pas avec VD') >= 0, 'MAP Marché IMMAT TENDANCE inchangés');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée');
assert(v1.indexOf('>VD</option>') < 0, 'V1 sans VD');
console.log('vd-affichage-guard OK');
