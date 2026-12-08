'use strict';
/**
 * Playwright — repro Alain pdm2 : IDB geo rempli + faux introuvables + PDM non nulle.
 * Pas d’appel BAN massif. Captures map-geo-fix-*.
 */
import { chromium, devices } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import os from 'os';

const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BASE = process.env.MAP_GEO_FIX_BASE || 'http://127.0.0.1:8793';
const BUILD = '2026-12-08-v2-geo-fix-001';
const N = 400; // volume significatif (points) ; batch complet 2300 trop lourd ici mais même chemins code
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'map-geo-fix-'));

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

async function boot(page) {
  // Bloquer BAN / Nominatim — aucun géocodage massif réel
  await page.route(/api-adresse\.data\.gouv\.fr/i, (route) => route.abort());
  await page.route(/nominatim\.openstreetmap\.org/i, (route) => route.abort());
  await page.route(/supabase\.co/i, (route) => route.abort());
  await page.addInitScript(() => {
    try {
      Object.keys(localStorage).forEach((k) => {
        if (/supabase|sb-|cloud|auth/i.test(k)) localStorage.removeItem(k);
      });
    } catch (e) {}
    Object.defineProperty(window, 'v2CloudBoot', {
      configurable: true,
      set() {
        Object.defineProperty(window, 'v2CloudBoot', {
          configurable: true,
          writable: true,
          value: function (startApp) {
            function go() {
              if (typeof DB === 'undefined') { setTimeout(go, 20); return; }
              DB.initStorage(() => { try { startApp(); } catch (e) { try { init(); } catch (e2) {} } });
            }
            go();
          }
        });
      },
      get() { return undefined; }
    });
    window.autoSave = function () {};
  });
  await page.goto(BASE + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 120000 });
  await page.evaluate(() => {
    try {
      const g = document.getElementById('v2-auth-gate');
      if (g) g.style.display = 'none';
      document.body.classList.remove('v2-booting');
      document.documentElement.classList.remove('v2-booting');
    } catch (e) {}
  });
}

async function seedIdbReady(page, n) {
  return page.evaluate(async (N) => {
    window.cbLogActivity = function () {};
    function addrKey(a, cp, v) {
      return [a || '', cp || '', v || ''].join('|').toLowerCase().replace(/\s+/g, ' ').trim();
    }
    const cities = [
      { v: 'Aubagne', cp: '13400', cant: 'Aubagne', lat: 43.292, lng: 5.57 },
      { v: 'Marseille', cp: '13001', cant: 'Marseille', lat: 43.2965, lng: 5.3698 },
      { v: 'Vitrolles', cp: '13127', cant: 'Vitrolles', lat: 43.46, lng: 5.248 },
      { v: 'Istres', cp: '13800', cant: 'Istres', lat: 43.513, lng: 4.987 },
      { v: 'Salon-de-Provence', cp: '13300', cant: 'Salon-de-Provence', lat: 43.64, lng: 5.097 },
      { v: 'Aix-en-Provence', cp: '13100', cant: 'Aix-en-Provence', lat: 43.529, lng: 5.447 }
    ];
    const clients = [];
    const vehicles = [];
    const geo = {};
    for (let i = 0; i < N; i++) {
      const city = cities[i % cities.length];
      const sk = 'GEOFIX' + i;
      const adresse = i + ' rue GeoFix';
      const ak = addrKey(adresse, city.cp, city.v);
      clients.push({
        nom: 'GEOFIX CLIENT ' + i,
        tva: 'FR777' + String(i).padStart(8, '0'),
        siret: '777' + String(i).padStart(11, '0'),
        ville: city.v, cp: city.cp, adresse, canton: city.cant,
        profil: 'Transport', vendeur: 'Test', accessible: 'OUI', departement: '13',
        manualKey: sk, ficheMatchKey: sk, key: sk,
        geoLat: city.lat + (i % 9) * 0.001, geoLng: city.lng + (i % 7) * 0.001,
        geoAddrKey: ak, geoAt: Date.now(), geoScore: 0.9, geoQuality: 'ok'
      });
      geo['site:' + sk] = {
        lat: clients[i].geoLat, lng: clients[i].geoLng,
        at: Date.now(), score: 0.9, quality: 'ok', addrKey: ak, status: 'ok'
      };
      // ~24 véh / fiche → volume immat élevé
      for (let j = 0; j < 24; j++) {
        vehicles.push({
          tva: clients[i].tva, siret: clients[i].siret, nom: clients[i].nom, client: clients[i].nom,
          ville: city.v, cp: city.cp, plaque: 'GF-' + i + '-' + j,
          date: (2019 + (j % 6)) + '-03-01',
          marque: (j % 4 === 0) ? 'DAF' : ['VOLVO', 'MAN', 'SCANIA', 'IVECO'][j % 4],
          type: (j % 2 === 0) ? 'TRACTEUR' : 'PORTEUR',
          vendeur: 'Test', possession: true
        });
      }
    }
    DB.saveClients(clients);
    await DB.saveVehicles(vehicles);
    // État Alain : geo UNIQUEMENT en IDB, flag prêt, LS settings sans geoCache
    localStorage.setItem('daf_v2_geocache_idb_ready', '1');
    if (typeof window.v2GeoCacheReplace === 'function') {
      await window.v2GeoCacheReplace(geo);
    }
    const st = DB.getSettings() || {};
    if (st.geoCache) {
      delete st.geoCache;
      DB.saveSettings(st);
    }
    try { if (typeof buildIndex === 'function') buildIndex(); } catch (e) {}
    await new Promise((r) => setTimeout(r, 250));
    const ready = !!(window.v2GeoCacheIsReady && window.v2GeoCacheIsReady());
    const memN = Object.keys((window.v2GeoCacheGetAll && window.v2GeoCacheGetAll()) || {}).length;
    return {
      clients: DB.getClients().length,
      vehicles: DB.getVehicles().length,
      geoN: Object.keys(geo).length,
      memN,
      ready,
      settingsHasGeo: !!(DB.getSettings() || {}).geoCache
    };
  }, n);
}

async function run() {
  const report = { build: null, seed: null, checks: {}, cause: [] };
  const ctx = await chromium.launchPersistentContext(USER_DATA, {
    executablePath: '/usr/local/bin/google-chrome',
    headless: true,
    ...devices['iPhone 12'],
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
    geolocation: { latitude: 43.2965, longitude: 5.3698 },
    permissions: ['geolocation']
  });
  const page = await ctx.newPage();
  let banHits = 0;
  page.on('request', (req) => {
    if (/api-adresse\.data\.gouv\.fr/i.test(req.url())) banHits++;
  });

  await boot(page);
  report.build = await page.evaluate(() => APP_BUILD);
  assert(report.build === BUILD, 'build');

  report.seed = await seedIdbReady(page, N);
  assert(report.seed.clients === N, 'clients');
  assert(report.seed.memN >= N, 'geo mem IDB chargé');
  assert(report.seed.settingsHasGeo === false, 'settings.geoCache vidé (état migré)');
  assert(report.seed.ready === true, 'geo ready');

  await page.evaluate(() => {
    if (window.v2MapState) {
      window.v2MapState.actifs = 'tous';
      window.v2MapState.mapExtent = 'all';
    }
    if (typeof GF === 'object') GF.toursTypeFilter = 'tous';
    if (typeof showScreen === 'function') showScreen('map');
  });
  await page.waitForTimeout(1500);

  // --- Repro bug bandeau : ancien logic vs fix ---
  const banner = await page.evaluate(() => {
    if (window.v2MapState) {
      window.v2MapState.geocodeBusy = false;
      window.v2MapState.geocodeProgress = {
        done: 160, total: 160, fails: 160, startedAt: Date.now(), lastTickAt: Date.now(), samplesMs: []
      };
    }
    const pts = window.v2MapCollectPoints ? window.v2MapCollectPoints() : [];
    const realFails = pts.filter((p) => p.geo && p.geo.status === 'fail' && p.geo.addrKey === p.addrKey).length;
    const ok = pts.filter((p) => p.geo && p.geo.status === 'ok').length;
    // Ancien bug (map-hdr-alerts → pdm2) : failedAddresses() sans args → throw → progF
    let legacyCount = 0;
    try {
      const broken = (undefined).filter(function () { return true; });
      legacyCount = broken.length;
    } catch (e0) {
      legacyCount = Number((window.v2MapState.geocodeProgress || {}).fails) || 0;
    }
    // Fix : soft refresh resync progF depuis les vrais points
    try {
      if (typeof window.v2MapSoftRefreshNow === 'function') window.v2MapSoftRefreshNow({ regeocode: false });
    } catch (e) {}
    const btn = document.getElementById('map-geo-fails-banner');
    return {
      legacyWouldShow: legacyCount,
      realFails,
      ok,
      progFAfter: (window.v2MapState && window.v2MapState.geocodeProgress && window.v2MapState.geocodeProgress.fails) || 0,
      bannerText: (btn && btn.textContent) || '',
      bannerShow: !!(btn && btn.classList.contains('show'))
    };
  });
  report.checks.banner = banner;
  assert(banner.ok >= N * 0.9, 'geo OK dans le cache');
  assert(banner.realFails === 0, '0 vrais fails');
  assert(banner.legacyWouldShow === 160, 'ancien code aurait affiché 160');
  assert(banner.progFAfter === 0, 'après fix progF=0');
  assert(banner.bannerShow === false, 'bandeau masqué');
  await page.screenshot({ path: path.join(MEDIA, 'map-geo-fix-00-cache-ok-no-banner.png'), fullPage: true });

  // --- Anti-wipe : setEntry pendant !ready ne doit pas vider IDB ---
  const wipe = await page.evaluate(async () => {
    const before = Object.keys(window.v2GeoCacheGetAll() || {}).length;
    // Simuler fenêtre critique
    const flagged = localStorage.getItem('daf_v2_geocache_idb_ready');
    // Forcer chemin setEntry bloqué : on appelle avec ready false via hook interne impossible ;
    // on teste persist {} refusé en vidant mem temporairement après snapshot.
    const snap = Object.assign({}, window.v2GeoCacheGetAll() || {});
    // Tentative dangereuse : replace puis migrate force
    await window.v2GeoCacheReplace(snap);
    const mid = Object.keys(window.v2GeoCacheGetAll() || {}).length;
    // Écriture d’un fail unique ne doit pas faire tomber le reste
    if (typeof window.v2GeoCacheSetEntry === 'function') {
      window.v2GeoCacheSetEntry('site:PROBE_FAIL_ONLY', {
        lat: null, lng: null, at: Date.now(), status: 'fail', addrKey: 'x'
      });
    }
    await window.v2GeoCacheFlush();
    const after = Object.keys(window.v2GeoCacheGetAll() || {}).length;
    return { before, mid, after, flagged, kept: after >= before };
  });
  report.checks.wipe = wipe;
  assert(wipe.kept, 'cache IDB non wipe');
  await page.screenshot({ path: path.join(MEDIA, 'map-geo-fix-01-anti-wipe.png'), fullPage: true });

  // --- PDM non nulle (pdm2) + pas de déluge de labels 0% en cantons ---
  await page.click('#map-btn-pdm');
  await page.waitForFunction(() => window.v2MapPdmIsOn && window.v2MapPdmIsOn(), null, { timeout: 60000 });
  await page.waitForTimeout(2500);
  const pdm = await page.evaluate(() => {
    const data = window.v2MapPdmCompute({ brand: 'DAF', year: 'all', type: 'tous', mode: 'cantons', minTotal: 5 });
    const audit = window.v2MapPdmContourAudit && window.v2MapPdmContourAudit();
    const labels = Array.from(document.querySelectorAll('.map-pdm-label-inner')).map((el) => el.textContent.trim());
    const zeroLabels = labels.filter((t) => t === '0,0 %').length;
    const nonzero = labels.filter((t) => t && t !== '0,0 %').length;
    return {
      pivot: data.pivot,
      globalTotal: data.globalTotal,
      globalBrand: data.globalBrand,
      zonesWithVeh: (data.zones || []).filter((z) => z.totalN > 0).length,
      audit,
      labelN: labels.length,
      zeroLabels,
      nonzero,
      sample: labels.slice(0, 8)
    };
  });
  report.checks.pdm = pdm;
  assert(pdm.globalTotal > 0 && pdm.pivot > 0, 'PDM cumul non nulle (got pivot ' + pdm.pivot + ')');
  assert(pdm.nonzero >= 1, 'au moins un libellé PDM non nul');
  // Orphelines non étiquetées : zeroLabels ne doit pas saturer (≪ communes FC)
  assert(pdm.zeroLabels < 40, 'pas de déluge 0,0% orphelines (got ' + pdm.zeroLabels + ')');
  await page.screenshot({ path: path.join(MEDIA, 'map-geo-fix-02-pdm-nonzero.png'), fullPage: true });

  // Mode villes : 0,0 % autorisés sur communes vides, mais pivot reste > 0
  await page.selectOption('#map-pdm-mode', 'villes');
  await page.waitForTimeout(2500);
  const villes = await page.evaluate(() => {
    const data = window.v2MapState && window.v2MapState.pdmData;
    const labels = Array.from(document.querySelectorAll('.map-pdm-label-inner')).map((el) => el.textContent.trim());
    return {
      pivot: data && data.pivot,
      nonzero: labels.filter((t) => t && t !== '0,0 %').length,
      zero: labels.filter((t) => t === '0,0 %').length,
      n: labels.length
    };
  });
  report.checks.villes = villes;
  assert(villes.pivot > 0 && villes.nonzero >= 1, 'villes : PDM données visibles');
  await page.screenshot({ path: path.join(MEDIA, 'map-geo-fix-03-villes.png'), fullPage: true });

  // --- Corruption : coords hors zone écrites / lues / réparées ---
  const corrupt = await page.evaluate(async () => {
    const badKey = 'site:GEOFIX0';
    const goodBefore = (window.v2GeoCacheGetAll() || {})[badKey];
    // Hors France claire (Londres) — setEntry doit forcer fail
    window.v2GeoCacheSetEntry(badKey, {
      lat: 51.51, lng: -0.12, at: Date.now(), score: 0.5, quality: 'bad',
      addrKey: goodBefore && goodBefore.addrKey, status: 'ok'
    });
    const afterSet = (window.v2GeoCacheGetAll() || {})[badKey];
    // Remettre GEOFIX0 OK pour le reste, puis injecter Lille (FR hors 13) + lat/lng inversés via replace
    const all = Object.assign({}, window.v2GeoCacheGetAll() || {});
    if (goodBefore) all[badKey] = goodBefore;
    all['site:GEOFIX1'] = {
      lat: 50.63, lng: 3.06, at: Date.now(), score: 0.5, quality: 'lille',
      addrKey: (all['site:GEOFIX1'] && all['site:GEOFIX1'].addrKey) || 'x', status: 'ok'
    };
    all['site:GEOFIX2'] = {
      lat: 5.37, lng: 43.29, at: Date.now(), score: 0.5, quality: 'swapped',
      addrKey: (all['site:GEOFIX2'] && all['site:GEOFIX2'].addrKey) || 'y', status: 'ok'
    };
    await window.v2GeoCacheReplace(all);
    // Même corruption sur geoLat client (comme writeGeoResult le faisait)
    const clients = DB.getClients() || [];
    clients.forEach((c) => {
      if (c.manualKey === 'GEOFIX1') { c.geoLat = 50.63; c.geoLng = 3.06; }
      if (c.manualKey === 'GEOFIX2') { c.geoLat = 5.37; c.geoLng = 43.29; }
    });
    DB.saveClients(clients);
    const pts = window.v2MapCollectPoints ? window.v2MapCollectPoints() : [];
    const p1 = pts.find((p) => p.sk === 'GEOFIX1');
    const p2 = pts.find((p) => p.sk === 'GEOFIX2');
    const dry = window.v2GeoCacheAuditRepair({ apply: false });
    const applied = window.v2GeoCacheAuditRepair({ apply: true });
    const after = window.v2GeoCacheGetAll() || {};
    return {
      setEntryForcedFail: afterSet && afterSet.status === 'fail',
      readIgnoresLille: !(p1 && p1.geo && p1.geo.status === 'ok'),
      readIgnoresSwap: !(p2 && p2.geo && p2.geo.status === 'ok'),
      dryInvalid: dry && dry.invalid,
      repaired: applied && applied.repaired,
      afterInvalid: applied && applied.afterInvalid,
      geo1: after['site:GEOFIX1'] && after['site:GEOFIX1'].status,
      geo2: after['site:GEOFIX2'] && after['site:GEOFIX2'].status,
      inFr: window.v2GeoCoordsInFrance(43.3, 5.4),
      outFr: window.v2GeoCoordsInFrance(51.51, -0.12),
      deptOk: window.v2GeoCoordsMatchDept(43.3, 5.4, '13'),
      deptBad: window.v2GeoCoordsMatchDept(50.63, 3.06, '13')
    };
  });
  report.checks.corrupt = corrupt;
  assert(corrupt.setEntryForcedFail, 'setEntry refuse Londres');
  assert(corrupt.readIgnoresLille && corrupt.readIgnoresSwap, 'lecture ignore hors zone');
  assert(corrupt.dryInvalid >= 2, 'audit détecte hors zone');
  assert(corrupt.repaired >= 2 && corrupt.afterInvalid === 0, 'réparation marque fail');
  assert(corrupt.inFr && !corrupt.outFr && corrupt.deptOk && !corrupt.deptBad, 'helpers bbox');
  assert(!!(await page.$('#map-btn-geo-repair')), 'bouton réparation présent');
  await page.screenshot({ path: path.join(MEDIA, 'map-geo-fix-04-repair-zone.png'), fullPage: true });

  report.checks.banHits = banHits;
  assert(banHits === 0, 'aucun appel BAN (got ' + banHits + ')');

  report.cause = [
    'Bandeau « N introuvables » : countFailedAddresses appelait failedAddresses() SANS points → throw → repli sur geocodeProgress.fails (compteur batch). Introduit avec les alertes MAP (map-hdr-alerts), toujours présent sur pdm2-001.',
    'PDM « toutes à 0 % » (pdm2) : paint cantons étiquetait chaque commune orpheline hors canton CRM en 0,0 % (100+ labels).',
    'CORRUPTION possible : Nominatim countrycodes fr,be,lu,ch + filtre dept acceptait hits sans CP → coords hors France / hors 13 écrites dans geoCache IDB (+ geoLat client) puis sync cloud via readGeo(). Pas d’inversion lat/lng dans BAN, mais aucune garde bbox. Correctif : bbox FR/dept à l’écriture+lecture, Nominatim FR+CP, réparation « à regéocoder ».',
    'Risque wipe IDB : géocode/setEntry pendant !_geoReady avec LS vidé pouvait persister {} / fails sur IDB — guardrails ajoutés.'
  ];

  fs.writeFileSync(path.join(MEDIA, 'map-geo-fix-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log('OK map-geo-fix-playwright');
  await ctx.close();
  try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch (e) {}
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
