/**
 * Calcul marge / % / moyenne — sans coffre, sans écriture.
 * node v2/tests/marge-montant-unit.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }

var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var blockAt = html.indexOf('function marginAmountFilled(');
if (blockAt < 0) throw new Error('FAIL: bloc commissions marge');
var block = html.slice(blockAt, blockAt + 5000);

function extractFn(name) {
  var start = block.indexOf('function ' + name + '(');
  assert(start >= 0, 'fonction ' + name);
  var i = block.indexOf('{', start);
  var depth = 0;
  for (var j = i; j < block.length; j++) {
    if (block[j] === '{') depth++;
    else if (block[j] === '}') {
      depth--;
      if (depth === 0) return block.slice(start, j + 1);
    }
  }
  throw new Error('FAIL: fin de ' + name);
}

var src = [
  "function num(v){var n=parseFloat(String(v==null?'':v).replace(',','.').replace(/[^0-9.\\-]/g,''));return isNaN(n)?0:n}",
  extractFn('marginAmountFilled'),
  extractFn('hasStoredMarginAmount'),
  extractFn('marginFilled'),
  extractFn('marginEuroOf'),
  extractFn('marginPctOf'),
  extractFn('marginPctDisplay'),
  extractFn('marginInputValue'),
  extractFn('pctFromMarginAmount'),
  "function commEuroRound(v){return Math.round(num(v));}",
  "function primeFromMargeEuro(me){return commEuroRound(Math.round(num(me)*3)/100);}",
  extractFn('primeCommission')
].join('\n');

var api = {};
eval(src + '\napi.marginEuroOf=marginEuroOf;api.marginPctOf=marginPctOf;api.marginPctDisplay=marginPctDisplay;api.marginFilled=marginFilled;api.marginInputValue=marginInputValue;api.pctFromMarginAmount=pctFromMarginAmount;api.primeCommission=primeCommission;api.hasStoredMarginAmount=hasStoredMarginAmount;');

function avgPct(rows) {
  var sum = 0, n = 0;
  rows.forEach(function (d) {
    if (!api.marginFilled(d)) return;
    var p = api.marginPctOf(d);
    if (p != null && !isNaN(p)) { sum += p; n++; }
  });
  return n ? sum / n : null;
}

// Nouvelle saisie : montant → %
assert(api.pctFromMarginAmount(100000, 7250) === 7.25, '7250 / 100000 = 7,25 %');
assert(api.pctFromMarginAmount(119000, 11421.34) === 9.5978, '% précis depuis le montant');
var neuf = { salePrice: 100000, marginEuro: 7250, marginPct: api.pctFromMarginAmount(100000, 7250) };
assert(api.marginEuroOf(neuf) === 7250, 'montant stocké affiché tel quel');
assert(Math.abs(api.marginPctOf(neuf) - 7.25) < 1e-9, '% recalculé depuis prix et montant');
assert(api.primeCommission(neuf) === Math.round(Math.round(7250 * 3) / 100), 'prime 3 % arrondie à l’euro si marge ≥ 7 %');

// Ligne ancienne : % + prix, pas de montant stocké → marge actuelle prix × %
var ancienne = { salePrice: 119000, marginPct: 9.6 };
assert(api.hasStoredMarginAmount(ancienne) === false, 'pas de montant stocké');
assert(api.marginEuroOf(ancienne) === Math.round(119000 * 9.6) / 100, 'marge calculée actuelle conservée');
assert(api.marginEuroOf(ancienne) === 11424, '119000 × 9,60 % = 11424');
assert(api.marginPctOf(ancienne) === 9.6, '% enregistré conservé pour la prime tant que la ligne n’est pas modifiée');
assert(Math.abs(api.marginPctDisplay(ancienne) - 9.6) < 1e-9, '% affiché calculé depuis le montant et le prix');
assert(api.marginInputValue(ancienne) === 11424, 'saisie préremplie avec la marge calculée, sans l’enregistrer');

// Montant déjà stocké : on l’affiche, on ne recalcule pas prix × %
var stockee = { salePrice: 119000, marginPct: 9.6, marginEuro: 11421.34 };
assert(api.marginEuroOf(stockee) === 11421.34, 'montant stocké prioritaire');
assert(Math.abs(api.marginPctOf(stockee) - (11421.34 / 119000 * 100)) < 1e-9, '% depuis le montant stocké');
assert(Math.abs(api.marginPctDisplay(stockee) - (11421.34 / 119000 * 100)) < 1e-9, '% affiché depuis le montant stocké et le prix');
assert(api.marginPctDisplay(vide) == null, 'pas de % affiché si marge vide');

// Marge vide ≠ 0
var vide = { salePrice: 110000, marginPct: '', marginEuro: '' };
var videImport = { salePrice: 116000, marginPct: '', marginEuro: 0 };
assert(api.marginFilled(vide) === false, 'marge vide non renseignée');
assert(api.marginFilled(videImport) === false, '0 d’import sans % = vide');
assert(api.marginPctOf(vide) == null, 'pas de % si marge vide');
var zeroVrai = { salePrice: 100000, marginEuro: 0, marginPct: 0 };
assert(api.marginFilled(zeroVrai) === true, 'marge 0 saisie reste une marge renseignée');
assert(api.marginEuroOf(zeroVrai) === 0, 'montant 0 conservé');

// Moyenne : lignes vides hors numérateur et dénominateur
var moyenne = avgPct([
  { salePrice: 100000, marginPct: 10 },
  { salePrice: 100000, marginPct: 8 },
  { salePrice: 100000, marginPct: '', marginEuro: '' },
  { salePrice: 116000, marginPct: '', marginEuro: 0 }
]);
assert(moyenne === 9, 'moyenne 10 et 8 = 9, vides exclus');
var moyenneAvecZero = avgPct([
  { salePrice: 100000, marginEuro: 0, marginPct: 0 },
  { salePrice: 100000, marginPct: 10 },
  { salePrice: 100000 }
]);
assert(moyenneAvecZero === 5, 'un 0 renseigné compte, une marge absente non');

// Sous 7 % : pas de prime
assert(api.primeCommission({ salePrice: 100000, marginEuro: 6990, marginPct: 6.99 }) === 0, 'pas de prime sous 7 %');

console.log('OK marge-montant-unit');
