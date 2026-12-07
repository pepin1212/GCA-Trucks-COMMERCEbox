/**
 * Garde — Créer client / + Groupe Marché (délégation + « Tous » reset tri).
 * Exécution : node v2/tests/marche-create-bind-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

assert(html.indexOf("APP_BUILD='2026-12-07-v2-map-vitrolles-homonym-001'") >= 0, 'APP_BUILD index');
assert(sw.indexOf('2026-12-07-v2-map-vitrolles-homonym-001') >= 0, 'APP_BUILD SW');
assert(ver.build === '2026-12-07-v2-map-vitrolles-homonym-001', 'version.json');

assert(html.indexOf('id="btn-create-client-tours"') >= 0, 'bouton Créer client dans render bars');
assert(html.indexOf('id="btn-create-group-tours"') >= 0, 'bouton + Groupe dans render bars');

// Plus de safeOn one-shot mort sur ces IDs
assert(!/safeOn\(\s*'btn-create-client-tours'/.test(html), 'pas de safeOn create-client one-shot');
assert(!/safeOn\(\s*'btn-create-group-tours'/.test(html), 'pas de safeOn create-group one-shot');

// Délégation document
assert(html.indexOf("_marcheCreateActionsDelegated") >= 0, 'flag délégation');
assert(/closest\([^)]*btn-create-client-tours[\s\S]{0,80}btn-create-group-tours/.test(html)
  || /closest\([^)]*btn-create-group-tours[\s\S]{0,80}btn-create-client-tours/.test(html)
  || html.indexOf("#btn-create-client-tours, #btn-create-group-tours") >= 0,
  'délégation closest create buttons');
assert(html.indexOf('openCreateClientFiche()') >= 0, 'appelle openCreateClientFiche');
assert(html.indexOf('createManualGroup()') >= 0 || /createManualGroup\s*\)/.test(html), 'appelle createManualGroup');

// Focus : actions hors dim
assert(html.indexOf('.marche-filter-dimmed #btn-create-client-tours') >= 0, 'CSS focus create-client');
assert(html.indexOf('.marche-filter-dimmed #btn-create-group-tours') >= 0, 'CSS focus create-group');

// « Tous » reset Urgents/Protocole Marché
assert(/marcheFUrgent\s*=\s*'neutral'/.test(html) && /marcheFProtocole\s*=\s*'neutral'/.test(html),
  'Tous Marché reset urgent/protocole');
assert(/dataset\.mf\|\|'all'\)==='all'/.test(html) || /\(el\.dataset\.mf\|\|'all'\)==='all'/.test(html),
  'condition mf===all Marché');

// MAP aligné
assert(/toursFUrgent\s*=\s*'neutral'/.test(html) && /toursFProtocole\s*=\s*'neutral'/.test(html),
  'Tous MAP reset urgent/protocole');

console.log('OK marche-create-bind-guard');
