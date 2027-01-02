/**
 * Playwright — PLAN : colonne NOTE avant CANTON, raccourci fiche, lecture seule.
 * Copie locale uniquement. Supabase bloqué. N’ouvre pas la production. N’écrit pas le coffre.
 * node v2/tests/plan-note-playwright.mjs
 */
import { chromium } from '/tmp/cb-pw-plan-note/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import os from 'os';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-note-'));
const BUILD = '2027-01-02-v2-plan-note-015';
const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
const SHOT = path.join(MEDIA, 'plan-colonne-note.png');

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
    try { window.__v2Booting = false; } catch (e) {}
    window.v2CloudIsReadOnly = function () { return false; };
    window.v2AllowLocalWrite = function () { return true; };
    window.autoSave = function () {};
  });
  await page.waitForFunction(() => window.__v2Booting === false || window.__v2Booting == null, null, { timeout: 30000 }).catch(() => {});
}

async function seed(page) {
  await page.evaluate(async () => {
    window.v2AllowLocalWrite = function () { return true; };
    window.v2CloudIsReadOnly = function () { return false; };
    window.autoSave = function () {};
    const clients = [
      { nom: 'CLIENT NOTE PLAN', tva: 'FRNOTE1', siret: '22222222200022', ville: 'Aix', cp: '13100', canton: 'Aix', adresse: '2 rue Note', profil: 'Transport', vendeur: 'Test', accessible: 'OUI', departement: '13', manualKey: 'NOTE1', ficheMatchKey: 'NOTE1', key: 'NOTE1' }
    ];
    DB.saveClients(clients);
    await DB.saveVehicles([
      { client: clients[0].nom, tva: clients[0].tva, siret: clients[0].siret, nom: clients[0].nom, marque: 'DAF', date: '2024-06-15', type: 'TRACTEUR', plaque: 'NOTE-1', possession: true }
    ]);
    const st = getAppSettings() || {};
    st.planVentes = {
      activeYear: 2027,
      years: {
        '2027': {
          actions: [{ id: 'demo_tracteur', label: 'DEMO TRACTEUR' }],
          rows: { 'S:NOTE1': { included: 'ok', objectif: 7, actions: {} } }
        }
      }
    };
    saveAppSettings(st);
    try { buildIndex(); } catch (e) {}
    try { invalidatePlanCaches(); } catch (e2) {}
  });
}

async function goPlan(page) {
  await page.evaluate(() => {
    try { window.__v2Booting = false; } catch (e) {}
    showScreen('plan');
    if (typeof renderPlanVentes === 'function') renderPlanVentes();
  });
  await page.waitForSelector('#plan-head', { state: 'attached', timeout: 20000 });
  await page.waitForSelector('.plan-note-btn', { state: 'attached', timeout: 20000 });
  await page.waitForTimeout(200);
}

function labelsOf(page) {
  return page.evaluate(() => {
    const head = document.getElementById('plan-head');
    return Array.from(head ? head.querySelectorAll('.plan-col') : []).map((b) => (b.textContent || '').replace(/[▲▼]/g, '').trim());
  });
}

async function main() {
  fs.mkdirSync(MEDIA, { recursive: true });
  const { server, base } = await startStaticServer();
  const browser = await chromium.launchPersistentContext(USER_DATA, {
    executablePath: '/usr/local/bin/google-chrome',
    headless: true,
    viewport: { width: 1400, height: 900 }
  });
  const page = await browser.newPage();
  const cloudHits = [];
  const pageErrors = [];
  page.on('request', (req) => {
    if (/supabase\.co/i.test(req.url())) cloudHits.push(req.method() + ' ' + req.url());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  try {
    await boot(page, base);
    await seed(page);
    await goPlan(page);

    const labels = await labelsOf(page);
    assert(labels.indexOf('NOTE') >= 0, 'colonne NOTE visible: ' + labels.join('|'));
    assert(labels.indexOf('CANTON') > labels.indexOf('NOTE'), 'NOTE avant CANTON: ' + labels.join('|'));
    assert(labels.indexOf('CLIENT') >= 0, 'CLIENT visible');

    const start = await page.evaluate(() => {
      const btn = document.querySelector('.plan-note-btn');
      const obj = document.querySelector('.plan-obj');
      const compact = (document.getElementById('plan-compact') || {}).innerText || '';
      return {
        label: btn ? btn.textContent.trim() : '',
        has: btn ? btn.classList.contains('has') : false,
        obj: obj ? obj.value : '',
        compact
      };
    });
    assert(start.label === 'Écrire', 'sans note, raccourci Écrire: ' + start.label);
    assert(!start.has, 'sans note, pas de marque');
    assert(start.obj === '7', 'objectif 7: ' + start.obj);
    assert(/Inclus\s*1/.test(start.compact.replace(/\s+/g, ' ')), 'Inclus 1: ' + start.compact);

    await page.evaluate(() => {
      const sc = document.getElementById('plan-scroll');
      const btn = document.querySelector('.plan-note-btn');
      if (sc && btn) btn.scrollIntoView({ inline: 'center', block: 'nearest' });
    });
    await page.click('.plan-note-btn');
    await page.waitForSelector('#cb-note-text', { timeout: 5000 });
    await page.fill('#cb-note-text', 'Rappeler mardi pour le tracteur');
    await page.click('#modal-foot .btn-primary');
    await page.waitForTimeout(250);

    const after = await page.evaluate(() => {
      const btn = document.querySelector('.plan-note-btn');
      const st = DB.getSettings() || {};
      const notes = st.cbNotes || {};
      const keys = Object.keys(notes);
      const texts = [];
      keys.forEach((k) => (notes[k] || []).forEach((n) => texts.push(String(n.text || ''))));
      return {
        label: btn ? btn.textContent.trim() : '',
        has: btn ? btn.classList.contains('has') : false,
        title: btn ? btn.getAttribute('title') : '',
        keys,
        texts,
        obj: (document.querySelector('.plan-obj') || {}).value || ''
      };
    });
    assert(after.has, 'note visible dans la colonne');
    assert(/Rappeler mardi/.test(after.label) || /Rappeler mardi/.test(after.title), 'texte de la note dans PLAN: ' + after.label);
    assert(after.texts.indexOf('Rappeler mardi pour le tracteur') >= 0, 'note dans settings.cbNotes: ' + JSON.stringify(after));
    assert(after.keys.some((k) => k.indexOf('SITE:') === 0), 'clé SITE de la fiche: ' + after.keys.join(','));
    assert(after.obj === '7', 'objectif inchangé après note');

    await page.evaluate(() => {
      const name = document.querySelector('.plan-name');
      if (name) name.click();
    });
    await page.waitForSelector('#cb-notes-block', { timeout: 8000 });
    const fiche = await page.evaluate(() => (document.getElementById('cb-notes-block') || {}).innerText || '');
    assert(/Rappeler mardi pour le tracteur/.test(fiche), 'note retrouvée dans la fiche: ' + fiche);
    await page.evaluate(() => { try { closeSheet(); } catch (e) {} });
    await page.waitForTimeout(150);
    await goPlan(page);

    await page.click('#plan-hide-cols');
    await page.waitForSelector('#plan-hide-pop.open', { timeout: 5000 });
    const listOrder = await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('#plan-hide-pop .plan-hide-row')).map((l) => (l.textContent || '').trim());
      return rows;
    });
    const noteAt = listOrder.findIndex((t) => t === 'NOTE' || t.indexOf('NOTE') === 0);
    const cantonAt = listOrder.findIndex((t) => t.indexOf('CANTON') === 0);
    assert(noteAt >= 0 && cantonAt > noteAt, 'liste Colonnes NOTE avant CANTON: ' + listOrder.join('|'));
    await page.click('#plan-hide-pop input.plan-hide-cb[data-col="note"]');
    await page.waitForTimeout(200);
    const hidden = await labelsOf(page);
    assert(hidden.indexOf('NOTE') < 0, 'NOTE masquée: ' + hidden.join('|'));
    assert(hidden.indexOf('CLIENT') >= 0, 'CLIENT reste visible');
    assert(hidden.indexOf('CANTON') >= 0, 'CANTON reste si NOTE masquée');
    const objHidden = await page.evaluate(() => (document.querySelector('.plan-obj') || {}).value || '');
    assert(objHidden === '7', 'objectif inchangé si NOTE masquée');
    await page.click('#plan-hide-pop input.plan-hide-cb[data-col="note"]');
    await page.waitForTimeout(200);
    await page.click('#plan-hide-close');

    await page.click('#plan-tendance-toggle');
    await page.waitForTimeout(300);
    const tend = await labelsOf(page);
    if (tend.indexOf('CANTON') >= 0) {
      assert(tend.indexOf('NOTE') >= 0 && tend.indexOf('CANTON') > tend.indexOf('NOTE'), 'TENDANCE NOTE avant CANTON: ' + tend.join('|'));
    }
    await page.click('#plan-tendance-toggle');
    await page.waitForTimeout(250);

    await page.evaluate(() => {
      const sc = document.getElementById('plan-scroll');
      const btn = document.querySelector('.plan-note-btn');
      if (sc && btn) {
        sc.scrollLeft = Math.max(0, btn.offsetLeft - 180);
        btn.scrollIntoView({ inline: 'center', block: 'nearest' });
      }
    });
    await page.waitForTimeout(120);
    await page.screenshot({ path: SHOT, fullPage: false });

    const beforeRo = await page.evaluate(() => JSON.stringify((DB.getSettings() || {}).cbNotes || {}));
    await page.evaluate(() => {
      window.v2CloudIsReadOnly = function () { return true; };
      window.v2AllowLocalWrite = function () { return false; };
      const ban = document.getElementById('v2-sync-banner');
      if (ban) {
        ban.style.display = 'block';
        ban.textContent = 'Hors ligne — lecture seule (modifications locales bloquées)';
      }
    });
    await page.click('.plan-note-btn');
    await page.waitForSelector('#modal-ov.open', { timeout: 5000 });
    const roText = await page.evaluate(() => (document.getElementById('modal-body') || {}).innerText || '');
    assert(/lecture seule/i.test(roText), 'hors ligne : lecture seule: ' + roText);
    assert(!await page.$('#cb-note-text'), 'hors ligne : pas d’éditeur d’écriture');
    await page.click('#modal-foot .btn-primary');
    await page.waitForTimeout(120);
    const afterRo = await page.evaluate(() => JSON.stringify((DB.getSettings() || {}).cbNotes || {}));
    assert(afterRo === beforeRo, 'hors ligne : notes inchangées');

    assert(cloudHits.length === 0, 'aucun appel production: ' + cloudHits.join(' | '));
    assert(pageErrors.length === 0, 'erreurs page: ' + pageErrors.join(' | '));
    console.log('plan-note-playwright OK');
    console.log('capture', SHOT);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
