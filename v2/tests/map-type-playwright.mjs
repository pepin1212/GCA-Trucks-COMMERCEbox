'use strict';
/**
 * Playwright — filtre type MAP masque les pins (profil vierge).
 * Captures préfixe map-type- ; vérifie hide / restore sans perte.
 */
import { chromium, devices } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import os from 'os';

const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BASE = process.env.MAP_TYPE_BASE || 'http://127.0.0.1:8790';
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'map-type-chrome-'));

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

async function boot(page) {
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

async function seed(page) {
  return page.evaluate(async () => {
    window.cbLogActivity = function () {};
    function addrKey(adresse, cp, ville) {
      return [adresse || '', cp || '', ville || ''].join('|').toLowerCase().replace(/\s+/g, ' ').trim();
    }
    const specs = [
      { nom: 'SITE TRACTEUR SEUL', key: 'TYPT', ville: 'Aubagne', cp: '13400', adresse: '1 rue Tracteur', canton: 'Aubagne', lat: 43.2920, lng: 5.5700, i: 1 },
      { nom: 'SITE PORTEUR SEUL', key: 'TYPP', ville: 'Marseille', cp: '13001', adresse: '2 rue Porteur', canton: 'Marseille', lat: 43.2965, lng: 5.3698, i: 2 },
      { nom: 'SITE MIXTE', key: 'TYPM', ville: 'Vitrolles', cp: '13127', adresse: '3 rue Mixte', canton: 'Vitrolles', lat: 43.4600, lng: 5.2480, i: 3 },
      { nom: 'SITE SANS VEH', key: 'TYPZ', ville: 'Istres', cp: '13800', adresse: '4 rue Vide', canton: 'Istres', lat: 43.5130, lng: 4.9870, i: 4 }
    ];
    const clients = specs.map((s) => {
      const ak = addrKey(s.adresse, s.cp, s.ville);
      return {
        nom: s.nom,
        tva: 'FR1110000000' + s.i,
        siret: '1110000000000' + s.i,
        ville: s.ville, cp: s.cp, adresse: s.adresse, canton: s.canton,
        profil: 'Transport', vendeur: 'Test', accessible: 'OUI', departement: '13',
        manualKey: s.key, ficheMatchKey: s.key, key: s.key,
        geoLat: s.lat, geoLng: s.lng, geoAddrKey: ak, geoAt: Date.now(), geoScore: 1, geoQuality: 'ok'
      };
    });
    const vehicles = [
      { tva: clients[0].tva, siret: clients[0].siret, nom: clients[0].nom, client: clients[0].nom, ville: clients[0].ville, cp: clients[0].cp, plaque: 'TR-01-AA', date: '2023-06-01', marque: 'DAF', type: 'TRACTEUR', vendeur: 'Test', possession: true },
      { tva: clients[1].tva, siret: clients[1].siret, nom: clients[1].nom, client: clients[1].nom, ville: clients[1].ville, cp: clients[1].cp, plaque: 'PO-01-AA', date: '2023-06-01', marque: 'VOLVO', type: 'PORTEUR', vendeur: 'Test', possession: true },
      { tva: clients[2].tva, siret: clients[2].siret, nom: clients[2].nom, client: clients[2].nom, ville: clients[2].ville, cp: clients[2].cp, plaque: 'MX-TR-01', date: '2023-06-01', marque: 'DAF', type: 'TRACTEUR', vendeur: 'Test', possession: true },
      { tva: clients[2].tva, siret: clients[2].siret, nom: clients[2].nom, client: clients[2].nom, ville: clients[2].ville, cp: clients[2].cp, plaque: 'MX-PO-01', date: '2023-06-01', marque: 'MAN', type: 'PORTEUR', vendeur: 'Test', possession: true }
    ];
    // Véhicule fantôme pour que « sans véh » ne soit pas classé inactif si besoin de parc,
    // mais possession false → getVehiclesForCalc ignore → reste sans type matching.
    // (on laisse vraiment 0 véh pour TYPZ)

    DB.saveClients(clients);
    await DB.saveVehicles(vehicles);

    const geo = {};
    specs.forEach((s) => {
      const ak = addrKey(s.adresse, s.cp, s.ville);
      geo['site:' + s.key] = { lat: s.lat, lng: s.lng, at: Date.now(), score: 1, quality: 'ok', addrKey: ak, status: 'ok' };
    });
    try {
      if (typeof window.v2GeoCacheReplace === 'function') await window.v2GeoCacheReplace(geo);
      else {
        const st = DB.getSettings() || {};
        st.geoCache = geo;
        DB.saveSettings(st);
      }
    } catch (eG) {}

    try { if (typeof buildIndex === 'function') buildIndex(); } catch (e) {}
    await new Promise((r) => setTimeout(r, 150));
    return { clients: DB.getClients().length, vehicles: DB.getVehicles().length, geoKeys: Object.keys(geo).length };
  });
}

async function snapshot(page) {
  return page.evaluate(() => {
    const tf = (typeof GF === 'object' && GF.toursTypeFilter) || 'tous';
    try { if (typeof invalidateCache === 'function') invalidateCache(); } catch (e) {}
    try { if (typeof window.v2MapInvalidatePinPassCache === 'function') window.v2MapInvalidatePinPassCache(); } catch (e2) {}
    try { if (typeof window.v2MapSoftRefreshNow === 'function') window.v2MapSoftRefreshNow({ regeocode: false }); } catch (e3) {}
    try { if (typeof renderTours === 'function') renderTours(); } catch (e4) {}
    const pts = (typeof window.v2MapCollectPoints === 'function') ? window.v2MapCollectPoints() : [];
    // Compter les points collectés (filtre type) — coords ou non : le masquage type agit avant geo
    const names = pts.map((p) => (p.label || (p.client && p.client.nom) || p.key || '')).sort();
    const keys = pts.map((p) => p.key).filter(Boolean).sort();
    const withGeo = pts.filter((p) => p && p.geo && (p.geo.status === 'ok' || (p.geo.lat != null && p.geo.lng != null)));
    const markerKeys = Object.keys((window.v2MapState && window.v2MapState.markersByKey) || {}).sort();
    const pass = (typeof ensureMapUnifiedPassCache === 'function') ? ensureMapUnifiedPassCache() : null;
    const passN = pass && pass.rows ? pass.rows.length : null;
    const listRows = document.querySelectorAll('#tours-list .tours-row, #tours-list .client-row, #map-sheet-list .tours-row, .tours-item').length;
    const kpiEl = document.getElementById('tours-count') || document.querySelector('[data-tours-count], .tours-kpi-count');
    return {
      tf,
      pinN: pts.length,
      withGeoN: withGeo.length,
      names,
      keys,
      markerKeys,
      passN,
      listRows,
      kpiText: kpiEl ? (kpiEl.textContent || '').trim() : ''
    };
  });
}

async function setType(page, tf) {
  await page.evaluate((type) => {
    if (typeof GF === 'object') GF.toursTypeFilter = type;
    try {
      const el = document.getElementById('map-pdm-type');
      if (el) el.value = type;
    } catch (e) {}
    try {
      if (window.v2MapState) {
        if (!window.v2MapState.pdmOpts) window.v2MapState.pdmOpts = {};
        window.v2MapState.pdmOpts.type = type;
      }
    } catch (e2) {}
    try { if (typeof invalidateCache === 'function') invalidateCache(); } catch (e3) {}
    try { if (typeof window.v2MapInvalidatePinPassCache === 'function') window.v2MapInvalidatePinPassCache(); } catch (e4) {}
    try { if (typeof window.v2MapSoftRefreshNow === 'function') window.v2MapSoftRefreshNow({ regeocode: false }); }
    catch (e5) {
      try { if (typeof window.v2MapRefreshMarkers === 'function') window.v2MapRefreshMarkers(); } catch (e6) {}
    }
    try { if (typeof renderTours === 'function') renderTours(); } catch (e7) {}
  }, tf);
  await page.waitForTimeout(250);
}

async function run() {
  const report = { build: null, seed: null, checks: {} };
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
  await boot(page);
  report.build = await page.evaluate(() => APP_BUILD);
  assert(report.build === '2026-12-08-v2-map-pdm2-001', 'build attendu');

  const seeded = await seed(page);
  report.seed = seeded;
  assert(seeded.clients === 4 && seeded.vehicles === 4, 'seed 4 sites / 4 véh');

  await page.evaluate(() => {
    if (window.v2MapState) {
      window.v2MapState.actifs = 'tous';
      window.v2MapState.mapExtent = 'all';
      window.v2MapState.mapFocusCanton = null;
    }
    if (typeof GF === 'object') {
      GF.toursTypeFilter = 'tous';
      GF.toursMaskExclus = 'neutral';
      GF.toursMaskAccessible = 'neutral';
      GF.toursMaskInactifs = 'neutral';
      GF.toursMaskProjets = 'neutral';
      GF.toursMaskSitesSec = 'neutral';
      GF.toursMaskSansFiche = 'neutral';
      GF.toursMaskPlanInclus = 'neutral';
    }
    if (typeof showScreen === 'function') showScreen('map');
  });
  await page.waitForTimeout(900);

  await setType(page, 'tous');
  const base = await snapshot(page);
  report.checks.tous = base;
  assert(base.pinN === 4, 'tous → 4 pins (got ' + base.pinN + ' : ' + base.names.join(',') + ')');
  assert(base.names.join('|').indexOf('TRACTEUR') >= 0, 'pin tracteur');
  assert(base.names.join('|').indexOf('PORTEUR') >= 0, 'pin porteur');
  assert(base.names.join('|').indexOf('MIXTE') >= 0, 'pin mixte');
  assert(base.names.join('|').indexOf('SANS VEH') >= 0, 'pin sans véh visible en tous');
  await page.screenshot({ path: path.join(MEDIA, 'map-type-00-tous.png'), fullPage: true });

  await setType(page, 'tracteur');
  const tr = await snapshot(page);
  report.checks.tracteur = tr;
  assert(tr.pinN === 2, 'tracteur → 2 pins (tracteur+mixte) got ' + tr.pinN + ' ' + tr.names.join(','));
  assert(tr.names.every((n) => /TRACTEUR|MIXTE/.test(n)), 'uniquement sites avec tracteur');
  assert(!tr.names.some((n) => /PORTEUR SEUL|SANS VEH/.test(n)), 'porteur seul + sans véh masqués');
  assert(tr.passN === 2, 'pass cache tracteur = 2');
  await page.screenshot({ path: path.join(MEDIA, 'map-type-01-tracteurs.png'), fullPage: true });

  await setType(page, 'porteur');
  const po = await snapshot(page);
  report.checks.porteur = po;
  assert(po.pinN === 2, 'porteur → 2 pins got ' + po.pinN);
  assert(po.names.every((n) => /PORTEUR|MIXTE/.test(n)), 'uniquement sites avec porteur');
  assert(!po.names.some((n) => /TRACTEUR SEUL|SANS VEH/.test(n)), 'tracteur seul + sans véh masqués');
  await page.screenshot({ path: path.join(MEDIA, 'map-type-02-porteurs.png'), fullPage: true });

  // Restauration : pas de pin perdu
  await setType(page, 'tous');
  const back = await snapshot(page);
  report.checks.restore = back;
  assert(back.pinN === base.pinN, 'restore pin count');
  assert(back.keys.join(',') === base.keys.join(','), 'restore mêmes clés pins');
  assert(back.names.join(',') === base.names.join(','), 'restore mêmes noms');
  await page.screenshot({ path: path.join(MEDIA, 'map-type-03-restore-tous.png'), fullPage: true });

  // Toggle rapide sans perte (anti-scintillement / cache)
  await setType(page, 'tracteur');
  await setType(page, 'porteur');
  await setType(page, 'tous');
  const flicker = await snapshot(page);
  report.checks.flicker = flicker;
  assert(flicker.keys.join(',') === base.keys.join(','), 'après toggles rapides : mêmes clés');
  assert(flicker.pinN === 4, 'après toggles : 4 pins');

  // Cohérence PDM type + pins
  const pdmCohere = await page.evaluate(() => {
    if (typeof GF === 'object') GF.toursTypeFilter = 'tracteur';
    try { if (typeof invalidateCache === 'function') invalidateCache(); } catch (e) {}
    const pts = window.v2MapCollectPoints ? window.v2MapCollectPoints() : [];
    const pinSites = pts.length;
    const pdm = window.v2MapPdmCompute
      ? window.v2MapPdmCompute({ brand: 'DAF', year: '2023', type: 'tracteur', mode: 'cantons', minTotal: 1 })
      : null;
    return {
      pinSites,
      pdmClients: pdm ? (pdm.globalTotal != null ? pdm.globalTotal : null) : null,
      zones: pdm && pdm.zones ? pdm.zones.length : 0
    };
  });
  report.checks.pdmCohere = pdmCohere;
  assert(pdmCohere.pinSites === 2, 'PDM + pins tracteur cohérents (2 sites)');

  // Clic bouton UI (panneau Filtres)
  await page.evaluate(() => {
    if (typeof GF === 'object') GF.toursTypeFilter = 'tous';
    try { if (typeof invalidateCache === 'function') invalidateCache(); } catch (e) {}
  });
  await page.click('#map-filters-toggle');
  await page.waitForSelector('#map-filters-popover-ov.open', { timeout: 10000 });
  await page.click('#btn-tours-type-trac');
  await page.waitForTimeout(400);
  const viaBtn = await snapshot(page);
  report.checks.viaBtn = viaBtn;
  assert(viaBtn.tf === 'tracteur', 'bouton Tracteurs active filtre');
  assert(viaBtn.pinN === 2, 'bouton Tracteurs masque pins');
  await page.screenshot({ path: path.join(MEDIA, 'map-type-04-btn-tracteurs.png'), fullPage: true });
  await page.click('#btn-tours-type-tous');
  await page.waitForTimeout(400);
  const viaTous = await snapshot(page);
  report.checks.viaTous = viaTous;
  assert(viaTous.tf === 'tous' && viaTous.pinN === 4, 'bouton Tous restaure pins');
  await page.screenshot({ path: path.join(MEDIA, 'map-type-05-btn-tous.png'), fullPage: true });

  fs.writeFileSync(path.join(MEDIA, 'map-type-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log('OK map-type-playwright');
  await ctx.close();
  try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch (e) {}
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
