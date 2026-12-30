'use strict';
/**
 * Playwright — TENDANCE : filtres PLAN (type) prioritaires ; légende perdus ;
 * captures media/tendance-plan-v4-*.png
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
      res.writeHead(404); res.end('x'); return;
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
    Object.defineProperty(window, 'v2CloudBoot', {
      configurable: true,
      set() {
        Object.defineProperty(window, 'v2CloudBoot', {
          configurable: true, writable: true,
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
    window.toast = () => {};
    const g = document.getElementById('v2-auth-gate');
    if (g) g.style.display = 'none';
    document.body.classList.remove('v2-booting', 'v2-sync-banner-on');
    const ban = document.getElementById('v2-sync-banner');
    if (ban) { ban.style.display = 'none'; ban.style.pointerEvents = 'none'; }
  });
}

async function seed(page) {
  return page.evaluate(async () => {
    window.v2AllowLocalWrite = () => true;
    // Site mixte : DAF tracteur 2022 + hors porteur 2024 → rouge en « tous », jaune en « tracteur »
    const clients = [
      { nom: 'FILTRE MIXTE', tva: 'FR92000000001', siret: '92000000000001', ville: 'Aubagne', cp: '13400', canton: 'Aubagne', accessible: 'OUI', manualKey: 'FM1', ficheMatchKey: 'FM1', key: 'FM1' },
      { nom: 'FILTRE PORTEUR ROUGE', tva: 'FR92000000002', siret: '92000000000002', ville: 'Marseille', cp: '13001', canton: 'Marseille', accessible: 'OUI', manualKey: 'FP1', ficheMatchKey: 'FP1', key: 'FP1' },
      { nom: 'FILTRE JAUNE', tva: 'FR92000000003', siret: '92000000000003', ville: 'Istres', cp: '13800', canton: 'Istres', accessible: 'OUI', manualKey: 'FJ1', ficheMatchKey: 'FJ1', key: 'FJ1' }
    ];
    const vehicles = [
      { client: clients[0].nom, tva: clients[0].tva, siret: clients[0].siret, nom: clients[0].nom, marque: 'DAF', date: '2022-06-01', type: 'TRACTEUR', plaque: 'FM-TR', possession: true },
      { client: clients[0].nom, tva: clients[0].tva, siret: clients[0].siret, nom: clients[0].nom, marque: 'VOLVO', date: '2024-08-01', type: 'PORTEUR', plaque: 'FM-PO', possession: true },
      { client: clients[1].nom, tva: clients[1].tva, siret: clients[1].siret, nom: clients[1].nom, marque: 'DAF', date: '2021-01-01', type: 'PORTEUR', plaque: 'FP-1', possession: true },
      { client: clients[1].nom, tva: clients[1].tva, siret: clients[1].siret, nom: clients[1].nom, marque: 'MAN', date: '2023-01-01', type: 'PORTEUR', plaque: 'FP-2', possession: true },
      { client: clients[2].nom, tva: clients[2].tva, siret: clients[2].siret, nom: clients[2].nom, marque: 'DAF', date: '2022-01-01', type: 'TRACTEUR', plaque: 'FJ-1', possession: true },
      // pour fenêtre 2017-2026
      { client: clients[0].nom, tva: clients[0].tva, siret: clients[0].siret, nom: clients[0].nom, marque: 'DAF', date: '2017-02-01', type: 'TRACTEUR', plaque: 'FM-OLD', possession: true }
    ];
    DB.saveClients(clients);
    await DB.saveVehicles(vehicles);
    try { buildIndex(); } catch (e) {}
    try { window.invalidatePlanCaches && window.invalidatePlanCaches(); } catch (e2) {}
    const st = getAppSettings() || {};
    st.planVentes = {
      activeYear: 2027,
      years: { '2027': { actions: [], rows: {
        'S:FM1': { included: 'ok', objectif: 1, actions: {} },
        'S:FP1': { included: 'ok', objectif: 1, actions: {} },
        'S:FJ1': { included: 'ok', objectif: 1, actions: {} }
      } } }
    };
    saveAppSettings(st);
    try { window.invalidatePlanCaches && window.invalidatePlanCaches(); } catch (e3) {}
    return true;
  });
}

async function goPlan(page) {
  await page.evaluate(() => { if (typeof showScreen === 'function') showScreen('plan'); });
  await page.waitForSelector('#plan-tendance-toggle', { timeout: 30000 });
  await page.waitForTimeout(400);
}

async function setType(page, tf) {
  await page.evaluate((t) => {
    if (typeof GF === 'object') GF.planTypeFilter = t;
    if (typeof renderPlanVentes === 'function') renderPlanVentes({ keepScroll: true });
  }, tf);
  await page.waitForTimeout(400);
}

async function clickTendance(page) {
  await page.evaluate(() => {
    window.toast = () => {};
    const b = document.getElementById('plan-tendance-toggle');
    if (b) b.click();
  });
  await page.waitForTimeout(450);
}

async function readTendance(page) {
  return page.evaluate(() => {
    const legend = document.getElementById('plan-tendance-legend');
    const rows = [];
    document.querySelectorAll('#plan-body tr').forEach((tr) => {
      if (tr.classList.contains('plan-pad') || tr.classList.contains('plan-cp-sep')) return;
      const name = tr.querySelector('.plan-name');
      const comment = tr.querySelector('.plan-tendance-comment');
      const y = tr.querySelectorAll('td.plan-tendance-yellow').length;
      const r = tr.querySelectorAll('td.plan-tendance-red').length;
      if (name) rows.push({
        name: name.textContent,
        comment: comment ? comment.textContent : '',
        yellowCells: y,
        redCells: r
      });
    });
    return {
      legend: legend ? legend.textContent : '',
      on: !!(document.getElementById('plan-tendance-toggle') && document.getElementById('plan-tendance-toggle').classList.contains('on')),
      names: rows.map((r) => r.name),
      rows,
      type: (typeof GF === 'object' && GF.planTypeFilter) || 'tous'
    };
  });
}

async function runViewport(browser, base, label, viewport) {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: label === 'iphone' ? 2 : 1,
    isMobile: label === 'iphone',
    hasTouch: label === 'iphone',
    serviceWorkers: 'block'
  });
  const page = await ctx.newPage();
  await boot(page, base);
  assert(await page.evaluate(() => APP_BUILD) === BUILD, 'build');
  await seed(page);
  await goPlan(page);

  await clickTendance(page);
  let s = await readTendance(page);
  assert(s.on, 'tendance on');
  assert(/Clients perdus\s*:\s*\d+/i.test(s.legend), 'perdus: ' + s.legend);
  assert(!/partielle/i.test(s.legend), 'pas partielle');
  assert(/dernière immat/i.test(s.legend), 'date dernière immat');
  assert(s.rows.every((r) => !/Retour DAF/i.test(r.comment)), 'pas Retour DAF');
  assert(/cases DAF et HORS/i.test(s.legend), 'légende DAF+HORS');
  // En « tous » : MIXTE doit être rouge (porteur hors après DAF tracteur) — DAF+HORS colorés
  const mixteTous = s.rows.find((r) => /MIXTE/i.test(r.name));
  assert(mixteTous && mixteTous.redCells >= 2, 'mixte rouge DAF+HORS en tous: ' + JSON.stringify(mixteTous));
  await page.screenshot({ path: path.join(MEDIA, `tendance-plan-v4-${label}-tous.png`), fullPage: false });

  // Filtre tracteur AVANT tendance : MIXTE devient jaune (porteur hors ignoré)
  // Note : la fenêtre 10 ans suit aussi le filtre → si dernière immat type = année du dernier DAF,
  // il peut n’y avoir aucune case « après » à colorer ; le commentaire / compteur perdus restent jaunes.
  await setType(page, 'tracteur');
  s = await readTendance(page);
  assert(s.type === 'tracteur', 'type tracteur');
  const mixteTr = s.rows.find((r) => /MIXTE/i.test(r.name));
  assert(mixteTr && mixteTr.redCells === 0, 'mixte plus rouge sous tracteur: ' + JSON.stringify(mixteTr));
  assert(/Aucune immat\. depuis/i.test(mixteTr.comment), 'comment jaune: ' + mixteTr.comment);
  const fpTr = s.rows.find((r) => /PORTEUR ROUGE/i.test(r.name));
  if (fpTr) {
    assert(fpTr.redCells === 0, 'porteur-only plus rouge sous filtre tracteur');
    assert(/Aucun DAF/i.test(fpTr.comment), 'comment aucun DAF: ' + fpTr.comment);
  }
  assert(/Clients perdus\s*:\s*[1-9]/i.test(s.legend), 'perdus >0 après filtre tracteur: ' + s.legend);
  await page.screenshot({ path: path.join(MEDIA, `tendance-plan-v4-${label}-tracteur.png`), fullPage: false });

  await setType(page, 'porteur');
  s = await readTendance(page);
  const mixtePo = s.rows.find((r) => /MIXTE/i.test(r.name));
  assert(mixtePo && mixtePo.redCells === 0 && mixtePo.yellowCells === 0, 'mixte neutre sous porteur');
  assert(/Aucun DAF/i.test(mixtePo.comment), 'comment aucun DAF porteur: ' + mixtePo.comment);
  const fp = s.rows.find((r) => /PORTEUR ROUGE/i.test(r.name));
  assert(fp && (/Hors DAF/i.test(fp.comment) || fp.redCells > 0), 'porteur rouge reste perdu rouge: ' + JSON.stringify(fp));
  await page.screenshot({ path: path.join(MEDIA, `tendance-plan-v4-${label}-porteur.png`), fullPage: false });

  await ctx.close();
  return true;
}

async function main() {
  const { server, base } = await startServer();
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', headless: true });
  try {
    await runViewport(browser, base, 'mac', { width: 1280, height: 800 });
    await runViewport(browser, base, 'iphone', { width: 390, height: 844 });
    console.log(JSON.stringify({ ok: true, build: BUILD }));
    console.log('OK plan-tendance-filtres-playwright');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
