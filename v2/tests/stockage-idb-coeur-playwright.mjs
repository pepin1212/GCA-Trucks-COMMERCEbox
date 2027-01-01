'use strict';
/**
 * Migration cœur LS→IDB : profil vierge + données synthétiques volumineuses,
 * bascule interrompue, hors ligne (fallback).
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
      nom: 'Client synthétique ' + i + ' ' + 'X'.repeat(40),
      ville: 'Marseille',
      siret: String(10000000000000 + i),
      tva: 'FR' + String(10000000000 + i),
      adresse: 'Rue de la République ' + i + ', ' + 'A'.repeat(80)
    });
  }
  return out;
}

async function bootPage(browser, { seed, interrupt, killIdb } = {}) {
  const ctx = await browser.newContext({
    ...devices['iPhone 12'],
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block'
  });
  const page = await ctx.newPage();
  await page.addInitScript(({ seed, interrupt, killIdb }) => {
    if (killIdb) {
      const fake = {
        open() {
          const req = {
            result: null,
            error: new Error('idb-killed'),
            _onsuccess: null,
            _onerror: null,
            set onupgradeneeded(fn) {},
            get onupgradeneeded() { return null; },
            set onsuccess(fn) { this._onsuccess = fn; },
            get onsuccess() { return this._onsuccess; },
            set onerror(fn) {
              this._onerror = fn;
              setTimeout(() => { if (typeof this._onerror === 'function') this._onerror({ target: req }); }, 0);
            },
            get onerror() { return this._onerror; }
          };
          return req;
        }
      };
      try { Object.defineProperty(window, 'indexedDB', { configurable: true, get() { return fake; } }); } catch (e) {}
    }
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
                if (seed) {
                  localStorage.setItem('daf_v2_active', 'base1');
                  localStorage.setItem('daf_v2_bases', JSON.stringify({ base1: 'Base test' }));
                  localStorage.setItem('daf_v2_base1_clients', JSON.stringify(seed.clients || []));
                  localStorage.setItem('daf_v2_base1_crm', JSON.stringify(seed.crm || {}));
                  localStorage.setItem('daf_v2_base1_history', JSON.stringify(seed.history || {}));
                  localStorage.setItem('daf_v2_base1_settings', JSON.stringify(seed.settings || { theme: 'dark' }));
                  localStorage.setItem('daf_v2_base1_projects', JSON.stringify(seed.projects || []));
                  localStorage.setItem('daf_v2_base1_hotDeals', JSON.stringify(seed.hotDeals || []));
                  localStorage.setItem('daf_v2_base1_deliveries', JSON.stringify(seed.deliveries || []));
                  // Pas de flag ready → force migration
                  localStorage.removeItem('daf_v2_core_idb_ready');
                  localStorage.removeItem('daf_v2_core_idb_lightened');
                  if (interrupt) {
                    localStorage.setItem('daf_v2_core_idb_migrating', JSON.stringify({
                      phase: 'copy', base: 'base1', done: ['clients'], startedAt: Date.now() - 1000
                    }));
                  }
                }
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
  }, { seed, interrupt: !!interrupt, killIdb: !!killIdb });

  await page.goto(BASE + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && typeof window.v2CoreIdbStatus === 'function', null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    try {
      const g = document.getElementById('v2-auth-gate');
      if (g) g.style.display = 'none';
      document.body.classList.remove('v2-booting');
    } catch (e) {}
  });
  await page.waitForFunction(() => {
    const s = window.v2CoreIdbStatus && window.v2CoreIdbStatus();
    return s && s.ready;
  }, null, { timeout: 60000 });
  return { ctx, page };
}

async function run() {
  const browser = await chromium.launch({
    executablePath: '/usr/local/bin/google-chrome',
    headless: true
  });

  const seed = {
    clients: fatClients(120),
    crm: { c0: { notes: 'N'.repeat(2000) } },
    history: { c0: [{ at: '2024-01-01', t: 'H'.repeat(500) }] },
    settings: { theme: 'dark', mapRadius: 10 },
    projects: [{ id: 'p1', clientId: 'c0', title: 'Projet ' + 'P'.repeat(100) }],
    hotDeals: [{ id: 'd1', client: 'Client 0', lines: [{ model: 'XF', qty: 2 }] }],
    deliveries: [{ id: 'liv1', client: 'Client 0', qty: 1, orderDate: '2024-06-01' }]
  };

  // 1) Migration nominale + données volumineuses
  let { ctx, page } = await bootPage(browser, { seed });
  let st = await page.evaluate(() => {
    const s = window.v2CoreIdbStatus();
    const clients = DB.getClients() || [];
    const stubRaw = localStorage.getItem('daf_v2_base1_clients');
    let stub = null;
    try { stub = JSON.parse(stubRaw); } catch (e) {}
    // Vérifier IDB directement (évite les réécritures UI post-startApp sur hotDeals)
    return new Promise(function (resolve) {
      try {
        var req = indexedDB.open('daf_v2_commercebox_db', 1);
        req.onerror = function () {
          resolve({ s: s, nClients: clients.length, firstNom: clients[0] && clients[0].nom, stubIdb: !!(stub && stub._v2idb === 1), idbOk: false });
        };
        req.onsuccess = function () {
          try {
            var db = req.result;
            var tx = db.transaction('store', 'readonly');
            var os = tx.objectStore('store');
            var rq = os.get('core_base1_clients');
            rq.onsuccess = function () {
              var wrap = rq.result;
              resolve({
                s: s,
                nClients: clients.length,
                firstNom: clients[0] && clients[0].nom,
                stubIdb: !!(stub && stub._v2idb === 1),
                idbOk: !!(wrap && wrap.v && Array.isArray(wrap.v) && wrap.v.length === 120),
                idbHash: wrap && wrap.hash
              });
            };
            rq.onerror = function () {
              resolve({ s: s, nClients: clients.length, firstNom: clients[0] && clients[0].nom, stubIdb: !!(stub && stub._v2idb === 1), idbOk: false });
            };
          } catch (e) {
            resolve({ s: s, nClients: clients.length, firstNom: clients[0] && clients[0].nom, stubIdb: !!(stub && stub._v2idb === 1), idbOk: false });
          }
        };
      } catch (e) {
        resolve({ s: s, nClients: clients.length, firstNom: clients[0] && clients[0].nom, stubIdb: !!(stub && stub._v2idb === 1), idbOk: false });
      }
    });
  });
  assert(st.s.mode === 'idb', 'mode idb after migrate');
  assert(st.s.flag && st.s.lightened, 'flags ready+lightened');
  assert(st.nClients === 120, 'clients preserved count');
  assert(/Client synthétique 0/.test(st.firstNom || ''), 'client content');
  assert(st.stubIdb, 'LS lightened to stub');
  assert(st.idbOk, 'IDB holds 120 clients');

  // Panel Plus + toast session flag
  const ui = await page.evaluate(async () => {
    try {
      const g = document.getElementById('v2-auth-gate');
      if (g) g.style.display = 'none';
      if (typeof showScreen === 'function') showScreen('more');
      if (typeof renderQualite === 'function') renderQualite();
      await new Promise((r) => setTimeout(r, 150));
      if (typeof window.v2PaintCoreIdbPanel === 'function') window.v2PaintCoreIdbPanel();
    } catch (e) {}
    const panel = document.getElementById('v2-core-idb-panel');
    return {
      toastFlag: sessionStorage.getItem('daf_v2_core_opt_toast') === '1',
      panelText: panel ? panel.innerText : '',
      hasRollback: !!(panel && panel.querySelector('#v2-core-idb-rollback'))
    };
  });
  assert(ui.toastFlag, 'toast session flag after migrate');
  assert(/Stockage optimisé/.test(ui.panelText), 'panel shows Stockage optimisé');
  assert(ui.hasRollback, 'rollback button visible');
  await page.waitForTimeout(400);
  await page.screenshot({ path: MEDIA + '/stockage-idb-coeur-01-migrated.png', fullPage: false });

  // Rollback manuel
  const rb = await page.evaluate(async () => {
    const res = await window.v2CoreIdbRollbackToLs();
    const s = window.v2CoreIdbStatus();
    const raw = localStorage.getItem('daf_v2_base1_clients');
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch (e) {}
    return {
      res,
      s,
      clientsRestored: Array.isArray(parsed) && parsed.length === 120,
      notStub: !(parsed && parsed._v2idb === 1)
    };
  });
  assert(rb.s.mode === 'ls', 'rollback → mode ls');
  assert(!rb.s.flag, 'ready flag cleared');
  assert(rb.clientsRestored && rb.notStub, 'clients full in LS after rollback');
  await page.screenshot({ path: MEDIA + '/stockage-idb-coeur-04-rollback.png', fullPage: false });
  await ctx.close();

  // 2) Reprise après interruption (flag migrating + done partiel)
  ({ ctx, page } = await bootPage(browser, { seed, interrupt: true }));
  st = await page.evaluate(() => window.v2CoreIdbStatus());
  assert(st.ready, 'ready after interrupt resume');
  assert(st.mode === 'idb' || st.mode === 'ls', 'mode defined after interrupt');
  const n2 = await page.evaluate(() => (DB.getClients() || []).length);
  assert(n2 === 120, 'clients ok after interrupt path');
  await page.screenshot({ path: MEDIA + '/stockage-idb-coeur-02-interrupt.png', fullPage: false });
  await ctx.close();

  // 3) Hors ligne / IDB KO → fallback LS
  ({ ctx, page } = await bootPage(browser, { seed, killIdb: true }));
  st = await page.evaluate(() => {
    const s = window.v2CoreIdbStatus();
    return { s, n: (DB.getClients() || []).length, nom: ((DB.getClients() || [])[0] || {}).nom };
  });
  assert(st.s.mode === 'ls', 'fallback LS when IDB dead');
  assert(st.n === 120, 'LS data still readable offline');
  await page.screenshot({ path: MEDIA + '/stockage-idb-coeur-03-offline-fallback.png', fullPage: false });
  await ctx.close();

  const out = { ok: true, migrated: true, interruptOk: true, offlineFallback: true };
  fs.writeFileSync(MEDIA + '/stockage-idb-coeur-001.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
}

run().catch((e) => { console.error(e); process.exit(1); });
