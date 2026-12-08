'use strict';
/**
 * Playwright — PDM2 : pins off/restore, année Toutes, libellés %, contours 13.
 * Captures préfixe map-pdm2-
 */
import { chromium, devices } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import os from 'os';

const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BASE = process.env.MAP_PDM2_BASE || 'http://127.0.0.1:8791';
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'map-pdm2-chrome-'));
const BUILD = '2026-12-08-v2-map-pdm2-001';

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
    function addrKey(a, cp, v) {
      return [a || '', cp || '', v || ''].join('|').toLowerCase().replace(/\s+/g, ' ').trim();
    }
    const CANTONS = ['Aubagne', 'Marseille', 'Vitrolles', 'Istres', 'Salon-de-Provence', 'La Ciotat', 'Martigues', 'Aix-en-Provence'];
    const VILLES = [
      { v: 'Aubagne', cp: '13400', lat: 43.292, lng: 5.57 },
      { v: 'Marseille', cp: '13001', lat: 43.2965, lng: 5.3698 },
      { v: 'Vitrolles', cp: '13127', lat: 43.46, lng: 5.248 },
      { v: 'Istres', cp: '13800', lat: 43.513, lng: 4.987 },
      { v: 'Salon-de-Provence', cp: '13300', lat: 43.64, lng: 5.097 },
      { v: 'La Ciotat', cp: '13600', lat: 43.174, lng: 5.605 },
      { v: 'Martigues', cp: '13500', lat: 43.405, lng: 5.055 },
      { v: 'Aix-en-Provence', cp: '13100', lat: 43.529, lng: 5.447 }
    ];
    const BRANDS = ['DAF', 'VOLVO', 'MERCEDES', 'RENAULT', 'SCANIA', 'MAN', 'IVECO'];
    const clients = [];
    const vehicles = [];
    const geo = {};
    const N = 80;
    for (let i = 0; i < N; i++) {
      const city = VILLES[i % VILLES.length];
      const canton = CANTONS[i % CANTONS.length];
      const sk = 'PDM2' + i;
      const ak = addrKey(i + ' rue PDM2', city.cp, city.v);
      clients.push({
        nom: 'PDM2 CLIENT ' + i,
        tva: 'FR666' + String(i).padStart(8, '0'),
        siret: '666' + String(i).padStart(11, '0'),
        ville: city.v, cp: city.cp, adresse: i + ' rue PDM2', canton,
        profil: 'Transport', vendeur: 'Test', accessible: 'OUI', departement: '13',
        manualKey: sk, ficheMatchKey: sk, key: sk,
        geoLat: city.lat + (i % 7) * 0.002, geoLng: city.lng + (i % 5) * 0.002,
        geoAddrKey: ak, geoAt: Date.now(), geoScore: 1, geoQuality: 'ok'
      });
      geo['site:' + sk] = {
        lat: clients[i].geoLat, lng: clients[i].geoLng,
        at: Date.now(), score: 1, quality: 'ok', addrKey: ak, status: 'ok'
      };
      const nVeh = 12 + (i % 8);
      for (let j = 0; j < nVeh; j++) {
        const brand = (canton === 'Aubagne' && j % 3 === 0) ? 'DAF' : BRANDS[(i + j) % BRANDS.length];
        vehicles.push({
          tva: clients[i].tva, siret: clients[i].siret, nom: clients[i].nom, client: clients[i].nom,
          ville: city.v, cp: city.cp, plaque: 'P2-' + i + '-' + j,
          date: (2019 + (j % 6)) + '-06-15', marque: brand,
          type: (j % 2 === 0) ? 'TRACTEUR' : 'PORTEUR',
          vendeur: 'Test', possession: true
        });
      }
    }
    DB.saveClients(clients);
    await DB.saveVehicles(vehicles);
    try {
      if (typeof window.v2GeoCacheReplace === 'function') await window.v2GeoCacheReplace(geo);
      else {
        const st = DB.getSettings() || {};
        st.geoCache = geo;
        DB.saveSettings(st);
      }
    } catch (eG) {}
    try { if (typeof buildIndex === 'function') buildIndex(); } catch (e) {}
    await new Promise((r) => setTimeout(r, 200));
    return { clients: DB.getClients().length, vehicles: DB.getVehicles().length, geo: Object.keys(geo).length };
  });
}

async function markerCount(page) {
  return page.evaluate(() => {
    const byKey = (window.v2MapState && window.v2MapState.markersByKey) || {};
    const n = Object.keys(byKey).length;
    const cluster = window.v2MapState && window.v2MapState.cluster;
    let clusterN = 0;
    try { clusterN = cluster && cluster.getLayers ? cluster.getLayers().length : 0; } catch (e) {}
    return { markers: n, clusterLayers: clusterN, pdmOn: !!(window.v2MapPdmIsOn && window.v2MapPdmIsOn()) };
  });
}

async function run() {
  const report = { build: null, seed: null, checks: {}, notes: [] };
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
  assert(report.build === BUILD, 'build ' + report.build);

  report.seed = await seed(page);
  assert(report.seed.clients >= 80, 'seed clients');

  await page.evaluate(() => {
    if (window.v2MapState) {
      window.v2MapState.actifs = 'tous';
      window.v2MapState.mapExtent = 'all';
    }
    if (typeof GF === 'object') GF.toursTypeFilter = 'tous';
    if (typeof showScreen === 'function') showScreen('map');
  });
  await page.waitForTimeout(1200);
  try {
    await page.evaluate(() => {
      if (typeof window.v2MapSoftRefreshNow === 'function') window.v2MapSoftRefreshNow({ regeocode: false });
      else if (typeof window.v2MapRefreshMarkers === 'function') window.v2MapRefreshMarkers();
    });
  } catch (e) {}
  await page.waitForTimeout(500);

  const before = await markerCount(page);
  report.checks.pinsBefore = before;
  assert(before.markers >= 10, 'pins avant PDM (got ' + before.markers + ')');
  const pinKeysBefore = await page.evaluate(() => Object.keys((window.v2MapState && window.v2MapState.markersByKey) || {}).sort());
  await page.screenshot({ path: path.join(MEDIA, 'map-pdm2-00-pins-before.png'), fullPage: true });

  // Formule Toutes années + 1 décimale
  const formula = await page.evaluate(() => {
    const all = window.v2MapPdmCompute({ brand: 'DAF', year: 'all', type: 'tous', mode: 'cantons', minTotal: 5 });
    const y2023 = window.v2MapPdmCompute({ brand: 'DAF', year: '2023', type: 'tous', mode: 'cantons', minTotal: 5 });
    const marcheAll = window.v2MarchePdmPct('DAF', 'all', 'tous');
    const z = (all.zones || []).find((x) => x.totalN > 0);
    const fmt = window.v2PdmFormatFr(12.3);
    return {
      allPivot: all.pivot,
      allYear: all.year,
      allLabel: all.yearLabel,
      note: all.noteYearAll,
      y2023Total: y2023.globalTotal,
      allTotal: all.globalTotal,
      zonePdm: z && z.pdm,
      zoneInsufNull: z && z.insufficient && z.pdm == null,
      fmt,
      marcheAll,
      mapParity: all.marcheParity
    };
  });
  report.checks.formula = formula;
  assert(formula.allYear === 'all', 'year=all');
  assert(formula.allLabel === 'Toutes années', 'label Toutes');
  assert(!!formula.note, 'note Marché Moy. ≠ cumul');
  assert(formula.allTotal >= formula.y2023Total, 'Toutes ≥ une année');
  assert(formula.fmt === '12,3 %', 'format FR ' + formula.fmt);
  assert(typeof formula.zonePdm === 'number', 'pdm numérique même insuffisant');
  assert(formula.zoneInsufNull !== true, 'pdm jamais null');
  assert(Math.abs(formula.marcheAll.pdm - formula.mapParity.pdm) < 0.05
    || formula.marcheAll.totalN !== formula.mapParity.totalN,
    'Marché all documenté (cumul) — totaux peuvent différer (filtres Marché vs MAP)');

  // Activer PDM
  await page.click('#map-btn-pdm');
  await page.waitForFunction(() => window.v2MapPdmIsOn && window.v2MapPdmIsOn(), null, { timeout: 60000 });
  await page.waitForFunction(() => {
    const leg = document.getElementById('map-pdm-legend');
    return leg && /Pivot/.test(leg.textContent || '');
  }, null, { timeout: 90000 });
  await page.waitForTimeout(2000);

  const during = await markerCount(page);
  report.checks.pinsDuring = during;
  assert(during.pdmOn === true, 'PDM on');
  assert(during.markers === 0, 'aucun pin en PDM (got ' + during.markers + ')');
  assert(during.clusterLayers === 0, 'aucun cluster en PDM');

  const ui = await page.evaluate(() => {
    const yearEl = document.getElementById('map-pdm-year');
    const opts = yearEl ? Array.from(yearEl.options).map((o) => ({ v: o.value, t: o.textContent })) : [];
    const leg = (document.getElementById('map-pdm-legend') || {}).textContent || '';
    const labels = document.querySelectorAll('.map-pdm-label').length;
    const polys = document.querySelectorAll('.map-pdm-poly').length;
    const audit = window.v2MapPdmContourAudit && window.v2MapPdmContourAudit();
    const paintMs = window.v2MapPdmLastMs && window.v2MapPdmLastMs();
    return {
      yearValue: yearEl && yearEl.value,
      yearOpts: opts.slice(0, 8),
      hasToutes: opts.some((o) => o.v === 'all'),
      legend: leg,
      labels,
      polys,
      audit,
      paintMs,
      labelApi: window.v2MapPdmLabelCount && window.v2MapPdmLabelCount()
    };
  });
  report.checks.ui = ui;
  assert(ui.hasToutes, 'select a option Toutes');
  assert(/Toutes|Pivot|12,|0,|%/.test(ui.legend) || /Pivot/.test(ui.legend), 'légende pivot');
  assert(ui.labels >= 5 || ui.labelApi >= 5, 'libellés présents got ' + ui.labels);
  assert(ui.polys >= 20, 'polygones peints got ' + ui.polys);
  assert(ui.audit && ui.audit.communesFc >= 100, 'FC communes 13 ≥ 100 (got ' + (ui.audit && ui.audit.communesFc) + ')');
  assert(ui.audit.marseille === true, 'Marseille 13055 présent');
  assert(ui.audit.vitrolles === true, 'Vitrolles 13117 présent');
  assert(ui.paintMs != null && ui.paintMs < 20000, 'perf affichage < 20s got ' + ui.paintMs);
  await page.screenshot({ path: path.join(MEDIA, 'map-pdm2-01-cantons-toutes.png'), fullPage: true });

  // Mode villes — tous contours
  await page.selectOption('#map-pdm-mode', 'villes');
  await page.waitForTimeout(3500);
  const villes = await page.evaluate(() => {
    const audit = window.v2MapPdmContourAudit && window.v2MapPdmContourAudit();
    const labels = window.v2MapPdmLabelCount && window.v2MapPdmLabelCount();
    const leg = (document.getElementById('map-pdm-legend') || {}).textContent || '';
    const sample = Array.from(document.querySelectorAll('.map-pdm-label-inner')).slice(0, 5).map((el) => el.textContent);
    return { audit, labels, legend: leg, sample, paintMs: window.v2MapPdmLastMs && window.v2MapPdmLastMs() };
  });
  report.checks.villes = villes;
  assert(villes.audit && villes.audit.paintedZones >= 100, 'toutes communes peintes got ' + (villes.audit && villes.audit.paintedZones));
  assert(villes.sample.some((t) => /,\d %/.test(t) || /0,0 %/.test(t)), 'format décimal FR sur carte ' + JSON.stringify(villes.sample));
  await page.screenshot({ path: path.join(MEDIA, 'map-pdm2-02-villes.png'), fullPage: true });

  // Zoom bas → libellés masqués (valeur inchangée)
  await page.evaluate(() => {
    if (window.v2MapState && window.v2MapState.map) window.v2MapState.map.setZoom(7);
  });
  await page.waitForTimeout(400);
  const zoomHide = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('.map-pdm-label'));
    const hidden = els.filter((el) => el.classList.contains('is-zoom-hidden')).length;
    const texts = Array.from(document.querySelectorAll('.map-pdm-label-inner')).map((el) => el.textContent);
    return { n: els.length, hidden, texts: texts.slice(0, 3) };
  });
  report.checks.zoomHide = zoomHide;
  assert(zoomHide.hidden >= Math.min(5, zoomHide.n), 'libellés masqués au dézoom');
  await page.screenshot({ path: path.join(MEDIA, 'map-pdm2-03-zoom-out.png'), fullPage: true });

  // Rapport compact au tap (villes)
  await page.selectOption('#map-pdm-mode', 'villes');
  await page.waitForTimeout(2500);
  const rapport = await page.evaluate(() => {
    const data = window.v2MapState && window.v2MapState.pdmData;
    const z = (data && data.zones || []).find((x) => /Aubagne/i.test(x.label) && x.totalN > 0)
      || (data && data.zones || []).find((x) => x.totalN > 0);
    if (!z) return { err: 'no zone' };
    window.v2MapPdmShowRapport(z);
    const box = document.getElementById('map-pdm-rapport');
    const body = (document.getElementById('map-pdm-rapport-body') || {}).textContent || '';
    const title = (document.getElementById('map-pdm-rapport-title') || {}).textContent || '';
    const gaps = Array.from(document.querySelectorAll('.map-pdm-rap-gap')).map((el) => ({
      t: el.textContent, cls: el.className
    }));
    const found = window.v2MapPdmFindCantonsForVille
      ? window.v2MapPdmFindCantonsForVille(z.label, z.meta || {})
      : null;
    return {
      open: !!(box && !box.hidden && box.classList.contains('open')),
      title,
      body,
      gaps,
      found,
      hasVille: /Ville/.test(body),
      hasCanton: /Canton/.test(body),
      hasSecteur: /Secteur/.test(body),
      hasPts: gaps.some((g) => /pts/.test(g.t))
    };
  });
  report.checks.rapport = rapport;
  assert(!rapport.err, 'zone pour rapport');
  assert(rapport.open, 'rapport ouvert');
  assert(rapport.hasVille && rapport.hasSecteur, 'ville + secteur');
  assert(rapport.hasPts, 'écarts en points');
  await page.screenshot({ path: path.join(MEDIA, 'map-pdm2-rapport-01-ville.png'), fullPage: true });

  // Fermer
  await page.click('#map-pdm-rapport-close');
  await page.waitForTimeout(200);
  const closed = await page.evaluate(() => {
    const box = document.getElementById('map-pdm-rapport');
    return !box || box.hidden || !box.classList.contains('open');
  });
  assert(closed, 'rapport fermé');

  // Rapport canton
  await page.selectOption('#map-pdm-mode', 'cantons');
  await page.waitForTimeout(2500);
  const rapCant = await page.evaluate(() => {
    const data = window.v2MapState && window.v2MapState.pdmData;
    const z = (data && data.zones || []).find((x) => x.totalN > 0) || (data && data.zones || [])[0];
    if (!z) return { err: 'no canton' };
    window.v2MapPdmShowRapport(z);
    const body = (document.getElementById('map-pdm-rapport-body') || {}).textContent || '';
    return {
      open: !!(document.getElementById('map-pdm-rapport') || {}).classList.contains('open'),
      body,
      hasCanton: /Canton/.test(body),
      hasSecteur: /Secteur/.test(body),
      hasVilles: /Villes/.test(body) || /ville/i.test(body)
    };
  });
  report.checks.rapportCanton = rapCant;
  assert(rapCant.open && rapCant.hasCanton && rapCant.hasSecteur, 'rapport canton vs secteur');
  await page.screenshot({ path: path.join(MEDIA, 'map-pdm2-rapport-02-canton.png'), fullPage: true });

  // Off → pins restaurés
  await page.click('#map-btn-pdm');
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    try {
      if (typeof window.v2MapSoftRefreshNow === 'function') window.v2MapSoftRefreshNow({ regeocode: false });
      else if (typeof window.v2MapRefreshMarkers === 'function') window.v2MapRefreshMarkers();
    } catch (e) {}
  });
  await page.waitForTimeout(500);
  const after = await markerCount(page);
  const pinKeysAfter = await page.evaluate(() => Object.keys((window.v2MapState && window.v2MapState.markersByKey) || {}).sort());
  report.checks.pinsAfter = after;
  report.checks.pinKeys = { before: pinKeysBefore.length, after: pinKeysAfter.length, same: pinKeysBefore.join(',') === pinKeysAfter.join(',') };
  assert(after.pdmOn === false, 'PDM off');
  assert(after.markers === before.markers, 'même nombre de pins après (avant ' + before.markers + ' après ' + after.markers + ')');
  assert(pinKeysBefore.join(',') === pinKeysAfter.join(','), 'mêmes clés pins — aucun perdu');
  await page.screenshot({ path: path.join(MEDIA, 'map-pdm2-04-pins-restored.png'), fullPage: true });

  report.notes = [
    'Découper = contours INSEE complets zone par zone (communes 13 en mode villes ; union communes du canton CRM + orphelines en mode cantons). Pas de découpe administrative électorale séparée (API canton absente).',
    'Marché « Moy. » = moyenne des PDM annuels ; MAP « Toutes » = cumul marque/total toutes années (v2MarchePdmPct year=all).',
    'Seuil libellés : zoom ≥ 9 (cantons) / ≥ 10 (villes), sinon surface écran ≥ 36² / 28² — la valeur % ne change jamais.',
    'Rapport haut de carte au tap : ville (ou canton) vs canton vs secteur filtré, écarts en points ; canton via index MAP clients (ambiguïté signalée).'
  ];

  fs.writeFileSync(path.join(MEDIA, 'map-pdm2-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log('OK map-pdm2-playwright');
  await ctx.close();
  try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch (e) {}
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
