/**
 * Playwright — PLAN AVANCEMENT : libellé et chiffre, données locales.
 * Supabase bloqué. N’ouvre pas l’appli de production. N’écrit pas le coffre.
 * node v2/tests/plan-avancement-playwright.mjs
 */
import { chromium } from '/tmp/cb-pw-avancement/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import os from 'os';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-avancement-'));
const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BUILD = '2027-01-02-v2-plan-liste-colonnes-014';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath.endsWith('/')) urlPath += 'index.html';
      const file = path.join(ROOT, urlPath.replace(/^\//, ''));
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404); res.end('missing'); return;
      }
      const ext = path.extname(file);
      const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
      res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

async function boot(page, base) {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'v2CloudBoot', {
      configurable: true,
      set() {
        Object.defineProperty(window, 'v2CloudBoot', {
          configurable: true, writable: true,
          value(startApp) {
            const go = () => {
              if (typeof DB === 'undefined') { setTimeout(go, 20); return; }
              window.__v2CloudBootSettled = true;
              DB.initStorage(() => { try { startApp(); } catch (e) { try { init(); } catch (e2) {} } });
            };
            go();
          }
        });
      },
      get() { return undefined; }
    });
    window.v2CloudIsReadOnly = () => false;
    window.v2AllowLocalWrite = () => true;
    window.autoSave = function () {};
  });
  await page.route(/supabase\.co/i, (route) => route.abort());
  await page.goto(base + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 90000 });
  await page.waitForFunction((b) => typeof APP_BUILD === 'string' && APP_BUILD === b, BUILD, { timeout: 20000 });
  await page.evaluate(() => {
    const g = document.getElementById('v2-auth-gate');
    if (g) g.style.display = 'none';
    document.body.classList.remove('v2-booting');
    window.v2AllowLocalWrite = function () { return true; };
    window.autoSave = function () {};
  });
}

async function main() {
  const { server, base } = await startStaticServer();
  const browser = await chromium.launchPersistentContext(USER_DATA, {
    executablePath: '/usr/local/bin/google-chrome',
    headless: true,
    viewport: { width: 1280, height: 900 }
  });
  const page = await browser.newPage();
  const cloudHits = [];
  page.on('request', (req) => {
    if (/supabase\.co/i.test(req.url())) cloudHits.push(req.method() + ' ' + req.url());
  });
  try {
    await boot(page, base);
    await page.waitForTimeout(1200);
    await page.evaluate(async () => {
      window.v2AllowLocalWrite = function () { return true; };
      window.autoSave = function () {};
      const clients = [
        { nom: 'CLIENT AVANCE', tva: 'FRAV1', siret: '11111111100011', ville: 'Aix', cp: '13100', canton: 'Aix', adresse: '1 rue Test', profil: 'Transport', vendeur: 'Test', accessible: 'OUI', departement: '13', manualKey: 'AV1', ficheMatchKey: 'AV1', key: 'AV1' },
        { nom: 'CLIENT 2026', tva: 'FRAV2', siret: '22222222200022', ville: 'Marseille', cp: '13001', canton: 'Marseille', adresse: '2 rue Test', profil: 'Transport', vendeur: 'Test', accessible: 'OUI', departement: '13', manualKey: 'AV2', ficheMatchKey: 'AV2', key: 'AV2' }
      ];
      DB.saveClients(clients);
      await DB.saveVehicles([
        { client: clients[0].nom, tva: clients[0].tva, siret: clients[0].siret, nom: clients[0].nom, marque: 'DAF', date: '2022-06-15', type: 'TRACTEUR', plaque: 'AV-1', possession: true },
        { client: clients[1].nom, tva: clients[1].tva, siret: clients[1].siret, nom: clients[1].nom, marque: 'DAF', date: '2023-06-15', type: 'TRACTEUR', plaque: 'AV-2', possession: true }
      ]);
      const deals = [
        {
          id: 'deal_2027_qty', client: 'CLIENT AVANCE', tva: 'FRAV1', siteKey: 'AV1', created: '2027-02-01',
          status: 'GAGNE', suiviStatus: 'GAGNE',
          lines: [{ id: 'l1', type: 'Tracteur', qty: 2, wonQty: 2, result: 'GAGNE', vnvo: 'VN', orderDate: '2027-03-01', deliveryDate: '2027-06-01', salePrice: 100000, marginEuro: 10000, marginPct: 10 }]
        },
        {
          id: 'deal_2027_one', client: 'CLIENT AVANCE', tva: 'FRAV1', siteKey: 'AV1', created: '2027-04-01',
          status: 'GAGNE', suiviStatus: 'GAGNE',
          lines: [{ id: 'l2', type: 'Porteur', qty: 1, wonQty: 1, result: 'GAGNE', vnvo: 'VD', orderDate: '2027-04-10', deliveryDate: '', salePrice: 100000, marginEuro: 20000, marginPct: 20 }]
        },
        {
          id: 'deal_2027_vo', client: 'CLIENT AVANCE', tva: 'FRAV1', siteKey: 'AV1', created: '2027-05-01',
          status: 'GAGNE', suiviStatus: 'GAGNE',
          lines: [{ id: 'l5', type: 'Tracteur', qty: 5, wonQty: 5, result: 'GAGNE', vnvo: 'VO', orderDate: '2027-05-01', deliveryDate: '' }]
        },
        {
          id: 'deal_2026', client: 'CLIENT 2026', tva: 'FRAV2', siteKey: 'AV2', created: '2026-05-01',
          status: 'GAGNE', suiviStatus: 'GAGNE',
          lines: [{ id: 'l3', type: 'Tracteur', qty: 4, wonQty: 4, result: 'GAGNE', vnvo: 'VN', orderDate: '2026-05-01', deliveryDate: '2027-01-15' }]
        },
        {
          id: 'deal_open', client: 'CLIENT AVANCE', tva: 'FRAV1', siteKey: 'AV1', created: '2027-01-05',
          status: 'EN_COURS', suiviStatus: 'PROPO_A_FAIRE',
          lines: [{ id: 'l4', type: 'Tracteur', qty: 3, wonQty: 0, result: 'EN_COURS', vnvo: 'VN', orderDate: '2027-01-05' }]
        }
      ];
      if (typeof saveHotDeals === 'function') saveHotDeals(deals);
      else DB.set('hotDeals', deals);
      if (typeof saveArchivedHotDeals === 'function') saveArchivedHotDeals([]);
      if (typeof saveDeliveries === 'function') {
        saveDeliveries([
          { id: 'del_orphan', client: 'SANS AFFAIRE', qty: 5, vnvo: 'VN', orderDate: '2027-02-01', deliveryDate: '2027-02-01', siteKey: 'AV1', tva: 'FRAV1' }
        ]);
      }
      const st = getAppSettings() || {};
      st.planVentes = {
        activeYear: 2027,
        years: {
          '2027': {
            actions: [{ id: 'demo_tracteur', label: 'DEMO TRACTEUR' }],
            rows: {
              'S:AV1': { included: 'ok', objectif: 10, actions: {} },
              'S:AV2': { included: 'ok', objectif: 5, actions: {} }
            }
          }
        }
      };
      saveAppSettings(st);
      try { buildIndex(); } catch (e) {}
      try { invalidatePlanCaches(); } catch (e2) {}
      try { if (typeof syncAllDeliveries === 'function') syncAllDeliveries(); } catch (e3) {}
    });

    await page.evaluate(() => { showScreen('plan'); });
    await page.waitForSelector('#plan-compact', { timeout: 20000 });
    await page.waitForTimeout(600);

    const compact = await page.evaluate(() => (document.getElementById('plan-compact') || {}).innerText || '');
    assert(compact.indexOf('AVANCEMENT') >= 0, 'compact montre AVANCEMENT: ' + compact);
    assert(compact.indexOf('PF') < 0, 'compact sans PF: ' + compact);
    assert(/AVANCEMENT\s*3/.test(compact.replace(/\s+/g, ' ')), 'compact chiffre 3: ' + compact);

    await page.evaluate(() => {
      const b = document.getElementById('plan-compact-open') || document.getElementById('plan-filter-toggle');
      if (b) b.click();
    });
    await page.waitForTimeout(400);
    const kpi = await page.evaluate(() => {
      const box = document.getElementById('plan-kpi');
      const cards = Array.from(box.querySelectorAll('.kpi-card')).map((c) => ({
        val: (c.querySelector('.kpi-val') || {}).textContent || '',
        lbl: (c.querySelector('.kpi-lbl') || {}).textContent || ''
      }));
      return { text: box.innerText, cards, calc: window.planAvancementCamionsForYear(2027), calc2026: window.planAvancementCamionsForYear(2026) };
    });
    const avCard = kpi.cards.find((c) => c.lbl === 'AVANCEMENT');
    assert(avCard, 'carte AVANCEMENT');
    assert(avCard.val === '3', 'KPI AVANCEMENT = 3, vu ' + avCard.val);
    assert(kpi.text.indexOf('Portefeuille N') < 0, 'KPI sans Portefeuille N');
    assert(kpi.calc === 3, 'calcul 2027 = 3, vu ' + kpi.calc);
    assert(kpi.calc2026 === 4, 'calcul 2026 = 4, vu ' + kpi.calc2026);
    assert(cloudHits.length === 0, 'aucun appel cloud: ' + cloudHits.join(','));

    await page.evaluate(() => {
      if (typeof openLineModal === 'function') openLineModal('deal_2027_one', 0);
    });
    await page.waitForSelector('#v32-vnvo', { timeout: 10000 });
    const vdUi = await page.evaluate(() => {
      const sel = document.getElementById('v32-vnvo');
      const opts = Array.from(sel.options).map((o) => o.value || o.textContent);
      return { opts, value: sel.value, help: (document.getElementById('modal-body') || document.body).innerText };
    });
    assert(vdUi.opts.indexOf('VD') >= 0 && vdUi.opts.indexOf('VN') >= 0 && vdUi.opts.indexOf('VO') >= 0, 'choix VN VO VD: ' + vdUi.opts.join(','));
    assert(vdUi.value === 'VD', 'ligne VD sélectionnée');
    assert(vdUi.help.indexOf('démonstration') >= 0, 'aide VD visible');
    await page.screenshot({ path: path.join(MEDIA, 'affaire-vd-choix-desktop.png'), fullPage: false });
    await page.evaluate(() => { try { closeModal(); } catch (e) {} });

    await page.evaluate(() => { showScreen('commissions'); });
    await page.waitForTimeout(800);
    const moy = await page.evaluate(() => {
      const row = document.querySelector('.comm-suivi-total');
      return row ? row.innerText : '';
    });
    assert(moy.indexOf('10') >= 0, 'moyenne VN sans le VD à 20 %: ' + moy);
    assert(moy.indexOf('13,3') < 0 && moy.indexOf('15') < 0, 'VD hors moyenne: ' + moy);

    await page.evaluate(() => { showScreen('plan'); });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(MEDIA, 'plan-avancement-kpi-desktop.png'), fullPage: false });
    console.log('plan-avancement-playwright OK');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
