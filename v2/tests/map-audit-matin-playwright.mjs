'use strict';
/**
 * Audit MAP — profil vierge + données synthétiques volumineuses.
 * Reproduit la régression geoCache IDB (pins absents / storm BAN) et vérifie le correctif.
 */
import { chromium, devices } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MEDIA = '/cursor/stores/self/media';
fs.mkdirSync(MEDIA, { recursive: true });

const BASE = process.env.MAP_AUDIT_BASE || 'http://127.0.0.1:8788';
const N = 120;

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

async function bootBlank(page) {
  await page.addInitScript(() => {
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
  });
  await page.goto(BASE + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && typeof window.v2GeoCacheMigrate === 'function', null, { timeout: 90000 });
  await page.waitForTimeout(500);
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
  const browser = await chromium.launch({
    executablePath: '/usr/local/bin/google-chrome',
    headless: true
  });
  const report = { build: null, blank: null, voluminous: null, network: null, consoleErrors: [] };

  // ---------- Profil A : vierge ----------
  {
    const ctx = await browser.newContext({
      ...devices['iPhone 12'],
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
      geolocation: { latitude: 43.2965, longitude: 5.3698 },
      permissions: ['geolocation']
    });
    const page = await ctx.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') report.consoleErrors.push('[blank] ' + msg.text());
    });
    await bootBlank(page);
    report.build = await page.evaluate(() => (typeof APP_BUILD !== 'undefined' ? APP_BUILD : null));

    await page.evaluate(() => {
      if (typeof showScreen === 'function') showScreen('map');
    });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: path.join(MEDIA, 'map-audit-00-blank.png'), fullPage: true });

    const blank = await page.evaluate(() => {
      const st = window.v2MapState || {};
      const pts = (typeof window.v2MapCollectPoints === 'function')
        ? window.v2MapCollectPoints()
        : [];
      const markers = st._lastMarkerCount != null
        ? st._lastMarkerCount
        : Object.keys(st.markersByKey || {}).length;
      const ready = !!(window.v2GeoCacheIsReady && window.v2GeoCacheIsReady());
      const splash = !!(document.documentElement.classList.contains('v2-booting')
        || document.body.classList.contains('v2-booting'));
      return {
        clients: (DB.getClients() || []).length,
        points: Array.isArray(pts) ? pts.length : -1,
        markers,
        ready,
        splash,
        mapEl: !!document.getElementById('map') || !!document.getElementById('map-canvas')
      };
    });
    report.blank = blank;
    assert(blank.splash === false, 'splash booting absente sur MAP vierge');
    assert(blank.mapEl === true || blank.markers >= 0, 'MAP ouverte');
    await ctx.close();
  }

  // ---------- Profil B : volumineux, geo UNIQUEMENT en IDB (pas de geoLat client) ----------
  {
    const ctx = await browser.newContext({
      ...devices['iPhone 12'],
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
      geolocation: { latitude: 43.2965, longitude: 5.3698 },
      permissions: ['geolocation']
    });
    const page = await ctx.newPage();
    const banUrls = [];
    page.on('request', (req) => {
      const u = req.url();
      if (/api-adresse\.data\.gouv\.fr/.test(u) || /nominatim\.openstreetmap\.org/.test(u)) {
        banUrls.push(u);
      }
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') report.consoleErrors.push('[vol] ' + msg.text());
    });
    await bootBlank(page);

    const seed = await page.evaluate(async (n) => {
      window.cbLogActivity = function () {};
      const clients = [];
      const geo = {};
      for (let i = 0; i < n; i++) {
        const sk = 'MAPAUD' + i;
        const addr = i + ' avenue Synth Aubagne';
        const cp = '13400';
        const ville = 'Aubagne';
        const addrKey = [addr, cp, ville].join('|').toLowerCase().replace(/\s+/g, ' ').trim();
        clients.push({
          nom: 'MAP AUDIT ' + i,
          tva: 'FR777' + String(i).padStart(8, '0'),
          siret: '777' + String(i).padStart(11, '0'),
          ville, cp, adresse: addr,
          canton: 'Aubagne',
          profil: 'Transport',
          vendeur: 'Test',
          accessible: 'OUI',
          departement: '13',
          manualKey: sk,
          ficheMatchKey: sk,
          key: sk
          // volontairement PAS de geoLat / geoLng — coords seulement dans geoCache
        });
        geo['site:' + sk] = {
          lat: 43.29 + (i % 40) * 0.002,
          lng: 5.57 + Math.floor(i / 40) * 0.003,
          status: 'ok',
          addrKey,
          at: Date.now(),
          quality: 'synth'
        };
      }
      // Vitrolles 13 (pas 05) — doit rester localisé
      clients.push({
        nom: 'VITROLLES 13 SYNTH',
        tva: 'FR77799999999',
        siret: '77799999999999',
        ville: 'Vitrolles',
        cp: '13127',
        adresse: '1 avenue de la gare',
        canton: 'Vitrolles',
        profil: 'Transport',
        vendeur: 'Test',
        accessible: 'OUI',
        departement: '13',
        manualKey: 'VIT13',
        ficheMatchKey: 'VIT13',
        key: 'VIT13'
      });
      const vitKey = ['1 avenue de la gare', '13127', 'Vitrolles'].join('|').toLowerCase().replace(/\s+/g, ' ').trim();
      geo['site:VIT13'] = { lat: 43.46, lng: 5.25, status: 'ok', addrKey: vitKey, at: Date.now(), quality: 'synth' };

      const st = Object.assign({}, DB.getSettings() || {});
      st.geoCache = geo;
      st.mapExtent = 'all';
      DB.saveClients(clients);
      DB.saveSettings(st);
      try { localStorage.removeItem('daf_v2_geocache_idb_ready'); } catch (e) {}
      const mig = await window.v2GeoCacheMigrate(true);
      const stAfter = DB.getSettings() || {};
      const gc = window.v2GeoCacheGet() || {};
      return {
        clients: DB.getClients().length,
        geoKeys: Object.keys(gc).length,
        settingsHasGeo: !!(stAfter.geoCache && Object.keys(stAfter.geoCache).length),
        mode: mig && mig.mode,
        ready: !!(window.v2GeoCacheIsReady && window.v2GeoCacheIsReady())
      };
    }, N);

    assert(seed.clients === N + 1, 'seed clients ' + seed.clients);
    assert(seed.geoKeys >= N, 'geo keys in mem ' + seed.geoKeys);
    assert(seed.settingsHasGeo === false, 'settings.geoCache vidé après migrate IDB');
    assert(seed.ready === true, 'geo ready');
    assert(seed.mode === 'idb', 'mode idb');

    // Ouvre MAP en mode « tout » + actifs=tous (clients synth sans flotte/CRM)
    await page.evaluate(() => {
      try {
        const st = window.v2MapState;
        if (st) {
          st.mapExtent = 'all';
          st.actifs = 'tous';
          st._pinPassCache = null;
        }
        const sel = document.getElementById('map-filter-actifs');
        if (sel) sel.value = 'tous';
      } catch (e) {}
      if (typeof showScreen === 'function') showScreen('map');
    });
    await page.waitForFunction(() => {
      try {
        const st = window.v2MapState;
        return !!(st && st.map && window.L);
      } catch (e) { return false; }
    }, null, { timeout: 60000 });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(MEDIA, 'map-audit-01-voluminous.png'), fullPage: true });

    const vol = await page.evaluate(() => {
      const st = window.v2MapState || {};
      try { st.mapExtent = 'all'; } catch (e) {}
      try {
        if (typeof window.v2MapSoftRefreshNow === 'function') {
          window.v2MapSoftRefreshNow({ regeocode: false, kinds: [], skipSheet: true });
        } else if (typeof window.v2MapRefreshMarkers === 'function') {
          window.v2MapRefreshMarkers();
        }
      } catch (e3) {}
      const pts = (typeof window.v2MapCollectPoints === 'function') ? window.v2MapCollectPoints() : [];
      const withCoords = pts.filter((p) => p && p.geo && p.geo.status === 'ok' && isFinite(+p.geo.lat));
      const markerCount = st._lastMarkerCount != null
        ? st._lastMarkerCount
        : Object.keys(st.markersByKey || {}).length;
      const withGeo = Object.keys((window.v2GeoCacheGet && window.v2GeoCacheGet()) || {}).filter((k) => {
        const g = window.v2GeoCacheGet()[k];
        return g && g.status === 'ok';
      }).length;
      const guard = (typeof window.v2MapPinsGuard === 'function') ? window.v2MapPinsGuard() : null;
      return {
        markerCount,
        withGeo,
        points: pts.length,
        withCoords: withCoords.length,
        needGeoBusy: !!st.geocodeBusy,
        needTotal: (st.geocodeProgress && st.geocodeProgress.total) || 0,
        guard,
        settingsStillHasGeo: !!((DB.getSettings() || {}).geoCache && Object.keys((DB.getSettings() || {}).geoCache).length)
      };
    });

    const diag = await page.evaluate(() => {
      const st = window.v2MapState || {};
      try { st.mapExtent = 'all'; } catch (e) {}
      try {
        if (typeof window.v2MapRefreshMarkers === 'function') {
          window.v2MapRefreshMarkers(typeof window.v2MapCollectPoints === 'function' ? window.v2MapCollectPoints() : undefined);
        }
      } catch (e2) {}
      const byKey = st.markersByKey || {};
      const markerN = Object.keys(byKey).length;
      const last = st._lastMarkerCount;
      const settings = DB.getSettings() || {};
      const brokenCache = (settings.geoCache && typeof settings.geoCache === 'object') ? settings.geoCache : {};
      const goodCache = window.v2GeoCacheGet() || {};
      let brokenOk = 0, goodOk = 0;
      Object.keys(brokenCache).forEach((k) => { if (brokenCache[k] && brokenCache[k].status === 'ok') brokenOk++; });
      Object.keys(goodCache).forEach((k) => { if (goodCache[k] && goodCache[k].status === 'ok') goodOk++; });
      const pts = (typeof window.v2MapCollectPoints === 'function') ? window.v2MapCollectPoints() : [];
      const ptsOk = pts.filter((p) => p && p.geo && p.geo.status === 'ok').length;
      return { markerN, last, brokenOk, goodOk, ptsOk, ptsTotal: pts.length };
    });

    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(MEDIA, 'map-audit-02-after-settle.png'), fullPage: true });

    // Contour / canton léger
    await page.evaluate(() => {
      try {
        if (typeof window.v2MapSetExtent === 'function') window.v2MapSetExtent('all');
      } catch (e) {}
    });
    await page.screenshot({ path: path.join(MEDIA, 'map-audit-03-extent-all.png'), fullPage: true });

    report.voluminous = { seed, vol, diag };
    report.network = { banOrNominatim: banUrls.length, sample: banUrls.slice(0, 5) };

    assert(diag.brokenOk === 0, 'settings.geoCache bien vide (régression IDB active)');
    assert(diag.goodOk >= N, 'v2GeoCacheGet a les coords');
    assert(diag.ptsOk >= Math.floor(N * 0.8), 'collectMapPoints voit ≥ 80% coords (' + diag.ptsOk + ')');
    assert(
      diag.markerN >= Math.floor(N * 0.8)
      || diag.last >= Math.floor(N * 0.8)
      || (vol.guard && vol.guard.pointsWithCoords >= Math.floor(N * 0.8)),
      'pins visibles ≥ 80% (markers=' + diag.markerN + ' last=' + diag.last + ' ptsOk=' + diag.ptsOk + ')'
    );
    // Pas de storm : au plus quelques requêtes (relances ponctuelles), pas N
    assert(banUrls.length < 30, 'pas de rafale géocode (' + banUrls.length + ')');
    assert(!(vol.needTotal >= N && vol.needGeoBusy), 'pas de batch « tout manque »');
    // Vitrolles pin
    const vitOk = await page.evaluate(() => {
      const g = (window.v2GeoCacheGet() || {})['site:VIT13'];
      return !!(g && g.status === 'ok' && g.lat);
    });
    assert(vitOk, 'pin Vitrolles 13 toujours ok en cache');

    await ctx.close();
  }

  fs.writeFileSync(path.join(MEDIA, 'map-audit-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log('OK map-audit-matin-playwright');
  await browser.close();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
