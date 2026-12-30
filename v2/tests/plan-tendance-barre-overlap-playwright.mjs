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
const BUILD = '2026-12-30-v2-affaires-qty-tri-filtre-001';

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
    let fp = path.join(V2, u.replace(/^\//, ''));
    const ROOT = path.join(V2, '..');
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
  // Laisser le boot cloud terminer (sinon showScreen('plan') est écrasé par Marché)
  await page.waitForFunction(() => window.__v2Booting === false || window.__v2Booting == null, null, { timeout: 120000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    window.v2AllowLocalWrite = function () { return true; };
    window.autoSave = function () {};
    window.toast = function () {};
    try { window.__v2Booting = false; } catch (e) {}
    const g = document.getElementById('v2-auth-gate');
    if (g) g.style.display = 'none';
    document.body.classList.remove('v2-booting', 'v2-sync-banner-on', 'v2-update-banner-on');
    document.documentElement.classList.remove('v2-booting');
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
    // Emprise réelle des boutons (hors padding-right réservé à la jauge)
    let actionsContent = null;
    if (actions) {
      const kids = Array.from(actions.children);
      if (kids.length) {
        let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
        kids.forEach((el) => {
          const r = el.getBoundingClientRect();
          left = Math.min(left, r.left);
          top = Math.min(top, r.top);
          right = Math.max(right, r.right);
          bottom = Math.max(bottom, r.bottom);
        });
        actionsContent = {
          left, top, right, bottom,
          width: right - left, height: bottom - top,
          position: getComputedStyle(actions).position
        };
      }
    }
    return {
      title: boxOf(title),
      titleBlock: boxOf(titleBlock),
      actions: boxOf(actions),
      actionsContent,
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
  assert(m.actionsContent, tag + ': boutons présents dans la barre');
  assert(m.tools && m.tools.width > 0, tag + ': jauge/indicateurs visibles');
  assert(m.pill && m.pill.width > 0, tag + ': pill stockage visible');
  assert(/Plan de ventes/i.test(m.title.text), tag + ': titre complet « Plan de ventes »: ' + m.title.text);
  // overflow:visible sur le titre : tolérance subpixel / emoji (pas de coupe CSS ellipsis)
  assert(m.title.scrollW <= m.title.clientW + 6, tag + ': titre non tronqué (scrollW=' + m.title.scrollW + ' clientW=' + m.title.clientW + ')');
  assert(m.actions.position !== 'absolute' && m.actions.position !== 'fixed', tag + ': barre pas absolute/fixed (' + m.actions.position + ')');

  const act = m.actionsContent;
  assert(!overlap(m.title, act), tag + ': titre ∩ barre boutons');
  assert(!overlap(m.title, m.tools), tag + ': titre ∩ tools/jauge');
  assert(!overlap(m.title, m.pill), tag + ': titre ∩ pill');
  if (m.saveBar && m.saveBar.width > 0) {
    assert(!overlap(m.title, m.saveBar), tag + ': titre ∩ save-bar');
    assert(!overlap(act, m.saveBar), tag + ': boutons ∩ save-bar');
  }
  assert(!overlap(act, m.tools), tag + ': boutons ∩ tools/jauge');
  assert(!overlap(act, m.pill), tag + ': boutons ∩ pill');

  // Contenu boutons reste à gauche de la zone tools
  assert(act.right <= m.tools.left + 1, tag + ': boutons.right (' + act.right.toFixed(1) + ') ≤ tools.left (' + m.tools.left.toFixed(1) + ')');
  assert(m.title.right <= m.tools.left + 1, tag + ': titre.right ≤ tools.left');
}

async function setTendance(page, on) {
  for (let i = 0; i < 5; i++) {
    const done = await page.evaluate((want) => {
      window.toast = function () {};
      try { window.__v2Booting = false; } catch (e) {}
      const b = document.getElementById('plan-tendance-toggle');
      const isOn = !!(b && b.classList.contains('on'));
      if (want === isOn) return true;
      if (b) b.click();
      return false;
    }, on);
    if (done) break;
    // renderPlanVentes({keepScroll}) est debounce ~40ms avant paintTendanceLegend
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
  await page.waitForTimeout(200);
}

async function goPlan(page) {
  await page.evaluate(() => {
    try { window.__v2Booting = false; } catch (e) {}
    // Empêcher le boot cloud de ramener Marché après coup (currentScreen est une var de closure)
    if (!window.__planTestShowWrapped) {
      window.__planTestShowWrapped = true;
      const orig = window.showScreen;
      window.showScreen = function (name) {
        if (window.__lockPlanScreen && name !== 'plan') return;
        return orig.apply(this, arguments);
      };
      window.__origShowScreen = orig;
    }
    window.__lockPlanScreen = true;
    if (typeof window.showScreen === 'function') window.showScreen('plan');
    else if (typeof window.__origShowScreen === 'function') window.__origShowScreen('plan');
  });
  await page.waitForFunction(() => {
    const sc = document.getElementById('screen-plan');
    return !!(sc && sc.classList.contains('active'));
  }, null, { timeout: 30000 });
  await page.waitForTimeout(80);
  await page.evaluate(() => {
    if (typeof renderPlanVentes === 'function') renderPlanVentes();
  });
  await page.waitForTimeout(120);
  await page.waitForSelector('#plan-hdr-actions', { state: 'attached', timeout: 30000 });
  await page.evaluate(() => {
    const b = document.getElementById('plan-tendance-toggle');
    if (b) b.click();
  });
  await page.waitForTimeout(80);
  const wired = await page.evaluate(() => document.getElementById('plan-tendance-toggle')?.classList.contains('on'));
  assert(wired, 'handler TENDANCE branché (bindStatic)');
  await page.evaluate(() => {
    const b = document.getElementById('plan-tendance-toggle');
    if (b && b.classList.contains('on')) b.click();
  });
  await page.waitForTimeout(80);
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
  async function shotHeader(suffix) {
    await page.screenshot({ path: path.join(MEDIA, `tendance-plan-barre-v3-${label}-${suffix}.png`), fullPage: false });
    const hdr = page.locator('#screen-plan.active .screen-header.plan-hdr, #screen-plan .screen-header.plan-hdr');
    try {
      await hdr.first().screenshot({
        path: path.join(MEDIA, `tendance-plan-barre-v3-${label}-header-${suffix}.png`),
        timeout: 5000
      });
    } catch (e) {
      // Fallback clip si l’élément est couvert / non « visible » Playwright
      const clip = await page.evaluate(() => {
        const el = document.querySelector('#screen-plan .screen-header.plan-hdr');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return null;
        return { x: Math.max(0, r.left), y: Math.max(0, r.top), width: r.width, height: r.height };
      });
      if (clip) {
        await page.screenshot({
          path: path.join(MEDIA, `tendance-plan-barre-v3-${label}-header-${suffix}.png`),
          clip
        });
      }
    }
  }
  if (width === 390 || width === 1280) await shotHeader('off');

  // ON
  await setTendance(page, true);
  m = await measure(page);
  assertNoOverlap(m, width + 'px ON');
  assert(m.tendanceOn && m.legendOn, width + ' ON + légende');
  if (width === 390 || width === 1280) await shotHeader('on');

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
