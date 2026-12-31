/**
 * Playwright — date projet futur, colonne DATE PROJET FUTUR, recherche commissions.
 * Données locales. Supabase bloqué. N’écrit pas le coffre.
 * node v2/tests/affaires-date-futur-playwright.mjs
 */
import { chromium } from '/tmp/cb-pw-date/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import os from 'os';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'aff-date-futur-'));
const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BUILD = '2026-12-31-v2-affaires-colonnes-swap-001';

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
  await page.waitForFunction((b) => typeof APP_BUILD === 'string' && APP_BUILD === b, BUILD, { timeout: 20000 });
}

async function clickModal(page, label) {
  await page.locator('#modal-foot button', { hasText: label }).click();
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
    await page.waitForTimeout(800);

    const today = await page.evaluate(() => new Date().toISOString().slice(0, 10));
    const seed = await page.evaluate((day) => {
      const clients = [
        { nom: 'Client Futur', ville: 'Aix', tva: 'FRFUT1', siret: '33333333300033', key: 'FRFUT1|33333333300033' },
        { nom: 'Client Encours', ville: 'Marseille', tva: 'FRENC1', siret: '44444444400044', key: 'FRENC1|44444444400044' },
        { nom: 'Client Comm A', ville: 'Aix', tva: 'FRCOMA', siret: '55555555500055', key: 'FRCOMA|55555555500055' },
        { nom: 'Client Comm B', ville: 'Nice', tva: 'FRCOMB', siret: '66666666600066', key: 'FRCOMB|66666666600066' }
      ];
      clients.forEach((c) => { c._siteKey = makeSiteKey(c); });
      DB.saveClients(clients);
      const projects = [
        { id: 'proj_oldfut', tva: 'FRFUT1', siteKey: clients[0]._siteKey, nom: 'Client Futur', status: 'FUTUR', camions: 1, date: '2027-03-01', created: '2026-12-10T10:00:00.000Z' },
        { id: 'proj_enc', tva: 'FRENC1', siteKey: clients[1]._siteKey, nom: 'Client Encours', status: 'EN_COURS', camions: 1, date: '2027-01-01', created: '2026-12-20T10:00:00.000Z' },
        { id: 'proj_coma', tva: 'FRCOMA', siteKey: clients[2]._siteKey, nom: 'Client Comm A', status: 'GAGNE', camions: 1, date: day, created: day + 'T10:00:00.000Z' },
        { id: 'proj_comb', tva: 'FRCOMB', siteKey: clients[3]._siteKey, nom: 'Client Comm B', status: 'GAGNE', camions: 1, date: day, created: day + 'T10:00:00.000Z' }
      ];
      DB.saveProjects(projects);
      const deals = [
        {
          id: 'deal_oldfut', projectId: 'proj_oldfut', tva: 'FRFUT1', siteKey: clients[0]._siteKey,
          client: 'Client Futur', created: '2027-03-01', status: 'FUTUR', suiviStatus: 'FUTUR', suiviDrivesResult: 1,
          notes: 'ancien futur',
          lines: [{ id: 'line_oldfut', created: '2026-12-10', type: 'Tracteur', model: 'XF480', qty: 1, result: 'FUTUR', vnvo: 'VN', maintenance: 'Non', paccar: 'Non' }]
        },
        {
          id: 'deal_enc', projectId: 'proj_enc', tva: 'FRENC1', siteKey: clients[1]._siteKey,
          client: 'Client Encours', created: '2026-12-20', status: 'EN_COURS', suiviStatus: 'PROPO_A_FAIRE', suiviDrivesResult: 1,
          lines: [{ id: 'line_enc', created: '2026-12-20', type: 'Porteur', model: 'XB290', qty: 1, result: 'EN_COURS', vnvo: 'VN', maintenance: 'Non', paccar: 'Non' }]
        },
        {
          id: 'deal_coma', projectId: 'proj_coma', tva: 'FRCOMA', siteKey: clients[2]._siteKey,
          client: 'Client Comm A', created: day, status: 'GAGNE', suiviStatus: 'GAGNE', suiviDrivesResult: 1,
          lines: [{ id: 'line_coma', created: day, type: 'Tracteur', model: 'XG530', qty: 1, result: 'GAGNE', vnvo: 'VN', maintenance: 'FlexCare', paccar: 'Oui', orderDate: day, deliveryDate: day, productionNo: '111', salePrice: 100000, marginEuro: 8000 }]
        },
        {
          id: 'deal_comb', projectId: 'proj_comb', tva: 'FRCOMB', siteKey: clients[3]._siteKey,
          client: 'Client Comm B', created: day, status: 'GAGNE', suiviStatus: 'GAGNE', suiviDrivesResult: 1,
          lines: [{ id: 'line_comb', created: day, type: 'Tracteur', model: 'XG+', qty: 1, result: 'GAGNE', vnvo: 'VN', maintenance: 'Non', paccar: 'Non', orderDate: day, deliveryDate: day, productionNo: '222', salePrice: 90000, marginEuro: 7000 }]
        }
      ];
      if (typeof saveHotDeals === 'function') saveHotDeals(deals);
      else DB.set('hotDeals', deals);
      if (typeof saveDeliveries === 'function') saveDeliveries([]);
      window.affairesFilter = 'ALL';
      window.affairesSearch = '';
      window.affairesYearsFilter = [];
      try { localStorage.setItem('commSuiviHidden', '0'); } catch (e) {}
      try { localStorage.setItem('cbRemindersCollapsed', '0'); } catch (e2) {}
      buildIndex();
      return { futur: clients[0]._siteKey };
    }, today);

    await page.evaluate(() => { showScreen('affaires'); });
    await page.waitForSelector('#affaires-projets-table tr[data-deal-row]', { timeout: 15000 });
    await page.waitForTimeout(500);

    const table = await page.evaluate(() => {
      const rows = {};
      Array.from(document.querySelectorAll('#affaires-projets-table tr[data-deal-row]')).forEach((tr) => {
        rows[tr.getAttribute('data-deal-row')] = {
          created: tr.children[0].textContent.trim(),
          futur: tr.children[1].textContent.trim()
        };
      });
      const heads = Array.from(document.querySelectorAll('#affaires-projets-table .aff-proj-sort')).map((b) => b.textContent.replace(/[↑↓]/g, '').trim());
      const reminder = (document.getElementById('cb-reminders-hard') || {}).textContent || '';
      return { rows, heads, reminder };
    });
    assert(table.heads.indexOf('DATE PROJET FUTUR') >= 0, 'colonne DATE PROJET FUTUR');
    assert(table.rows.deal_oldfut.created === '10/12/2026', 'DATE CREATION ancienne affaire = jour de création, vu ' + table.rows.deal_oldfut.created);
    assert(table.rows.deal_oldfut.futur === '01/03/2027', 'DATE PROJET FUTUR ancienne affaire, vu ' + table.rows.deal_oldfut.futur);
    assert(table.rows.deal_enc.futur === '', 'projet en cours : date futur vide, vu ' + table.rows.deal_enc.futur);
    assert(table.rows.deal_enc.created === '20/12/2026', 'DATE CREATION en cours, vu ' + table.rows.deal_enc.created);
    assert(/2027-03-01/.test(table.reminder), 'pense-bête lit la date projet');

    await page.evaluate(() => { if (typeof openLineModal === 'function') openLineModal('deal_oldfut', 0); });
    await page.waitForSelector('#v32-proj-date');
    const shown = await page.inputValue('#v32-proj-date');
    assert(shown === '2027-03-01', 'Modifier montre la date projet, vu ' + shown);
    await page.fill('#v32-proj-date', '2027-06-15');
    await clickModal(page, 'Enregistrer');
    await page.waitForTimeout(400);
    await page.waitForFunction(() => /2027-06-15/.test((document.getElementById('cb-reminders-hard') || {}).textContent || ''), null, { timeout: 8000 });

    const afterEdit = await page.evaluate((sk) => {
      const d = (getHotDeals() || []).find((x) => x.id === 'deal_oldfut');
      const p = (DB.getProjects() || []).find((x) => x.id === 'proj_oldfut');
      const row = document.querySelector('#affaires-projets-table tr[data-deal-row="deal_oldfut"]');
      return {
        dealCreated: d && d.created,
        dealDate: d && d.date,
        dealProjectDate: d && d.projectDate,
        projDate: p && p.date,
        createdCell: row ? row.children[0].textContent.trim() : '',
        futurCell: row ? row.children[1].textContent.trim() : '',
        reminder: (document.getElementById('cb-reminders-hard') || {}).textContent || '',
        sk
      };
    }, seed.futur);
    assert(afterEdit.projDate === '2027-06-15', 'date enregistrée sur le projet');
    assert(!afterEdit.dealDate && !afterEdit.dealProjectDate, 'pas de doublon de date sur l’affaire');
    assert(afterEdit.dealCreated === '2026-12-10', 'DATE CREATION stockée = jour de création, vu ' + afterEdit.dealCreated);
    assert(afterEdit.createdCell === '10/12/2026', 'tableau DATE CREATION inchangée');
    assert(afterEdit.futurCell === '15/06/2027', 'tableau DATE PROJET FUTUR mise à jour, vu ' + afterEdit.futurCell);
    assert(/2027-06-15/.test(afterEdit.reminder) && !/2027-03-01/.test(afterEdit.reminder), 'pense-bête suit la nouvelle date');

    await page.evaluate(() => { try { closeSheet(); } catch (e) {} window.affairesFilter = 'ALL'; showScreen('affaires'); });
    await page.waitForSelector('#affaires-projets-table tr[data-deal-row="deal_oldfut"]', { timeout: 10000 });
    await page.evaluate(() => {
      const card = document.getElementById('affaires-projets-table');
      if (card) card.scrollIntoView({ block: 'start' });
    });
    await page.waitForTimeout(300);
    await page.locator('#affaires-projets-table').screenshot({ path: path.join(MEDIA, 'affaires-date-futur-desktop.png') });

    await page.evaluate((sk) => openSiteSheet(sk), seed.futur);
    await page.waitForTimeout(400);
    const card = await page.evaluate(() => (document.querySelector('#sheet-body .proj-card') || {}).textContent || '');
    assert(/2027-06-15/.test(card), 'fiche suit la nouvelle date: ' + card);
    await page.evaluate(() => { try { closeSheet(); } catch (e) {} });

    const exportDate = await page.evaluate(() => {
      const p = (DB.getProjects() || []).find((x) => x.id === 'proj_oldfut');
      return p && (p.date || p.mois || '');
    });
    assert(exportDate === '2027-06-15', 'export Reporting projets lit la même date');

    await page.evaluate(() => {
      const btn = document.getElementById('btn-creer-projet');
      if (btn) btn.click();
    });
    await page.waitForSelector('#create-proj-search', { timeout: 8000 });
    await page.fill('#create-proj-search', 'Client Encours');
    await page.waitForTimeout(200);
    await page.click('.create-proj-client-item');
    await page.click('#cpf-fut');
    await page.waitForSelector('#cpf-date');
    await page.fill('#cpf-date', '2027-09-01');
    await page.fill('#cpf-cmt', 'Nouveau futur');
    await page.click('#cpf-save');
    await page.waitForTimeout(700);

    const created = await page.evaluate((day) => {
      const deals = getHotDeals() || [];
      const d = deals.find((x) => x.client === 'Client Encours' && x.id !== 'deal_enc' && String(x.notes || '') === 'Nouveau futur')
        || deals.find((x) => String(x.notes || '') === 'Nouveau futur');
      const p = d && (DB.getProjects() || []).find((x) => String(x.id) === String(d.projectId));
      const row = d && document.querySelector('#affaires-projets-table tr[data-deal-row="' + d.id + '"]');
      return {
        found: !!d,
        dealCreated: d && String(d.created || '').slice(0, 10),
        projDate: p && p.date,
        createdCell: row ? row.children[0].textContent.trim() : '',
        futurCell: row ? row.children[1].textContent.trim() : '',
        today: day
      };
    }, today);
    assert(created.found, 'nouveau projet futur créé depuis AFFAIRES');
    assert(created.dealCreated === today, 'création AFFAIRES : DATE CREATION = jour de création, vu ' + created.dealCreated);
    assert(created.projDate === '2027-09-01', 'création AFFAIRES : date sur le projet');
    assert(created.futurCell === '01/09/2027', 'tableau montre la date future, vu ' + created.futurCell);
    assert(created.createdCell !== '01/09/2027', 'DATE CREATION ne répète pas la date future');

    await page.evaluate(() => { showScreen('livraisons'); });
    await page.waitForSelector('#comm-search-sticky', { timeout: 10000 });
    await page.waitForTimeout(800);
    const searchCount = await page.evaluate(() => document.querySelectorAll('#screen-livraisons input[type="text"], #screen-livraisons input:not([type])').length);
    const commSearchIds = await page.evaluate(() => Array.from(document.querySelectorAll('#screen-livraisons .search-bar input')).map((el) => el.id));
    assert(commSearchIds.length === 1 && commSearchIds[0] === 'comm-search-sticky', 'un seul champ de recherche commissions: ' + commSearchIds.join(','));

    const beforeSearch = await page.evaluate(() => {
      const suivi = document.getElementById('comm-suivi');
      const names = suivi ? Array.from(suivi.querySelectorAll('.comm-final-open')).map((b) => b.textContent.trim()) : [];
      return { names, hidden: localStorage.getItem('commSuiviHidden') };
    });
    assert(beforeSearch.names.indexOf('Client Comm A') >= 0 && beforeSearch.names.indexOf('Client Comm B') >= 0, 'tableau suivi avant recherche: ' + beforeSearch.names.join(','));

    await page.fill('#comm-search-sticky', 'Client Comm A');
    await page.waitForTimeout(700);
    const afterSearch = await page.evaluate(() => {
      const suivi = document.getElementById('comm-suivi');
      const names = suivi ? Array.from(suivi.querySelectorAll('.comm-final-open')).map((b) => b.textContent.trim()) : [];
      const months = Array.from(document.querySelectorAll('.comm-final-line, .comm-final-open')).map((b) => b.textContent.trim());
      return { names, months, value: (document.getElementById('comm-search-sticky') || {}).value || '' };
    });
    assert(afterSearch.value === 'Client Comm A', 'la barre existante porte la recherche');
    assert(afterSearch.names.indexOf('Client Comm A') >= 0, 'tableau suivi garde le client cherché: ' + afterSearch.names.join(','));
    assert(afterSearch.names.indexOf('Client Comm B') < 0, 'tableau suivi retire l’autre client: ' + afterSearch.names.join(','));
    const yearSummary = await page.evaluate(() => (document.getElementById('comm-year-summary') || {}).innerText || '');
    assert(/\b1\b/.test(yearSummary) && !/\b2\b/.test(yearSummary.replace(/2026/g, '')), 'récapitulatif suit la recherche: ' + yearSummary.replace(/\s+/g, ' '));

    await page.screenshot({ path: path.join(MEDIA, 'commissions-recherche-tableau-desktop.png'), fullPage: false });
    assert(cloudHits.length === 0, 'aucun appel coffre: ' + cloudHits.join(' | '));
    console.log('OK affaires-date-futur-playwright');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
