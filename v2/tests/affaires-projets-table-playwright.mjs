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
          id: 'deal_beta', projectId: '', client: 'Client Beta', created: '2026-02-10',
          status: 'EN_COURS', suiviStatus: 'PROPO_A_FAIRE', comment: 'garde-beta',
          lines: [
            { id: 'line_b1', created: '2026-02-10', type: 'Porteur', model: 'XB290FA', qty: 1, result: 'EN_COURS', vnvo: 'VN', maintenance: 'Non', paccar: 'Non' }
          ]
        },
        {
          id: 'deal_gamma', projectId: '', client: 'Client Beta', created: '2026-01-15',
          status: 'EN_COURS', suiviStatus: 'CLIENT_A_RELANCER', comment: 'garde-gamma',
          lines: [
            { id: 'line_g1', created: '2026-01-15', type: 'Tracteur', model: 'XF480FT', qty: 1, result: 'EN_COURS', vnvo: 'VN', maintenance: 'FlexCare', paccar: 'Non' }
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
      const heads = Array.from(card.querySelectorAll('.aff-proj-sort')).map((b) => b.textContent.replace(/[↑↓]/g, '').trim());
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
        firstFutur: first ? first.children[1].textContent.trim() : '',
        firstResult: first ? first.children[2].textContent.trim() : '',
        firstVn: first ? first.children[5].textContent.trim() : '',
        firstType: first ? first.children[6].textContent.trim() : '',
        firstModel: first ? first.children[7].textContent.trim() : '',
        firstContrat: first ? first.children[8].textContent.trim() : '',
        firstPaccar: first ? first.children[9].textContent.trim() : '',
        qtyInputs: card.querySelectorAll('.aff-proj-qty').length,
        alphaQty: (card.querySelector('.aff-proj-qty[data-deal="deal_alpha"]') || {}).value || '',
        betaQty: (card.querySelector('.aff-proj-qty[data-deal="deal_beta"]') || {}).value || '',
        gammaQty: (card.querySelector('.aff-proj-qty[data-deal="deal_gamma"]') || {}).value || '',
        betaClient: ((card.querySelector('tr[data-deal-row="deal_beta"] .aff-proj-client') || {}).textContent || '').trim(),
        gammaClient: ((card.querySelector('tr[data-deal-row="deal_gamma"] .aff-proj-client') || {}).textContent || '').trim(),
        suiviSelects: card.querySelectorAll('.aff-proj-suivi').length,
        sortButtons: card.querySelectorAll('.aff-proj-sort').length,
        filterInputs: card.querySelectorAll('button.aff-proj-filter').length,
        otherEditors: Array.from(card.querySelectorAll('tr[data-deal-row] input, tr[data-deal-row] select, tr[data-deal-row] textarea')).filter((el) => !el.classList.contains('aff-proj-qty') && !el.classList.contains('aff-proj-suivi')).length,
        editable
      };
    });

    assert(view.firstId === 'affaires-projets-table', 'tableau en tête: ' + view.firstId);
    assert(JSON.stringify(view.heads) === JSON.stringify(['DATE CREATION','DATE PROJET FUTUR','Résultat Projet','NOM CLIENT','Qté','VN/VO','Type','Modèle','Contrat','PACCAR Finance','STATUT ACTUEL','NOTES']), 'en-têtes ' + view.heads.join('|'));
    assert(view.firstFutur === '', 'projet en cours : date futur vide, vu ' + view.firstFutur);
    assert(view.rowCount === 3, 'une ligne par affaire, vu ' + view.rowCount);
    assert(view.firstClient === 'Client Alpha', 'tri date récente, client ' + view.firstClient);
    assert(view.firstDate === '02/03/2026', 'date ' + view.firstDate);
    assert(view.firstResult === 'EN COURS', 'résultat ' + view.firstResult);
    assert(view.firstVn === 'VN', 'vn ' + view.firstVn);
    assert(view.firstType === 'Tracteur', 'type ' + view.firstType);
    assert(view.firstModel === 'XG530FT', 'modèle ' + view.firstModel);
    assert(view.firstContrat === 'FlexCare', 'contrat ' + view.firstContrat);
    assert(view.firstPaccar === 'Oui', 'paccar ' + view.firstPaccar);
    assert(view.qtyInputs === 3, 'une seule quantité par affaire, vu ' + view.qtyInputs);
    assert(view.alphaQty === '2', 'affaire quantité 2, vu ' + view.alphaQty);
    assert(view.betaQty === '1' && view.gammaQty === '1', 'deux affaires quantité 1');
    assert(view.betaClient === 'Client Beta' && view.gammaClient === 'Client Beta', 'même client, deux affaires');
    assert(view.suiviSelects === 3, 'un statut par affaire');
    assert(view.sortButtons === 12, 'tri sur chaque colonne');
    assert(view.filterInputs === 12, 'filtre sur chaque colonne');
    assert(view.otherEditors === 0, 'aucune autre case de donnée éditable');

    await page.screenshot({ path: path.join(MEDIA, 'affaires-ligne-affaire-desktop.png'), fullPage: false });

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

    await page.fill('#affaires-projets-table .aff-proj-qty[data-deal="deal_beta"]', '2');
    await page.dispatchEvent('#affaires-projets-table .aff-proj-qty[data-deal="deal_beta"]', 'change');
    await page.waitForTimeout(500);
    const afterSplit = await page.evaluate(() => {
      const all = getHotDeals() || [];
      const beta = all.find((x) => x.id === 'deal_beta');
      const gamma = all.find((x) => x.id === 'deal_gamma');
      return {
        rows: document.querySelectorAll('#affaires-projets-table tr[data-deal-row]').length,
        betaQty: beta && beta.lines[0].qty,
        betaModel: beta && beta.lines[0].model,
        betaSuivi: beta && beta.suiviStatus,
        gammaQty: gamma && gamma.lines[0].qty,
        gammaModel: gamma && gamma.lines[0].model,
        gammaSuivi: gamma && gamma.suiviStatus
      };
    });
    assert(afterSplit.rows === 3, 'toujours trois affaires');
    assert(afterSplit.betaQty === 2, 'quantité enregistrée sur l’affaire Beta');
    assert(afterSplit.betaModel === 'XB290FA' && afterSplit.betaSuivi === 'PROPO_A_FAIRE', 'autres champs Beta inchangés');
    assert(afterSplit.gammaQty === 1 && afterSplit.gammaModel === 'XF480FT', 'affaire Gamma non fusionnée');
    assert(afterSplit.gammaSuivi === 'CLIENT_A_RELANCER', 'suivi Gamma inchangé');

    await page.click('#affaires-projets-table button.aff-proj-filter[data-filter="client"]');
    await page.waitForSelector('#affaires-projets-table .aff-proj-filter-drop[data-filter-drop="client"] input.aff-proj-filter-cb', { timeout: 5000 });
    await page.check('#affaires-projets-table .aff-proj-filter-cb[data-filter="client"][value="Client Alpha"]');
    await page.waitForTimeout(300);
    await page.check('#affaires-projets-table .aff-proj-filter-cb[data-filter="client"][value="Client Beta"]');
    await page.waitForTimeout(300);
    const both = await page.evaluate(() => Array.from(document.querySelectorAll('#affaires-projets-table tr[data-deal-row]')).map((r) => r.getAttribute('data-deal-row')));
    assert(both.length === 3, 'deux clients cochés gardent les trois affaires: ' + both.join(','));

    await page.uncheck('#affaires-projets-table .aff-proj-filter-cb[data-filter="client"][value="Client Beta"]');
    await page.waitForTimeout(300);
    const filtered = await page.evaluate(() => Array.from(document.querySelectorAll('#affaires-projets-table tr[data-deal-row]')).map((r) => r.getAttribute('data-deal-row')));
    assert(filtered.length === 1 && filtered[0] === 'deal_alpha', 'filtre client: ' + filtered.join(','));
    await page.screenshot({ path: path.join(MEDIA, 'affaires-filtre-multi-desktop.png'), fullPage: false });

    await page.click('#affaires-projets-table .aff-proj-filter-clear[data-filter="client"]');
    await page.waitForTimeout(300);
    const cleared = await page.evaluate(() => document.querySelectorAll('#affaires-projets-table tr[data-deal-row]').length);
    assert(cleared === 3, 'aucune case cochée réaffiche tout, vu ' + cleared);
    await page.evaluate(() => { window.affairesProjetsFilterOpen = ''; if (typeof injectAffairesProjetsTable === 'function') injectAffairesProjetsTable(); });
    await page.waitForTimeout(200);
    await page.click('#affaires-projets-table .aff-proj-sort[data-sort="client"]');
    await page.waitForTimeout(300);
    const sorted = await page.evaluate(() => Array.from(document.querySelectorAll('#affaires-projets-table .aff-proj-client')).map((b) => b.textContent.trim()));
    assert(sorted[0] === 'Client Alpha' && sorted[1] === 'Client Beta' && sorted[2] === 'Client Beta', 'tri client croissant: ' + sorted.join(','));
    await page.screenshot({ path: path.join(MEDIA, 'affaires-projets-tri-filtre-desktop.png'), fullPage: false });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const mobileFirst = await page.evaluate(() => document.getElementById('affaires-content').firstElementChild.id);
    assert(mobileFirst === 'affaires-projets-table', 'tableau toujours en tête sur mobile');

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
