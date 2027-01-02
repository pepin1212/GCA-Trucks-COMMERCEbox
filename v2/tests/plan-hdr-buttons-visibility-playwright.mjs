'use strict';
/**
 * Playwright — PLAN header : chaque bouton de la barre (dont Excel) est visible
 * et cliquable à 390 / 768 / 1280 / 1600 px, ±TENDANCE, ±bandeau sync.
 * Captures : media/plan-hdr-buttons-*.png
 * node v2/tests/plan-hdr-buttons-visibility-playwright.mjs
 */
import { chromium } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import { createServer } from 'http';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2 = path.join(__dirname, '..');
const ROOT = path.join(V2, '..');
const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });

const WIDTHS = [390, 768, 1280, 1600];
const BUILD = '2027-01-02-v2-plan-liste-colonnes-014';
const BUTTON_IDS = [
  'plan-year-select',
  'plan-year-add',
  'plan-filter-toggle',
  'plan-action-add',
  'plan-export-xlsx',
  'plan-cp-group-toggle',
  'plan-tendance-toggle',
  'plan-hide-cols'
];

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

function contentType(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json';
  if (p.endsWith('.css')) return 'text/css; charset=utf-8';
  return 'application/octet-stream';
}

async function startServer() {
  const server = createServer((req, res) => {
    let u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (u === '/' || u === '/v2' || u === '/v2/') u = '/index.html';
    if (u.startsWith('/v2/')) u = u.slice(3);
    let fp = path.join(V2, u.replace(/^\//, ''));
    if (u === '/xlsx.full.min.js' || u.endsWith('/xlsx.full.min.js')) {
      fp = path.join(ROOT, 'xlsx.full.min.js');
    }
    if ((!fp.startsWith(V2) && !fp.startsWith(ROOT)) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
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
    window.autoSave = function () {};
    window.toast = function () {};
  });
  await page.goto(base + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 120000 });
  await page.waitForFunction(() => window.__v2Booting === false || window.__v2Booting == null, null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    window.v2AllowLocalWrite = function () { return true; };
    window.autoSave = function () {};
    window.toast = function () {};
    try { window.__v2Booting = false; } catch (e) {}
    const g = document.getElementById('v2-auth-gate');
    if (g) g.style.display = 'none';
    document.body.classList.remove('v2-booting', 'v2-update-banner-on');
    document.documentElement.classList.remove('v2-booting');
    const tools = document.getElementById('v2-hdr-tools');
    if (tools) {
      tools.classList.remove('v2-hdr-tools-hidden');
      tools.style.display = 'flex';
    }
    const pill = document.getElementById('v2-storage-pill');
    if (pill) {
      pill.textContent = '12%';
      pill.className = 'v2-storage-pill lvl-ok';
    }
    const lbl = document.getElementById('save-lbl');
    if (lbl) lbl.textContent = 'R0 · Sync OK';
  });
}

async function goPlan(page) {
  await page.evaluate(() => {
    try { window.__v2Booting = false; } catch (e) {}
    if (!window.__planTestShowWrapped) {
      window.__planTestShowWrapped = true;
      const orig = window.showScreen;
      window.showScreen = function (name) {
        if (window.__lockPlanScreen && name !== 'plan') return;
        return orig.apply(this, arguments);
      };
    }
    window.__lockPlanScreen = true;
    window.showScreen('plan');
    if (typeof renderPlanVentes === 'function') renderPlanVentes();
  });
  await page.waitForFunction(() => {
    const sc = document.getElementById('screen-plan');
    return !!(sc && sc.classList.contains('active'));
  }, null, { timeout: 30000 });
  await page.waitForTimeout(120);
  await page.waitForSelector('#plan-hdr-actions', { state: 'attached', timeout: 30000 });
}

async function setSyncBanner(page, on) {
  await page.evaluate((want) => {
    const ban = document.getElementById('v2-sync-banner');
    if (!ban) return;
    if (want) {
      ban.style.display = 'block';
      ban.style.pointerEvents = 'none';
      ban.textContent = 'Sync en cours — ne fermez pas l’app';
      document.body.classList.add('v2-sync-banner-on');
    } else {
      ban.style.display = 'none';
      document.body.classList.remove('v2-sync-banner-on');
    }
  }, on);
  await page.waitForTimeout(80);
}

async function setTendance(page, on) {
  for (let i = 0; i < 5; i++) {
    const done = await page.evaluate((want) => {
      window.toast = function () {};
      const b = document.getElementById('plan-tendance-toggle');
      const isOn = !!(b && b.classList.contains('on'));
      if (want === isOn) return true;
      if (b) b.click();
      return false;
    }, on);
    if (done) break;
    await page.waitForTimeout(80);
    const ok = await page.evaluate((want) => {
      const b = document.getElementById('plan-tendance-toggle');
      return !!(b && b.classList.contains('on')) === !!want;
    }, on);
    if (ok) break;
  }
  await page.waitForFunction((want) => {
    const b = document.getElementById('plan-tendance-toggle');
    return !!(b && b.classList.contains('on')) === !!want;
  }, on, { timeout: 15000 });
  await page.waitForTimeout(120);
}

async function measureButtons(page) {
  return page.evaluate((ids) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const tools = document.getElementById('v2-hdr-tools');
    const title = document.querySelector('#screen-plan .plan-hdr-title .screen-title');
    const actions = document.getElementById('plan-hdr-actions');
    const tb = tools ? tools.getBoundingClientRect() : null;
    const tr = title ? title.getBoundingClientRect() : null;

    function overlaps(a, b) {
      if (!a || !b || a.width < 1 || b.width < 1) return false;
      return !(a.right <= b.left + 0.5 || b.right <= a.left + 0.5
        || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5);
    }

    const buttons = {};
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (!el) {
        buttons[id] = { exists: false };
        return;
      }
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const fullyInViewport = r.width >= 2 && r.height >= 2
        && r.left >= -1 && r.right <= vw + 1
        && r.top >= -1 && r.bottom <= vh + 1;
      buttons[id] = {
        exists: true,
        fullyInViewport,
        underTools: !!(tb && overlaps(r, tb)),
        display: cs.display,
        visibility: cs.visibility,
        opacity: cs.opacity,
        pointerEvents: cs.pointerEvents,
        text: String(el.textContent || el.value || '').trim(),
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom
      };
    });

    return {
      vw,
      wrap: actions ? getComputedStyle(actions).flexWrap : '',
      scrollNeed: actions ? actions.scrollWidth > actions.clientWidth + 2 : false,
      titleUnderTools: !!(tr && tb && overlaps(tr, tb)),
      titleVisible: !!(title && tr && tr.width > 0),
      toolsVisible: !!(tools && tb && tb.width > 0 && getComputedStyle(tools).display !== 'none'),
      tendanceOn: !!(document.getElementById('plan-tendance-toggle')
        && document.getElementById('plan-tendance-toggle').classList.contains('on')),
      syncOn: document.body.classList.contains('v2-sync-banner-on'),
      buttons
    };
  }, BUTTON_IDS);
}

function assertAllVisible(m, tag) {
  assert(m.titleVisible, tag + ': titre visible');
  assert(m.toolsVisible, tag + ': indicateurs/jauge visibles');
  assert(!m.titleUnderTools, tag + ': titre ne passe pas sous la jauge');
  assert(m.wrap === 'wrap', tag + ': flex-wrap=wrap');
  assert(!m.scrollNeed, tag + ': pas de défilement horizontal requis');
  BUTTON_IDS.forEach((id) => {
    const b = m.buttons[id];
    assert(b && b.exists, tag + ': ' + id + ' présent');
    assert(b.display !== 'none' && b.visibility !== 'hidden' && Number(b.opacity) > 0.05,
      tag + ': ' + id + ' non masqué CSS');
    assert(b.pointerEvents !== 'none', tag + ': ' + id + ' cliquable (pointer-events)');
    assert(b.fullyInViewport, tag + ': ' + id + ' entièrement dans le viewport ('
      + Math.round(b.left) + '…' + Math.round(b.right) + ')');
    assert(!b.underTools, tag + ': ' + id + ' pas sous la jauge');
  });
  assert(m.buttons['plan-export-xlsx'].text.length > 0, tag + ': Excel a un libellé');
}

async function runCase(browser, base, width, syncOn, tendanceOn) {
  const height = width <= 430 ? 844 : (width <= 900 ? 1024 : 900);
  const label = width === 390 ? 'iphone' : (width === 768 ? 'ipad' : (width === 1280 ? 'mac' : 'w' + width));
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: width <= 430 ? 2 : 1,
    isMobile: width <= 430,
    hasTouch: width <= 900,
    serviceWorkers: 'block'
  });
  const page = await context.newPage();
  await boot(page, base);
  assert(await page.evaluate(() => APP_BUILD) === BUILD, 'build');
  await goPlan(page);
  await setSyncBanner(page, syncOn);
  await setTendance(page, tendanceOn);
  const m = await measureButtons(page);
  const tag = label + ' sync=' + syncOn + ' tend=' + tendanceOn;
  assertAllVisible(m, tag);

  const shotName = 'plan-hdr-buttons-' + label
    + (syncOn ? '-sync' : '-nosync')
    + (tendanceOn ? '-tendance' : '-normal') + '.png';
  if (width === 390 || width === 768 || width === 1280) {
    await page.screenshot({ path: path.join(MEDIA, shotName), fullPage: false });
    const clip = await page.evaluate(() => {
      const el = document.querySelector('#screen-plan .screen-header.plan-hdr');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: Math.max(0, r.left),
        y: Math.max(0, r.top),
        width: Math.min(r.width, window.innerWidth),
        height: Math.min(r.height + 8, window.innerHeight)
      };
    });
    if (clip && clip.width > 2 && clip.height > 2) {
      await page.screenshot({
        path: path.join(MEDIA, shotName.replace('.png', '-header.png')),
        clip
      });
    }
  }

  await context.close();
  return { width, syncOn, tendanceOn, ok: true, buttons: BUTTON_IDS.length };
}

async function main() {
  const { server, base } = await startServer();
  const browser = await chromium.launch({
    executablePath: '/usr/local/bin/google-chrome',
    headless: true
  });
  try {
    const results = [];
    for (const w of WIDTHS) {
      for (const syncOn of [false, true]) {
        for (const tendanceOn of [false, true]) {
          results.push(await runCase(browser, base, w, syncOn, tendanceOn));
        }
      }
    }
    console.log(JSON.stringify({
      ok: true,
      build: BUILD,
      buttons: BUTTON_IDS,
      cases: results.length,
      results
    }));
    console.log('OK plan-hdr-buttons-visibility-playwright');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
