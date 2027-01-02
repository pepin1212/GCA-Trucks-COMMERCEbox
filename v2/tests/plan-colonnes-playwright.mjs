/**
 * Playwright — PLAN : masquer / revoir des colonnes, mémoire locale, année, TENDANCE.
 * Copie locale uniquement. Supabase bloqué. N’ouvre pas la production. N’écrit pas le coffre.
 * node v2/tests/plan-colonnes-playwright.mjs
 */
import { chromium } from '/tmp/cb-pw-plan-cols/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import os from 'os';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-colonnes-'));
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
    try { window.__v2Booting = false; } catch (e) {}
    window.v2AllowLocalWrite = function () { return true; };
    window.autoSave = function () {};
  });
  await page.waitForFunction(() => window.__v2Booting === false || window.__v2Booting == null, null, { timeout: 30000 }).catch(() => {});
}

async function seed(page) {
  await page.evaluate(async () => {
    window.v2AllowLocalWrite = function () { return true; };
    window.autoSave = function () {};
    const clients = [
      { nom: 'CLIENT COLONNES', tva: 'FRCOL1', siret: '11111111100011', ville: 'Aix', cp: '13100', canton: 'Aix', adresse: '1 rue Test', profil: 'Transport', vendeur: 'Test', accessible: 'OUI', departement: '13', manualKey: 'COL1', ficheMatchKey: 'COL1', key: 'COL1' }
    ];
    DB.saveClients(clients);
    await DB.saveVehicles([
      { client: clients[0].nom, tva: clients[0].tva, siret: clients[0].siret, nom: clients[0].nom, marque: 'DAF', date: '2024-06-15', type: 'TRACTEUR', plaque: 'COL-1', possession: true }
    ]);
    const st = getAppSettings() || {};
    st.planVentes = {
      activeYear: 2027,
      years: {
        '2026': {
          actions: [{ id: 'demo_tracteur', label: 'DEMO TRACTEUR' }],
          rows: { 'S:COL1': { included: 'ok', objectif: 4, actions: {} } }
        },
        '2027': {
          actions: [
            { id: 'demo_tracteur', label: 'DEMO TRACTEUR' },
            { id: 'electrique', label: 'ÉLECTRIQUE' }
          ],
          rows: { 'S:COL1': { included: 'ok', objectif: 7, actions: {} } }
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
  await page.waitForFunction(() => window.__v2BootRevealed === true || window.__v2Booting === false, null, { timeout: 20000 }).catch(() => {});
  await page.evaluate(() => {
    try { window.__v2Booting = false; } catch (e) {}
    showScreen('plan');
    if (typeof renderPlanVentes === 'function') renderPlanVentes();
  });
  await page.waitForSelector('#plan-hide-cols', { state: 'attached', timeout: 20000 });
  await page.waitForSelector('#plan-head', { state: 'attached', timeout: 20000 });
  await page.waitForTimeout(250);
}

async function snapshot(page) {
  return page.evaluate(() => {
    const head = document.getElementById('plan-head');
    const labels = Array.from(head ? head.querySelectorAll('.plan-col') : []).map((b) => (b.textContent || '').replace(/[▲▼]/g, '').trim());
    const compact = (document.getElementById('plan-compact') || {}).innerText || '';
    const obj = document.querySelector('.plan-obj');
    const bodyTds = document.querySelectorAll('#plan-body tr[data-key] td').length;
    const client = !!document.querySelector('#plan-head .c-nom');
    const score = labels.indexOf('SCORE') >= 0;
    const hideBtn = (document.getElementById('plan-hide-cols') || {}).textContent || '';
    const ls = localStorage.getItem('daf_v2_plan_hidden_cols');
    const st = typeof getAppSettings === 'function' ? getAppSettings() : {};
    const wv = JSON.stringify((st.workViews && st.workViews.plan) || st.planWorkView || {});
    return {
      labels, compact, obj: obj ? obj.value : null, bodyTds, client, score, hideBtn, ls, wv,
      year: (document.getElementById('plan-year-select') || {}).value || '',
      tendance: !!(document.getElementById('plan-tendance-toggle') && document.getElementById('plan-tendance-toggle').classList.contains('on'))
    };
  });
}

async function openList(page) {
  await page.click('#plan-hide-cols');
  await page.waitForSelector('#plan-hide-pop.open', { timeout: 5000 });
}

async function setHidden(page, col, hidden) {
  const sel = `#plan-hide-pop input.plan-hide-cb[data-col="${col}"]`;
  await page.waitForSelector(sel, { timeout: 5000 });
  const checked = await page.$eval(sel, (el) => el.checked);
  if (checked !== hidden) await page.click(sel);
  await page.waitForTimeout(180);
}

async function listScrollState(page) {
  return page.evaluate(() => {
    const list = document.querySelector('#plan-hide-pop .plan-hide-list');
    const pop = document.getElementById('plan-hide-pop');
    if (!list) return { open: false, top: -1, max: 0, col: '' };
    const lr = list.getBoundingClientRect();
    const vis = Array.from(list.querySelectorAll('input.plan-hide-cb')).find((cb) => {
      if (cb.checked) return false;
      const r = cb.getBoundingClientRect();
      return r.top >= lr.top - 1 && r.bottom <= lr.bottom + 1;
    });
    return {
      open: !!(pop && pop.classList.contains('open')),
      top: list.scrollTop,
      max: list.scrollHeight - list.clientHeight,
      col: vis ? vis.getAttribute('data-col') : ''
    };
  });
}

async function assertHideListKeepsScroll(page, label) {
  const popOpen = await page.evaluate(() => {
    const pop = document.getElementById('plan-hide-pop');
    return !!(pop && pop.classList.contains('open'));
  });
  if (!popOpen) await openList(page);
  const scrolled = await page.evaluate(() => {
    const list = document.querySelector('#plan-hide-pop .plan-hide-list');
    const max = list.scrollHeight - list.clientHeight;
    list.scrollTop = Math.min(Math.max(140, Math.floor(max * 0.45)), Math.max(0, max - 8));
    return { max, top: list.scrollTop };
  });
  assert(scrolled.max > 80, label + ' liste assez longue pour défiler: ' + JSON.stringify(scrolled));
  await page.waitForTimeout(40);
  const before = await listScrollState(page);
  assert(before.col, label + ' une colonne visible après défilement');
  assert(before.top > 80, label + ' liste descendue: ' + before.top);
  await page.evaluate((col) => {
    const cb = document.querySelector('#plan-hide-pop input.plan-hide-cb[data-col="' + col + '"]');
    if (cb && !cb.checked) cb.click();
  }, before.col);
  await page.waitForTimeout(220);
  const after1 = await listScrollState(page);
  assert(after1.open, label + ' liste encore ouverte après 1er masquage');
  assert(Math.abs(after1.top - before.top) <= 2, label + ' liste reste après 1er masquage: ' + after1.top + ' vs ' + before.top);
  const col2 = after1.col;
  assert(col2, label + ' 2e colonne visible sans redescendre');
  await page.evaluate((col) => {
    const cb = document.querySelector('#plan-hide-pop input.plan-hide-cb[data-col="' + col + '"]');
    if (cb && !cb.checked) cb.click();
  }, col2);
  await page.waitForTimeout(220);
  const after2 = await listScrollState(page);
  assert(after2.open, label + ' liste encore ouverte après 2e masquage');
  assert(Math.abs(after2.top - before.top) <= 2, label + ' liste reste après 2e masquage: ' + after2.top + ' vs ' + before.top);
  await page.evaluate((cols) => {
    cols.forEach((col) => {
      const cb = document.querySelector('#plan-hide-pop input.plan-hide-cb[data-col="' + col + '"]');
      if (cb && cb.checked) cb.click();
    });
  }, [before.col, col2]);
  await page.waitForTimeout(220);
  await page.waitForTimeout(80);
  const afterShow = await listScrollState(page);
  assert(Math.abs(afterShow.top - before.top) <= 2, label + ' liste reste après réaffichage: ' + afterShow.top + ' vs ' + before.top);
  await page.click('#plan-hide-close');
  await page.waitForTimeout(60);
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
  const pageErrors = [];
  page.on('request', (req) => {
    if (/supabase\.co/i.test(req.url())) cloudHits.push(req.method() + ' ' + req.url());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  try {
    await boot(page, base);
    await page.waitForTimeout(800);
    await seed(page);
    await goPlan(page);

    const before = await snapshot(page);
    assert(before.client, 'CLIENT visible au départ');
    assert(before.score, 'SCORE visible au départ');
    assert(before.labels.indexOf('VISITES') >= 0 && before.labels.indexOf('PRJ') > before.labels.indexOf('VISITES'), 'VISITES puis PRJ: ' + before.labels.join('|'));
    assert(before.labels.indexOf('OBJECTIF') > before.labels.indexOf('PRJ'), 'PRJ puis OBJECTIF: ' + before.labels.join('|'));
    assert(before.labels.indexOf('VISITES') > before.labels.indexOf('PORT. 5-7'), 'VISITES après PORT: ' + before.labels.join('|'));
    assert(before.labels.indexOf('2027') >= 0, 'année 2027 dans le tableau: ' + before.labels.join('|'));
    assert(before.labels.indexOf('DEMO TRACTEUR') >= 0, 'action DEMO TRACTEUR');
    assert(/Inclus\s*1/.test(before.compact.replace(/\s+/g, ' ')), 'Inclus 1: ' + before.compact);
    assert(before.obj === '7', 'objectif 7: ' + before.obj);
    const inclusBefore = before.compact;
    const objBefore = before.obj;
    const tdsBefore = before.bodyTds;

    await openList(page);
    const list = await page.evaluate(() => {
      const pop = document.getElementById('plan-hide-pop');
      const rows = Array.from(pop.querySelectorAll('.plan-hide-row')).map((l) => (l.textContent || '').trim());
      const locked = pop.querySelector('.plan-hide-row.locked');
      const score = pop.querySelector('input.plan-hide-cb[data-col="score"]');
      return {
        rows,
        locked: locked ? locked.textContent : '',
        scoreH: score ? score.getBoundingClientRect().height : 0,
        rowH: pop.querySelector('label.plan-hide-row') ? pop.querySelector('label.plan-hide-row').getBoundingClientRect().height : 0
      };
    });
    assert(list.locked.indexOf('CLIENT') >= 0, 'CLIENT dans la liste, verrouillé');
    assert(list.rows.some((r) => r.indexOf('SCORE') >= 0), 'SCORE dans la liste');
    const iVis = list.rows.findIndex((r) => r.indexOf('VISITES') >= 0);
    const iPrj = list.rows.findIndex((r) => /(^|\s)PRJ(\s|$)/.test(r) || r === 'PRJ' || r.indexOf('PRJ') >= 0);
    const iObj = list.rows.findIndex((r) => r.indexOf('OBJECTIF') >= 0);
    assert(iVis >= 0 && iPrj > iVis && iObj > iPrj, 'liste Colonnes VISITES, PRJ, OBJECTIF: ' + list.rows.join('|'));
    assert(list.rows.some((r) => r.indexOf('2027 DAF') >= 0), '2027 DAF dans la liste');
    assert(list.rows.some((r) => r.indexOf('2027 HORS') >= 0), '2027 HORS dans la liste');
    assert(list.rows.some((r) => r.indexOf('ÉLECTRIQUE') >= 0), 'action ÉLECTRIQUE dans la liste');
    assert(list.rowH >= 40, 'ligne assez haute pour le doigt: ' + list.rowH);

    await assertHideListKeepsScroll(page, 'ordinateur');
    await openList(page);

    await setHidden(page, 'visit', true);
    await setHidden(page, 'prj', true);
    const hidVp = await snapshot(page);
    assert(hidVp.labels.indexOf('VISITES') < 0, 'VISITES masquée');
    assert(hidVp.labels.indexOf('PRJ') < 0, 'PRJ masquée');
    assert(hidVp.labels.indexOf('OBJECTIF') >= 0, 'OBJECTIF encore visible');
    assert(hidVp.wv.indexOf('"visit"') >= 0 && hidVp.wv.indexOf('"prj"') >= 0, 'masquage VISITES et PRJ par identifiant: ' + hidVp.wv);
    await setHidden(page, 'visit', false);
    await setHidden(page, 'prj', false);

    await setHidden(page, 'score', true);
    const hidden = await snapshot(page);
    assert(!hidden.score, 'SCORE masqué');
    assert(hidden.client, 'CLIENT encore visible');
    assert(hidden.bodyTds === tdsBefore - 1, 'une colonne de moins: ' + hidden.bodyTds + ' vs ' + tdsBefore);
    assert(hidden.compact.replace(/\s+/g, ' ') === inclusBefore.replace(/\s+/g, ' '), 'Inclus inchangé: ' + hidden.compact);
    assert(hidden.obj === objBefore, 'objectif inchangé');
    assert(hidden.wv.indexOf('"score"') >= 0, 'SCORE masqué dans la vue de travail: ' + hidden.wv);
    assert(hidden.wv.indexOf('"hiddenCols"') >= 0, 'hiddenCols dans la vue de travail');
    assert(hidden.hideBtn.indexOf('Colonnes') >= 0, 'bouton toujours Colonnes');

    await setHidden(page, 'score', false);
    const shown = await snapshot(page);
    assert(shown.score, 'SCORE revenu');
    assert(shown.bodyTds === tdsBefore, 'colonnes revenues');

    await setHidden(page, 'score', true);
    await page.click('#plan-hide-close');
    await page.waitForTimeout(80);

    await page.evaluate(() => { localStorage.removeItem('daf_v2_plan_hidden_cols'); });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await boot(page, base);
    await goPlan(page);
    const afterReload = await snapshot(page);
    assert(!afterReload.score, 'SCORE encore masqué après rechargement, même sans mémoire locale');
    assert(afterReload.client, 'CLIENT après rechargement');
    assert(afterReload.obj === '7', 'objectif conservé après rechargement');
    assert(afterReload.wv.indexOf('"score"') >= 0, 'vue de travail garde SCORE masqué');

    await page.evaluate(() => {
      if (typeof leavePlanScreen === 'function') leavePlanScreen();
      showScreen('marche');
    });
    await page.waitForTimeout(200);
    await goPlan(page);
    const back = await snapshot(page);
    assert(!back.score, 'SCORE encore masqué au retour sur PLAN');

    await page.selectOption('#plan-year-select', '2026');
    await page.waitForTimeout(350);
    const y2026 = await snapshot(page);
    assert(y2026.year === '2026', 'année 2026');
    assert(y2026.labels.indexOf('2026') >= 0, 'tableau 2026: ' + y2026.labels.join('|'));
    assert(!y2026.score, 'SCORE reste masqué après changement d’année');
    await openList(page);
    const list2026 = await page.evaluate(() => Array.from(document.querySelectorAll('#plan-hide-pop .plan-hide-row')).map((l) => l.textContent.trim()));
    assert(list2026.some((r) => r.indexOf('2026 DAF') >= 0), 'liste suit 2026');
    assert(list2026.some((r) => r.indexOf('2017 DAF') >= 0), 'liste 2017 pour plan 2026');
    await page.click('#plan-hide-close');

    await page.selectOption('#plan-year-select', '2027');
    await page.waitForTimeout(350);
    await page.click('#plan-tendance-toggle');
    await page.waitForTimeout(400);
    const tendSaved = await snapshot(page);
    assert(tendSaved.tendance, 'TENDANCE allumée');
    assert(tendSaved.wv.indexOf('"tendance":true') >= 0, 'TENDANCE dans la vue de travail: ' + tendSaved.wv);
    await openList(page);
    const listT = await page.evaluate(() => Array.from(document.querySelectorAll('#plan-hide-pop .plan-hide-row')).map((l) => l.textContent.trim()));
    assert(listT.some((r) => r.indexOf('Commentaire tendance') >= 0), 'Commentaire tendance dans la liste TENDANCE');
    await setHidden(page, 'tendance_comment', true);
    const tendHidden = await page.evaluate(() => {
      const labels = Array.from(document.querySelectorAll('#plan-head .plan-col')).map((b) => (b.textContent || '').replace(/[▲▼]/g, '').trim());
      return labels;
    });
    assert(tendHidden.indexOf('Commentaire tendance') < 0, 'commentaire masqué');
    await page.click('#plan-hide-close');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    await openList(page);
    const mobile = await page.evaluate(() => {
      const pop = document.getElementById('plan-hide-pop');
      const r = pop.getBoundingClientRect();
      const row = pop.querySelector('label.plan-hide-row');
      return { w: r.width, h: row.getBoundingClientRect().height, left: r.left, right: r.right, vw: window.innerWidth };
    });
    assert(mobile.left >= 0 && mobile.right <= mobile.vw + 1, 'liste dans l’écran téléphone');
    assert(mobile.h >= 40, 'case téléphone assez haute');
    await page.click('#plan-hide-close');
    await page.waitForTimeout(60);
    await assertHideListKeepsScroll(page, 'téléphone');
    await openList(page);

    for (let i = 0; i < 80; i++) {
      const left = await page.evaluate(() => {
        const cb = Array.from(document.querySelectorAll('#plan-hide-pop input.plan-hide-cb')).find((el) => !el.checked);
        if (!cb) return 0;
        cb.click();
        return 1;
      });
      if (!left) break;
      await page.waitForTimeout(80);
    }
    const allHidden = await snapshot(page);
    assert(allHidden.client, 'CLIENT reste si tout le reste est masqué');
    assert(allHidden.labels.indexOf('CLIENT') >= 0, 'en-tête CLIENT conservé');

    await page.evaluate(() => {
      const st = getAppSettings() || {};
      if (!st.workViews) st.workViews = {};
      const v = st.workViews.plan || {};
      v.hiddenCols = ['score'];
      st.workViews.plan = v;
      st.planWorkView = v;
      saveAppSettings(st);
      localStorage.removeItem('daf_v2_plan_hidden_cols');
      if (typeof v2ResetPlanWorkViewSig === 'function') v2ResetPlanWorkViewSig();
      if (typeof v2RestorePlanWorkView === 'function') v2RestorePlanWorkView();
      renderPlanVentes();
    });
    await page.waitForTimeout(250);
    await page.evaluate(() => {
      const pop = document.getElementById('plan-hide-pop');
      if (pop) pop.classList.remove('open');
    });
    await page.setViewportSize({ width: 1280, height: 700 });
    await page.evaluate(async () => {
      const clients = [];
      for (let i = 0; i < 30; i++) {
        clients.push({
          nom: 'CLIENT SCROLL ' + i, tva: 'FRSC' + i, siret: String(30000000000000 + i), ville: 'Aix', cp: '13100',
          canton: 'Aix', adresse: i + ' rue Test', profil: 'Transport', vendeur: 'Test', accessible: 'OUI',
          departement: '13', manualKey: 'SC' + i, ficheMatchKey: 'SC' + i, key: 'SC' + i
        });
      }
      const cur = DB.getClients() || [];
      DB.saveClients(cur.concat(clients));
      try { buildIndex(); } catch (e) {}
      try { invalidatePlanCaches(); } catch (e2) {}
      renderPlanVentes();
    });
    await page.waitForTimeout(400);
    const scrolled = await page.evaluate(() => {
      const sc = document.getElementById('plan-scroll');
      sc.scrollTop = 240;
      sc.dispatchEvent(new Event('scroll'));
      return { top: sc.scrollTop, can: sc.scrollHeight > sc.clientHeight + 40 };
    });
    assert(scrolled.can, 'tableau assez long pour défiler');
    await page.waitForTimeout(350);
    const tableBeforeHide = await page.evaluate(() => (document.getElementById('plan-scroll') || {}).scrollTop || 0);
    await openList(page);
    await setHidden(page, 'visit', true);
    await page.click('#plan-hide-close');
    await page.waitForTimeout(120);
    const tableAfterHide = await page.evaluate(() => (document.getElementById('plan-scroll') || {}).scrollTop || 0);
    assert(Math.abs(tableAfterHide - tableBeforeHide) <= 4, 'défilement du tableau PLAN gardé après masquage: ' + tableAfterHide + ' vs ' + tableBeforeHide);
    await openList(page);
    await setHidden(page, 'visit', false);
    await page.click('#plan-hide-close');
    await page.waitForTimeout(80);
    const scrollSaved = await snapshot(page);
    assert(scrollSaved.wv.indexOf('"scrollTop":') >= 0, 'défilement dans la vue: ' + scrollSaved.wv);
    const savedTop = await page.evaluate(() => {
      const st = getAppSettings() || {};
      const v = (st.workViews && st.workViews.plan) || st.planWorkView || {};
      return v.scrollTop || 0;
    });
    assert(savedTop >= 200, 'scrollTop gardé: ' + savedTop);

    await page.evaluate(() => {
      const input = document.getElementById('plan-search');
      input.value = 'SCROLL';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      showScreen('marche');
    });
    await page.waitForTimeout(80);
    const flushed = await page.evaluate(() => {
      const st = getAppSettings() || {};
      const v = (st.workViews && st.workViews.plan) || {};
      return (v.gf && v.gf.planSearch) || '';
    });
    assert(flushed === 'SCROLL', 'recherche gardée même en quittant PLAN tout de suite: ' + flushed);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await boot(page, base);
    await page.evaluate(() => {
      const st = getAppSettings() || {};
      if (!st.workViews) st.workViews = {};
      const v = st.workViews.plan || st.planWorkView || {};
      v.gf = v.gf || {};
      v.gf.planSearch = '';
      v.tendance = true;
      v.hiddenCols = ['score'];
      st.workViews.plan = v;
      st.planWorkView = v;
      saveAppSettings(st);
      localStorage.removeItem('daf_v2_plan_hidden_cols');
      if (typeof v2ResetPlanWorkViewSig === 'function') v2ResetPlanWorkViewSig();
    });
    await goPlan(page);
    await page.waitForTimeout(300);
    const other = await snapshot(page);
    assert(!other.score, 'autre appareil simulé : SCORE masqué');
    assert(other.tendance, 'autre appareil simulé : TENDANCE allumée');
    const otherTop = await page.evaluate(() => (document.getElementById('plan-scroll') || {}).scrollTop || 0);
    assert(otherTop >= 180, 'autre appareil simulé : défilement revenu, vu ' + otherTop);

    assert(cloudHits.length === 0, 'aucun appel cloud: ' + cloudHits.join(','));
    assert(pageErrors.length === 0, 'pas d’erreur JS: ' + pageErrors.join(' | '));
    console.log('plan-colonnes-playwright OK');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
