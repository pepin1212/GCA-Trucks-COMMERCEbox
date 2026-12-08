'use strict';
/**
 * Playwright — mode PDM MAP (profil vierge, données synthétiques).
 * Vérifie formule = Marché, filtres MAP, seuil, légende, cantons/villes, off.
 */
import { chromium, devices } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import os from 'os';

const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BASE = process.env.MAP_PDM_BASE || 'http://127.0.0.1:8788';
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'map-pdm-chrome-'));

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
  // ~180 fiches × ~55 immat ≈ 9900 — volume proche terrain Alain
  return page.evaluate(async () => {
    window.cbLogActivity = function () {};
    const CANTONS = ['Aubagne', 'Marseille', 'Vitrolles', 'Istres', 'Salon-de-Provence', 'La Ciotat', 'Martigues', 'Aix-en-Provence'];
    const VILLES = [
      { v: 'Aubagne', cp: '13400' },
      { v: 'Marseille', cp: '13001' },
      { v: 'Vitrolles', cp: '13127' },
      { v: 'Istres', cp: '13800' },
      { v: 'Salon-de-Provence', cp: '13300' },
      { v: 'La Ciotat', cp: '13600' },
      { v: 'Martigues', cp: '13500' },
      { v: 'Aix-en-Provence', cp: '13100' }
    ];
    const BRANDS = ['DAF', 'VOLVO', 'MERCEDES', 'RENAULT', 'SCANIA', 'MAN', 'IVECO'];
    const clients = [];
    const vehicles = [];
    const N = 180;
    for (let i = 0; i < N; i++) {
      const sk = 'PDM' + i;
      const city = VILLES[i % VILLES.length];
      const canton = CANTONS[i % CANTONS.length];
      clients.push({
        nom: 'PDM CLIENT ' + i,
        tva: 'FR555' + String(i).padStart(8, '0'),
        siret: '555' + String(i).padStart(11, '0'),
        ville: city.v,
        cp: city.cp,
        adresse: i + ' rue PDM',
        canton,
        profil: 'Transport',
        vendeur: 'Test',
        accessible: 'OUI',
        departement: '13',
        manualKey: sk,
        ficheMatchKey: sk,
        key: sk
      });
      const nVeh = 50 + (i % 11); // 50–60
      for (let j = 0; j < nVeh; j++) {
        const brand = BRANDS[(i + j) % BRANDS.length];
        // biais DAF plus fort sur Aubagne
        const marque = (canton === 'Aubagne' && j % 3 === 0) ? 'DAF' : brand;
        const type = (j % 2 === 0) ? 'TRACTEUR' : 'PORTEUR';
        const year = 2019 + (j % 7);
        vehicles.push({
          tva: clients[i].tva,
          siret: clients[i].siret,
          nom: clients[i].nom,
          client: clients[i].nom,
          ville: city.v,
          cp: city.cp,
          plaque: 'PD-' + i + '-' + j,
          date: year + '-06-15',
          marque,
          type,
          vendeur: 'Test',
          possession: true
        });
      }
    }
    // quelques orphelins (sans fiche)
    for (let k = 0; k < 40; k++) {
      vehicles.push({
        tva: 'FR000ORPH' + k,
        siret: '',
        nom: 'ORPHAN ' + k,
        client: 'ORPHAN ' + k,
        plaque: 'OR-' + k,
        date: '2023-01-01',
        marque: 'DAF',
        type: 'TRACTEUR',
        possession: true
      });
    }
    DB.saveClients(clients);
    await DB.saveVehicles(vehicles);
    try { if (typeof buildIndex === 'function') buildIndex(); } catch (e) {}
    await new Promise((r) => setTimeout(r, 200));
    return {
      clients: DB.getClients().length,
      vehicles: DB.getVehicles().length
    };
  });
}

async function run() {
  const report = { build: null, seed: null, checks: {}, timing: null, filterNotes: [] };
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

  const seeded = await seed(page);
  report.seed = seeded;
  assert(seeded.clients >= 180, 'seed clients');
  assert(seeded.vehicles >= 9000, 'seed vehicles ~9k');

  // Formule PDM = Marché (même helpers)
  const parity = await page.evaluate(() => {
    // Actifs + tous types pour comparer
    if (window.v2MapState) window.v2MapState.actifs = 'tous';
    try { if (typeof GF === 'object') GF.toursTypeFilter = 'tous'; } catch (e) {}
    try { if (typeof invalidateCache === 'function') invalidateCache(); } catch (e2) {}
    const year = '2023';
    const brand = 'DAF';
    const mapP = window.v2MapPdmCompute({ brand, year, type: 'tous', mode: 'cantons', minTotal: 5 });
    const marP = window.v2MarchePdmPct(brand, year, 'tous');
    // Pivot MAP = globalBrand/globalTotal sur clients filtres MAP 13
    const pivotOk = mapP.globalTotal > 0
      && mapP.pivot === Math.round(mapP.globalBrand / mapP.globalTotal * 100);
    // Même formule cellule
    const z = (mapP.zones || []).find((x) => !x.insufficient && x.totalN > 0);
    const cellOk = !z || z.pdm === Math.round(z.brandN / z.totalN * 100);
    return {
      mapPivot: mapP.pivot,
      mapGlobal: [mapP.globalBrand, mapP.globalTotal],
      marche: marP,
      pivotOk,
      cellOk,
      zones: mapP.zones.length,
      unplaced: mapP.unplaced,
      ms: mapP.ms,
      brands: mapP.brands.slice(0, 5),
      years: mapP.years
    };
  });
  report.checks.parity = parity;
  assert(parity.pivotOk, 'pivot = total marque / total immat');
  assert(parity.cellOk, 'PDM zone = round(marque/total)');
  assert(parity.zones >= 5, 'plusieurs zones');
  assert(parity.unplaced >= 1, 'immat non placées comptées');

  // Filtre type tracteurs : total baisse
  const typeFilter = await page.evaluate(() => {
    const all = window.v2MapPdmCompute({ brand: 'DAF', year: '2023', type: 'tous', mode: 'cantons', minTotal: 5 });
    const tr = window.v2MapPdmCompute({ brand: 'DAF', year: '2023', type: 'tracteur', mode: 'cantons', minTotal: 5 });
    const po = window.v2MapPdmCompute({ brand: 'DAF', year: '2023', type: 'porteur', mode: 'cantons', minTotal: 5 });
    return {
      all: all.globalTotal,
      tr: tr.globalTotal,
      po: po.globalTotal,
      sum: tr.globalTotal + po.globalTotal
    };
  });
  report.checks.typeFilter = typeFilter;
  assert(typeFilter.tr > 0 && typeFilter.po > 0, 'types non vides');
  assert(typeFilter.tr < typeFilter.all && typeFilter.po < typeFilter.all, 'filtre type réduit le total');
  assert(typeFilter.sum <= typeFilter.all, 'tract+port ≤ ensemble (verifier exclus)');

  // Seuil : zones insufficient
  const seuil = await page.evaluate(() => {
    const hi = window.v2MapPdmCompute({ brand: 'DAF', year: '2023', type: 'tous', mode: 'cantons', minTotal: 5000 });
    const lo = window.v2MapPdmCompute({ brand: 'DAF', year: '2023', type: 'tous', mode: 'cantons', minTotal: 5 });
    return {
      hiInsuf: hi.zones.filter((z) => z.insufficient).length,
      loInsuf: lo.zones.filter((z) => z.insufficient).length,
      hiN: hi.zones.length
    };
  });
  report.checks.seuil = seuil;
  assert(seuil.hiInsuf >= seuil.loInsuf, 'seuil élevé → plus de zones grisées');

  // Ouvrir MAP + activer PDM
  await page.evaluate(() => {
    if (window.v2MapState) {
      window.v2MapState.actifs = 'tous';
      window.v2MapState.mapExtent = 'all';
    }
    if (typeof showScreen === 'function') showScreen('map');
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(MEDIA, 'map-pdm-00-before.png'), fullPage: true });

  await page.click('#map-btn-pdm');
  await page.waitForFunction(() => window.v2MapPdmIsOn && window.v2MapPdmIsOn(), null, { timeout: 60000 });
  await page.waitForFunction(() => {
    const leg = document.getElementById('map-pdm-legend');
    return leg && /Pivot/.test(leg.textContent || '');
  }, null, { timeout: 90000 });
  await page.waitForTimeout(1500);

  const ui = await page.evaluate(() => {
    const leg = document.getElementById('map-pdm-legend');
    const panel = document.getElementById('map-pdm-panel');
    const btn = document.getElementById('map-btn-pdm');
    const unp = document.getElementById('map-pdm-unplaced');
    return {
      on: !!(window.v2MapPdmIsOn && window.v2MapPdmIsOn()),
      panelOpen: !!(panel && !panel.hidden && panel.classList.contains('open')),
      btnOn: !!(btn && btn.classList.contains('on')),
      legend: (leg && leg.textContent) || '',
      unplaced: (unp && unp.textContent) || '',
      paintMs: window.v2MapPdmLastMs && window.v2MapPdmLastMs(),
      polys: document.querySelectorAll('.map-pdm-poly, .leaflet-interactive').length
    };
  });
  report.timing = { paintMs: ui.paintMs };
  report.checks.ui = ui;
  assert(ui.on && ui.panelOpen && ui.btnOn, 'PDM activé UI');
  assert(/Pivot/.test(ui.legend) && /min/.test(ui.legend) && /max/.test(ui.legend), 'légende pivot min max');
  assert(/non plac/.test(ui.unplaced), 'info immat non placées');
  assert(ui.paintMs != null && ui.paintMs < 15000, 'affichage PDM < 15s (iPhone emu) got ' + ui.paintMs);

  await page.screenshot({ path: path.join(MEDIA, 'map-pdm-01-cantons.png'), fullPage: true });

  // Basculer villes
  await page.selectOption('#map-pdm-mode', 'villes');
  await page.waitForTimeout(2500);
  const villes = await page.evaluate(() => {
    const mode = document.getElementById('map-pdm-mode');
    return {
      mode: mode && mode.value,
      legend: (document.getElementById('map-pdm-legend') || {}).textContent || ''
    };
  });
  report.checks.villes = villes;
  assert(villes.mode === 'villes', 'mode villes');
  assert(/Villes/.test(villes.legend), 'légende villes');
  await page.screenshot({ path: path.join(MEDIA, 'map-pdm-02-villes.png'), fullPage: true });

  // Désactivation
  await page.click('#map-btn-pdm');
  await page.waitForTimeout(600);
  const off = await page.evaluate(() => ({
    on: !!(window.v2MapPdmIsOn && window.v2MapPdmIsOn()),
    panelHidden: !!(document.getElementById('map-pdm-panel') || {}).hidden,
    btnOn: !!(document.getElementById('map-btn-pdm') || {}).classList.contains('on')
  }));
  report.checks.off = off;
  assert(!off.on && off.panelHidden && !off.btnOn, 'PDM désactivé proprement');
  await page.screenshot({ path: path.join(MEDIA, 'map-pdm-03-off.png'), fullPage: true });

  report.filterNotes = [
    'Filtres MAP clients (Plan, Exclus OFF, Accessibles, Actifs, visite, projet, profils, vendeurs) : appliqués via passesUnifiedMapClient sur le PDM.',
    'Filtre type Tracteurs/Porteurs (GF.toursTypeFilter) : appliqué aux véhicules du PDM et synchronisé depuis le panneau PDM. Attention : ce filtre n’enlève PAS les pins clients sur la carte (il filtre stats/KPI/parc), comportement historique MAP.',
    'Portée Rayon / Hors 13 / Tout : le PDM force la vue « Tout » à l’activation pour afficher le 13 ; le calcul reste limité au département 13.'
  ];

  fs.writeFileSync(path.join(MEDIA, 'map-pdm-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log('OK map-pdm-playwright');
  await ctx.close();
  try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch (e) {}
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
