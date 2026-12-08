/**
 * Garde — filtre type MAP (tracteurs / porteurs) masque aussi les pins.
 * Exécution : node v2/tests/map-type-guard.js
 *
 * Couvre :
 * 1) passesUnifiedMapClient contient le filtre type véhicule
 * 2) clé de cache unifiée + fallback pins incluent le type
 * 3) sync boutons type ↔ panneau PDM + invalidation pin cache
 * 4) build / SW / version.json alignés
 * 5) V1 non touchée
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var repo = path.join(root, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

var BUILD = '2026-12-08-v2-map-pdm2-001';
var CACHE = 'daf-commercebox-v2-map-pdm2-2026-12-08-001';

assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf("APP_BUILD = '" + BUILD + "'") >= 0 || sw.indexOf('APP_BUILD = "' + BUILD + '"') >= 0 || sw.indexOf(BUILD) >= 0, 'APP_BUILD SW');
assert(sw.indexOf(CACHE) >= 0, 'CACHE SW');
assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');

// Filtre type dans passesUnifiedMapClient
assert(/function passesUnifiedMapClient\(c\)\{[\s\S]*?toursTypeFilter[\s\S]*?getVehiclesForCalc[\s\S]*?return true;\n\}/.test(html)
  || (html.indexOf('Type tracteur / porteur : masquer sites sans véhicule') >= 0
      && html.indexOf('getVehiclesForCalc') >= 0
      && html.indexOf('function passesUnifiedMapClient') >= 0),
  'passesUnifiedMapClient filtre type véhicule');

assert(html.indexOf("tf==='tracteur'||tf==='porteur'") >= 0
  || html.indexOf("tf==='tracteur' || tf==='porteur'") >= 0,
  'branches tracteur/porteur');

// Clé cache unifiée inclut type
assert(html.indexOf("function _mapUnifiedPassKey()") >= 0, '_mapUnifiedPassKey présent');
assert(/_mapUnifiedPassKey[\s\S]{0,400}\|t:'/.test(html)
  || html.indexOf("|t:'+((typeof GF==='object'&&GF.toursTypeFilter)||'tous')") >= 0,
  'clé unifiée inclut toursTypeFilter');

// Fallback pin cache inclut type
assert(map.indexOf("|t:' + ((typeof GF === 'object' && GF.toursTypeFilter) || 'tous')") >= 0
  || map.indexOf("|t:'+((typeof GF==='object'&&GF.toursTypeFilter)||'tous')") >= 0
  || /_pinPassCache[\s\S]{0,500}toursTypeFilter/.test(map),
  'fallback pin cache key inclut type');

// Sync boutons type → PDM + invalidation
assert(html.indexOf('_syncMapTypeFilterUi') >= 0, 'helper sync type UI');
assert(html.indexOf("id=\"btn-tours-type-tous\"") >= 0, 'bouton tous types');
assert(html.indexOf("id=\"btn-tours-type-trac\"") >= 0, 'bouton tracteurs');
assert(html.indexOf("id=\"btn-tours-type-port\"") >= 0, 'bouton porteurs');
assert(html.indexOf('v2MapInvalidatePinPassCache') >= 0, 'API invalidation pin');
assert(map.indexOf('invalidatePinPassCache') >= 0, 'invalidatePinPassCache map');

// Changement type PDM refresh pins + liste
assert(/map-pdm-type[\s\S]{0,800}invalidatePinPassCache[\s\S]{0,400}refreshAll/.test(map)
  || (map.indexOf("['map-pdm-mode', 'map-pdm-brand', 'map-pdm-year', 'map-pdm-type', 'map-pdm-min']") >= 0
      && map.indexOf('invalidatePinPassCache') >= 0
      && map.indexOf('refreshAll()') >= 0),
  'change type PDM invalide + refresh pins');

// « tous » = pas de filtre présence pin (commentaire / branche)
assert(html.indexOf('tous') >= 0 && html.indexOf('comportement historique') >= 0, 'tous = comportement historique documenté');

// V1 intacte
var v1Index = path.join(repo, 'index.html');
assert(fs.existsSync(v1Index), 'V1 index présent');
var v1 = fs.readFileSync(v1Index, 'utf8');
assert(v1.indexOf('passesUnifiedMapClient') < 0, 'V1 sans passe unifiée V2');
assert(v1.indexOf('v2MapPdmCompute') < 0, 'V1 sans PDM V2');

console.log('OK map-type-guard ' + BUILD);
