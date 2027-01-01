/**
 * Garde — Marché : Portefeuille = ancien À livrer. Ancien calcul retiré.
 * node v2/tests/marche-portefeuille-guard.js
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
var BUILD = '2027-01-01-v2-marche-portefeuille-010';
var CACHE = 'daf-commercebox-v2-marche-portefeuille-2027-01-01-010';

assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest');

assert(html.indexOf('window.getPortfolioVehicules=function()') < 0, 'ancien calcul retiré');
assert(html.indexOf('getPortfolioVehicules') < 0, 'aucun appel à l’ancien calcul');
assert(html.indexOf("var camPortefeuille=(typeof getALivrerVehicules==='function')?getALivrerVehicules():0;") >= 0, 'Portefeuille lit l’ancienne formule À livrer');
assert(html.indexOf("Portefeuille: <strong style=\"color:var(--green);\">'+camPortefeuille+'</strong>") >= 0, 'libellé Portefeuille');
assert(html.indexOf('À livrer:') < 0, 'À livrer retiré de l’affichage Marché');
assert(html.indexOf('camALivrer') < 0, 'variable À livrer retirée de Marché');

var formula = [
  'window.getALivrerVehicules=function(){',
  '    var now=new Date(), y=now.getFullYear(), m=now.getMonth();',
  '    var monthStart=new Date(y,m,1);',
  "    var deliveries=(typeof getDeliveries==='function'?getDeliveries():[])||[];",
  '    return deliveries.reduce(function(total,d){',
  "      var dd=d.deliveryDate||'';",
  '      if(!dd)return total;',
  '      var dt=new Date(dd);',
  '      if(isNaN(dt.getTime())||dt<monthStart)return total;',
  '      return total+(parseInt(d.qty||1)||1);',
  '    },0);',
  '  };'
].join('\n');
assert(html.indexOf(formula) >= 0, 'formule inchangée');

assert(html.indexOf('Portefeuille</strong> compte les camions des livraisons') >= 0, 'mode d’emploi Marché');
assert(html.indexOf('véhicules encore ouverts dans les projets simples') < 0, 'ancienne définition retirée');
assert(html.indexOf('\\u00c0 livrer<br>mois') >= 0, 'Commissions garde son propre À livrer');

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf(BUILD) < 0, 'V1 non bumpée');
assert(v1.indexOf('window.getPortfolioVehicules=function()') >= 0, 'V1 garde l’ancien calcul');
console.log('marche-portefeuille-guard OK');
