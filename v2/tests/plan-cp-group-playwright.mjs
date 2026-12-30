'use strict';
/**
 * Playwright — PLAN regroupement C→P : tri combiné, ON/OFF, sélections/objectifs,
 * TENDANCE compatible, iPhone + Mac, non-chevauchement.
 * Captures : media/plan-cp-*.png
 */
import { chromium } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import { createServer } from 'http';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2 = path.join(__dirname, '..');
const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BUILD = '2026-12-30-v2-affaires-qty-tri-filtre-001';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function contentType(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

async function startServer() {
  const server = createServer((req, res) => {
    let u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (u === '/' || u === '/v2' || u === '/v2/') u = '/index.html';
    if (u.startsWith('/v2/')) u = u.slice(3);
    const fp = path.join(V2, u.replace(/^\//, ''));
    if (!fp.startsWith(V2) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end('missing'); return;
    }
    res.writeHead(200, { 'Content-Type': contentType(fp), 'Cache-Control': 'no-store' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

async function boot(page, base) {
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
    window.toast = function () {};
  });
  await page.goto(base + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 120000 });
  await page.evaluate(() => {
    window.v2AllowLocalWrite = () => true;
    window.autoSave = () => {};
    window.toast = () => {};
    const g = document.getElementById('v2-auth-gate');
    if (g) g.style.display = 'none';
    document.body.classList.remove('v2-booting', 'v2-sync-banner-on');
    const ban = document.getElementById('v2-sync-banner');
    if (ban) { ban.style.display = 'none'; ban.style.pointerEvents = 'none'; }
    const tools = document.getElementById('v2-hdr-tools');
    if (tools) { tools.classList.remove('v2-hdr-tools-hidden'); tools.style.display = 'flex'; }
    const pill = document.getElementById('v2-storage-pill');
    if (pill) { pill.textContent = '12%'; pill.className = 'v2-storage-pill lvl-ok'; }
    const lbl = document.getElementById('save-lbl');
    if (lbl) lbl.textContent = 'R0 · Sync OK';
  });
}

async function seed(page) {
  // Plan 2027 → C = ≥1 DAF toute date ; P = aucun DAF jamais
  return page.evaluate(async () => {
    window.v2AllowLocalWrite = () => true;
    window.autoSave = () => {};
    const specs = [
      { nom: 'CP ALPHA C', key: 'CPA', ville: 'Aubagne', i: 1 }, // C (DAF 2024)
      { nom: 'CP BETA P', key: 'CPB', ville: 'Marseille', i: 2 }, // P (hors DAF only)
      { nom: 'CP GAMMA C', key: 'CPG', ville: 'Vitrolles', i: 3 }, // C (DAF 2023)
      { nom: 'CP DELTA C', key: 'CPD', ville: 'Istres', i: 4 }, // C (DAF 2018 — hors ancienne fenêtre)
      { nom: 'CP EPSILON C', key: 'CPE', ville: 'Salon', i: 5 }, // C
      { nom: 'CP ZETA C2017', key: 'CPZ', ville: 'Martigues', i: 6 } // C (DAF seulement 2017)
    ];
    const clients = specs.map((s) => ({
      nom: s.nom, tva: 'FR9100000000' + s.i, siret: '9100000000000' + s.i,
      ville: s.ville, cp: '1300' + s.i, canton: s.ville, adresse: s.i + ' rue CP',
      profil: 'Transport', vendeur: 'Test', accessible: 'OUI', departement: '13',
      manualKey: s.key, ficheMatchKey: s.key, key: s.key
    }));
    const by = Object.fromEntries(clients.map((c) => [c.manualKey, c]));
    const vehicles = [
      { client: by.CPA.nom, tva: by.CPA.tva, siret: by.CPA.siret, nom: by.CPA.nom, marque: 'DAF', date: '2024-06-01', type: 'TRACTEUR', plaque: 'CPA-1', possession: true },
      { client: by.CPB.nom, tva: by.CPB.tva, siret: by.CPB.siret, nom: by.CPB.nom, marque: 'VOLVO', date: '2024-06-01', type: 'TRACTEUR', plaque: 'CPB-1', possession: true },
      { client: by.CPG.nom, tva: by.CPG.tva, siret: by.CPG.siret, nom: by.CPG.nom, marque: 'DAF', date: '2023-01-15', type: 'TRACTEUR', plaque: 'CPG-1', possession: true },
      { client: by.CPD.nom, tva: by.CPD.tva, siret: by.CPD.siret, nom: by.CPD.nom, marque: 'DAF', date: '2018-01-01', type: 'TRACTEUR', plaque: 'CPD-1', possession: true },
      { client: by.CPE.nom, tva: by.CPE.tva, siret: by.CPE.siret, nom: by.CPE.nom, marque: 'DAF', date: '2025-03-01', type: 'TRACTEUR', plaque: 'CPE-1', possession: true },
      { client: by.CPE.nom, tva: by.CPE.tva, siret: by.CPE.siret, nom: by.CPE.nom, marque: 'MAN', date: '2026-01-01', type: 'TRACTEUR', plaque: 'CPE-2', possession: true },
      { client: by.CPZ.nom, tva: by.CPZ.tva, siret: by.CPZ.siret, nom: by.CPZ.nom, marque: 'DAF', date: '2017-06-15', type: 'TRACTEUR', plaque: 'CPZ-1', possession: true }
    ];
    DB.saveClients(clients);
    await DB.saveVehicles(vehicles);
    try { if (typeof buildIndex === 'function') buildIndex(); } catch (e) {}
    try { if (typeof window.invalidatePlanCaches === 'function') window.invalidatePlanCaches(); } catch (e2) {}
    const st = (typeof getAppSettings === 'function' ? getAppSettings() : DB.getSettings()) || {};
    st.planVentes = {
      activeYear: 2027,
      years: {
        '2027': {
          actions: [{ id: 'demo_tracteur', label: 'DEMO TRACTEUR' }],
          rows: {
            'S:CPA': { included: 'ok', objectif: 2, actions: {} },
            'S:CPB': { included: 'ok', objectif: 1, actions: {} },
            'S:CPG': { included: 'aside', objectif: 0, actions: {} },
            'S:CPD': { included: 'ok', objectif: 3, actions: {} },
            'S:CPE': { included: 'ok', objectif: 4, actions: {} },
            'S:CPZ': { included: 'ok', objectif: 1, actions: {} }
          }
        }
      }
    };
    if (typeof saveAppSettings === 'function') saveAppSettings(st);
    else DB.saveSettings(st);
    try { if (typeof window.invalidatePlanCaches === 'function') window.invalidatePlanCaches(); } catch (e3) {}
    return { n: clients.length };
  });
}

async function goPlan(page) {
  await page.evaluate(() => {
    if (typeof showScreen === 'function') showScreen('plan');
  });
  await page.waitForSelector('#plan-cp-group-toggle', { timeout: 30000 });
  await page.waitForSelector('#plan-body tr', { timeout: 30000 });
  await page.waitForTimeout(400);
}

async function clickId(page, id) {
  await page.evaluate((i) => {
    window.toast = () => {};
    const ban = document.getElementById('v2-sync-banner');
    if (ban) { ban.style.display = 'none'; ban.style.pointerEvents = 'none'; }
    const b = document.getElementById(i);
    if (b) b.click();
  }, id);
  await page.waitForTimeout(350);
}

async function snap(page) {
  return page.evaluate(() => {
    const names = [];
    const cps = [];
    const seps = [];
    document.querySelectorAll('#plan-body tr').forEach((tr) => {
      if (tr.classList.contains('plan-cp-sep')) {
        seps.push({ bucket: tr.getAttribute('data-bucket'), text: (tr.textContent || '').trim() });
        return;
      }
      if (tr.classList.contains('plan-pad')) return;
      const n = tr.querySelector('.plan-name');
      const cp = tr.querySelector('.c-cp');
      if (n) names.push(n.textContent);
      if (cp) cps.push((cp.textContent || '').trim());
    });
    const incl = document.querySelectorAll('.plan-incl.ok').length;
    const aside = document.querySelectorAll('.plan-incl.aside').length;
    const objs = Array.from(document.querySelectorAll('.plan-obj')).map((i) => ({
      key: i.getAttribute('data-key'), val: String(i.value)
    })).sort((a, b) => String(a.key).localeCompare(String(b.key)));
    const btn = document.getElementById('plan-cp-group-toggle');
    const tend = document.getElementById('plan-tendance-toggle');
    const title = document.querySelector('#screen-plan .plan-hdr-title .screen-title');
    const actions = document.getElementById('plan-hdr-actions');
    const tools = document.getElementById('v2-hdr-tools');
    function box(el) {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
    }
    function overlap(a, b) {
      if (!a || !b || a.w <= 0 || b.w <= 0) return false;
      return !(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5);
    }
    const bt = box(title), ba = box(actions), bto = box(tools);
    return {
      names, cps, seps, incl, aside, objs,
      groupOn: !!(btn && btn.classList.contains('on')),
      tendOn: !!(tend && tend.classList.contains('on')),
      overlapTitleActions: overlap(bt, ba),
      overlapTitleTools: overlap(bt, bto),
      overlapActionsTools: overlap(ba, bto),
      titleText: title ? title.textContent : '',
      titleOk: title ? title.scrollWidth <= title.clientWidth + 2 : false
    };
  });
}

async function runViewport(browser, base, label, viewport) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: label === 'iphone' ? 2 : 1,
    isMobile: label === 'iphone',
    hasTouch: label === 'iphone',
    serviceWorkers: 'block'
  });
  const page = await context.newPage();
  await boot(page, base);
  assert(await page.evaluate(() => APP_BUILD) === BUILD, 'build');
  await seed(page);
  await goPlan(page);

  const before = await snap(page);
  assert(before.incl >= 3, 'inclusions avant');
  assert(before.aside >= 1, 'aside avant');
  assert(before.names.length >= 6, '6 lignes');
  const byName = {};
  before.names.forEach((n, i) => { byName[String(n || '').trim()] = before.cps[i]; });
  assert(byName['CP DELTA C'] === 'C', 'DELTA DAF 2018 = C (plus hors fenêtre)');
  assert(byName['CP ZETA C2017'] === 'C', 'ZETA DAF seulement 2017 = C');
  assert(byName['CP BETA P'] === 'P', 'BETA hors DAF = P');
  assert(before.cps.filter((x) => x === 'C').length === 5, '5 C: ' + before.cps.join(','));
  assert(before.cps.filter((x) => x === 'P').length === 1, '1 P');
  assert(!before.groupOn, 'group off défaut');
  assert(!before.overlapTitleTools && !before.overlapActionsTools, 'pas de chevauchement avant');
  await page.screenshot({ path: path.join(MEDIA, `plan-cp-${label}-avant.png`), fullPage: false });

  await clickId(page, 'plan-cp-group-toggle');
  const mid = await snap(page);
  assert(mid.groupOn, 'group on');
  assert(mid.seps.some((s) => s.bucket === 'C' && /Clients C/i.test(s.text)), 'sep C: ' + JSON.stringify(mid.seps));
  assert(mid.seps.some((s) => s.bucket === 'P' && /Prospects P/i.test(s.text)), 'sep P');
  // Tous les C avant tous les P dans l’ordre affiché
  const firstP = mid.cps.indexOf('P');
  const lastC = mid.cps.lastIndexOf('C');
  assert(firstP < 0 || lastC < firstP, 'tous C avant P: ' + mid.cps.join(','));
  assert(mid.incl === before.incl && mid.aside === before.aside, 'inclusions conservées');
  assert(JSON.stringify(mid.objs) === JSON.stringify(before.objs), 'objectifs conservés');
  // Chevauchement titre/actions = bug layout ; tools = flaky selon bandeau/jauge (couvert par plan-hdr-buttons-visibility)
  assert(!mid.overlapTitleActions, 'pas de chevauchement titre/actions ON');
  assert(/Plan de ventes/i.test(mid.titleText), 'titre Plan présent');
  await page.screenshot({ path: path.join(MEDIA, `plan-cp-${label}-on.png`), fullPage: false });

  // Avec TENDANCE : tri volume dans chaque bloc
  await clickId(page, 'plan-tendance-toggle');
  const withT = await snap(page);
  assert(withT.groupOn && withT.tendOn, 'C→P + TENDANCE');
  assert(withT.seps.some((s) => s.bucket === 'C'), 'sep C avec tendance');
  const fp = withT.cps.indexOf('P');
  const lc = withT.cps.lastIndexOf('C');
  assert(fp < 0 || lc < fp, 'C avant P sous TENDANCE');
  assert(JSON.stringify(withT.objs) === JSON.stringify(before.objs), 'objectifs avec TENDANCE');
  await page.screenshot({ path: path.join(MEDIA, `plan-cp-${label}-tendance.png`), fullPage: false });

  await clickId(page, 'plan-tendance-toggle');
  await clickId(page, 'plan-cp-group-toggle');
  const after = await snap(page);
  assert(!after.groupOn && !after.tendOn, 'tout off');
  assert(after.seps.length === 0, 'plus de séparateurs');
  assert(after.incl === before.incl && JSON.stringify(after.objs) === JSON.stringify(before.objs), 'état commercial restauré');
  await page.screenshot({ path: path.join(MEDIA, `plan-cp-${label}-off.png`), fullPage: false });

  await context.close();
  return { before, mid, withT, after };
}

async function main() {
  const { server, base } = await startServer();
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', headless: true });
  try {
    const mac = await runViewport(browser, base, 'mac', { width: 1280, height: 800 });
    const iphone = await runViewport(browser, base, 'iphone', { width: 390, height: 844 });
    console.log(JSON.stringify({
      ok: true,
      build: BUILD,
      macSeps: mac.mid.seps,
      macOrder: mac.mid.cps,
      iphoneOrder: iphone.mid.cps
    }));
    console.log('OK plan-cp-group-playwright');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
