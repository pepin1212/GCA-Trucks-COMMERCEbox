/**
 * Garde — PLAN : PF retiré, AVANCEMENT = camions gagnés de l’année du plan.
 * node v2/tests/plan-avancement-guard.js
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
var BUILD = '2027-01-01-v2-map-toute-selection-008';
var CACHE = 'daf-commercebox-v2-map-toute-selection-2027-01-01-008';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest');

assert(html.indexOf('function avancementCamionsForYear') >= 0, 'calcul AVANCEMENT');
assert(html.indexOf('window.planAvancementCamionsForYear=avancementCamionsForYear') >= 0, 'expose calcul');
assert(html.indexOf('kpi-lbl">AVANCEMENT</div>') >= 0, 'libellé KPI AVANCEMENT');
assert(html.indexOf('· AVANCEMENT <strong>') >= 0, 'libellé compact AVANCEMENT');
assert(html.indexOf('Portefeuille N') < 0, 'Portefeuille N retiré');
assert(html.indexOf('· PF <strong>') < 0, 'PF compact retiré');
assert(html.indexOf('portefeuilleMapForYear') < 0, 'ancien rattachement livraisons retiré');
assert(html.indexOf('portefeuilleForEntity') < 0, 'ancien PF par ligne retiré');
assert(html.indexOf('total+=q') >= 0, 'compte la quantité de camions');
assert(html.indexOf('yearFromOrderDate') >= 0, 'année de prise d’ordre');
assert(html.indexOf('lineIsVoForAvancement') >= 0, 'VO hors AVANCEMENT');
assert(html.indexOf('id="v32-vnvo"') >= 0 && html.indexOf('>VD</option>') >= 0, 'choix VD sur l’affaire');
assert(html.indexOf('véhicule de démonstration') >= 0, 'définition VD');
assert(html.indexOf('else if(isVdRow(d)){vd++; priceVd+=num(d.salePrice);}') >= 0, 'VD hors total VN et hors marge');
assert(html.indexOf("b.vnvo==='VD'") >= 0, 'fiche client écrit VD');

assert(v1.indexOf('Portefeuille N') >= 0, 'V1 garde Portefeuille N');
assert(v1.indexOf('2027-01-01-v2-map-toute-selection-008') < 0, 'V1 non bumpée');
assert(v1.indexOf('>VD</option>') < 0, 'V1 sans VD');

console.log('plan-avancement-guard OK');
