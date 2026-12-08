/**
 * Garde — revue complète V2 (correctifs sync / PDM / recherche / SW V2-only).
 * Exécution : node v2/tests/revue-complete-guard.js
 */
'use strict';

var fs = require('fs');
var path = require('path');
var vm = require('vm');

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
var ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
var man = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

var BUILD = '2026-12-08-v2-revue-complete-001';
var CACHE = 'daf-commercebox-v2-revue-complete-2026-12-08-001';

assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD index');
assert(sw.indexOf(BUILD) >= 0, 'APP_BUILD SW');
assert(sw.indexOf(CACHE) >= 0, 'SW CACHE');
assert(ver.build === BUILD, 'version.json build');
assert(ver.cache === CACHE, 'version.json cache');
assert(String(man.start_url || '').indexOf(BUILD) >= 0, 'manifest start_url aligné');
assert(html.indexOf('map-clients.js?v=' + BUILD) >= 0, 'map-clients query alignée');

// dafForceAppUpdate : scope /v2/ + caches préfixe v2
assert(html.indexOf("indexOf('daf-commercebox-v2-')===0") >= 0, 'force-update filtre caches v2');
assert(html.indexOf('/v2/') >= 0 && html.indexOf('dafForceAppUpdate') >= 0, 'force-update présent');
assert(/getRegistrations[\s\S]*filter[\s\S]*\/v2\//.test(html), 'force-update filtre scope /v2/');
assert(!/dafForceAppUpdate[\s\S]{0,400}regs\|\|\[\]\)\.map\(function\(r\)\{return r\.unregister/.test(html),
  'force-update ne désinscrit plus tous les SW');

// Activité → autoSave
assert(/function deleteActivityEntry\(sig\)\{[\s\S]{0,900}autoSave\(\)/.test(html), 'deleteActivityEntry autoSave');
assert(/window\.clearActivityLog=function\(\)\{[\s\S]{0,500}autoSave\(\)/.test(html), 'clearActivityLog autoSave');

// Camembert : isPorteur + typeVerifier hors porteurs
assert(html.indexOf('filtVeh.filter(isPorteur).length') >= 0, 'porteurs via isPorteur');
assert(html.indexOf('typeVerifierTp') >= 0, 'type à vérifier affiché à part');
assert(html.indexOf('filtVeh.filter(function(v){return !isTracteur(v);}).length') < 0,
  'plus de porteurs = !tracteur');

// Recherches accent-insensitive
assert(/searchMarcheSuggestions[\s\S]{0,300}norm\(/.test(html), 'Marché search norm');
assert(html.indexOf("var qn=q?(typeof norm==='function'?norm(q):q.toLowerCase()):''") >= 0, 'Affaires/Activité qn');

// syncWonDeals : pas de changed=true systématique
assert(/kept\.push\(base\);\s*if\(i>=0\)usedLivIdx\[i\]=1;\s*else changed=true/.test(html),
  'syncWonDeals changed seulement si nouveau');

// getBackupData gate
assert(/getBackupData\(\)\{[\s\S]{0,200}CORE_NOT_READY/.test(html), 'getBackupData refuse si cœur pas prêt');

// Splash timeout ne révèle pas si cloud pas settled
assert(html.indexOf('__v2CloudBootSettled') >= 0, 'flag cloud settled');
assert(html.indexOf('data-boot-timeout') >= 0, 'timeout splash sans reveal faux');

// Hors ligne RO réelle
assert(html.indexOf('v2AllowLocalWrite') >= 0, 'v2AllowLocalWrite');
assert(/set\(k,v\)\{\s*if\(typeof window\.v2AllowLocalWrite/.test(html), 'DB.set gardé RO');
assert(html.indexOf("modifs locales bloquées") >= 0 || html.indexOf('modifications locales bloquées') >= 0,
  'message RO clair');

// Heartbeat / reconcile erreurs visibles
assert(/tickHeartbeat[\s\S]{0,2500}setSyncStatus\('error'/.test(html)
  || /catch\(function\(err\)\{\s*if\(!online\(\)\)\{enterReadOnly\('offline'\);\}\s*else\{\s*setSyncStatus\('error'/.test(html),
  'heartbeat erreur visible');
assert(/reconcileFromCloud[\s\S]{0,1200}setSyncStatus\('error'/.test(html)
  || html.indexOf("resync cloud échouée") >= 0, 'reconcile erreur visible');

// Staging cloud + intégrité
assert(html.indexOf('PARTS_STAGING_BASE') >= 0, 'staging parts');
assert(html.indexOf('assertPayloadIntegrity') >= 0, '__v2CloudRev check');
assert(html.indexOf('CLOUD_INTEGRITY_MISMATCH') >= 0, 'mismatch code');
assert(html.indexOf('BroadcastChannel') >= 0 && html.indexOf('daf_v2_tab_lock') >= 0, 'verrou onglets');

// --- Unité : recherche accents ---
var normFn = function (s) {
  return String(s || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
};
assert(normFn("Côte d'Azur").indexOf(normFn('cote')) >= 0, 'fold accents Côte→cote');
assert(normFn('Vitrolles').indexOf(normFn('vitrollès')) >= 0, 'fold accents vitrollès');

// --- Unité : syncWonDeals changed logic (extrait simulé) ---
(function () {
  var changed = false;
  var i = 0; // existing
  if (i >= 0) { /* keep */ } else changed = true;
  assert(changed === false, 'existant ne force pas changed');
  i = -1;
  changed = false;
  if (i >= 0) { } else changed = true;
  assert(changed === true, 'nouveau force changed');
})();

// --- Unité : camembert exclusion ---
(function () {
  function vehicleTypeCategory(v) {
    var t = String((v && v.type) || '').toUpperCase();
    if (t.indexOf('TRACT') >= 0) return 'tracteur';
    if (t.indexOf('PORT') >= 0) return 'porteur';
    return 'verifier';
  }
  function isTracteur(v) { return vehicleTypeCategory(v) === 'tracteur'; }
  function isPorteur(v) { return vehicleTypeCategory(v) === 'porteur'; }
  function isTypeVerifier(v) { return vehicleTypeCategory(v) === 'verifier'; }
  var filtVeh = [
    { type: 'TRACTEUR' },
    { type: 'PORTEUR' },
    { type: 'TYPE À VÉRIF.' },
    { type: '' }
  ];
  var tracteurs = filtVeh.filter(isTracteur).length;
  var porteurs = filtVeh.filter(isPorteur).length;
  var typeVerifierTp = filtVeh.filter(isTypeVerifier).length;
  var oldPorteurs = filtVeh.filter(function (v) { return !isTracteur(v); }).length;
  assert(tracteurs === 1 && porteurs === 1 && typeVerifierTp === 2, 'counts T/P/V');
  assert(oldPorteurs === 3, 'ancien bug comptait 3 porteurs');
  assert(porteurs !== oldPorteurs, 'correctif exclut vérif des porteurs');
})();

// --- Unité : staging / intégrité ---
(function () {
  function assertPayloadIntegrity(data, meta) {
    if (!data || data.__v2CloudRev == null) return data;
    var metaRev = Number(meta && meta.revision || 0) || 0;
    if (Number(data.__v2CloudRev) !== metaRev) {
      var err = new Error('CLOUD_INTEGRITY_MISMATCH');
      err.code = 'CLOUD_INTEGRITY_MISMATCH';
      throw err;
    }
    delete data.__v2CloudRev;
    return data;
  }
  var ok = assertPayloadIntegrity({ clients: [], __v2CloudRev: 5 }, { revision: 5 });
  assert(ok.__v2CloudRev == null, 'strip rev after ok');
  var threw = false;
  try { assertPayloadIntegrity({ clients: [], __v2CloudRev: 6 }, { revision: 5 }); }
  catch (e) { threw = e.code === 'CLOUD_INTEGRITY_MISMATCH'; }
  assert(threw, 'mismatch détecté (coupure mid-sync)');
})();

// --- Unité : force-update filtre ---
(function () {
  var regs = [
    { scope: 'https://example.com/' },
    { scope: 'https://example.com/v2/' },
    { scope: 'https://example.com/v2/index.html' }
  ];
  var kept = regs.filter(function (r) {
    var sc = String((r && r.scope) || '');
    return /\/v2\/?$/.test(sc) || sc.indexOf('/v2/') >= 0;
  });
  assert(kept.length === 2, 'filtre SW garde seulement /v2/');
  var keys = ['daf-commercebox-v2-abc', 'daf-commercebox-v106', 'other'];
  var del = keys.filter(function (k) { return String(k || '').indexOf('daf-commercebox-v2-') === 0; });
  assert(del.length === 1 && del[0].indexOf('v2-') >= 0, 'filtre caches v2 only');
})();

console.log('OK revue-complete-guard ' + BUILD);
