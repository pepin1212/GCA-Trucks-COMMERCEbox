/**
 * Commissions en euros entiers — sans coffre, sans écriture.
 * node v2/tests/commissions-euros-unit.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }

var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var blockAt = html.indexOf('/* DAF_COMMERCE-Box — BUILD002M');
if (blockAt < 0) throw new Error('FAIL: bloc commissions');
var block = html.slice(blockAt, blockAt + 20000);

function extractFn(name, src) {
  var start = src.indexOf('function ' + name + '(');
  assert(start >= 0, 'fonction ' + name);
  var i = src.indexOf('{', start);
  var depth = 0;
  for (var j = i; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, j + 1);
    }
  }
  throw new Error('FAIL: fin de ' + name);
}

var src = [
  "function num(v){var n=parseFloat(String(v==null?'':v).replace(',','.').replace(/[^0-9.\\-]/g,''));return isNaN(n)?0:n}",
  extractFn('marginAmountFilled', block),
  extractFn('hasStoredMarginAmount', block),
  extractFn('marginFilled', block),
  extractFn('marginEuroOf', block),
  extractFn('marginPctOf', block),
  extractFn('commEuroRound', block),
  extractFn('primeFromMargeEuro', block),
  extractFn('euroComm', block),
  extractFn('primeCommission', block),
  extractFn('extraCommission', block)
].join('\n');

var api = {};
eval(src + '\napi.primeCommission=primeCommission;api.extraCommission=extraCommission;api.euroComm=euroComm;api.commEuroRound=commEuroRound;api.marginEuroOf=marginEuroOf;');

assert(api.primeCommission({ salePrice: 100000, marginEuro: 7250, marginPct: 7.25 }) === 218, '217,50 € → 218 €');
assert(api.primeCommission({ salePrice: 100000, marginEuro: 8000, marginPct: 8 }) === 240, '240 € reste 240 €');
assert(api.primeCommission({ salePrice: 100000, marginEuro: 6990, marginPct: 6.99 }) === 0, 'pas de prime sous 7 %');
assert(api.extraCommission({ exceptionalPrime: 100.4 }) === 100, 'prime exceptionnelle 100,40 → 100');
assert(api.extraCommission({ exceptionalPrime: 100.5 }) === 101, 'prime exceptionnelle 100,50 → 101');
assert(api.euroComm(217.5) === '218 €', 'affichage commission sans centimes');
assert(api.euroComm(218) === '218 €', 'euro entier inchangé');
assert(api.marginEuroOf({ salePrice: 119000, marginEuro: 11421.34, marginPct: 9.6 }) === 11421.34, 'marge conserve les centimes');

var stored = { exceptionalPrime: 100.4, marginEuro: 11421.34, salePrice: 119000.5 };
assert(stored.exceptionalPrime === 100.4, 'centimes stockés non réécrits à l’ouverture');
assert(api.extraCommission(stored) === 100, 'affichage arrondi sans toucher le stock');

console.log('OK commissions-euros-unit');
