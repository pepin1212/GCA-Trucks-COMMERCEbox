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

assert(BUILD === ver.build && html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'build aligné');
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
assert(html.indexOf("replace(/[^A-Z0-9]/g,'')") >= 0, 'normalise tout séparateur');
assert(html.indexOf('function immatDeleteVehiclePlate') >= 0, 'lit le champ plaque');

var fiche = html.match(/function renderVehicleRows\(vehicles\)\{[\s\S]*?\nfunction /);
assert(fiche, 'renderVehicleRows');
assert(fiche[0].indexOf('suppr-immat') < 0 && fiche[0].indexOf('Supprimer') < 0, 'pas de suppression sur fiche');

(function () {
  function normImmatDeletePlate(s) {
    return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }
  function find(query, vehicles) {
    var key = normImmatDeletePlate(query);
    if (!key) return { status: 'empty', matches: [] };
    var matches = vehicles.filter(function (v) { return normImmatDeletePlate(v.plaque) === key; });
    if (matches.length === 1) return { status: 'unique', matches: matches };
    if (!matches.length) return { status: 'none', matches: matches };
    return { status: 'multiple', matches: matches };
  }
  // Format réel de la sauvegarde : plaque compacte, comme sur la fiche.
  var parc = [
    { plaque: 'AB123CD', client: 'Alpha' },
    { plaque: 'AB123CE', client: 'Beta' },
    { plaque: 'EF456GH', client: 'Gamma' }
  ];
  assert(normImmatDeletePlate(' ab-123-cd ') === 'AB123CD', 'normalise espaces tirets casse');
  assert(normImmatDeletePlate('AB\u2013123\u2013CD') === 'AB123CD', 'tiret iPhone');
  assert(normImmatDeletePlate('AB123CD') === 'AB123CD', 'forme fiche');
  assert(find('AB123CD', parc).status === 'unique', 'forme fiche trouve');
  assert(find('ab 123 cd', parc).status === 'unique', 'exact trouve');
  assert(find('AB-123-CD', parc).matches[0].client === 'Alpha', 'tirets ASCII');
  assert(find('AB\u2013123\u2013CD', parc).status === 'unique', 'tirets iPhone trouvent');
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
