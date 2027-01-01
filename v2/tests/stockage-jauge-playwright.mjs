'use strict';
/**
 * Playwright — profil navigateur VIERGE, données SYNTHÉTIQUES uniquement.
 * Ne touche jamais au cloud / vraies données.
 *
 * Vérifie : jauge, alerte 70/90, bandeau QuotaExceeded, migration geoCache IDB,
 * aucune perte clients/projets/notes après saturation forcée.
 */
import { chromium, devices } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MEDIA = '/cursor/stores/self/media';
fs.mkdirSync(MEDIA, { recursive: true });

const BASE = process.env.STOCKAGE_BASE || 'http://127.0.0.1:8765';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

async function run() {
  const browser = await chromium.launch({
    executablePath: '/usr/local/bin/google-chrome',
    headless: true
  });
  // Profil vierge explicite
  const ctx = await browser.newContext({
    ...devices['iPhone 12'],
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block'
  });
  const page = await ctx.newPage();

  // Pas de cloud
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
  await page.waitForFunction(() => typeof DB !== 'undefined' && typeof window.v2StorageSnapshot === 'function', null, { timeout: 90000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    try {
      const g = document.getElementById('v2-auth-gate');
      if (g) g.style.display = 'none';
      document.body.classList.remove('v2-booting');
    } catch (e) {}
  });

  // Avant « fin cloud » : le probe doit être ignoré (skipped), pas d’écriture
  const beforeBoot = await page.evaluate(() => {
    const snap = window.v2StorageSnapshot();
    return {
      allowed: !!(window.v2StorageProbeAllowed && window.v2StorageProbeAllowed()),
      skipped: !!(snap.probe && snap.probe.skipped),
      probeKeyPresent: localStorage.getItem('daf_v2_storage_probe') != null
    };
  });
  assert(beforeBoot.allowed === false, 'probe interdit avant boot cloud');
  assert(beforeBoot.skipped === true, 'snapshot skip probe avant boot');
  assert(beforeBoot.probeKeyPresent === false, 'aucune clé probe résiduelle');

  // Seed synthétique + geoCache LS à migrer
  const seed = await page.evaluate(async () => {
    window.cbLogActivity = function () {};
    const clients = [];
    for (let i = 0; i < 40; i++) {
      clients.push({
        nom: 'SYNTH CLIENT ' + i,
        tva: 'FR888' + String(i).padStart(8, '0'),
        siret: '888' + String(i).padStart(11, '0'),
        ville: 'Aubagne',
        cp: '13400',
        adresse: i + ' rue Synth',
        canton: 'Aubagne',
        profil: 'Transport',
        vendeur: 'Test',
        accessible: 'OUI',
        manualKey: 'SYN' + i,
        ficheMatchKey: 'SYN' + i
      });
    }
    const projects = [{ id: 'proj_synth_1', tva: clients[0].tva, siteKey: 'SYN0', nom: clients[0].nom, status: 'EN_COURS', date: '2026-06-01', commentaire: 'synth', camions: 1 }];
    const st = Object.assign({}, DB.getSettings() || {});
    st.cbNotes = { SYN0: [{ id: 'n1', text: 'Note synthétique importante', at: Date.now(), author: 'Test' }] };
    st.siteEtatProspection = { SYN0: 'a_visiter' };
    const geo = {};
    for (let i = 0; i < 80; i++) {
      geo['site:SYN' + (i % 40)] = { lat: 43.2 + i * 0.001, lng: 5.4, status: 'ok', addrKey: 'a' + i, at: Date.now() };
    }
    st.geoCache = geo;
    DB.saveClients(clients);
    DB.saveProjects(projects);
    DB.saveHistory({ SYN0: [{ date: '2026-01-01T10:00:00.000Z', type: 'SIMPLE VISITE', text: 'visite synth' }] });
    DB.saveSettings(st);
    await DB.saveVehicles([{
      tva: clients[0].tva, siret: clients[0].siret, nom: clients[0].nom, client: clients[0].nom,
      ville: 'Aubagne', cp: '13400', plaque: 'ZZ-999-AA', date: '2024-01-01', marque: 'DAF', type: 'TRACTEUR', vendeur: 'Test'
    }]);
    // Force re-migration
    try { localStorage.removeItem('daf_v2_geocache_idb_ready'); } catch (e) {}
    const mig = await window.v2GeoCacheMigrate();
    const gc = window.v2GeoCacheGet();
    const stAfter = DB.getSettings() || {};
    return {
      clients: DB.getClients().length,
      projects: DB.getProjects().length,
      note: !!((stAfter.cbNotes || {}).SYN0),
      mig,
      geoKeys: Object.keys(gc || {}).length,
      settingsHasGeo: !!(stAfter.geoCache && Object.keys(stAfter.geoCache).length),
      mode: mig && mig.mode
    };
  });

  assert(seed.clients === 40, 'seed clients');
  assert(seed.geoKeys >= 40, 'geoCache loaded');
  assert(seed.mode === 'idb' || seed.mode === 'ls', 'migration mode');

  // Simule la fin du load cloud (finishBoot) — probe différé, non bloquant
  const afterBoot = await page.evaluate(async () => {
    const clientsBefore = (DB.getClients() || []).length;
    const sched = window.v2StorageProbeAfterCloudBoot({ readOnly: false, source: 'test' });
    await new Promise((r) => setTimeout(r, 50));
    const snap = window.v2StorageSnapshot();
    return {
      sched,
      allowed: !!(window.v2StorageProbeAllowed && window.v2StorageProbeAllowed()),
      probeOk: snap.probe && snap.probe.ok === true,
      skipped: !!(snap.probe && snap.probe.skipped),
      probeKeyPresent: localStorage.getItem('daf_v2_storage_probe') != null,
      clients: (DB.getClients() || []).length,
      clientsBefore
    };
  });
  assert(afterBoot.sched && afterBoot.sched.scheduled === true, 'probe planifié après cloud');
  assert(afterBoot.allowed === true, 'probe autorisé après cloud');
  assert(afterBoot.probeOk === true, 'probe ok après cloud');
  assert(afterBoot.skipped !== true, 'probe réellement exécuté');
  assert(afterBoot.probeKeyPresent === false, 'clé probe retirée');
  assert(afterBoot.clients === afterBoot.clientsBefore, 'probe ne touche pas aux données métier');

  // Lecture seule : pas de probe
  const ro = await page.evaluate(() => {
    const prev = window.v2CloudIsReadOnly;
    window.v2CloudIsReadOnly = function () { return true; };
    const r = window.v2StorageProbeAfterCloudBoot({ force: true });
    const snap = window.v2StorageSnapshot();
    window.v2CloudIsReadOnly = prev;
    return { r, skipped: !!(snap.probe && snap.probe.skipped) };
  });
  assert(ro.r && ro.r.scheduled === false, 'pas de probe en lecture seule');

  // Ouvrir Qualité → jauge (stockage déplacé hors de la liste Plus)
  await page.evaluate(() => {
    if (typeof showScreen === 'function') showScreen('more');
    else if (typeof renderMore === 'function') renderMore();
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    if (typeof renderQualite === 'function') renderQualite();
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: MEDIA + '/stockage-00-jauge-plus.png', fullPage: true });

  const gaugeBefore = await page.evaluate(async () => {
    const snap = await window.v2StorageRefresh();
    const el = document.getElementById('v2-storage-gauge');
    return {
      pct: snap.ls.pct,
      level: snap.level,
      bytes: snap.ls.bytes,
      geoMode: snap.geoMode,
      html: el ? el.innerText : '',
      probeOk: snap.probe && snap.probe.ok
    };
  });
  assert(gaugeBefore.html.indexOf('Stockage local') >= 0, 'jauge visible');
  assert(gaugeBefore.probeOk === true, 'probe ok avant fill');

  // Remplissage forcé jusqu’à >70% puis >90% (limite prudente 5 Mo) puis QuotaExceeded
  const fill = await page.evaluate(async () => {
    const LIMIT = 5 * 1024 * 1024;
    function lsBytes() {
      let t = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        const v = localStorage.getItem(k) || '';
        t += (k.length + v.length) * 2;
      }
      return t;
    }
    const chunk = new Array(8 * 1024 + 1).join('Z'); // 8k code units = 16 Ko UTF-16
    let n = 0;
    let hit70 = false, hit90 = false, quota = false;
    const levels = [];
    try {
      while (lsBytes() < LIMIT * 0.95) {
        localStorage.setItem('__synth_fill_' + n, chunk);
        n++;
        const pct = lsBytes() / LIMIT;
        if (!hit70 && pct >= 0.70) {
          hit70 = true;
          const snap = window.v2StorageSnapshot();
          levels.push({ at: '70', level: snap.level, pct: snap.ls.pct });
        }
        if (!hit90 && pct >= 0.90) {
          hit90 = true;
          const snap = window.v2StorageSnapshot();
          levels.push({ at: '90', level: snap.level, pct: snap.ls.pct });
        }
        if (n > 4000) break;
      }
      // Pousser jusqu’à QuotaExceeded
      while (true) {
        localStorage.setItem('__synth_fill_' + n, chunk + chunk);
        n++;
        if (n > 8000) break;
      }
    } catch (e) {
      quota = (e && e.name === 'QuotaExceededError') || /quota/i.test(String(e && e.message || e));
      try { window.v2StorageNoteWrite(false, '__synth_fill__', e); } catch (e2) {}
    }
    const snap = await window.v2StorageRefresh();
    const banner = document.getElementById('v2-storage-banner');
    return {
      n, hit70, hit90, quota,
      levels,
      level: snap.level,
      pct: snap.ls.pct,
      probeOk: snap.probe && snap.probe.ok,
      bannerVisible: banner && banner.style.display !== 'none',
      bannerText: (document.getElementById('v2-storage-banner-msg') || {}).textContent || '',
      clients: (DB.getClients() || []).length,
      projects: (DB.getProjects() || []).length,
      noteOk: /Note synthétique importante/.test(JSON.stringify(((DB.getSettings() || {}).cbNotes) || {})),
      geoKeys: Object.keys((window.v2GeoCacheGet && window.v2GeoCacheGet()) || {}).length
    };
  });

  await page.screenshot({ path: MEDIA + '/stockage-01-apres-saturation.png', fullPage: true });

  assert(fill.hit70, 'atteint 70%');
  assert(fill.levels.some((l) => l.at === '70' && (l.level === 'warn' || l.level === 'critical')), 'niveau warn/crit à 70%');
  assert(fill.hit90, 'atteint 90%');
  assert(fill.levels.some((l) => l.at === '90' && l.level === 'critical') || fill.level === 'critical', 'critique à 90%');
  assert(fill.quota || fill.probeOk === false || fill.bannerVisible, 'saturation détectée');
  assert(fill.bannerVisible, 'bandeau rouge visible');
  assert(/Mémoire|satur|Quota|écriture/i.test(fill.bannerText), 'message bandeau');
  assert(fill.clients === 40, 'aucune perte clients');
  assert(fill.projects === 1, 'aucune perte projets');
  assert(fill.noteOk, 'aucune perte notes');
  assert(fill.geoKeys >= 40, 'geoCache toujours lisible');

  // Aide : vider journal (synthétique) ne casse pas le métier
  await page.evaluate(() => {
    localStorage.setItem('daf_v2_activity', JSON.stringify([{ id: 'a1', type: 'EVENT', date: new Date().toISOString(), description: 'x' }]));
    document.getElementById('v2-storage-help-journal').click();
  });
  await page.waitForTimeout(300);
  const afterHelp = await page.evaluate(() => ({
    act: JSON.parse(localStorage.getItem('daf_v2_activity') || '[]').length,
    clients: (DB.getClients() || []).length
  }));
  assert(afterHelp.act === 0, 'journal vidé via aide');
  assert(afterHelp.clients === 40, 'clients intacts après aide journal');

  await page.screenshot({ path: MEDIA + '/stockage-02-bandeau-aide.png', fullPage: true });

  // Nettoyage fills (toujours synthétique)
  await page.evaluate(() => {
    const del = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf('__synth_fill_') === 0) del.push(k);
    }
    del.forEach((k) => localStorage.removeItem(k));
  });

  const report = { beforeBoot, afterBoot, seed, gaugeBefore, fill, afterHelp, ok: true };
  fs.writeFileSync(MEDIA + '/stockage-jauge-playwright.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ok: true, beforeBoot, afterBootSummary: {
    scheduled: afterBoot.sched && afterBoot.sched.scheduled, allowed: afterBoot.allowed, probeOk: afterBoot.probeOk
  }, seed, fillSummary: {
    hit70: fill.hit70, hit90: fill.hit90, quota: fill.quota,
    banner: fill.bannerVisible, clients: fill.clients, geoKeys: fill.geoKeys, mode: seed.mode
  } }, null, 2));

  await browser.close();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
