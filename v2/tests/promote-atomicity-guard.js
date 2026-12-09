/**
 * Garde — promote staging→live interrompu (cause CLOUD_INTEGRITY_MISMATCH iPhone)
 * + auto-heal + debounce géocodage.
 * node v2/tests/promote-atomicity-guard.js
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

var BUILD = ver.build;
var CACHE = ver.cache;
assert(html.indexOf("APP_BUILD='" + BUILD + "'") >= 0, 'APP_BUILD');
assert(sw.indexOf(BUILD) >= 0 && sw.indexOf(CACHE) >= 0, 'SW');
assert(/autofill-ambigus|autofill-toutes-fiches|promote-atomicity|autofill-introuvables|repair-cloud-integrity/.test(BUILD), 'build lineage');

// Correctifs présents
assert(html.indexOf('function healIncompletePromote') >= 0, 'healIncompletePromote');
assert(html.indexOf('function rewriteLivePartsToMetaRev') >= 0, 'rewriteLivePartsToMetaRev');
assert(html.indexOf('function healCloudIntegrity') >= 0, 'healCloudIntegrity');
assert(html.indexOf('PROMOTE_INCOMPLETE') >= 0, 'PROMOTE_INCOMPLETE');
assert(html.indexOf('tryResumeAfterIosSuspend') >= 0, 'reprise iOS');
assert(html.indexOf('pagehide') >= 0, 'pagehide iOS');
assert(html.indexOf('geocodeBusy') >= 0 && html.indexOf('25000') >= 0, 'debounce cloud pendant géocode');
assert(map.indexOf('flushGeoPersist(!!MAP_STATE.geocodeBusy ? false : true)') >= 0
  || map.indexOf('geocodeBusy ? false : true') >= 0, 'geo flush local-only pendant busy');
assert(html.indexOf('Réparer le cloud maintenant') >= 0, 'CTA iPhone primaire intégrité');
assert(html.indexOf('Aussi dans la console') < 0, 'pas de consigne DevTools');

// Garanties
assert(html.indexOf('REFUSE_EMPTY_OVERWRITE') >= 0, 'refuse vide');
assert(html.indexOf('pas de pull') >= 0 || html.indexOf('JAMAIS pull') >= 0 || html.indexOf('jamais pull') >= 0
  || html.indexOf('JAMAIS pull écrasant') >= 0, 'pas de pull dirty');

/**
 * Unité : simule promote interrompu (méta N+1, live N, staging = N+1)
 * et vérifie que healIncompletePromote terminerait le promote.
 */
(function simulateInterruptedPromote() {
  var PARTS_STAGING_BASE = 1000000;
  var meta = { revision: 1806, parts: 1 };
  var livePayload = { clients: [{ nom: 'A' }], vehicles: [], __v2CloudRev: 1805 };
  var stagingPayload = { clients: [{ nom: 'A' }, { nom: 'B' }], vehicles: [], __v2CloudRev: 1806 };
  var store = {
    meta: Object.assign({}, meta),
    live: [JSON.stringify(livePayload)],
    staging: [JSON.stringify(stagingPayload)]
  };

  function parseLive() {
    var data = JSON.parse(store.live.join(''));
    return data;
  }
  function assertIntegrity() {
    var data = parseLive();
    var partRev = Number(data.__v2CloudRev);
    var metaRev = Number(store.meta.revision);
    if (partRev !== metaRev) {
      var err = new Error('CLOUD_INTEGRITY_MISMATCH (parts.__v2CloudRev=' + partRev + ' ≠ meta.revision=' + metaRev + ')');
      err.code = 'CLOUD_INTEGRITY_MISMATCH';
      err.partRev = partRev;
      err.metaRev = metaRev;
      throw err;
    }
    return data;
  }

  // Avant heal : mismatch (cas Alain iPhone)
  var threw = false;
  try { assertIntegrity(); } catch (e) {
    threw = e.code === 'CLOUD_INTEGRITY_MISMATCH' && e.partRev === 1805 && e.metaRev === 1806;
  }
  assert(threw, 'repro mismatch 1805≠1806');

  // Heal : copier staging → live (promote terminé), purge staging
  function healIncompletePromoteSim() {
    var stagingStr = store.staging.join('');
    if (!stagingStr) return { healed: false, reason: 'no-staging' };
    var staging = JSON.parse(stagingStr);
    if (Number(staging.__v2CloudRev) !== Number(store.meta.revision)) {
      return { healed: false, reason: 'staging-rev-mismatch' };
    }
    store.live = store.staging.slice();
    store.staging = [];
    return { healed: true, via: 'promote-staging' };
  }

  var r = healIncompletePromoteSim();
  assert(r.healed, 'heal promote staging');
  assertIntegrity();
  assert(Number(parseLive().__v2CloudRev) === 1806, 'live à 1806');
  assert(store.staging.length === 0, 'staging purgé');

  // Cas 2 : staging perdu, parts = meta-1, local dirty → rewrite
  store.live = [JSON.stringify({ clients: [{ nom: 'old' }], __v2CloudRev: 1805 })];
  store.meta.revision = 1806;
  store.staging = [];
  threw = false;
  try { assertIntegrity(); } catch (e2) { threw = e2.code === 'CLOUD_INTEGRITY_MISMATCH'; }
  assert(threw, 'mismatch sans staging');

  function rewriteLivePartsToMetaRevSim(localData, metaRev) {
    localData = Object.assign({}, localData, { __v2CloudRev: metaRev });
    store.live = [JSON.stringify(localData)];
    return { healed: true, via: 'rewrite-parts' };
  }
  var r2 = rewriteLivePartsToMetaRevSim({ clients: [{ nom: 'local-iphone' }], vehicles: [] }, 1806);
  assert(r2.healed && r2.via === 'rewrite-parts', 'rewrite');
  assertIntegrity();
  assert(parseLive().clients[0].nom === 'local-iphone', 'local iPhone conservé dans rewrite');
})();

var v1 = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
assert(v1.indexOf('healIncompletePromote') < 0, 'V1 intacte');

console.log('OK promote-atomicity-guard ' + BUILD);
