/**
 * Playwright — visites, notes, statut → résultat, marques PLAN.
 * Données locales. Supabase bloqué. N’écrit pas le coffre.
 * node v2/tests/affaires-statut-notes-playwright.mjs
 */
import { chromium } from '/tmp/cb-pw-statut/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import os from 'os';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'aff-statut-notes-'));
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
    viewport: { width: 1280, height: 900 }
  });
  const page = await browser.newPage();
  const cloudHits = [];
  page.on('request', (req) => {
    if (/supabase\.co/i.test(req.url())) cloudHits.push(req.method() + ' ' + req.url());
  });
  try {
    await bootBlank(page, base);
    await page.waitForTimeout(800);

    const seed = await page.evaluate(() => {
      const clients = [
        { nom: 'Client Visite', ville: 'Aix', tva: 'FRVIS1', siret: '11111111100011', key: 'FRVIS1|11111111100011' },
        { nom: 'Client Projet', ville: 'Marseille', tva: 'FRPRJ1', siret: '22222222200022', key: 'FRPRJ1|22222222200022' }
      ];
      clients.forEach((c) => { c._siteKey = makeSiteKey(c); });
      DB.saveClients(clients);
      DB.saveProjects([]);
      if (typeof saveHotDeals === 'function') saveHotDeals([]);
      else DB.set('hotDeals', []);
      if (typeof saveDeliveries === 'function') saveDeliveries([]);
      try { localStorage.setItem('daf_v2_activity', '[]'); } catch (e) {}
      buildIndex();
      return { visit: clients[0]._siteKey, projet: clients[1]._siteKey };
    });

    await page.evaluate((sk) => openSiteSheet(sk), seed.visit);
    await page.waitForSelector('.btn-pas-proj', { timeout: 10000 });
    const buttons = await page.evaluate(() => Array.from(document.querySelectorAll('#sheet-body .btn-pas-proj, #sheet-body .btn-proj-encours, #sheet-body .btn-proj-futur, #sheet-body .btn-simple-visite')).map((b) => b.textContent.trim()));
    assert(buttons.join('|') === 'PAS DE PROJET|PROJET EN COURS|PROJET FUTUR|Simple visite', 'boutons fiche: ' + buttons.join('|'));

    await page.click('.btn-pas-proj');
    await page.waitForSelector('#pp-obs');
    const confirmLabel = await page.locator('#modal-foot button').nth(1).textContent();
    assert(/Confirmer PAS DE PROJET pour l’année/.test(confirmLabel || ''), 'libellé confirmation: ' + confirmLabel);
    const modalText = await page.locator('#modal-body').textContent();
    assert(!/Tournées/.test(modalText || ''), 'pas de message Tournées');
    await clickModal(page, 'Confirmer PAS DE PROJET');
    await page.waitForTimeout(200);
    const stillOpen = await page.evaluate(() => document.getElementById('modal-ov').classList.contains('open'));
    assert(stillOpen, 'commentaire vide refusé');
    await page.fill('#pp-obs', 'Rien cette année');
    await clickModal(page, 'Confirmer PAS DE PROJET');
    await page.waitForTimeout(400);

    const afterPas = await page.evaluate((sk) => {
      const hist = getHistoryEntries({ _siteKey: sk, tva: 'FRVIS1' }, sk) || [];
      const pas = hist.filter((h) => h.type === 'PAS DE PROJET');
      const deals = (typeof getHotDeals === 'function' ? getHotDeals() : []) || [];
      const notes = ((DB.getSettings() || {}).cbNotes || {})[sk] || [];
      return { pas: pas.length, text: pas[0] && pas[0].text, deals: deals.length, notes: notes.length, year: getCrmRec({ tva: 'FRVIS1', _siteKey: sk }, sk).pas_projet_year };
    }, seed.visit);
    assert(afterPas.pas === 1 && afterPas.text === 'Rien cette année', 'historique pas de projet');
    assert(afterPas.deals === 0, 'pas de projet sans affaire');
    assert(afterPas.notes === 0, 'commentaire hors notes de fiche');
    assert(afterPas.year === new Date().getFullYear(), 'année pas de projet');

    await page.evaluate((sk) => { wfPasProjet('FRVIS1', 'Client Visite', sk); }, seed.visit);
    await page.fill('#pp-obs', 'Toujours rien');
    await clickModal(page, 'Confirmer PAS DE PROJET');
    await page.waitForTimeout(300);
    const pasAgain = await page.evaluate((sk) => (getHistoryEntries({ _siteKey: sk, tva: 'FRVIS1' }, sk) || []).filter((h) => h.type === 'PAS DE PROJET'), seed.visit);
    assert(pasAgain.length === 1 && pasAgain[0].text === 'Toujours rien', 'visite met à jour le pas de projet');

    await page.evaluate((sk) => { wfSimpleVisite('FRVIS1', 'Client Visite', sk); }, seed.visit);
    await page.fill('#sv-cmt', 'Premier passage');
    await clickModal(page, 'Enregistrer');
    await page.waitForTimeout(300);
    await page.evaluate((sk) => { wfSimpleVisite('FRVIS1', 'Client Visite', sk); }, seed.visit);
    await page.fill('#sv-cmt', 'Deuxième passage');
    await clickModal(page, 'Enregistrer');
    await page.waitForTimeout(300);
    const visits = await page.evaluate((sk) => {
      const hist = getHistoryEntries({ _siteKey: sk, tva: 'FRVIS1' }, sk) || [];
      const sv = hist.filter((h) => h.type === 'SIMPLE VISITE');
      const log = JSON.parse(localStorage.getItem('daf_v2_activity') || '[]');
      return { n: sv.length, text: sv[0] && sv[0].text, logs: log.filter((e) => e.type === 'SIMPLE_VISITE').length, deals: ((getHotDeals && getHotDeals()) || []).length };
    }, seed.visit);
    assert(visits.n === 1 && visits.text === 'Deuxième passage', 'simple visite mise à jour');
    assert(visits.logs === 1, 'pas de doublon journal visite');
    assert(visits.deals === 0, 'simple visite sans affaire');

    await page.evaluate(() => { showScreen('plan'); });
    await page.waitForTimeout(800);
    const planVisit = await page.evaluate((sk) => {
      const btn = document.querySelector('.plan-proj-btn[data-sk="' + sk + '"]');
      return btn ? btn.textContent.trim() : '';
    }, seed.visit);
    assert(planVisit === 'NON', 'PLAN sans projet = NON, vu ' + planVisit);

    await page.evaluate((sk) => { wfProjetStatut('FRPRJ1', 'Client Projet', sk, 'FUTUR'); }, seed.projet);
    await page.waitForSelector('#wf-cmt');
    await page.click('#wf-save');
    await page.waitForTimeout(200);
    assert(await page.evaluate(() => document.getElementById('modal-ov').classList.contains('open')), 'projet sans commentaire refusé');
    await page.fill('#wf-cmt', 'Renouvellement 2027');
    await page.click('#wf-save');
    await page.waitForTimeout(500);

    const created = await page.evaluate((sk) => {
      const deals = getHotDeals() || [];
      const d = deals[0];
      const hist = getHistoryEntries({ _siteKey: sk, tva: 'FRPRJ1' }, sk) || [];
      const row = hist.find((h) => h.projectId);
      return {
        n: deals.length,
        notes: d && d.notes,
        comment: d && d.comment,
        result: d && d.lines && d.lines[0] && d.lines[0].result,
        suivi: d && d.suiviStatus,
        histText: row && row.text,
        histType: row && row.type,
        card: projectDisplayNotes((DB.getProjects() || [])[0])
      };
    }, seed.projet);
    assert(created.n === 1, 'une affaire créée');
    assert(created.notes === 'Renouvellement 2027', 'commentaire dans les notes');
    assert(!created.comment, 'commentaire pas dans comment');
    assert(created.result === 'FUTUR' && created.suivi === 'FUTUR', 'futur dès la création');
    assert(created.histType === 'PROJET' && created.histText === 'FUTUR', 'historique date et résultat');
    assert(created.card === 'Renouvellement 2027', 'carte projet lit les notes');

    await page.evaluate(() => { if (typeof invalidatePlanCaches === 'function') invalidatePlanCaches(); showScreen('plan'); });
    await page.waitForTimeout(700);
    const planFutur = await page.evaluate((sk) => {
      const btn = document.querySelector('.plan-proj-btn[data-sk="' + sk + '"]');
      return btn ? btn.textContent.trim() : 'absent';
    }, seed.projet);
    assert(planFutur === 'PRJ', 'PLAN projet futur = PRJ, vu ' + planFutur);
    await page.evaluate(() => { try { closeSheet(); } catch (e) {} try { closeModal(); } catch (e2) {} });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(MEDIA, 'plan-prj-futur-desktop.png'), fullPage: false });

    await page.evaluate(() => { try { closeSheet(); } catch (e) {} window.affairesFilter = 'ALL'; showScreen('affaires'); });
    await page.waitForSelector('#affaires-projets-table .aff-proj-notes', { timeout: 15000 });
    await page.click('#affaires-projets-table .aff-proj-notes');
    await page.waitForSelector('#aff-notes-text');
    const noteVal = await page.inputValue('#aff-notes-text');
    assert(noteVal === 'Renouvellement 2027', 'colonne NOTES ouvre la note');
    await clickModal(page, 'Annuler');
    await page.waitForTimeout(200);

    const dealId = await page.evaluate(() => (getHotDeals() || [])[0].id);
    await page.selectOption('#affaires-projets-table .aff-proj-suivi[data-id="' + dealId + '"]', 'GAGNE');
    await page.waitForTimeout(600);
    const won = await page.evaluate((sk) => {
      const d = (getHotDeals() || [])[0];
      const hist = (getHistoryEntries({ _siteKey: sk, tva: 'FRPRJ1' }, sk) || []).find((h) => h.projectId);
      const liv = (typeof getDeliveries === 'function' ? getDeliveries() : DB.get('deliveries')) || [];
      return { result: d.lines[0].result, status: d.status, hist: hist && hist.text, liv: liv.length };
    }, seed.projet);
    assert(won.result === 'GAGNE' && won.status === 'GAGNE', 'gagné met le résultat à jour');
    assert(won.hist === 'GAGNÉ', 'historique suit le résultat, vu ' + won.hist);
    assert(won.liv >= 1, 'commission créée');

    await page.evaluate(() => showScreen('plan'));
    await page.waitForTimeout(700);
    const planWon = await page.evaluate((sk) => {
      const btn = document.querySelector('.plan-proj-btn[data-sk="' + sk + '"]');
      return btn ? btn.textContent.trim() : 'absent';
    }, seed.projet);
    assert(planWon === 'P', 'après gagné le bouton quitte PRJ, vu ' + planWon);

    const exportKinds = await page.evaluate(() => {
      const log = JSON.parse(localStorage.getItem('daf_v2_activity') || '[]');
      return {
        sans: log.some((e) => e.type === 'PAS_PROJET_CREATE'),
        visite: log.some((e) => e.type === 'SIMPLE_VISITE'),
        projet: log.some((e) => e.type === 'PROJET_CREATE')
      };
    });
    assert(exportKinds.sans && exportKinds.visite && exportKinds.projet, 'journal contient sans projet, visite et projet');

    await page.evaluate((id) => { if (typeof openLineModal === 'function') openLineModal(id, 0); }, dealId);
    await page.waitForSelector('#v32-res');
    const resDisabled = await page.evaluate(() => document.getElementById('v32-res').disabled);
    assert(resDisabled, 'résultat non saisissable');
    await clickModal(page, 'Annuler');

    await page.evaluate((sk) => openSiteSheet(sk), seed.projet);
    await page.waitForTimeout(300);
    const histUi = await page.evaluate(() => (document.getElementById('cb-hist-crm-block') || {}).textContent || '');
    assert(/GAGNÉ/.test(histUi) && !/Renouvellement 2027/.test(histUi), 'historique fiche: date et résultat seulement');
    const cardUi = await page.evaluate(() => (document.querySelector('#sheet-body .proj-card') || {}).textContent || '');
    assert(/Renouvellement 2027/.test(cardUi), 'carte projet affiche les notes');
    await page.evaluate(() => { try { closeSheet(); } catch (e) {} });

    await page.evaluate(() => { window.affairesSearch = 'Renouvellement 2027'; showScreen('affaires'); });
    await page.waitForTimeout(500);
    const found = await page.evaluate(() => document.querySelectorAll('#affaires-projets-table tr[data-deal-row]').length);
    assert(found === 1, 'recherche lit les NOTES');

    await page.screenshot({ path: path.join(MEDIA, 'affaires-notes-statut-desktop.png'), fullPage: false });
    assert(cloudHits.length === 0, 'aucun appel coffre: ' + cloudHits.join(' | '));
    console.log('OK affaires-statut-notes-playwright');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
