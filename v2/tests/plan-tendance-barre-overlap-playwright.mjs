'use strict';
/**
 * Playwright — PLAN header : aucun chevauchement titre / jauge / indicateurs / barre boutons.
 * Largeurs 390, 768, 1280, 1600 — TENDANCE off et on.
 * Captures : media/tendance-plan-barre-v3-*.png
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

const WIDTHS = [390, 768, 1280, 1600];
const BUILD = '2026-12-10-v2-plan-tendance-010';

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
    window.autoSave = function () {};
    window.toast = function () {};
  });
  await page.goto(base + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 120000 });
  await page.evaluate(() => {
    window.v2AllowLocalWrite = function () { return true; };
    window.autoSave = function () {};
    window.toast = function () {};
    const g = document.getElementById('v2-auth-gate');
    if (g) g.style.display = 'none';
    document.body.classList.remove('v2-booting', 'v2-sync-banner-on', 'v2-update-banner-on');
    const ban = document.getElementById('v2-sync-banner');
    if (ban) { ban.style.display = 'none'; ban.style.pointerEvents = 'none'; }
    document.querySelectorAll('[class*=toast],.toast').forEach((el) => el.remove());
    // Afficher jauge + indicateurs (comme en usage réel)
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
    const dot = document.getElementById('save-dot');
    if (dot) dot.className = 'save-dot ok';
  });
}

function box(r) {
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

function overlap(a, b, slack) {
  slack = slack == null ? 0.5 : slack;
  return !(a.right <= b.left + slack || b.right <= a.left + slack || a.bottom <= b.top + slack || b.bottom <= a.top + slack);
}

async function measure(page) {
  return page.evaluate(() => {
    function boxOf(el) {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        left: r.left, top: r.top, right: r.right, bottom: r.bottom,
        width: r.width, height: r.height,
        position: cs.position, zIndex: cs.zIndex,
        display: cs.display, visibility: cs.visibility,
        scrollW: el.scrollWidth, clientW: el.clientWidth,
        text: (el.textContent || '').replace(/\s+/g, ' ').trim()
      };
    }
    const title = document.querySelector('#screen-plan .plan-hdr-title .screen-title');
    const titleBlock = document.querySelector('#screen-plan .plan-hdr-title');
    const actions = document.getElementById('plan-hdr-actions');
    const tools = document.getElementById('v2-hdr-tools');
    const pill = document.getElementById('v2-storage-pill');
    const saveBar = tools ? tools.querySelector('.save-bar') : null;
    const hdr = document.querySelector('#screen-plan .screen-header.plan-hdr');
    return {
      title: boxOf(title),
      titleBlock: boxOf(titleBlock),
      actions: boxOf(actions),
      tools: boxOf(tools),
      pill: boxOf(pill),
      saveBar: boxOf(saveBar),
      hdr: boxOf(hdr),
      tendanceOn: !!(document.getElementById('plan-tendance-toggle') && document.getElementById('plan-tendance-toggle').classList.contains('on')),
      legendOn: !!(document.getElementById('plan-tendance-legend') && document.getElementById('plan-tendance-legend').classList.contains('show')),
      padRight: hdr ? getComputedStyle(hdr).paddingRight : '',
      vw: window.innerWidth
    };
  });
}

function assertNoOverlap(m, tag) {
  assert(m.title, tag + ': titre présent');
  assert(m.actions, tag + ': barre actions présente');
  assert(m.tools && m.tools.width > 0, tag + ': jauge/indicateurs visibles');
  assert(m.pill && m.pill.width > 0, tag + ': pill stockage visible');
  assert(/Plan de ventes/i.test(m.title.text), tag + ': titre complet « Plan de ventes »: ' + m.title.text);
  assert(m.title.scrollW <= m.title.clientW + 2, tag + ': titre non tronqué (scrollW=' + m.title.scrollW + ' clientW=' + m.title.clientW + ')');
  assert(m.actions.position !== 'absolute' && m.actions.position !== 'fixed', tag + ': barre pas absolute/fixed (' + m.actions.position + ')');

  assert(!overlap(m.title, m.actions), tag + ': titre ∩ barre boutons');
  assert(!overlap(m.title, m.tools), tag + ': titre ∩ tools/jauge');
  assert(!overlap(m.title, m.pill), tag + ': titre ∩ pill');
  if (m.saveBar && m.saveBar.width > 0) {
    assert(!overlap(m.title, m.saveBar), tag + ': titre ∩ save-bar');
    assert(!overlap(m.actions, m.saveBar), tag + ': barre ∩ save-bar');
  }
  assert(!overlap(m.actions, m.tools), tag + ': barre ∩ tools/jauge');
  assert(!overlap(m.actions, m.pill), tag + ': barre ∩ pill');

  // Contenu actions reste à gauche de la zone tools
  assert(m.actions.right <= m.tools.left + 1, tag + ': barre.right (' + m.actions.right.toFixed(1) + ') ≤ tools.left (' + m.tools.left.toFixed(1) + ')');
  assert(m.title.right <= m.tools.left + 1, tag + ': titre.right ≤ tools.left');
}

async function setTendance(page, on) {
  await page.evaluate((want) => {
    window.toast = function () {};
    const b = document.getElementById('plan-tendance-toggle');
    const isOn = b && b.classList.contains('on');
    if (want !== isOn && b) b.click();
  }, on);
  await page.waitForFunction((want) => {
    const b = document.getElementById('plan-tendance-toggle');
    return !!(b && b.classList.contains('on')) === !!want;
  }, on, { timeout: 10000 });
  await page.waitForTimeout(250);
}

async function goPlan(page) {
  await page.evaluate(() => {
    if (typeof showScreen === 'function') showScreen('plan');
    else {
      document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
      const sc = document.getElementById('screen-plan');
      if (sc) sc.classList.add('active');
      window.currentScreen = 'plan';
      if (typeof renderPlanVentes === 'function') renderPlanVentes();
    }
  });
  await page.waitForSelector('#plan-hdr-actions', { timeout: 30000 });
  await page.waitForTimeout(300);
}

async function runWidth(browser, base, width) {
  const height = width <= 430 ? 844 : (width <= 900 ? 1024 : 900);
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: width <= 430 ? 2 : 1,
    isMobile: width <= 430,
    hasTouch: width <= 900,
    serviceWorkers: 'block'
  });
  const page = await context.newPage();
  await boot(page, base);
  const build = await page.evaluate(() => APP_BUILD);
  assert(build === BUILD, 'build ' + build);

  await goPlan(page);

  // OFF
  await setTendance(page, false);
  let m = await measure(page);
  assertNoOverlap(m, width + 'px OFF');
  assert(!m.tendanceOn, width + ' OFF état');

  const label = width === 390 ? 'iphone' : (width === 1280 ? 'mac' : 'w' + width);
  if (width === 390 || width === 1280) {
    await page.screenshot({ path: path.join(MEDIA, `tendance-plan-barre-v3-${label}-off.png`), fullPage: false });
    await page.locator('#screen-plan .screen-header.plan-hdr').screenshot({
      path: path.join(MEDIA, `tendance-plan-barre-v3-${label}-header-off.png`)
    });
  }

  // ON
  await setTendance(page, true);
  m = await measure(page);
  assertNoOverlap(m, width + 'px ON');
  assert(m.tendanceOn && m.legendOn, width + ' ON + légende');
  if (width === 390 || width === 1280) {
    await page.screenshot({ path: path.join(MEDIA, `tendance-plan-barre-v3-${label}-on.png`), fullPage: false });
    await page.locator('#screen-plan .screen-header.plan-hdr').screenshot({
      path: path.join(MEDIA, `tendance-plan-barre-v3-${label}-header-on.png`)
    });
  }

  await context.close();
  return { width, ok: true };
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
      results.push(await runWidth(browser, base, w));
    }
    console.log(JSON.stringify({ ok: true, build: BUILD, results }, null, 2));
    console.log('OK plan-tendance-barre-overlap-playwright');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
