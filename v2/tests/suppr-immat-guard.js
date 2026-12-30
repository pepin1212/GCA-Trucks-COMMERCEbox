/**
 * Garde — Plus : supprimer une immatriculation (recherche exacte)
 * node v2/tests/suppr-immat-guard.js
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
var BUILD = ver.build;
var CACHE = ver.cache;

assert(/suppr-immat/.test(BUILD), 'build lineage');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(html.indexOf('id="suppr-immat-card"') >= 0, 'carte Plus');
assert(html.indexOf('Supprimer une immatriculation') >= 0, 'titre section');
assert(html.indexOf('id="suppr-immat-search"') >= 0, 'barre recherche');
assert(html.indexOf('function findImmatDeleteMatches') >= 0, 'recherche exacte');
assert(html.indexOf('function promptDeleteImmatExact') >= 0, 'confirmation');
assert(html.indexOf('Supprimer <strong>') >= 0 && html.indexOf('chez <strong>') >= 0, 'texte confirmation');
assert(html.indexOf('function performDeleteImmatExact') >= 0, 'suppression');
assert(html.indexOf('v2CloudBootPullFailed') >= 0, 'garde chargement cloud');
assert(html.indexOf('Hors ligne — lecture seule. Impossible de supprimer') >= 0, 'hors ligne');
assert(html.indexOf('id="suppr-immat-btn"') >= 0, 'bouton rouge');
assert(html.indexOf('btn-red" id="suppr-immat-btn"') >= 0, 'bouton rouge classe');
assert(html.indexOf("id==='suppr-immat-btn'") >= 0, 'confirmation dédiée, pas le générique');

var fiche = html.match(/function renderVehicleRows\(vehicles\)\{[\s\S]*?\nfunction /);
assert(fiche, 'renderVehicleRows');
assert(fiche[0].indexOf('suppr-immat') < 0 && fiche[0].indexOf('Supprimer') < 0, 'pas de suppression sur fiche');

(function () {
  function normImmatDeletePlate(s) {
    return String(s || '').toUpperCase().replace(/[\s.\-_/]/g, '');
  }
  function find(query, vehicles) {
    var key = normImmatDeletePlate(query);
    if (!key) return { status: 'empty', matches: [] };
    var matches = vehicles.filter(function (v) { return normImmatDeletePlate(v.plaque) === key; });
    if (matches.length === 1) return { status: 'unique', matches: matches };
    if (!matches.length) return { status: 'none', matches: matches };
    return { status: 'multiple', matches: matches };
  }
  var parc = [
    { plaque: 'AB-123-CD', client: 'Alpha' },
    { plaque: 'AB-123-CE', client: 'Beta' },
    { plaque: 'EF-456-GH', client: 'Gamma' }
  ];
  assert(normImmatDeletePlate(' ab-123-cd ') === 'AB123CD', 'normalise espaces tirets casse');
  assert(find('ab 123 cd', parc).status === 'unique', 'exact trouve');
  assert(find('AB-123-CD', parc).matches[0].client === 'Alpha', 'exact client');
  assert(find('AB-123', parc).status === 'none', 'partiel ne propose pas');
  assert(find('AB123C', parc).status === 'none', 'préfixe incomplet');
  assert(find('ZZ-000-ZZ', parc).status === 'none', 'aucune');
  var dups = parc.concat([{ plaque: 'AB 123 CD', client: 'Doublon' }]);
  assert(find('AB-123-CD', dups).status === 'multiple', 'plusieurs = pas unique');
})();

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('suppr-immat') < 0, 'V1 intacte');
assert(v1.indexOf('Supprimer une immatriculation') < 0, 'V1 sans section');
console.log('OK suppr-immat-guard ' + BUILD);
