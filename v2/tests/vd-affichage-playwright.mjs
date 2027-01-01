/**
 * Playwright — VD visible à part. Données locales.
 * Supabase bloqué. N’ouvre pas l’appli de production. N’écrit pas le coffre.
 * node v2/tests/vd-affichage-playwright.mjs
 */
import { chromium } from '/tmp/cb-pw-vd/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import os from 'os';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'vd-affichage-'));
const BUILD = '2027-01-01-v2-map-toute-selection-008';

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
    await page.waitForTimeout(1200);
    await page.evaluate(async () => {
      window.v2AllowLocalWrite = function () { return true; };
      window.autoSave = function () {};
      const clients = [
        { nom: 'CLIENT TEST', tva: 'FRVD1', siret: '33333333300033', ville: 'Aix', cp: '13100', canton: 'Aix', adresse: '3 rue Test', profil: 'Transport', vendeur: 'Test', accessible: 'OUI', departement: '13', manualKey: 'VD1', ficheMatchKey: 'VD1', key: 'VD1' }
      ];
      DB.saveClients(clients);
      await DB.saveVehicles([
        { client: clients[0].nom, tva: clients[0].tva, siret: clients[0].siret, nom: clients[0].nom, marque: 'DAF', date: '2022-06-15', type: 'TRACTEUR', plaque: 'VD-1', possession: true }
      ]);
      const deals = [
        {
          id: 'deal_vn', projectId: 'proj_vn', client: 'CLIENT TEST', tva: 'FRVD1', siteKey: 'VD1', created: '2027-02-01',
          status: 'GAGNE', suiviStatus: 'GAGNE',
          lines: [{ id: 'lvn', type: 'Tracteur', model: 'XG', qty: 1, wonQty: 1, result: 'GAGNE', vnvo: 'VN', orderDate: '2027-03-01', deliveryDate: '2027-04-01', salePrice: 100000, marginEuro: 10000, marginPct: 10 }]
        },
        {
          id: 'deal_vd', projectId: 'proj_vd', client: 'CLIENT TEST', tva: 'FRVD1', siteKey: 'VD1', created: '2027-04-01',
          status: 'GAGNE', suiviStatus: 'GAGNE',
          lines: [{ id: 'lvd', type: 'Porteur', model: 'XG530 DEMO', qty: 1, wonQty: 1, result: 'GAGNE', vnvo: 'VD', orderDate: '2027-04-10', deliveryDate: '2027-05-10', salePrice: 80000, marginEuro: 16000, marginPct: 20, maintenance: 'Non', paccar: 'Non' }]
        },
        {
          id: 'deal_vo', projectId: 'proj_vo', client: 'CLIENT TEST', tva: 'FRVD1', siteKey: 'VD1', created: '2027-05-01',
          status: 'GAGNE', suiviStatus: 'GAGNE',
          lines: [{ id: 'lvo', type: 'Tracteur', model: 'XF', qty: 1, wonQty: 1, result: 'GAGNE', vnvo: 'VO', orderDate: '2027-05-01', deliveryDate: '2027-06-01', salePrice: 50000, marginEuro: 4000, marginPct: 8 }]
        },
        {
          id: 'deal_demo_vn', projectId: 'proj_demo', client: 'CLIENT TEST', tva: 'FRVD1', siteKey: 'VD1', created: '2027-06-01',
          status: 'EN_COURS', suiviStatus: 'PROPO_A_FAIRE',
          lines: [{ id: 'ldemo', type: 'Tracteur', model: 'XG530 DEMO', qty: 1, wonQty: 0, result: 'EN_COURS', vnvo: 'VN', orderDate: '', deliveryDate: '', salePrice: 90000, marginEuro: 7000, marginPct: 7.78 }]
        }
      ];
      const projects = [
        { id: 'proj_vn', tva: 'FRVD1', nom: 'CLIENT TEST', status: 'GAGNE', camions: 1, type: 'Tracteur', created: '2027-02-01' },
        { id: 'proj_vd', tva: 'FRVD1', nom: 'CLIENT TEST', status: 'GAGNE', camions: 1, type: 'Porteur', created: '2027-04-01' },
        { id: 'proj_vo', tva: 'FRVD1', nom: 'CLIENT TEST', status: 'GAGNE', camions: 1, type: 'Tracteur', created: '2027-05-01' },
        { id: 'proj_demo', tva: 'FRVD1', nom: 'CLIENT TEST', status: 'EN_COURS', camions: 1, type: 'Tracteur', created: '2027-06-01' }
      ];
      DB.saveProjects(projects);
      if (typeof saveHotDeals === 'function') saveHotDeals(deals);
      else DB.set('hotDeals', deals);
      if (typeof saveArchivedHotDeals === 'function') saveArchivedHotDeals([]);
      if (typeof saveDeliveries === 'function') saveDeliveries([]);
      try { buildIndex(); } catch (e) {}
      try { if (typeof syncAllDeliveries === 'function') syncAllDeliveries(); } catch (e2) {}
      try { window.commYearsFilter = []; window.commFilterFinal = 'all'; window.commSearchFinal = ''; } catch (eY) {}
      try { localStorage.setItem('commSuiviHidden', '0'); localStorage.setItem('commYearSummaryHidden', '0'); } catch (e3) {}
    });

    await page.evaluate(() => { window.affairesFilter = 'ALL'; showScreen('affaires'); });
    await page.waitForTimeout(700);
    const cards = await page.evaluate(() => {
      function typeOf(id) {
        const card = document.querySelector('#affaires-content [data-deal-id="' + id + '"]');
        if (!card) return '';
        const heads = Array.from(card.querySelectorAll('th')).map((th) => th.textContent.trim());
        const ix = heads.indexOf('VN/VO/VD');
        const row = card.querySelector('table tr:nth-child(2)');
        const cells = row ? Array.from(row.querySelectorAll('td')).map((td) => td.textContent.trim()) : [];
        return ix >= 0 ? (cells[ix] || '') : '';
      }
      return {
        vd: typeOf('deal_vd'),
        demo: typeOf('deal_demo_vn'),
        headers: Array.from(document.querySelectorAll('#affaires-content [data-deal-id] th')).map((th) => th.textContent)
      };
    });
    assert(cards.headers.indexOf('VN/VO/VD') >= 0, 'cartes : colonne VN/VO/VD');
    assert(cards.vd === 'VD', 'carte VD visible: ' + cards.vd);
    assert(cards.demo === 'VN', 'DEMO encore VN: ' + cards.demo);

    const fiche = await page.evaluate(() => {
      const deals = (typeof getHotDeals === 'function' ? getHotDeals() : []) || [];
      const d = deals.find((x) => x.id === 'deal_vd');
      const p = (DB.getProjects() || []).find((x) => x.id === 'proj_vd');
      if (typeof projectDealUnitsSummary !== 'function') return { err: 'no summary' };
      return projectDealUnitsSummary(p, d);
    });
    assert(fiche && String(fiche.text || '').indexOf('VD') >= 0, 'fiche résumé VD: ' + JSON.stringify(fiche));

    await page.evaluate(() => { showScreen('commissions'); });
    await page.waitForTimeout(900);
    const recap = await page.evaluate(() => {
      const year = document.getElementById('comm-year-summary');
      const total = document.querySelector('.comm-suivi-total');
      const heads = year ? Array.from(year.querySelectorAll('th')).map((th) => th.textContent.trim()) : [];
      return {
        heads,
        yearText: year ? year.innerText : '',
        total: total ? total.innerText : '',
        suivi: (document.getElementById('comm-suivi') || {}).innerText || ''
      };
    });
    assert(recap.heads.filter((h) => h === 'VD').length >= 2, 'récap colonnes VD: ' + recap.heads.join('|'));
    assert(/VN\s*:\s*1/.test(recap.total.replace(/\s+/g, ' ')) && /VD\s*:\s*1/.test(recap.total.replace(/\s+/g, ' ')), 'TOTAL sépare VN et VD: ' + recap.total);
    assert(recap.total.indexOf('100') >= 0 && recap.total.indexOf('80') >= 0, 'prix VN et prix VD séparés: ' + recap.total);
    assert(recap.total.indexOf('10') >= 0, 'moyenne VN sans VD: ' + recap.total);
    assert(recap.total.indexOf('26') < 0 && recap.total.indexOf('16') < 0, 'total de marge sans le VD: ' + recap.total);
    assert(recap.total.indexOf('13,3') < 0 && recap.total.indexOf('15') < 0 && recap.total.indexOf('12,6') < 0, 'VD hors moyenne: ' + recap.total);
    assert(recap.suivi.indexOf('VD') >= 0, 'ligne suivi montre VD');

    const search = await page.evaluate(() => {
      const input = document.getElementById('comm-search-sticky');
      if (!input) return { err: 'no search' };
      input.value = 'VD';
      window.commSearchFinal = 'VD';
      if (typeof window.renderLivraisons === 'function') window.renderLivraisons();
      const suivi = (document.getElementById('comm-suivi') || {}).innerText || '';
      const models = Array.from(document.querySelectorAll('#comm-suivi input[data-field="model"]')).map((el) => el.value);
      const types = Array.from(document.querySelectorAll('#comm-suivi select[data-field="vnvo"]')).map((el) => el.value);
      const total = document.querySelector('.comm-suivi-total');
      return { suivi, models, types, total: total ? total.innerText : '', ph: input.getAttribute('placeholder') || '' };
    });
    assert(search.ph.indexOf('VD') >= 0, 'placeholder recherche');
    assert(search.models.indexOf('XG530 DEMO') >= 0 && search.types.indexOf('VD') >= 0 && search.types.length === 1, 'recherche VD trouve le porteur: ' + JSON.stringify(search));
    assert(/VD\s*:\s*1/.test(search.total.replace(/\s+/g, ' ')), 'recherche TOTAL VD à part: ' + search.total);
    assert(/VN\s*:\s*0/.test(search.total.replace(/\s+/g, ' ')), 'recherche TOTAL VN sans le VD: ' + search.total);
    assert(search.suivi.indexOf('CLIENT TEST') >= 0, 'ligne VD encore visible');

    const prime = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('#comm-excel-scroll tbody tr, #comm-suivi tr'));
      const vdRow = rows.find((tr) => {
        const sel = tr.querySelector('select[data-field="vnvo"]');
        return sel && sel.value === 'VD';
      });
      return vdRow ? vdRow.innerText : '';
    });
    assert(prime.indexOf('480') >= 0 || prime.indexOf('480 €') >= 0 || /480/.test(prime), 'prime marge VD 3% de 16000 = 480: ' + prime);

    const report = await page.evaluate(() => {
      let captured = null;
      const prev = XLSX.writeFile;
      XLSX.writeFile = function (wb) {
        const name = wb.SheetNames[0];
        captured = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1 });
      };
      try { window.exportProjectsReporting(); } catch (e) { captured = { err: String(e) }; }
      XLSX.writeFile = prev;
      return captured;
    });
    assert(Array.isArray(report) && report[0] && report[0].indexOf('VN/VO/VD') >= 0, 'export colonne: ' + JSON.stringify(report && report[0]));
    const vdExport = (report || []).some((r) => Array.isArray(r) && r.indexOf('VD') >= 0 && r.indexOf('Porteur') >= 0);
    const demoStillVn = (report || []).some((r) => Array.isArray(r) && r.indexOf('EN_COURS') >= 0 && r.indexOf('VN') >= 0 && r.indexOf('VD') < 0);
    assert(vdExport, 'export contient VD: ' + JSON.stringify(report));
    assert(demoStillVn, 'export DEMO encore VN: ' + JSON.stringify(report));

    const help = await page.evaluate(() => {
      if (typeof window.renderModeEmploi === 'function') window.renderModeEmploi();
      const body = document.getElementById('sheet-body') || document.getElementById('modal-body') || document.body;
      return body.innerText || '';
    });
    assert(help.indexOf('VD') >= 0 && help.indexOf('AVANCEMENT') >= 0, 'mode d’emploi VD et AVANCEMENT');
    assert(help.indexOf('à part des VN') >= 0 && help.indexOf('moyenne') >= 0, 'mode d’emploi suivi à part, hors moyenne');
    assert(help.indexOf('portefeuille') >= 0 && help.indexOf('AVANCEMENT') >= 0, 'mode d’emploi portefeuille et avancement');

    const av = await page.evaluate(() => window.planAvancementCamionsForYear ? window.planAvancementCamionsForYear(2027) : null);
    assert(av === 2, 'AVANCEMENT VN+VD = 2, VO exclu, vu ' + av);

    const demoLine = await page.evaluate(() => {
      const deals = (typeof getHotDeals === 'function' ? getHotDeals() : []) || [];
      const d = deals.find((x) => x.id === 'deal_demo_vn');
      return d && d.lines && d.lines[0] ? d.lines[0].vnvo : '';
    });
    assert(demoLine === 'VN', 'modèle DEMO non reclassé: ' + demoLine);
    assert(cloudHits.length === 0, 'aucun appel cloud: ' + cloudHits.join(','));
    console.log('vd-affichage-playwright OK');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
