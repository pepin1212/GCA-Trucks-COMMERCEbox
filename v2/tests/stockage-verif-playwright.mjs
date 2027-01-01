'use strict';
/**
 * Vérification migration : cas identique + écart injecté détecté.
 */
import { chromium, devices } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';

const MEDIA = '/cursor/stores/self/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BASE = process.env.STOCKAGE_BASE || 'http://127.0.0.1:8765';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function fatClients(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      id: 'c' + i,
      nom: 'Client verif ' + i,
      ville: 'Aix',
      siret: String(20000000000000 + i),
      tva: 'FR' + String(20000000000 + i)
    });
  }
  return out;
}

async function boot(browser, seed) {
  const ctx = await browser.newContext({
    ...devices['iPhone 12'],
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block'
  });
  const page = await ctx.newPage();
  await page.addInitScript((seed) => {
    Object.defineProperty(window, 'v2CloudBoot', {
      configurable: true,
      set() {
        Object.defineProperty(window, 'v2CloudBoot', {
          configurable: true,
          writable: true,
          value: function (startApp) {
            function go() {
              if (typeof DB === 'undefined') { setTimeout(go, 20); return; }
              try {
                localStorage.setItem('daf_v2_active', 'base1');
                localStorage.setItem('daf_v2_bases', JSON.stringify({ base1: 'Base verif' }));
                localStorage.setItem('daf_v2_base1_clients', JSON.stringify(seed.clients || []));
                localStorage.setItem('daf_v2_base1_crm', JSON.stringify(seed.crm || {}));
                localStorage.setItem('daf_v2_base1_history', JSON.stringify(seed.history || {}));
                localStorage.setItem('daf_v2_base1_settings', JSON.stringify(seed.settings || { theme: 'dark' }));
                localStorage.setItem('daf_v2_base1_projects', JSON.stringify(seed.projects || []));
                localStorage.setItem('daf_v2_base1_hotDeals', JSON.stringify(seed.hotDeals || []));
                localStorage.setItem('daf_v2_base1_deliveries', JSON.stringify(seed.deliveries || []));
                localStorage.setItem('daf_v2_activity', JSON.stringify(seed.activity || []));
                [
                  'daf_v2_core_idb_ready', 'daf_v2_core_idb_lightened', 'daf_v2_core_idb_migrating',
                  'daf_v2_core_verify_before', 'daf_v2_core_verify_after', 'daf_v2_core_verify_report',
                  'daf_v2_core_verify_validated'
                ].forEach((k) => localStorage.removeItem(k));
              } catch (e) {}
              DB.initStorage(() => {
                try { startApp(); } catch (e) { try { init(); } catch (e2) {} }
              });
            }
            go();
          }
        });
      },
      get() { return undefined; }
    });
  }, seed);

  await page.goto(BASE + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && typeof window.v2VerifyRun === 'function', null, { timeout: 90000 });
  await page.waitForTimeout(1800);
  await page.evaluate(() => {
    try {
      const g = document.getElementById('v2-auth-gate');
      if (g) g.style.display = 'none';
      document.body.classList.remove('v2-booting');
      if (typeof window.v2ShowHdrTools === 'function') window.v2ShowHdrTools();
    } catch (e) {}
  });
  await page.waitForFunction(() => {
    const s = window.v2CoreIdbStatus && window.v2CoreIdbStatus();
    return s && s.ready;
  }, null, { timeout: 60000 });
  // Attendre rapport auto post-migrate
  await page.waitForFunction(() => {
    try {
      return !!localStorage.getItem('daf_v2_core_verify_before')
        && !!localStorage.getItem('daf_v2_core_verify_after');
    } catch (e) { return false; }
  }, null, { timeout: 30000 });
  await page.waitForTimeout(800);
  return { ctx, page };
}

async function run() {
  const browser = await chromium.launch({
    executablePath: '/usr/local/bin/google-chrome',
    headless: true
  });
  const seed = {
    clients: fatClients(40),
    crm: { c0: { note: 'CRM' } },
    history: { c0: [{ text: 'note1' }, { text: 'note2' }] },
    settings: { theme: 'dark' },
    projects: [{ id: 'p1', title: 'P1' }],
    hotDeals: [{ id: 'd1', client: 'Client verif 0' }],
    deliveries: [{ id: 'liv1', client: 'Client verif 0' }],
    activity: [{ id: 'a1', date: '2024-01-01', label: 'test' }]
  };

  const { ctx, page } = await boot(browser, seed);

  const identical = await page.evaluate(async () => {
    const report = await window.v2VerifyRun({ source: 'test-identical', silent: true });
    if (typeof showScreen === 'function') showScreen('more');
    if (typeof renderQualite === 'function') renderQualite();
    await new Promise((r) => setTimeout(r, 120));
    if (typeof window.v2PaintCoreIdbPanel === 'function') window.v2PaintCoreIdbPanel();
    const panel = document.getElementById('v2-core-verify-report');
    return {
      verdict: report.verdict,
      label: report.verdictLabel,
      mismatches: report.mismatches,
      clients: (report.rows.find((r) => r.id === 'clients') || {}),
      panelText: panel ? panel.innerText.slice(0, 400) : '',
      hasDownload: !!(document.getElementById('v2-verify-download')),
      hasVerifyBtn: !!(document.getElementById('v2-core-verify-btn')),
      beforeAt: report.beforeAt,
      afterAt: report.afterAt
    };
  });
  assert(identical.verdict === 'ok', 'verdict ok when identical: ' + JSON.stringify(identical.mismatches));
  assert(/Tout est identique/.test(identical.label || identical.panelText), 'label identique');
  assert(identical.hasVerifyBtn, 'bouton vérifier');
  assert(identical.hasDownload, 'bouton télécharger');
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const el = document.getElementById('v2-core-idb-panel');
    if (el) el.scrollIntoView({ block: 'start' });
  });
  await page.screenshot({ path: MEDIA + '/stockage-verif-01-identique.png', fullPage: false });

  const mismatch = await page.evaluate(async () => {
    const r = await window.v2VerifyInjectMismatchForTest('clients');
    window.v2PaintCoreIdbPanel();
    const panel = document.getElementById('v2-core-verify-report');
    return {
      verdict: r.verdict,
      label: r.verdictLabel,
      mismatches: r.mismatches,
      panelText: panel ? panel.innerText.slice(0, 400) : ''
    };
  });
  assert(mismatch.verdict === 'ecart', 'verdict ecart');
  assert((mismatch.mismatches || []).indexOf('clients') >= 0, 'clients in mismatches');
  assert(/Écarts|Clients/i.test(mismatch.label + mismatch.panelText), 'panel shows ecart');
  await page.waitForTimeout(300);
  await page.screenshot({ path: MEDIA + '/stockage-verif-02-ecart.png', fullPage: false });

  const out = { ok: true, identical, mismatch };
  fs.writeFileSync(MEDIA + '/stockage-verif-003.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  await ctx.close();
  await browser.close();
}

run().catch((e) => { console.error(e); process.exit(1); });
