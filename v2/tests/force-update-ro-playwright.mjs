'use strict';
/**
 * Playwright — dirty + RO n’empêchent pas Forcer MAJ (SW clear + navigation autorisée).
 * Captures : force-update-ro-*
 */
import { chromium, devices } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import os from 'os';

const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BASE = process.env.FORCE_UPDATE_RO_BASE || 'http://127.0.0.1:8796';
const BUILD = JSON.parse(fs.readFileSync(new URL('../version.json', import.meta.url), 'utf8')).build;
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'force-update-ro-'));

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

async function boot(page) {
  await page.route(/supabase\.co/i, (route) => route.abort());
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
              DB.initStorage(() => { try { startApp(); } catch (e) { try { init(); } catch (e2) {} } });
            }
            go();
          }
        });
      },
      get() { return undefined; }
    });
    window.autoSave = function () {};
  });
  await page.goto(BASE + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 120000 });
  await page.evaluate(() => {
    try {
      const g = document.getElementById('v2-auth-gate');
      if (g) g.style.display = 'none';
    } catch (e) {}
  });
}

async function run() {
  const report = { build: null, checks: {} };
  const ctx = await chromium.launchPersistentContext(USER_DATA, {
    executablePath: '/usr/local/bin/google-chrome',
    headless: true,
    ...devices['iPhone 12'],
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'allow'
  });
  const page = await ctx.newPage();
  await boot(page);
  report.build = await page.evaluate(() => APP_BUILD);
  assert(report.build === BUILD, 'build');

  // Simuler dirty + syncing (état Alain après restore)
  const prep = await page.evaluate(() => {
    if (typeof window.v2CloudNoteManualRestore === 'function') window.v2CloudNoteManualRestore();
    // status syncing via pause API existence
    return {
      dirty: !!(window.v2CloudHasLocalDirty && window.v2CloudHasLocalDirty()),
      hasPause: typeof window.v2CloudPauseForAppUpdate === 'function',
      hasManual: typeof window.dafManualForceUpdate === 'function',
      hasUnsynced: !!(window.dafHasUnsyncedLocalWork && window.dafHasUnsyncedLocalWork())
    };
  });
  report.checks.prep = prep;
  assert(prep.dirty && prep.hasUnsynced, 'dirty simulé');
  assert(prep.hasPause && prep.hasManual, 'APIs MAJ');

  // Banner Recharger doit ouvrir le flux force (pas reload nu)
  await page.evaluate(() => {
    window.__forceModalOpened = false;
    const _open = window.openModal;
    // openModal is not on window — patch via dafShowUpdateBanner path
    dafShowUpdateBanner({ remoteBuild: BUILD });
  });
  const modal = await page.evaluate(() => {
    const btn = document.getElementById('v2-update-reload');
    if (btn) btn.click();
    const ov = document.getElementById('modal-ov');
    const title = (document.getElementById('modal-title') || {}).textContent || '';
    const body = (document.getElementById('modal-body') || {}).innerText || '';
    return {
      open: !!(ov && ov.classList.contains('open')),
      title,
      keepsData: /conservées|conserves/i.test(body),
      forceTitle: /mise à jour/i.test(title),
      hasBtn: !!btn
    };
  });
  report.checks.modal = modal;
  assert(modal.open && modal.forceTitle, 'modal Forcer MAJ ouvert depuis banner');
  assert(modal.keepsData, 'modal dit données conservées');

  // Prepare navigation flags
  const flags = await page.evaluate(() => {
    dafPrepareForceUpdateNavigation();
    if (typeof window.v2CloudPauseForAppUpdate === 'function') window.v2CloudPauseForAppUpdate();
    return {
      allow: !!window.__dafAllowUnloadForUpdate,
      dirtyStill: !!(window.v2CloudHasLocalDirty && window.v2CloudHasLocalDirty())
    };
  });
  report.checks.flags = flags;
  assert(flags.allow === true, 'unload autorisé');
  assert(flags.dirtyStill === true, 'dirty non effacé par pause');

  await page.screenshot({ path: path.join(MEDIA, 'force-update-ro-00-modal.png'), fullPage: true });
  fs.writeFileSync(path.join(MEDIA, 'force-update-ro-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log('OK force-update-ro-playwright');
  await ctx.close();
  try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch (e) {}
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
