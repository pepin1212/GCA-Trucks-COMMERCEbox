'use strict';
/**
 * Captures mini-jauge header sur Marché / MAP / Affaires (profil vierge, synthétique).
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
                  if (typeof window.v2ShowHdrTools === 'function') window.v2ShowHdrTools();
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
  await page.waitForFunction(() => typeof DB !== 'undefined' && document.getElementById('v2-storage-pill'), null, { timeout: 90000 });
  await page.waitForTimeout(900);
  await page.evaluate(() => {
    try {
      const g = document.getElementById('v2-auth-gate');
      if (g) g.style.display = 'none';
      document.body.classList.remove('v2-booting');
      if (typeof window.v2ShowHdrTools === 'function') window.v2ShowHdrTools();
      if (typeof window.v2StorageRefresh === 'function') window.v2StorageRefresh();
    } catch (e) {}
  });
  await page.waitForTimeout(400);

  async function shot(screen, name) {
    await page.evaluate((sc) => {
      if (typeof showScreen === 'function') showScreen(sc);
      else if (sc === 'map' && typeof window.v2RenderMap === 'function') window.v2RenderMap();
    }, screen);
    await page.waitForTimeout(700);
    const info = await page.evaluate(() => {
      const tools = document.getElementById('v2-hdr-tools');
      const pill = document.getElementById('v2-storage-pill');
      const lbl = document.getElementById('save-lbl');
      const tr = tools ? tools.getBoundingClientRect() : null;
      const pr = pill ? pill.getBoundingClientRect() : null;
      var cs = tools ? getComputedStyle(tools) : null;
      var visible = !!(tools && !tools.classList.contains('v2-hdr-tools-hidden')
        && cs && cs.display !== 'none' && cs.visibility !== 'hidden'
        && tr && tr.width > 0 && tr.height > 0);
      return {
        toolsVisible: visible,
        toolsDisplay: cs ? cs.display : '',
        bodyBooting: document.body.classList.contains('v2-booting'),
        pillText: pill ? pill.textContent : '',
        pillClass: pill ? pill.className : '',
        saveText: lbl ? lbl.textContent : '',
        toolsRight: tr ? tr.right : 0,
        toolsTop: tr ? tr.top : 0,
        pillW: pr ? pr.width : 0,
        viewportW: window.innerWidth,
        overflow: tr ? tr.right > window.innerWidth + 1 : true
      };
    });
    assert(info.toolsVisible, name + ' tools visible');
    assert(/%/.test(info.pillText), name + ' pill %');
    assert(!info.overflow, name + ' no overflow');
    assert(info.toolsTop < 80, name + ' near top');
    await page.screenshot({ path: MEDIA + '/' + name + '.png', fullPage: false });
    return info;
  }

  const marche = await shot('marche', 'stockage-hdr-01-marche');
  const map = await shot('map', 'stockage-hdr-02-map');
  const aff = await shot('affaires', 'stockage-hdr-03-affaires');

  // Tap pill → Qualité, détail stockage
  await page.click('#v2-storage-pill');
  await page.waitForTimeout(1200);
  const detail = await page.evaluate(() => ({
    screen: window.currentScreen || '',
    gauge: !!(document.getElementById('v2-storage-gauge') && document.getElementById('v2-storage-gauge').innerText.indexOf('Stockage') >= 0),
    qualite: !!document.querySelector('#more-content .screen-title') && (document.querySelector('#more-content .screen-title').textContent || '').indexOf('Qualité') >= 0
  }));
  assert(detail.gauge && detail.qualite, 'tap ouvre Qualité au détail stockage');
  await page.screenshot({ path: MEDIA + '/stockage-hdr-04-tap-detail.png', fullPage: false });

  const out = { marche, map, aff, detail, ok: true };
  fs.writeFileSync(MEDIA + '/stockage-hdr-pill.json', JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
}

run().catch((e) => { console.error(e); process.exit(1); });
