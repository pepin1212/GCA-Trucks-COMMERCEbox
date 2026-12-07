'use strict';
/**
 * Audit IDB exhaustif — profil vierge + données synthétiques volumineuses.
 * Vérifie : migration, export JSON (pas de stubs), import, pages, dup base,
 * pas de wipe commerce au boot, geoCache IDB.
 */
import { chromium, devices } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import os from 'os';

const MEDIA = '/cursor/stores/self/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BASE = process.env.IDB_AUDIT_BASE || 'http://127.0.0.1:8788';
const N = 80;
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'idb-audit-chrome-'));

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}
function sha(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex').slice(0, 16);
}
function coreFingerprint(data) {
  return {
    clients: (data.clients || []).length,
    projects: (data.projects || []).length,
    vehicles: (data.vehicles || []).length,
    hotDeals: (data.hotDeals || []).length,
    deliveries: (data.deliveries || []).length,
    historyKeys: Object.keys(data.history || {}).length,
    crmKeys: Object.keys(data.crm || {}).length,
    notes: Object.keys((data.settings && data.settings.cbNotes) || {}).length,
    geoKeys: Object.keys((data.settings && data.settings.geoCache) || {}).length,
    firstClient: (data.clients && data.clients[0] && data.clients[0].nom) || null,
    hashClients: sha((data.clients || []).map((c) => c.manualKey || c.nom).sort()),
    hashGeo: sha(Object.keys((data.settings && data.settings.geoCache) || {}).sort())
  };
}

async function bootBlank(page) {
  await page.addInitScript(() => {
    // Couper toute session cloud résiduelle avant les scripts app
    try {
      Object.keys(localStorage).forEach((k) => {
        if (/supabase|sb-|cloud|auth/i.test(k)) localStorage.removeItem(k);
      });
    } catch (e) {}
    // Cloud boot local — pas de Supabase
    Object.defineProperty(window, 'v2CloudBoot', {
      configurable: true,
      set() {
        Object.defineProperty(window, 'v2CloudBoot', {
          configurable: true,
          writable: true,
          value: function (startApp) {
            function go() {
              if (typeof DB === 'undefined') { setTimeout(go, 20); return; }
              DB.initStorage(() => {
                try { startApp(); } catch (e) { try { init(); } catch (e2) {} }
              });
            }
            go();
          }
        });
      },
      get() { return undefined; }
    });
    // Sync cloud no-op (pas d’écriture Supabase)
    window.v2CloudPushNow = async function () { return { ok: true, mocked: true }; };
    window.autoSave = function () {};
    window.v2CloudIsReadOnly = function () { return false; };
  });
  // Bloquer le réseau Supabase (pull parasite)
  await page.route(/supabase\.co/i, (route) => route.abort());
  await page.goto(BASE + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 90000 });
  await page.evaluate(() => {
    try {
      const g = document.getElementById('v2-auth-gate');
      if (g) g.style.display = 'none';
      document.body.classList.remove('v2-booting');
      document.documentElement.classList.remove('v2-booting');
    } catch (e) {}
  });
}

async function seedVolume(page, n) {
  return page.evaluate(async (n) => {
    window.cbLogActivity = function () {};
    // Nettoyer base active (IDB+mem+stubs) pour éviter pollution profil Chrome partagé
    try {
      if (typeof DB.purgeCoreForBase === 'function') await DB.purgeCoreForBase(DB.getBase());
      if (typeof DB.purgeVehiclesForBase === 'function') await DB.purgeVehiclesForBase(DB.getBase());
    } catch (ePurge) {}
    const clients = [];
    const geo = {};
    const history = {};
    const crm = {};
    const projects = [];
    const hotDeals = [];
    const deliveries = [];
    for (let i = 0; i < n; i++) {
      const sk = 'IDBAUD' + i;
      const addr = i + ' rue Audit IDB';
      const cp = '13400';
      const ville = 'Aubagne';
      const addrKey = [addr, cp, ville].join('|').toLowerCase().replace(/\s+/g, ' ').trim();
      clients.push({
        nom: 'IDB AUDIT ' + i,
        tva: 'FR666' + String(i).padStart(8, '0'),
        siret: '666' + String(i).padStart(11, '0'),
        ville, cp, adresse: addr, canton: 'Aubagne',
        profil: 'Transport', vendeur: 'Test', accessible: 'OUI',
        departement: '13', manualKey: sk, ficheMatchKey: sk, key: sk
      });
      geo['site:' + sk] = {
        lat: 43.29 + (i % 40) * 0.002, lng: 5.57, status: 'ok', addrKey, at: Date.now()
      };
      history[sk] = [{ date: '2026-01-01T10:00:00.000Z', type: 'SIMPLE VISITE', text: 'visite ' + i }];
      crm[sk] = { score: 10 + (i % 5), notes: 'crm ' + i };
      if (i % 10 === 0) {
        projects.push({
          id: 'proj_idb_' + i, tva: clients[i].tva, siteKey: sk, nom: clients[i].nom,
          status: 'EN_COURS', date: '2026-06-01', commentaire: 'synth', camions: 1
        });
        hotDeals.push({
          id: 'deal_idb_' + i, created: '2026-06-01', siteKey: sk,
          tva: clients[i].tva, client: clients[i].nom,
          lines: [{ type: 'TRACTEUR', vnvo: 'VN', qty: 1 }]
        });
      }
      if (i % 15 === 0) {
        deliveries.push({
          id: 'del_idb_' + i, date: '2026-07-01', siteKey: sk,
          client: clients[i].nom, type: 'TRACTEUR', vnvo: 'VN', qty: 1, paid: false
        });
      }
    }
    const st = Object.assign({}, DB.getSettings() || {});
    st.cbNotes = { IDBAUD0: [{ id: 'n1', text: 'Note IDB audit', at: Date.now(), author: 'Test' }] };
    st.siteEtatProspection = { IDBAUD0: 'a_visiter' };
    st.geoCache = geo;
    DB.saveClients(clients);
    DB.saveProjects(projects);
    DB.saveHistory(history);
    DB.saveCRM(crm);
    DB.saveSettings(st);
    if (typeof saveHotDeals === 'function') saveHotDeals(hotDeals);
    else DB.set('hotDeals', hotDeals);
    if (typeof saveDeliveries === 'function') saveDeliveries(deliveries);
    else DB.set('deliveries', deliveries);
    await DB.saveVehicles([{
      tva: clients[0].tva, siret: clients[0].siret, nom: clients[0].nom, client: clients[0].nom,
      ville: 'Aubagne', cp: '13400', plaque: 'ID-001-AA', date: '2024-01-01',
      marque: 'DAF', type: 'TRACTEUR', vendeur: 'Test'
    }]);
    // Laisser les persistCoreLeaf async se terminer avant remigration / reload
    await new Promise((r) => setTimeout(r, 400));
    if (typeof window.v2GeoCacheFlush === 'function') window.v2GeoCacheFlush();
    // geoCache : forcer migration LS→IDB (settings.geoCache vient d’être rempli)
    try { localStorage.removeItem('daf_v2_geocache_idb_ready'); } catch (e) {}
    const migGeo = await window.v2GeoCacheMigrate(true);
    // Remigration cœur sans wipe : retire flags puis migrate (doit garder mem/IDB)
    const clientsBeforeRemig = DB.getClients().length;
    try { localStorage.removeItem('daf_v2_core_idb_ready'); } catch (e) {}
    try { localStorage.removeItem('daf_v2_core_idb_lightened'); } catch (e) {}
    const migCore = await DB.migrateCoreToIdb(DB.getBase());
    const clientsAfterRemig = DB.getClients().length;
    const backup = typeof getBackupData === 'function' ? getBackupData() : null;
    const stAfter = DB.getSettings() || {};
    const lsClientsRaw = localStorage.getItem('daf_v2_' + DB.getBase() + '_clients');
    let lsStub = false;
    try {
      const p = JSON.parse(lsClientsRaw || 'null');
      lsStub = !!(p && p._v2idb === 1);
    } catch (e) {}
    return {
      migCore, migGeo,
      clientsBeforeRemig, clientsAfterRemig,
      clients: DB.getClients().length,
      projects: DB.getProjects().length,
      geoKeys: Object.keys(window.v2GeoCacheGet() || {}).length,
      settingsHasGeo: !!(stAfter.geoCache && Object.keys(stAfter.geoCache).length),
      lsStub,
      coreMode: DB.getCoreMode && DB.getCoreMode(),
      backupFp: backup ? {
        clients: (backup.clients || []).length,
        geo: Object.keys((backup.settings && backup.settings.geoCache) || {}).length,
        hotDeals: (backup.hotDeals || []).length,
        deliveries: (backup.deliveries || []).length,
        notes: !!((backup.settings && backup.settings.cbNotes || {}).IDBAUD0),
        first: backup.clients && backup.clients[0] && backup.clients[0].nom
      } : null,
      backup
    };
  }, n);
}

async function run() {
  const report = { build: null, steps: {}, consoleErrors: [] };
  // Profil Chrome éphémère — évite pollution IndexedDB entre runs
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
  page.on('console', (msg) => {
    if (msg.type() === 'error') report.consoleErrors.push(msg.text());
  });

  await bootBlank(page);
  report.build = await page.evaluate(() => APP_BUILD);

  // --- Seed + migrate ---
  const seed = await seedVolume(page, N);
  report.steps.seed = {
    clients: seed.clients,
    projects: seed.projects,
    geoKeys: seed.geoKeys,
    settingsHasGeo: seed.settingsHasGeo,
    lsStub: seed.lsStub,
    coreMode: seed.coreMode,
    backupFp: seed.backupFp,
    migMode: seed.migCore && seed.migCore.mode
  };
  assert(seed.clients === N, 'seed clients');
  assert(seed.geoKeys >= N, 'geo keys');
  assert(seed.settingsHasGeo === false, 'settings.geoCache stripped');
  assert(seed.backupFp.clients === N, 'export clients post-migrate');
  assert(seed.backupFp.geo >= N, 'export geoCache plein (pas stub)');
  assert(seed.backupFp.notes === true, 'export notes');
  assert(seed.backupFp.hotDeals >= 1, 'export hotDeals');
  assert(!(seed.backup && seed.backup.clients && seed.backup.clients._v2idb), 'clients pas stub');

  const fpBefore = coreFingerprint(seed.backup);
  await page.screenshot({ path: path.join(MEDIA, 'idb-audit-00-after-migrate.png'), fullPage: true });

  // --- Reload : données toujours là, pas wipe commerce ---
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 90000 });
  await page.evaluate(() => {
    try {
      const g = document.getElementById('v2-auth-gate');
      if (g) g.style.display = 'none';
      document.body.classList.remove('v2-booting');
      document.documentElement.classList.remove('v2-booting');
    } catch (e) {}
  });
  await page.waitForTimeout(800);

  const afterReload = await page.evaluate(() => {
    const b = getBackupData();
    return {
      clients: DB.getClients().length,
      hotDeals: (typeof getHotDeals === 'function' ? getHotDeals() : []).length,
      deliveries: (typeof getDeliveries === 'function' ? getDeliveries() : []).length,
      geo: Object.keys(window.v2GeoCacheGet() || {}).length,
      backup: b,
      // migrateCommerceStorage ne doit pas avoir vidé
      stubStill: (function () {
        try {
          const p = JSON.parse(localStorage.getItem('daf_v2_' + DB.getBase() + '_clients') || 'null');
          return !!(p && p._v2idb === 1) || DB.getCoreMode() === 'idb';
        } catch (e) { return false; }
      })()
    };
  });
  report.steps.reload = {
    clients: afterReload.clients,
    hotDeals: afterReload.hotDeals,
    deliveries: afterReload.deliveries,
    geo: afterReload.geo
  };
  assert(afterReload.clients === N, 'reload clients intact');
  assert(afterReload.geo >= N, 'reload geo intact');
  // hotDeals : ne doivent PAS être vidés (stubs/migrateCommerce). Des affaires
  // peuvent être recréées depuis les projets à l’init UI → on exige ≥ seed.
  assert(afterReload.hotDeals >= seed.backupFp.hotDeals,
    'reload hotDeals non vidés (avant=' + seed.backupFp.hotDeals + ' après=' + afterReload.hotDeals + ')');
  assert(afterReload.deliveries >= seed.backupFp.deliveries, 'reload deliveries non vidées');
  const fpAfterReload = coreFingerprint(afterReload.backup);
  assert(fpAfterReload.hashClients === fpBefore.hashClients, 'fingerprint clients stable');
  assert(fpAfterReload.hashGeo === fpBefore.hashGeo, 'fingerprint geo stable');
  await page.screenshot({ path: path.join(MEDIA, 'idb-audit-01-reload.png'), fullPage: true });

  // --- Création client / affaire / note ---
  const created = await page.evaluate(() => {
    const clients = DB.getClients();
    clients.push({
      nom: 'IDB NEW CLIENT',
      tva: 'FR66699999999',
      siret: '66699999999999',
      ville: 'Aubagne', cp: '13400', adresse: '99 rue Nouvelle',
      canton: 'Aubagne', profil: 'Transport', vendeur: 'Test', accessible: 'OUI',
      departement: '13', manualKey: 'IDBNEW', ficheMatchKey: 'IDBNEW', key: 'IDBNEW'
    });
    DB.saveClients(clients);
    const st = Object.assign({}, DB.getSettings() || {});
    st.cbNotes = st.cbNotes || {};
    st.cbNotes.IDBNEW = [{ id: 'n2', text: 'Note nouveau', at: Date.now(), author: 'Test' }];
    DB.saveSettings(st);
    const deals = (typeof getHotDeals === 'function' ? getHotDeals() : []).slice();
    deals.push({
      id: 'deal_new_idb', created: '2026-12-07', siteKey: 'IDBNEW',
      tva: 'FR66699999999', client: 'IDB NEW CLIENT',
      lines: [{ type: 'TRACTEUR', vnvo: 'VN', qty: 1 }]
    });
    if (typeof saveHotDeals === 'function') saveHotDeals(deals);
    else DB.set('hotDeals', deals);
    const b = getBackupData();
    return {
      clients: DB.getClients().length,
      notes: !!((b.settings.cbNotes || {}).IDBNEW),
      deals: (b.hotDeals || []).length,
      found: !!(DB.getClients() || []).find((c) => c.manualKey === 'IDBNEW')
    };
  });
  report.steps.created = created;
  assert(created.clients === N + 1, 'client créé');
  assert(created.notes && created.found, 'note + client');

  // --- Import JSON (réappliquer backup) ---
  const imported = await page.evaluate(async (backup) => {
    if (typeof applyBackupData === 'function') {
      await applyBackupData(backup);
    } else {
      DB.saveClients(backup.clients || []);
      DB.saveProjects(backup.projects || []);
      DB.saveCRM(backup.crm || {});
      DB.saveHistory(backup.history || {});
      DB.saveSettings(backup.settings || {});
      if (typeof saveHotDeals === 'function') saveHotDeals(backup.hotDeals || []);
      if (typeof saveDeliveries === 'function') saveDeliveries(backup.deliveries || []);
      if (typeof window.v2GeoCacheReplace === 'function' && backup.settings && backup.settings.geoCache) {
        await window.v2GeoCacheReplace(backup.settings.geoCache);
      }
      if (backup.vehicles) await DB.saveVehicles(backup.vehicles);
    }
    await new Promise((r) => setTimeout(r, 300));
    const b2 = getBackupData();
    return {
      clients: (b2.clients || []).length,
      geo: Object.keys((b2.settings && b2.settings.geoCache) || {}).length,
      vehicles: (b2.vehicles || []).length
    };
  }, seed.backup);
  report.steps.imported = imported;
  assert(imported.clients === N, 'import restaure N clients');
  assert(imported.geo >= N, 'import restaure geo');
  assert(imported.vehicles >= 1, 'import restaure véhicules');

  // --- Pages principales ---
  const pages = {};
  for (const screen of ['map', 'marche', 'affaires', 'activite', 'more']) {
    await page.evaluate((s) => {
      if (typeof showScreen === 'function') showScreen(s);
    }, screen);
    await page.waitForTimeout(900);
    const shot = 'idb-audit-page-' + screen + '.png';
    await page.screenshot({ path: path.join(MEDIA, shot), fullPage: true });
    pages[screen] = await page.evaluate((s) => {
      const errSplash = document.documentElement.classList.contains('v2-booting');
      let countHint = null;
      try {
        if (s === 'map') {
          const st = window.v2MapState || {};
          if (st) st.mapExtent = 'all';
          if (st) st.actifs = 'tous';
          if (typeof window.v2MapRefreshMarkers === 'function') window.v2MapRefreshMarkers();
          countHint = (window.v2MapCollectPoints && window.v2MapCollectPoints().length) || st._lastMarkerCount || 0;
        } else if (s === 'marche') {
          countHint = (DB.getClients() || []).length;
        } else if (s === 'affaires') {
          countHint = (typeof getHotDeals === 'function' ? getHotDeals() : []).length;
        } else if (s === 'activite') {
          countHint = 'ok';
        } else if (s === 'more') {
          countHint = (typeof window.v2StorageSnapshot === 'function')
            ? !!(window.v2StorageSnapshot())
            : true;
        }
      } catch (e) { countHint = 'err:' + e.message; }
      return { splash: errSplash, hint: countHint, screen: s };
    }, screen);
  }
  report.steps.pages = pages;
  assert(pages.map.splash === false, 'MAP sans splash');
  assert(pages.marche.hint === N, 'Marché voit clients');
  await page.screenshot({ path: path.join(MEDIA, 'idb-audit-02-pages-done.png'), fullPage: true });

  // --- Dup base post-lighten ---
  const dup = await page.evaluate(async () => {
    const from = DB.getBase();
    const to = 'base_idb_dup_test';
    const bases = DB.getBases();
    bases[to] = 'Copie audit';
    DB.saveBases(bases);
    const ok = await DB.copyCoreToBase(from, to);
    await DB.copyVehiclesToBase(from, to);
    DB.setBase(to);
    // Attendre hydrate
    await new Promise((r) => setTimeout(r, 600));
    if (DB.isCoreReady && !DB.isCoreReady()) {
      await new Promise((r) => {
        const t = setInterval(() => {
          if (DB.isCoreReady()) { clearInterval(t); r(); }
        }, 100);
        setTimeout(r, 3000);
      });
    }
    const clients = (DB.getClients() || []).length;
    const geo = Object.keys((window.v2GeoCacheGet && window.v2GeoCacheGet()) || {}).length;
    const b = getBackupData();
    // Revenir
    DB.setBase(from);
    return { ok, clients, geo, backupClients: (b.clients || []).length };
  });
  report.steps.dup = dup;
  assert(dup.clients === N, 'base dupliquée a les clients (pas stubs vides)');
  assert(dup.backupClients === N, 'export sur copie plein');
  await page.screenshot({ path: path.join(MEDIA, 'idb-audit-03-dup-base.png'), fullPage: true });

  // --- Sync cloud mock push payload ---
  const cloud = await page.evaluate(() => {
    const payload = getBackupData();
    const stubish = !!(payload.clients && payload.clients._v2idb);
    return {
      mockedPush: true,
      clients: (payload.clients || []).length,
      geo: Object.keys((payload.settings && payload.settings.geoCache) || {}).length,
      stubish,
      vehicles: (payload.vehicles || []).length
    };
  });
  report.steps.cloud = cloud;
  assert(cloud.stubish === false, 'push cloud pas de stub');
  assert(cloud.clients === N, 'push cloud clients');
  assert(cloud.geo >= N, 'push cloud geo');

  // Filtrer erreurs console bruit (404 leaflet tiles / POST mock)
  const realErr = report.consoleErrors.filter((t) =>
    !/404|501|Failed to load resource|favicon|tile\.openstreetmap/i.test(t)
  );
  report.realConsoleErrors = realErr;
  assert(realErr.length === 0, 'pas d’erreur console métier (' + realErr.slice(0, 3).join(' | ') + ')');

  fs.writeFileSync(path.join(MEDIA, 'idb-audit-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log('OK idb-audit-playwright');
  await ctx.close();
  try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch (e) {}
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
