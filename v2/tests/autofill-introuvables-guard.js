/**
 * Garde — Remplir auto introuvables Dép. 13
 * node v2/tests/autofill-introuvables-guard.js
 */
'use strict';
var fs = require('fs');
var path = require('path');
var vm = require('vm');
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); }
var root = path.join(__dirname, '..');
var repo = path.join(root, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var map = fs.readFileSync(path.join(root, 'map-clients.js'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
var BUILD = '2026-12-09-v2-autofill-introuvables-13-001';
var CACHE = 'daf-commercebox-v2-autofill-introuvables-13-2026-12-09-001';
assert(ver.build === BUILD && ver.cache === CACHE, 'version');
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(html.indexOf('function applyAutofillEmptyOnly') >= 0, 'apply empty only');
assert(html.indexOf('function promptAutofillIntrouvables13') >= 0, 'prompt');
assert(html.indexOf('function runAutofillIntrouvables13') >= 0, 'run');
assert(html.indexOf('fetchAutoFillFromSiret') >= 0, 'reuse fetch');
assert(html.indexOf('forceDept13') >= 0, 'force 13');
assert(html.indexOf('cp-hors-13') >= 0, 'conflict CP');
assert(html.indexOf('exportBackupJSONFixed') >= 0 && html.indexOf('Exporter puis remplir') >= 0, 'export+confirm');
assert(map.indexOf('map-fail-autofill-13') >= 0, 'bouton liste');
assert(map.indexOf('Remplir automatiquement les introuvables (Dép. 13)') >= 0, 'libellé');
assert(html.indexOf('v2InvalidateGeoForSite') >= 0 && html.indexOf('v2MapRunGeocode') >= 0, 'regeocode modified');

// Unité : applyAutofillEmptyOnly extrait
(function () {
  function _fieldEmpty(v) { return String(v == null ? '' : v).trim() === ''; }
  function deptFromCodePostal(cp) {
    cp = String(cp || '').replace(/\D/g, '');
    if (cp.length < 2) return '';
    if (/^97|^98/.test(cp)) return cp.slice(0, 3);
    return cp.slice(0, 2);
  }
  function applyAutofillEmptyOnly(client, data, opts) {
    opts = opts || {};
    var next = Object.assign({}, client || {});
    var filled = [], skipped = [];
    var flags = { deptForced: false, deptConflict: false, cpDept: '' };
    data = data || {};
    var map = { adresse: data.adresse, cp: data.cp, ville: data.ville, canton: data.canton, pays: data.pays || 'France' };
    Object.keys(map).forEach(function (k) {
      var val = map[k];
      if (val == null || String(val).trim() === '') { skipped.push(k); return; }
      if (!_fieldEmpty(next[k])) { skipped.push(k + ':deja'); return; }
      next[k] = String(val).trim();
      filled.push(k);
    });
    var cpDept = deptFromCodePostal(next.cp || data.cp || '');
    flags.cpDept = cpDept;
    if (!_fieldEmpty(next.dept)) skipped.push('dept:deja');
    else if (opts.forceDept13) {
      if (cpDept && cpDept !== '13') { flags.deptConflict = true; skipped.push('dept:cp-hors-13'); }
      else { next.dept = '13'; flags.deptForced = true; filled.push('dept'); }
    }
    return { next: next, filled: filled, skipped: skipped, flags: flags };
  }
  var a = applyAutofillEmptyOnly({ nom: 'A', adresse: '', cp: '', ville: '', dept: '' }, { adresse: '1 rue X', cp: '13001', ville: 'Marseille' }, { forceDept13: true });
  assert(a.next.adresse === '1 rue X' && a.next.dept === '13' && a.flags.deptForced, 'fill + force 13');
  var b = applyAutofillEmptyOnly({ nom: 'B', adresse: 'déjà', cp: '', ville: '', dept: '' }, { adresse: 'autre', cp: '13002', ville: 'Marseille' }, { forceDept13: true });
  assert(b.next.adresse === 'déjà' && b.filled.indexOf('adresse') < 0, 'ne pas écraser adresse');
  var c = applyAutofillEmptyOnly({ nom: 'C', adresse: '', cp: '', ville: '', dept: '' }, { adresse: '1 av', cp: '83000', ville: 'Toulon' }, { forceDept13: true });
  assert(c.flags.deptConflict && c.next.dept === '' && c.next.cp === '83000', 'CP hors 13 → pas de force dept');
  var d = applyAutofillEmptyOnly({ nom: 'D', adresse: '', cp: '', ville: '', dept: '84' }, { adresse: 'x', cp: '13001', ville: 'Marseille' }, { forceDept13: true });
  assert(d.next.dept === '84', 'dept existant non écrasé');
})();

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('autofill-introuvables-13-001') < 0, 'V1 intacte');
console.log('OK autofill-introuvables-guard ' + BUILD);
