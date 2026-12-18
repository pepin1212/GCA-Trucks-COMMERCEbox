'use strict';
/**
 * Playwright — PLAN « + Action » : enregistrement settings, colonne, persistance,
 * isolation année, dirty cloud. Captures : media/plan-action-create-*.png
 */
import { chromium } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import { createServer } from 'http';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2 = path.join(__dirname, '..');
const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BUILD = '2026-12-10-v2-plan-tendance-014';
const ACTION_LABEL = 'VISITE DIRECTION GCA';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function contentType(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

async function startServer() {
  const server = createServer((req, res) => {
    let u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (u === '/' || u === '/v2' || u === '/v2/') u = '/index.html';
    if (u.startsWith('/v2/')) u = u.slice(3);
    const fp = path.join(V2, u.replace(/^\//, ''));
    if (!fp.startsWith(V2) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end('missing'); return;
    }
    res.writeHead(200, { 'Content-Type': contentType(fp), 'Cache-Control': 'no-store' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

async function boot(page, base) {
  await page.route(/supabase\.co/i, (route) => route.abort());
  await page.addInitScript(() => {
    try {
      Object.keys(localStorage).forEach((k) => {
        if (/supabase|sb-|cloud|auth/i.test(k)) localStorage.removeItem(k);
      });
    } catch (e) {}
    Object.defineProperty(window, 'v2CloudBoot', {
      configurable: true,
      set() {
        Object.defineProperty(window, 'v2CloudBoot', {
          configurable: true,
          writable: true,
          value: function (startApp) {
            function go() {
              if (typeof DB === 'undefined') { setTimeout(go, 20); return; }
              DB.initStorage(() => { try { startApp(); } catch (e) { try { init(); } catch (e2) {} } });
            }
            go();
          }
        });
      },
      get() { return undefined; }
    });
  });
  await page.goto(base + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 120000 });
  await page.evaluate(() => {
    window.v2AllowLocalWrite = () => true;
    window.toast = () => {};
    // Ne PAS stub autoSave : on vérifie le chemin save → schedule cloud
    window.__planActTrace = { saveSettings: 0, autoSave: 0, scheduleSave: 0, dirty: 0 };
    const _save = window.saveAppSettings || (typeof saveAppSettings === 'function' ? saveAppSettings : null);
    // wrap DB.saveSettings
    if (DB && typeof DB.saveSettings === 'function') {
      const orig = DB.saveSettings.bind(DB);
      DB.saveSettings = function (d) {
        window.__planActTrace.saveSettings++;
        return orig(d);
      };
    }
    if (typeof window.v2CloudScheduleSave === 'function') {
      const origSch = window.v2CloudScheduleSave;
      window.v2CloudScheduleSave = function () {
        window.__planActTrace.scheduleSave++;
        // ne pas vraiment pousser (réseau aborté) — juste compter + marquer dirty localement
        try {
          if (typeof window.v2CloudHasLocalDirty === 'function') {
            /* scheduleSave réel peut toast offline — on simule dirty */
          }
        } catch (e) {}
        try {
          // mark dirty without network: call through if online check fails early
          localStorage.setItem('daf_v2_local_dirty', '1');
          window.__planActTrace.dirty++;
        } catch (e2) {}
        return origSch.apply(this, arguments);
      };
    }
    const _as = window.autoSave;
    if (typeof _as === 'function') {
      window.autoSave = function () {
        window.__planActTrace.autoSave++;
        return _as.apply(this, arguments);
      };
    }
    const g = document.getElementById('v2-auth-gate');
    if (g) g.style.display = 'none';
    document.body.classList.remove('v2-booting', 'v2-sync-banner-on');
    const ban = document.getElementById('v2-sync-banner');
    if (ban) { ban.style.display = 'none'; ban.style.pointerEvents = 'none'; }
  });
}

async function seed(page) {
  return page.evaluate(async () => {
    window.v2AllowLocalWrite = () => true;
    const clients = [{
      nom: 'ACT TEST', tva: 'FR91000000999', siret: '91000000000999',
      ville: 'Aubagne', cp: '13400', canton: 'Aubagne', adresse: '1 rue Act',
      profil: 'Transport', vendeur: 'Test', accessible: 'OUI', departement: '13',
      manualKey: 'ACT1', ficheMatchKey: 'ACT1', key: 'ACT1'
    }];
    const vehicles = [{
      client: 'ACT TEST', tva: 'FR91000000999', siret: '91000000000999', nom: 'ACT TEST',
      marque: 'DAF', date: '2024-06-01', type: 'TRACTEUR', plaque: 'ACT-1', possession: true
    }];
    DB.saveClients(clients);
    await DB.saveVehicles(vehicles);
    try { if (typeof buildIndex === 'function') buildIndex(); } catch (e) {}
    const st = (typeof getAppSettings === 'function' ? getAppSettings() : DB.getSettings()) || {};
    st.planVentes = {
      activeYear: 2027,
      years: {
        '2027': {
          actions: [
            { id: 'demo_tracteur', label: 'DEMO TRACTEUR' },
            { id: 'electrique', label: 'ÉLECTRIQUE' },
            { id: 'visite_daf_france', label: 'VISITE DAF France' }
          ],
          rows: { 'S:ACT1': { included: 'ok', objectif: 1, actions: {} } }
        },
        '2028': {
          actions: [
            { id: 'demo_tracteur', label: 'DEMO TRACTEUR' },
            { id: 'electrique', label: 'ÉLECTRIQUE' },
            { id: 'visite_daf_france', label: 'VISITE DAF France' }
          ],
          rows: {}
        }
      }
    };
    if (typeof saveAppSettings === 'function') saveAppSettings(st);
    else DB.saveSettings(st);
    try { if (typeof window.invalidatePlanCaches === 'function') window.invalidatePlanCaches(); } catch (e2) {}
    return true;
  });
}

async function goPlan(page) {
  await page.evaluate(() => { if (typeof showScreen === 'function') showScreen('plan'); });
  await page.waitForSelector('#plan-action-add', { timeout: 30000 });
  await page.waitForSelector('#plan-body tr', { timeout: 30000 });
  await page.waitForTimeout(400);
}

async function main() {
  const { server, base } = await startServer();
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/google-chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  try {
    await boot(page, base);
    assert(await page.evaluate(() => APP_BUILD) === BUILD, 'build');
    await seed(page);
    // reset counters after seed saves
    await page.evaluate(() => { window.__planActTrace = { saveSettings: 0, autoSave: 0, scheduleSave: 0, dirty: 0 }; });
    await goPlan(page);

    const before = await page.evaluate(() => {
      const st = getAppSettings() || {};
      const acts = (((st.planVentes || {}).years || {})['2027'] || {}).actions || [];
      const heads = Array.from(document.querySelectorAll('#plan-head th')).map((t) => (t.textContent || '').trim());
      return { n: acts.length, labels: acts.map((a) => a.label), heads };
    });
    assert(before.labels.indexOf(ACTION_LABEL) < 0, 'pas encore créée');
    assert(before.heads.some((h) => /VISITE DAF France/i.test(h)), 'colonne défaut VISITE DAF France visible');

    // + Action via UI
    await page.click('#plan-action-add');
    await page.waitForSelector('#plan-act-name', { timeout: 10000 });
    await page.fill('#plan-act-name', ACTION_LABEL);
    await page.screenshot({ path: path.join(MEDIA, 'plan-action-create-modal.png'), fullPage: false });
    // Cliquer Ajouter (dernier btn primaire du modal)
    await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('#modal-foot button'));
      const add = buttons.find((b) => /Ajouter/i.test(b.textContent || '')) || buttons[buttons.length - 1];
      if (add) add.click();
    });
    await page.waitForTimeout(500);

    const after = await page.evaluate((label) => {
      const st = getAppSettings() || {};
      const y2027 = (((st.planVentes || {}).years || {})['2027'] || {});
      const y2028 = (((st.planVentes || {}).years || {})['2028'] || {});
      const acts = y2027.actions || [];
      const found = acts.find((a) => a && a.label === label);
      const heads = Array.from(document.querySelectorAll('#plan-head th')).map((t) => (t.textContent || '').trim());
      const headHas = heads.some((h) => h.indexOf(label) >= 0 || h.indexOf('VISITE DIRECTION') >= 0);
      // bouton colonne act_*
      const actBtn = Array.from(document.querySelectorAll('#plan-head .plan-col')).find((b) => {
        const c = b.getAttribute('data-col') || '';
        return c.indexOf('act_') === 0 && /DIRECTION|VISITE DIRECTION/i.test(b.textContent || '');
      });
      const backup = (typeof getBackupData === 'function') ? getBackupData() : null;
      const backupActs = backup && backup.settings && backup.settings.planVentes
        ? ((((backup.settings.planVentes.years || {})['2027'] || {}).actions) || [])
        : [];
      const backupHas = backupActs.some((a) => a && a.label === label);
      return {
        found,
        n2027: acts.length,
        labels2027: acts.map((a) => a.label),
        labels2028: (y2028.actions || []).map((a) => a.label),
        headHas,
        actCol: actBtn ? actBtn.getAttribute('data-col') : null,
        backupHas,
        activeYear: (st.planVentes || {}).activeYear,
        trace: window.__planActTrace,
        dirtyFlag: localStorage.getItem('daf_v2_local_dirty')
      };
    }, ACTION_LABEL);

    assert(after.found, 'action dans settings 2027: ' + JSON.stringify(after.labels2027));
    assert(/^act_\d+$/.test(String(after.found.id || '')), 'id act_timestamp: ' + after.found.id);
    assert(after.n2027 === before.n + 1, 'une action de plus');
    assert(after.headHas || after.actCol, 'colonne visible dans en-tête');
    assert(after.labels2028.indexOf(ACTION_LABEL) < 0, 'pas dans année 2028');
    assert(after.backupHas, 'présente dans getBackupData().settings (payload cloud)');
    assert(after.trace.saveSettings >= 1, 'DB.saveSettings appelé');
    assert(after.trace.autoSave >= 1 || after.trace.scheduleSave >= 1 || after.dirtyFlag === '1',
      'autoSave/schedule/dirty déclenché: ' + JSON.stringify(after.trace));

    await page.screenshot({ path: path.join(MEDIA, 'plan-action-create-colonne.png'), fullPage: false });

    // Cycle case client : X puis done
    const aid = after.found.id;
    const cellOk = await page.evaluate((id) => {
      const btn = document.querySelector('.plan-act[data-aid="' + id + '"]');
      if (!btn) return { ok: false, reason: 'pas de bouton cellule' };
      btn.click();
      return { ok: true, text: (btn.textContent || '').trim(), cls: btn.className };
    }, aid);
    assert(cellOk.ok, cellOk.reason || 'cellule');
    await page.waitForTimeout(300);
    const afterClick = await page.evaluate((id) => {
      const st = getAppSettings() || {};
      const row = ((((st.planVentes || {}).years || {})['2027'] || {}).rows || {})['S:ACT1'] || {};
      const val = (row.actions || {})[id];
      const btn = document.querySelector('.plan-act[data-aid="' + id + '"]');
      return { val, btnText: btn ? (btn.textContent || '').trim() : null, btnCls: btn ? btn.className : null };
    }, aid);
    assert(afterClick.val === 'X' || afterClick.val === 'done', 'valeur cellule persistée: ' + afterClick.val);

    // Reload simulé : invalidate + re-render depuis settings (sans seed)
    const afterReload = await page.evaluate((label) => {
      try { if (typeof window.invalidatePlanCaches === 'function') window.invalidatePlanCaches(); } catch (e) {}
      if (typeof showScreen === 'function') showScreen('plan');
      if (typeof window.renderPlanVentes === 'function') window.renderPlanVentes({});
      const st = getAppSettings() || {};
      const acts = ((((st.planVentes || {}).years || {})['2027'] || {}).actions) || [];
      const found = acts.find((a) => a && a.label === label);
      // attendre paint sync
      return new Promise((resolve) => {
        setTimeout(() => {
          const heads = Array.from(document.querySelectorAll('#plan-head th')).map((t) => (t.textContent || '').trim());
          resolve({
            found: !!found,
            id: found && found.id,
            headHas: heads.some((h) => h.indexOf('DIRECTION') >= 0 || h.indexOf(label) >= 0)
          });
        }, 400);
      });
    }, ACTION_LABEL);
    assert(afterReload.found, 'persiste après invalidate+re-render');
    assert(afterReload.headHas, 'colonne après reload simulé');

    // Changer d'année → colonne absente
    await page.evaluate(() => {
      const sel = document.getElementById('plan-year-select');
      if (sel) {
        sel.value = '2028';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await page.waitForTimeout(500);
    const on2028 = await page.evaluate((label) => {
      const st = getAppSettings() || {};
      const acts = ((((st.planVentes || {}).years || {})['2028'] || {}).actions) || [];
      const heads = Array.from(document.querySelectorAll('#plan-head th')).map((t) => (t.textContent || '').trim());
      return {
        year: (st.planVentes || {}).activeYear,
        hasInSettings: acts.some((a) => a && a.label === label),
        headHas: heads.some((h) => h.indexOf('DIRECTION') >= 0 || h.indexOf(label) >= 0)
      };
    }, ACTION_LABEL);
    assert(Number(on2028.year) === 2028, 'année active 2028');
    assert(!on2028.hasInSettings, '2028 settings sans la nouvelle action');
    assert(!on2028.headHas, 'colonne absente en 2028');

    // Retour 2027 → reparaît
    await page.evaluate(() => {
      const sel = document.getElementById('plan-year-select');
      if (sel) {
        sel.value = '2027';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await page.waitForTimeout(500);
    const back = await page.evaluate((label) => {
      const heads = Array.from(document.querySelectorAll('#plan-head th')).map((t) => (t.textContent || '').trim());
      return heads.some((h) => h.indexOf('DIRECTION') >= 0 || h.indexOf(label) >= 0);
    }, ACTION_LABEL);
    assert(back, 'colonne revient en 2027');
    await page.screenshot({ path: path.join(MEDIA, 'plan-action-create-apres-reload.png'), fullPage: false });

    console.log(JSON.stringify({
      ok: true,
      build: BUILD,
      actionId: after.found.id,
      labels2027: after.labels2027,
      trace: after.trace,
      cellVal: afterClick.val,
      backupHas: after.backupHas
    }));
    console.log('OK plan-action-create-playwright');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
