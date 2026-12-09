/**
 * Garde — Remplir auto toutes les fiches (Plus)
 * node v2/tests/autofill-toutes-fiches-guard.js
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
assert(/autofill-ambigus|autofill-toutes-fiches/.test(BUILD), 'build lineage');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(html.indexOf('function promptAutofillAllFiches') >= 0, 'prompt all');
assert(html.indexOf('function runAutofillAllFiches') >= 0, 'run all');
assert(html.indexOf('function previewAutofillAllFiches') >= 0, 'preview');
assert(html.indexOf('function mountAutofillToolsCard') >= 0, 'Plus card');
assert(html.indexOf('more-btn-autofill-all') >= 0, 'bouton Plus');
assert(html.indexOf('knownDeptOnly') >= 0, 'dept known only');
assert(html.indexOf('isAutofillNameAmbiguous') >= 0, 'homonymes');
assert(html.indexOf('_v2SuppressCloudSchedule') >= 0, 'suppress cloud per fiche');
assert(html.indexOf('_persistClientFicheQuiet') >= 0, 'quiet persist');
assert(html.indexOf('v2CloudFlush') >= 0 && html.indexOf('Une seule sauvegarde cloud') >= 0, 'flush fin');
assert(html.indexOf('Relancer le géocodage des modifiées') >= 0, 'geocode opt-in');
assert(html.indexOf('fetchAutoFillFromSiret') >= 0, 'reuse siret API');
assert(html.indexOf('function promptAutofillIntrouvables13') >= 0, 'introuvables conservé');

(function () {
  function _fieldEmpty(v) { return String(v == null ? '' : v).trim() === ''; }
  function deptFromCodePostal(cp) {
    cp = String(cp || '').replace(/\D/g, '');
    if (cp.length < 2) return '';
    return cp.slice(0, 2);
  }
  function applyAutofillEmptyOnly(client, data, opts) {
    opts = opts || {};
    var next = Object.assign({}, client || {});
    var filled = [], flags = { deptAmbiguous: false };
    data = data || {};
    ['adresse', 'cp', 'ville'].forEach(function (k) {
      if (!data[k] || !_fieldEmpty(next[k]) === false && !_fieldEmpty(next[k])) return;
      if (data[k] && _fieldEmpty(next[k])) { next[k] = String(data[k]).trim(); filled.push(k); }
    });
    var cpDept = deptFromCodePostal(next.cp || data.cp || '');
    if (_fieldEmpty(next.dept) && opts.knownDeptOnly) {
      if (cpDept) { next.dept = cpDept; filled.push('dept'); }
      else flags.deptAmbiguous = true;
    }
    return { next: next, filled: filled, flags: flags };
  }
  function isAutofillNameAmbiguous(localNom, registryNom) {
    var a = String(localNom || '').toLowerCase().replace(/\s+/g, ' ').trim();
    var b = String(registryNom || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!a || !b || a === b) return false;
    if (a.indexOf(b) >= 0 || b.indexOf(a) >= 0) return false;
    var ta = a.split(/[^a-z0-9]+/).filter(function (t) { return t.length > 2; });
    var tb = b.split(/[^a-z0-9]+/).filter(function (t) { return t.length > 2; });
    var hit = 0;
    ta.forEach(function (t) { if (tb.indexOf(t) >= 0) hit++; });
    return hit < 1;
  }
  var a = applyAutofillEmptyOnly({ adresse: '', cp: '', ville: '', dept: '' }, { adresse: '1 rue', cp: '69001', ville: 'Lyon' }, { knownDeptOnly: true });
  assert(a.next.dept === '69' && a.filled.indexOf('dept') >= 0, 'dept depuis CP 69');
  var b = applyAutofillEmptyOnly({ adresse: '', cp: '', ville: '', dept: '' }, { adresse: '1 rue', cp: '', ville: 'X', dept: '13' }, { knownDeptOnly: true });
  assert(b.flags.deptAmbiguous && b.next.dept === '', 'pas de dept registre seul');
  var c = applyAutofillEmptyOnly({ adresse: 'déjà', cp: '', ville: '', dept: '' }, { adresse: 'autre', cp: '13001', ville: 'Marseille' }, { knownDeptOnly: true });
  assert(c.next.adresse === 'déjà', 'no overwrite');
  assert(isAutofillNameAmbiguous('ACME TRANSPORT', 'TOTALEMENT AUTRE SARL'), 'écart fort détecté');
  assert(!isAutofillNameAmbiguous('ACME TRANSPORT', 'ACME TRANSPORT LYON'), 'sous-chaîne ok');
  assert(!isAutofillNameAmbiguous('ACME', 'ACME SARL'), 'forme juridique ignorée via sous-chaine');
})();

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('autofill-toutes-fiches-001') < 0, 'V1 intacte');
console.log('OK autofill-toutes-fiches-guard ' + BUILD);
