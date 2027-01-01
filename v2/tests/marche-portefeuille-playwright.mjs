/**
 * Playwright — Marché affiche l’ancien À livrer sous le nom Portefeuille.
 * Données locales. Supabase bloqué. N’ouvre pas l’appli de production. N’écrit pas le coffre.
 * node v2/tests/marche-portefeuille-playwright.mjs
 */
import { chromium } from '/tmp/cb-pw-marche/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import os from 'os';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'marche-portefeuille-'));
const BUILD = '2027-01-01-v2-marche-portefeuille-010';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath.endsWith('/')) urlPath += 'index.html';
      const file = path.join(ROOT, urlPath.replace(/^\//, '') || 'v2/index.html');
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

function isoDay(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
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
  await page.goto(base + '/v2/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 90000 });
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
    viewport: { width: 1400, height: 980 }
  });
  const page = await browser.newPage();
  const cloudHits = [];
  page.on('request', (req) => {
    if (/supabase\.co/i.test(req.url())) cloudHits.push(req.method() + ' ' + req.url());
  });
  try {
    await boot(page, base);
    const now = new Date();
    const thisMonth = isoDay(new Date(now.getFullYear(), now.getMonth(), 15));
    const nextMonth = isoDay(new Date(now.getFullYear(), now.getMonth() + 1, 10));
    const lastMonth = isoDay(new Date(now.getFullYear(), now.getMonth() - 1, 10));
    const seeded = await page.evaluate(({ thisMonth, nextMonth, lastMonth }) => {
      window.v2AllowLocalWrite = function () { return true; };
      window.autoSave = function () {};
      const clients = [
        { nom: 'CLIENT TEST', tva: 'FRPF1', siret: '44444444400044', ville: 'Aix', cp: '13100', canton: 'Aix', adresse: '4 rue Test', profil: 'Transport', vendeur: 'Test', accessible: 'OUI', departement: '13', manualKey: 'PF1', ficheMatchKey: 'PF1', key: 'PF1' }
      ];
      DB.saveClients(clients);
      DB.saveProjects([
        { id: 'proj_open', tva: 'FRPF1', nom: 'CLIENT TEST', status: 'EN_COURS', camions: 40, type: 'Tracteur', created: thisMonth },
        { id: 'proj_futur', tva: 'FRPF1', nom: 'CLIENT TEST', status: 'FUTUR', camions: 23, type: 'Porteur', created: thisMonth }
      ]);
      if (typeof saveDeliveries === 'function') {
        saveDeliveries([
          { id: 'd_now', client: 'CLIENT TEST', tva: 'FRPF1', qty: 2, deliveryDate: thisMonth, vnvo: 'VN' },
          { id: 'd_next', client: 'CLIENT TEST', tva: 'FRPF1', qty: 4, deliveryDate: nextMonth, vnvo: 'VD' },
          { id: 'd_old', client: 'CLIENT TEST', tva: 'FRPF1', qty: 5, deliveryDate: lastMonth, vnvo: 'VN' },
          { id: 'd_nodate', client: 'CLIENT TEST', tva: 'FRPF1', qty: 9, deliveryDate: '', vnvo: 'VN' }
        ]);
      }
      if (typeof showScreen === 'function') showScreen('marche');
      else if (typeof renderMarche === 'function') renderMarche();
      const box = document.getElementById('marche-content') || document.body;
      return {
        text: box.innerText || '',
        formula: typeof getALivrerVehicules === 'function' ? getALivrerVehicules() : null,
        oldFn: typeof getPortfolioVehicules,
        deliveries: typeof getDeliveries === 'function' ? getDeliveries().length : -1
      };
    }, { thisMonth, nextMonth, lastMonth });

    assert(seeded.deliveries === 4, 'livraisons locales: ' + seeded.deliveries);
    assert(seeded.formula === 6, 'formule inchangée, vu ' + seeded.formula);
    assert(seeded.oldFn === 'undefined', 'ancien calcul absent');
    assert(seeded.text.indexOf('Portefeuille:') >= 0 && /Portefeuille:\s*6/.test(seeded.text), 'Marché Portefeuille 6: ' + seeded.text.slice(0, 400));
    assert(seeded.text.indexOf('À livrer') < 0, 'À livrer absent de Marché');
    assert(!/Portefeuille:\s*63/.test(seeded.text) && !/Portefeuille:\s*40/.test(seeded.text), 'ancien total projets absent');

    const help = await page.evaluate(() => {
      if (typeof window.renderModeEmploi === 'function') window.renderModeEmploi();
      const body = document.getElementById('sheet-body') || document.getElementById('modal-body') || document.body;
      return body.innerText || '';
    });
    assert(help.indexOf('Portefeuille') >= 0 && help.indexOf('mois en cours') >= 0, 'mode d’emploi Portefeuille');
    assert(help.indexOf('encore ouverts') < 0, 'ancienne définition absente du mode d’emploi');
    assert(cloudHits.length === 0, 'aucun appel cloud: ' + cloudHits.join(','));
    console.log('marche-portefeuille-playwright OK');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
