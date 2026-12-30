/**
 * Playwright — commissions en euros entiers, données locales seulement.
 * Bloque Supabase. N’écrit pas le coffre live.
 * node v2/tests/commissions-euros-playwright.mjs
 */
import { chromium } from '/tmp/affaires-table-pw/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import os from 'os';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'comm-euros-'));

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

async function bootBlank(page, base) {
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
  });
  await page.route(/supabase\.co/i, (route) => route.abort());
  await page.goto(base + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 90000 });
}

function hasCents(text) {
  return /\d+[.,]\d{1,2}\s*€/.test(String(text || '')) || /\d+,\d{2}(?!\d)/.test(String(text || ''));
}

async function main() {
  const { server, base } = await startStaticServer();
  const browser = await chromium.launchPersistentContext(USER_DATA, {
    executablePath: '/usr/local/bin/google-chrome',
    headless: true,
    viewport: { width: 1400, height: 900 }
  });
  const page = await browser.newPage();
  const cloudHits = [];
  page.on('request', (req) => {
    if (/supabase\.co/i.test(req.url())) cloudHits.push(req.method() + ' ' + req.url());
  });
  try {
    await bootBlank(page, base);
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      const deals = [{
        id: 'deal_comm', projectId: '', client: 'Client Euro', created: '2026-10-01',
        status: 'GAGNE', suiviStatus: 'GAGNE',
        lines: [{
          id: 'line_comm', created: '2026-10-01', type: 'Tracteur', model: 'XG530FT', qty: 1,
          result: 'GAGNE', vnvo: 'VN', maintenance: 'FlexCare', paccar: 'Oui',
          banque: 'PACCAR FINANCE', orderDate: '2026-10-01', deliveryDate: '2026-11-01',
          productionNo: '999001', salePrice: 100000.5, marginEuro: 7250.25, marginPct: 7.2502,
          exceptionalPrime: 100.4, prime: 217.51
        }]
      }];
      if (typeof saveHotDeals === 'function') saveHotDeals(deals);
      else DB.set('hotDeals', deals);
      if (typeof saveDeliveries === 'function') saveDeliveries([]);
      try { DB.saveProjects([]); } catch (e) {}
      window.affairesFilter = 'ALL';
      window.commYearsFilter = [];
      try { localStorage.setItem('commSuiviHidden', '0'); } catch (e) {}
    });

    const before = await page.evaluate(() => {
      const d = (getHotDeals() || []).find((x) => x.id === 'deal_comm');
      return JSON.parse(JSON.stringify(d.lines[0]));
    });
    assert(before.exceptionalPrime === 100.4, 'centimes exceptionnels encore stockés');
    assert(before.marginEuro === 7250.25, 'marge stockée au centime');
    assert(before.salePrice === 100000.5, 'prix stocké au centime');

    await page.evaluate(() => { showScreen('affaires'); });
    await page.waitForTimeout(800);
    const aff = await page.evaluate(() => {
      const card = document.querySelector('[data-deal-id="deal_comm"]');
      const row = card && card.querySelector('table tr:nth-child(2)');
      const cells = row ? Array.from(row.children).map((td) => td.textContent.trim()) : [];
      return { cells, comm: cells[cells.length - 1] || '' };
    });
    assert(aff.comm.indexOf('€') >= 0, 'commission affaire affichée: ' + aff.comm);
    assert(!hasCents(aff.comm), 'commission affaire sans centimes: ' + aff.comm);

    await page.evaluate(() => { showScreen('livraisons'); });
    await page.waitForTimeout(1000);
    const comm = await page.evaluate(() => {
      const root = document.getElementById('livraisons-content');
      const text = root ? root.innerText : '';
      const price = document.querySelector('.comm-line-field[data-field="salePrice"]');
      const marge = document.querySelector('.comm-line-field[data-field="marginEuro"]');
      const extra = document.querySelector('.comm-line-field[data-field="exceptionalPrime"]');
      const primes = Array.from(document.querySelectorAll('.comm-prime-check')).map((el) => (el.parentElement || {}).textContent || '');
      const kpis = Array.from(document.querySelectorAll('.comm-final-kpi .kpi-val')).map((el) => el.textContent.trim());
      return {
        text,
        price: price ? price.value : '',
        marge: marge ? marge.value : '',
        extra: extra ? extra.value : '',
        primes,
        kpis
      };
    });
    assert(comm.price === '100000.5', 'prix suivi conserve les centimes: ' + comm.price);
    assert(String(comm.marge).indexOf('7250.25') >= 0, 'marge suivi conserve les centimes: ' + comm.marge);
    assert(comm.extra === '100', 'prime exceptionnelle affichée en euro entier: ' + comm.extra);
    comm.primes.forEach((p) => assert(!hasCents(p), 'prime suivi sans centimes: ' + p));
    comm.kpis.forEach((k) => assert(!hasCents(k), 'KPI sans centimes: ' + k));
    assert(comm.primes.some((p) => p.indexOf('218') >= 0), 'prime marge 217,51 affichée 218: ' + comm.primes.join(' | '));

    const after = await page.evaluate(() => {
      const d = (getHotDeals() || []).find((x) => x.id === 'deal_comm');
      return JSON.parse(JSON.stringify(d.lines[0]));
    });
    assert(after.exceptionalPrime === 100.4, 'ouverture sans réécrire la prime exceptionnelle');
    assert(after.marginEuro === 7250.25, 'ouverture sans réécrire la marge');
    assert(after.salePrice === 100000.5, 'ouverture sans réécrire le prix');
    assert(after.prime === 217.51, 'ouverture sans réécrire la prime stockée');

    assert(cloudHits.length === 0, 'aucun appel coffre: ' + cloudHits.join(' | '));
    console.log('OK commissions-euros-playwright');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
