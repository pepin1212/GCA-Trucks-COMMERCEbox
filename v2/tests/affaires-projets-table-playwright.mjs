/**
 * Playwright — tableau projets clients AFFAIRES, données locales seulement.
 * Bloque Supabase. N’écrit pas le coffre live.
 * node v2/tests/affaires-projets-table-playwright.mjs
 */
import { chromium } from '/tmp/affaires-table-pw/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import os from 'os';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'aff-proj-table-'));
const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });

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
    await bootBlank(page, base);
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      const deals = [
        {
          id: 'deal_alpha', projectId: 'proj_alpha', client: 'Client Alpha', created: '2026-03-02',
          status: 'EN_COURS', suiviStatus: 'PROPO_A_FAIRE', comment: 'garde-alpha',
          lines: [{
            id: 'line_alpha', created: '2026-03-02', type: 'Tracteur', model: 'XG530FT', qty: 2,
            result: 'EN_COURS', vnvo: 'VN', maintenance: 'FlexCare', paccar: 'Oui',
            orderDate: '2026-03-10', salePrice: 120000, marginPct: 7
          }]
        },
        {
          id: 'deal_beta', projectId: '', client: 'Client Beta', created: '2026-01-15',
          status: 'GAGNE', suiviStatus: 'GAGNE', comment: 'garde-beta',
          lines: [
            { id: 'line_b1', created: '2026-01-15', type: 'Porteur', model: 'XB290FA', qty: 1, result: 'GAGNE', vnvo: 'VO', maintenance: 'Non', paccar: 'Non' },
            { id: 'line_b2', created: '2026-01-15', type: 'Porteur', model: 'XD410FA', qty: 1, result: 'GAGNE', vnvo: 'VO', maintenance: 'FullCare', paccar: 'Non' }
          ]
        }
      ];
      if (typeof saveHotDeals === 'function') saveHotDeals(deals);
      else DB.set('hotDeals', deals);
      if (typeof saveDeliveries === 'function') saveDeliveries([]);
      try { DB.saveProjects([]); } catch (e) {}
      window.affairesFilter = 'ALL';
      window.affairesSearch = '';
      window.affairesVnVoFilter = 'all';
      window.affairesYearsFilter = [];
    });

    await page.evaluate(() => { showScreen('affaires'); });
    await page.waitForSelector('#affaires-projets-table', { timeout: 15000 });
    await page.waitForTimeout(700);

    const view = await page.evaluate(() => {
      const cont = document.getElementById('affaires-content');
      const card = document.getElementById('affaires-projets-table');
      const heads = Array.from(card.querySelectorAll('th')).map((th) => th.textContent.trim());
      const rows = Array.from(card.querySelectorAll('tr[data-deal-row]'));
      const first = rows[0];
      const inputs = card.querySelectorAll('input, select, textarea');
      const editable = Array.from(inputs).map((el) => el.className);
      return {
        firstId: cont && cont.firstElementChild && cont.firstElementChild.id,
        heads,
        rowCount: rows.length,
        firstClient: first ? (first.querySelector('.aff-proj-client') || {}).textContent : '',
        firstDate: first ? first.children[0].textContent.trim() : '',
        firstResult: first ? first.children[1].textContent.trim() : '',
        firstVn: first ? first.children[4].textContent.trim() : '',
        firstType: first ? first.children[5].textContent.trim() : '',
        firstModel: first ? first.children[6].textContent.trim() : '',
        firstContrat: first ? first.children[7].textContent.trim() : '',
        firstPaccar: first ? first.children[8].textContent.trim() : '',
        qtyInputs: card.querySelectorAll('.aff-proj-qty').length,
        suiviSelects: card.querySelectorAll('.aff-proj-suivi').length,
        otherEditors: Array.from(inputs).filter((el) => !el.classList.contains('aff-proj-qty') && !el.classList.contains('aff-proj-suivi')).length,
        editable
      };
    });

    assert(view.firstId === 'affaires-projets-table', 'tableau en tête: ' + view.firstId);
    assert(JSON.stringify(view.heads) === JSON.stringify(['DATE CREATION','Résultat Projet','NOM CLIENT','Qté','VN/VO','Type','Modèle','Contrat','PACCAR Finance','STATUT ACTUEL']), 'en-têtes ' + view.heads.join('|'));
    assert(view.rowCount === 2, 'une ligne par projet, vu ' + view.rowCount);
    assert(view.firstClient === 'Client Alpha', 'tri date récente, client ' + view.firstClient);
    assert(view.firstDate === '02/03/2026', 'date ' + view.firstDate);
    assert(view.firstResult === 'EN COURS', 'résultat ' + view.firstResult);
    assert(view.firstVn === 'VN', 'vn ' + view.firstVn);
    assert(view.firstType === 'Tracteur', 'type ' + view.firstType);
    assert(view.firstModel === 'XG530FT', 'modèle ' + view.firstModel);
    assert(view.firstContrat === 'FlexCare', 'contrat ' + view.firstContrat);
    assert(view.firstPaccar === 'Oui', 'paccar ' + view.firstPaccar);
    assert(view.qtyInputs === 3, 'qté éditable par ligne véhicule, vu ' + view.qtyInputs);
    assert(view.suiviSelects === 2, 'un statut par projet');
    assert(view.otherEditors === 0, 'aucune autre case éditable');

    await page.screenshot({ path: path.join(MEDIA, 'affaires-projets-table-desktop.png'), fullPage: false });

    const before = await page.evaluate(() => {
      const d = (getHotDeals() || []).find((x) => x.id === 'deal_alpha');
      return JSON.parse(JSON.stringify(d));
    });

    await page.fill('#affaires-projets-table .aff-proj-qty[data-deal="deal_alpha"]', '4');
    await page.dispatchEvent('#affaires-projets-table .aff-proj-qty[data-deal="deal_alpha"]', 'change');
    await page.waitForTimeout(500);

    const afterQty = await page.evaluate(() => {
      const d = (getHotDeals() || []).find((x) => x.id === 'deal_alpha');
      return JSON.parse(JSON.stringify(d));
    });
    assert(afterQty.lines[0].qty === 4, 'qté enregistrée');
    assert(afterQty.client === before.client, 'client inchangé');
    assert(afterQty.created === before.created, 'date inchangée');
    assert(afterQty.suiviStatus === before.suiviStatus, 'suivi inchangé après qté');
    assert(afterQty.comment === before.comment, 'commentaire inchangé');
    assert(afterQty.lines[0].model === before.lines[0].model, 'modèle inchangé');
    assert(afterQty.lines[0].type === before.lines[0].type, 'type inchangé');
    assert(afterQty.lines[0].vnvo === before.lines[0].vnvo, 'vnvo inchangé');
    assert(afterQty.lines[0].maintenance === before.lines[0].maintenance, 'contrat inchangé');
    assert(afterQty.lines[0].paccar === before.lines[0].paccar, 'paccar inchangé');
    assert(afterQty.lines[0].result === before.lines[0].result, 'résultat inchangé');
    assert(afterQty.lines[0].salePrice === before.lines[0].salePrice, 'prix inchangé');
    assert(String(afterQty.lines[0].marginPct) === String(before.lines[0].marginPct), 'marge inchangée');

    await page.selectOption('#affaires-projets-table .aff-proj-suivi[data-id="deal_alpha"]', 'CLIENT_A_RELANCER');
    await page.waitForTimeout(500);
    const afterSuivi = await page.evaluate(() => {
      const d = (getHotDeals() || []).find((x) => x.id === 'deal_alpha');
      return JSON.parse(JSON.stringify(d));
    });
    assert(afterSuivi.suiviStatus === 'CLIENT_A_RELANCER', 'statut enregistré');
    assert(afterSuivi.lines[0].qty === 4, 'qté conservée après statut');
    assert(afterSuivi.lines[0].model === 'XG530FT', 'modèle conservé après statut');
    assert(afterSuivi.client === 'Client Alpha', 'client conservé après statut');

    const beta = await page.evaluate(() => {
      const row = document.querySelector('#affaires-projets-table tr[data-deal-row="deal_beta"]');
      return {
        model: row.children[6].textContent.trim(),
        contrat: row.children[7].textContent.trim(),
        qtyCount: row.querySelectorAll('.aff-proj-qty').length,
        result: row.children[1].textContent.trim()
      };
    });
    assert(beta.model === 'XB290FA / XD410FA', 'modèles joints ' + beta.model);
    assert(beta.contrat === 'Non / FullCare', 'contrats joints ' + beta.contrat);
    assert(beta.qtyCount === 2, 'deux quantités sur le projet à deux lignes');
    assert(beta.result === 'GAGNÉ', 'résultat gagné');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const mobileFirst = await page.evaluate(() => document.getElementById('affaires-content').firstElementChild.id);
    assert(mobileFirst === 'affaires-projets-table', 'tableau toujours en tête sur mobile');
    await page.screenshot({ path: path.join(MEDIA, 'affaires-projets-table-mobile.png'), fullPage: false });

    assert(cloudHits.length === 0, 'aucun appel coffre: ' + cloudHits.join(' | '));
    console.log('OK affaires-projets-table-playwright');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
