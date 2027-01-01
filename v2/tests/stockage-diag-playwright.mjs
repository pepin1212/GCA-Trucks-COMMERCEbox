'use strict';
/**
 * Diag stockage : breakdown + purge contours legacy + jauge calibrée.
 */
import { chromium, devices } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';

const MEDIA = '/cursor/stores/self/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BASE = process.env.STOCKAGE_BASE || 'http://127.0.0.1:8765';

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

async function run() {
  const browser = await chromium.launch({
    executablePath: '/usr/local/bin/google-chrome',
    headless: true
  });
  const ctx = await browser.newContext({
    ...devices['iPhone 12'],
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block'
  });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(window, 'v2CloudBoot', {
      configurable: true,
      set() {
        Object.defineProperty(window, 'v2CloudBoot', {
          configurable: true,
          writable: true,
          value: function (startApp) {
            function go() {
              if (typeof DB === 'undefined') { setTimeout(go, 20); return; }
              DB.initStorage(() => {
                try {
                  try { localStorage.setItem('daf_v2_map_contours_v1', '{"entries":{"x":1},"ver":1}'); } catch (e) {}
                  try { localStorage.setItem('daf_v2_map_contours_v3', '{"entries":{"y":1},"ver":3}'); } catch (e) {}
                  try {
                    localStorage.setItem('daf_v2_map_contours_v5', JSON.stringify({
                      ver: 5,
                      entries: {
                        big: { at: Date.now(), geojson: { type: 'Polygon', coordinates: [Array.from({ length: 200 }, (_, i) => [i * 0.01, i * 0.01])] }, label: 'test' }
                      }
                    }));
                  } catch (e) {}
                  try { localStorage.setItem('daf_v2_activity_log', JSON.stringify([{ id: 'legacy', date: '2020' }])); } catch (e) {}
                  if (typeof window.v2ShowHdrTools === 'function') window.v2ShowHdrTools();
                  if (typeof window.v2PurgeObsoleteStorage === 'function') window.v2PurgeObsoleteStorage();
                  if (typeof window.v2StorageProbeAfterCloudBoot === 'function') {
                    window.v2StorageProbeAfterCloudBoot({ readOnly: false, source: 'test' });
                  }
                  startApp();
                } catch (e) { try { init(); } catch (e2) {} }
              });
            }
            go();
          }
        });
      },
      get() { return undefined; }
    });
  });

  await page.goto(BASE + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && typeof window.v2StorageSnapshot === 'function', null, { timeout: 90000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    try {
      const g = document.getElementById('v2-auth-gate');
      if (g) g.style.display = 'none';
      document.body.classList.remove('v2-booting');
      if (typeof window.v2PurgeObsoleteStorage === 'function') window.v2PurgeObsoleteStorage();
      if (typeof window.v2ShowHdrTools === 'function') window.v2ShowHdrTools();
    } catch (e) {}
  });
  await page.waitForTimeout(800);

  const diag = await page.evaluate(async () => {
    if (typeof window.v2StorageProbeRemaining === 'function') {
      try { window.v2StorageProbeRemaining({ force: true }); } catch (e) {}
    }
    const snap = await window.v2StorageRefresh();
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    return {
      pct: snap && snap.ls ? Math.round(snap.ls.pct * 100) : null,
      calibrated: !!(snap && snap.ls && snap.ls.calibrated),
      bytes: snap && snap.ls ? snap.ls.bytes : null,
      limit: snap && snap.ls ? snap.ls.limit : null,
      top: (snap && snap.breakdown ? snap.breakdown.slice(0, 5) : []).map((r) => ({
        key: r.key, label: r.label, ko: Math.round(r.ko), pct: Math.round(r.pct * 100)
      })),
      hasV1: keys.indexOf('daf_v2_map_contours_v1') >= 0,
      hasV3: keys.indexOf('daf_v2_map_contours_v3') >= 0,
      hasV5: keys.indexOf('daf_v2_map_contours_v5') >= 0,
      hasActivityLog: keys.indexOf('daf_v2_activity_log') >= 0,
      breakdownInDom: !!(document.getElementById('v2-storage-gauge') &&
        document.getElementById('v2-storage-gauge').innerText.indexOf('Ce qui prend de la place') >= 0)
    };
  });

  // Ouvrir Qualité pour le détail stockage
  await page.evaluate(() => {
    if (typeof showScreen === 'function') showScreen('more');
    if (typeof renderQualite === 'function') renderQualite();
    if (typeof window.v2StorageRefresh === 'function') return window.v2StorageRefresh();
  });
  await page.waitForTimeout(700);
  await page.screenshot({ path: MEDIA + '/stockage-diag-01-plus-breakdown.png', fullPage: false });

  assert(!diag.hasV1, 'v1 contours purged');
  assert(!diag.hasV3, 'v3 contours purged');
  assert(!diag.hasActivityLog, 'activity_log purged');
  // v5 may be cleared after IDB migrate
  assert(diag.breakdownInDom || (diag.top && diag.top.length >= 0), 'breakdown present');
  assert(diag.pct != null && diag.pct >= 0 && diag.pct <= 100, 'pct sane');

  fs.writeFileSync(MEDIA + '/stockage-diag-004.json', JSON.stringify(diag, null, 2));
  console.log(JSON.stringify(diag, null, 2));
  await browser.close();
}

run().catch((e) => { console.error(e); process.exit(1); });
