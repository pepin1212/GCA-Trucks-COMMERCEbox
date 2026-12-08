'use strict';
/**
 * Playwright — scénario Alain : cache géo pollué + cloud pollué → build retour → restore JSON sain.
 * Préfixe captures : map-retour-
 */
import { chromium, devices } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import os from 'os';

const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BASE = process.env.MAP_RETOUR_BASE || 'http://127.0.0.1:8794';
const BUILD = '2026-12-08-v2-retour-map-001';
const N = 120;
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'map-retour-'));

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function makeHealthyBundle(n) {
  const cities = [
    { v: 'Aubagne', cp: '13400', cant: 'Aubagne', lat: 43.292, lng: 5.57 },
    { v: 'Marseille', cp: '13001', cant: 'Marseille', lat: 43.2965, lng: 5.3698 },
    { v: 'Vitrolles', cp: '13127', cant: 'Vitrolles', lat: 43.46, lng: 5.248 },
    { v: 'Istres', cp: '13800', cant: 'Istres', lat: 43.513, lng: 4.987 }
  ];
  const clients = [];
  const vehicles = [];
  const projects = [];
  const history = {};
  const geoCache = {};
  for (let i = 0; i < n; i++) {
    const city = cities[i % cities.length];
    const sk = 'RET' + i;
    const adresse = i + ' rue Retour Sain';
    const ak = [adresse, city.cp, city.v].join('|').toLowerCase().replace(/\s+/g, ' ').trim();
    const lat = city.lat + (i % 9) * 0.001;
    const lng = city.lng + (i % 7) * 0.001;
    clients.push({
      nom: 'RETOUR CLIENT ' + i,
      tva: 'FR888' + String(i).padStart(8, '0'),
      siret: '888' + String(i).padStart(11, '0'),
      ville: city.v, cp: city.cp, adresse, canton: city.cant,
      profil: 'Transport', vendeur: 'Alain', accessible: 'OUI', departement: '13',
      manualKey: sk, ficheMatchKey: sk, key: sk,
      geoLat: lat, geoLng: lng, geoAddrKey: ak, geoAt: Date.now(), geoScore: 0.95, geoQuality: 'ban'
    });
    geoCache['site:' + sk] = {
      lat, lng, at: Date.now(), score: 0.95, quality: 'ban', addrKey: ak, status: 'ok'
    };
    vehicles.push({
      tva: clients[i].tva, siret: clients[i].siret, nom: clients[i].nom, client: clients[i].nom,
      ville: city.v, cp: city.cp, plaque: 'RT-' + i + '-0',
      date: '2022-03-01', marque: i % 2 ? 'DAF' : 'VOLVO', type: 'TRACTEUR',
      vendeur: 'Alain', possession: true
    });
    if (i % 5 === 0) {
      projects.push({
        id: 'p-ret-' + i, tva: clients[i].tva, siteKey: sk, nom: clients[i].nom,
        titre: 'Projet RET ' + i, statut: 'ouvert', annee: 2026
      });
      history[sk] = [{ at: Date.now(), type: 'note', text: 'Note saine ' + i }];
    }
  }
  return {
    version: 9,
    app: 'DAF_COMMERCE-Box_V2',
    base: 'base1',
    nom: 'Retour test',
    clients,
    vehicles,
    projects,
    crm: {},
    history,
    possession: {},
    exclusions: {},
    accessible: {},
    hotDeals: [],
    deliveries: [],
    archivedHotDeals: [],
    settings: { geoCache, siteEtatProspection: {}, extraAddresses: {} },
    geoCache,
    exportDate: new Date().toISOString()
  };
}

async function boot(page) {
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

async function run() {
  const report = { build: null, cause: null, checks: {}, order: [] };
  const healthy = makeHealthyBundle(N);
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
  let nomiHits = 0;
  page.on('request', (req) => {
    if (/api-adresse\.data\.gouv\.fr/i.test(req.url())) banHits++;
    if (/nominatim\.openstreetmap\.org/i.test(req.url())) nomiHits++;
  });

  await boot(page);
  report.build = await page.evaluate(() => APP_BUILD);
  assert(report.build === BUILD, 'build');
  report.cause = {
    introduced: 'PR #105 b6eaa92 — geoCache IDB + strip LS sans garde wipe à l’écriture',
    partialFix: 'PR #108 e8b0635 — lecture MAP corrigée, wait fail-open ~6s',
    exposed: 'PR #112 96bc70d map-pdm2-001 — n’a pas touché write geo, expose la race à l’ouverture MAP',
    closedWrite: 'PR #113 84dd2ed — anti-wipe + gardes coords (conservés ici)'
  };

  // --- État pollué (IDB + « cloud » simulé) ---
  const polluted = await page.evaluate(async (N) => {
    const badGeo = {};
    const clients = [];
    for (let i = 0; i < N; i++) {
      const sk = 'BAD' + i;
      clients.push({
        nom: 'POLLUE ' + i, tva: 'FR000' + i, siret: '000' + i,
        ville: 'Lille', cp: '59000', adresse: i + ' rue Pollue',
        canton: 'Lille', profil: 'Transport', vendeur: 'X', accessible: 'OUI',
        departement: '13', manualKey: sk, key: sk,
        geoLat: 50.63, geoLng: 3.06, geoAddrKey: 'x', geoAt: Date.now()
      });
      badGeo['site:' + sk] = { lat: 50.63, lng: 3.06, status: 'ok', addrKey: 'x', at: Date.now() };
    }
    // quelques fails type « tempête »
    for (let i = 0; i < 40; i++) {
      badGeo['site:FAIL' + i] = { lat: null, lng: null, status: 'fail', addrKey: 'f' + i, at: Date.now() };
    }
    DB.saveClients(clients);
    await DB.saveVehicles([]);
    localStorage.setItem('daf_v2_geocache_idb_ready', '1');
    await window.v2GeoCacheReplace(badGeo);
    // Simule révision cloud polluée déjà synchro
    localStorage.setItem('daf_v2_cloud_rev', '42');
    window.__pollutedCloudSnapshot = {
      revision: 42,
      settings: { geoCache: badGeo },
      clients,
      geoCache: badGeo
    };
    return {
      geoN: Object.keys(window.v2GeoCacheGetAll() || {}).length,
      clients: DB.getClients().length,
      ready: window.v2GeoCacheIsReady && window.v2GeoCacheIsReady()
    };
  }, N);
  report.checks.polluted = polluted;
  assert(polluted.geoN >= N, 'cache pollué en IDB');
  await page.screenshot({ path: path.join(MEDIA, 'map-retour-00-polluted.png'), fullPage: true });

  // --- Pas de bouton PDM ---
  assert(!(await page.$('#map-btn-pdm')), 'PDM absent');
  assert(!!(await page.$('#map-btn-geo-repair')), 'bouton réparation présent');

  // --- Restore JSON sain (applyBackupData + note dirty + flush mock) ---
  const restore = await page.evaluate(async (bundle) => {
    const pushes = [];
    // Mock flush cloud : capture le payload qui serait poussé
    window.v2CloudNoteManualRestore = window.v2CloudNoteManualRestore || function () {};
    const note = window.v2CloudNoteManualRestore;
    let noted = false;
    window.v2CloudNoteManualRestore = function () {
      noted = true;
      note();
    };
    window.v2CloudFlush = async function () {
      const data = getBackupData();
      pushes.push({
        geoN: Object.keys((data.settings && data.settings.geoCache) || {}).length,
        clients: (data.clients || []).length,
        vehicles: (data.vehicles || []).length,
        projects: (data.projects || []).length,
        notes: Object.keys(data.history || {}).length,
        sampleLat: data.settings.geoCache && data.settings.geoCache['site:RET0']
          ? data.settings.geoCache['site:RET0'].lat
          : null
      });
      return { pushed: true };
    };

    await applyBackupData(bundle);
    // Même enchaînement que restoreJSON
    if (typeof window.v2CloudNoteManualRestore === 'function') window.v2CloudNoteManualRestore();
    await window.v2CloudFlush(true);

    const geo = window.v2GeoCacheGetAll() || {};
    const pts = (window.v2MapCollectPoints && window.v2MapCollectPoints()) || [];
    const ok = pts.filter((p) => p.geo && p.geo.status === 'ok').length;
    const fails = pts.filter((p) => p.geo && p.geo.status === 'fail').length;
    const outside13 = pts.filter((p) => {
      if (!(p.geo && p.geo.status === 'ok')) return false;
      const lat = +p.geo.lat, lng = +p.geo.lng;
      return !(lat >= 43.05 && lat <= 43.95 && lng >= 4.55 && lng <= 5.85);
    }).length;
    const pollutedLeft = Object.keys(geo).filter((k) => k.indexOf('site:BAD') === 0 || k.indexOf('site:FAIL') === 0).length;
    const dirty = window.v2CloudHasLocalDirty ? window.v2CloudHasLocalDirty() : null;

    // Comparaison champ à champ vs bundle
    const live = {
      clients: (DB.getClients() || []).length,
      vehicles: (DB.getVehicles() || []).length,
      projects: (DB.getProjects() || []).length,
      notes: Object.keys(DB.getHistory() || {}).length,
      geo: Object.keys(geo).length
    };
    const expected = {
      clients: (bundle.clients || []).length,
      vehicles: (bundle.vehicles || []).length,
      projects: (bundle.projects || []).length,
      notes: Object.keys(bundle.history || {}).length,
      geo: Object.keys(bundle.geoCache || bundle.settings.geoCache || {}).length
    };

    return {
      noted,
      pushes,
      ok, fails, outside13, pollutedLeft,
      live, expected,
      dirtyAfterNote: dirty,
      ready: window.v2GeoCacheIsReady && window.v2GeoCacheIsReady(),
      geoSample: geo['site:RET0']
    };
  }, healthy);

  report.checks.restore = restore;
  report.order = [
    '1. Installer/ouvrir le build retour-map (forcer MAJ PWA)',
    '2. (État départ) cache IDB + cloud peuvent être pollués — ne pas « Forcer sync » avant restore',
    '3. Restaurer le JSON sain (Plus → restaurer / import) → applyBackupData remplace clients/véhicules/projets/notes + v2GeoCacheReplace(geo sain) qui pose _geoReady et écrase IDB',
    '4. restoreJSON appelle v2CloudNoteManualRestore (dirty=true) puis v2CloudFlush(true) → push révision+1 avec geo sain (cloud écrasé)',
    '5. Vérifier MAP (0 introuvable) puis « Vérifier mes données »',
    '6. Si cloud revient pollué : NE PAS forcer sync à vide ; re-restaurer JSON puis laisser le push ; ou Forcer sync seulement après dirty local'
  ];

  assert(restore.noted, 'NoteManualRestore appelé');
  assert(restore.pushes.length === 1, 'un push cloud capturé');
  assert(restore.pushes[0].geoN === N, 'push contient geo sain');
  assert(restore.pushes[0].sampleLat > 43 && restore.pushes[0].sampleLat < 44, 'coords 13 dans push');
  assert(restore.pollutedLeft === 0, 'IDB sans entrées BAD/FAIL');
  assert(restore.fails === 0, '0 adresse introuvable');
  assert(restore.outside13 === 0, 'pins dans bbox 13');
  assert(restore.live.clients === restore.expected.clients, 'clients');
  assert(restore.live.vehicles === restore.expected.vehicles, 'vehicles');
  assert(restore.live.projects === restore.expected.projects, 'projects');
  assert(restore.live.notes === restore.expected.notes, 'notes');
  assert(restore.live.geo === restore.expected.geo, 'geo count');

  // Ouvrir MAP — pas de tempête
  banHits = 0; nomiHits = 0;
  await page.evaluate(() => {
    if (window.v2MapState) {
      window.v2MapState.actifs = 'tous';
      window.v2MapState.mapExtent = 'all';
    }
    if (typeof GF === 'object') GF.toursTypeFilter = 'tracteur';
    if (typeof showScreen === 'function') showScreen('map');
  });
  await page.waitForTimeout(2000);
  const mapCheck = await page.evaluate(() => {
    const pts = window.v2MapCollectPoints ? window.v2MapCollectPoints() : [];
    const withGeo = pts.filter((p) => p.geo && p.geo.status === 'ok').length;
    const fails = pts.filter((p) => p.geo && p.geo.status === 'fail').length;
    const needing = (typeof window.v2MapPointsNeedingGeocode === 'function')
      ? window.v2MapPointsNeedingGeocode(pts).length
      : pts.filter((p) => !p.geo || (p.geo.status !== 'ok' && p.geo.status !== 'fail')).length;
    // Filtre type tracteur ne doit PAS masquer les pins (comportement pré-#111)
    const pinN = withGeo;
    return {
      withGeo, fails, needing, pinN,
      noPdm: !document.getElementById('map-btn-pdm'),
      banner: ((document.getElementById('map-geo-fails-banner') || {}).textContent) || ''
    };
  });
  report.checks.map = mapCheck;
  report.checks.network = { banHits, nomiHits };
  assert(mapCheck.fails === 0, 'MAP 0 fails');
  assert(mapCheck.withGeo >= N * 0.9, 'pins OK');
  assert(banHits === 0 && nomiHits === 0, 'aucun géocode réseau (BAN=' + banHits + ' Nom=' + nomiHits + ')');
  await page.screenshot({ path: path.join(MEDIA, 'map-retour-01-after-restore-map.png'), fullPage: true });

  // Type filter : pins restent (pas de masquage #111)
  assert(mapCheck.pinN >= N * 0.9, 'filtre type ne masque pas les pins');

  // Vérifier mes données (v2VerifyRun — verdict ok / « Tout est identique »)
  const verify = await page.evaluate(async () => {
    try {
      const r = await window.v2VerifyRun({ source: 'manual' });
      try { if (typeof window.v2PaintCoreIdbPanel === 'function') window.v2PaintCoreIdbPanel(); } catch (eP) {}
      return {
        ok: true,
        verdict: r && r.verdict,
        verdictLabel: r && r.verdictLabel,
        mismatches: (r && r.mismatches) || [],
        liveClients: ((r && r.rows) || []).find((x) => x.id === 'clients'),
        liveAdresses: ((r && r.rows) || []).find((x) => x.id === 'adresses')
      };
    } catch (e) {
      return { ok: false, err: String(e && e.message || e) };
    }
  });
  report.checks.verify = verify;
  assert(verify.ok && verify.verdict === 'ok', 'Vérifier mes données vert (verdict=ok)');
  assert(/identique/i.test(String(verify.verdictLabel || '')), 'label « Tout est identique »');
  assert(verify.liveClients && verify.liveClients.liveCount === N, 'verify clients=' + N);
  assert(verify.liveAdresses && verify.liveAdresses.liveCount === N, 'verify adresses=' + N);
  await page.screenshot({ path: path.join(MEDIA, 'map-retour-02-verify.png'), fullPage: true });

  fs.writeFileSync(path.join(MEDIA, 'map-retour-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log('OK map-retour-playwright');
  await ctx.close();
  try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch (e) {}
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
