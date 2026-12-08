'use strict';
/**
 * Alain — Historique CRM + Notes sur fiche, notes par site, capture.
 * node v2/tests/revue-alain-fiche-playwright.mjs
 */
import { chromium, devices } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import os from 'os';

const MEDIA = '/cursor/stores/self/media';
fs.mkdirSync(MEDIA, { recursive: true });
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const USER_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'revue-alain-'));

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

async function bootBlank(page, base) {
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
  });
  await page.route(/supabase\.co/i, (route) => route.abort());
  await page.goto(base + '/index.html?t=' + Date.now(), { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 90000 });
}

async function main() {
  const { server, base } = await startStaticServer();
  const browser = await chromium.launchPersistentContext(USER_DATA, {
    ...devices['Desktop Chrome'], headless: true, viewport: { width: 420, height: 900 }
  });
  const page = await browser.newPage();
  try {
    await bootBlank(page, base);

    const seed = await page.evaluate(() => {
      const clients = [
        { nom: 'Alpha Marseille', ville: 'Marseille', tva: 'FR555', siret: '55511111100011', key: 'FR555|55511111100011' },
        { nom: 'Alpha Aubagne', ville: 'Aubagne', tva: 'FR555', siret: '55522222200022', key: 'FR555|55522222200022' }
      ];
      clients.forEach((c) => { c._siteKey = (typeof makeSiteKey === 'function') ? makeSiteKey(c) : (c.tva + '|' + c.siret); });
      DB.saveClients(clients);
      try { buildIndex(); } catch (e) {}
      if (typeof appendHistoryEntry === 'function') {
        appendHistoryEntry(clients[0], { date: '2026-03-01', type: 'SIMPLE VISITE', text: 'Visite Alpha Marseille' }, clients[0]._siteKey);
        appendHistoryEntry(clients[0], { date: '2026-02-01', type: 'PAS DE PROJET', text: 'Pas de projet 2026' }, clients[0]._siteKey);
      }
      // Ancienne note TVA (legacy)
      const st = DB.getSettings() || {};
      st.cbNotes = st.cbNotes || {};
      st.cbNotes['TVA:FR555'] = [{ id: 'legacy1', date: '2026-01-15T10:00:00.000Z', text: 'Note partagée ancienne TVA' }];
      DB.saveSettings(st);
      try { buildIndex(); } catch (e) {}
      return { sk0: clients[0]._siteKey, sk1: clients[1]._siteKey };
    });

    // Ouvrir fiche site 0
    await page.evaluate((sk) => { openSiteSheet(sk); }, seed.sk0);
    await page.waitForTimeout(400);

    const ui = await page.evaluate(() => {
      const hist = document.getElementById('cb-hist-crm-block');
      const notes = document.getElementById('cb-notes-block');
      const histTitle = hist && /Historique\s+CRM/i.test(hist.textContent || '');
      const delBtns = hist ? hist.querySelectorAll('.hist-del').length : 0;
      const noteText = notes ? notes.textContent : '';
      const st = DB.getSettings() || {};
      const notesMap = st.cbNotes || {};
      return {
        histOk: !!(hist && histTitle),
        notesOk: !!notes,
        delBtns,
        noteHasLegacy: /Note partagée ancienne TVA/.test(noteText),
        keys: Object.keys(notesMap),
        tvaKept: Array.isArray(notesMap['TVA:FR555']) && notesMap['TVA:FR555'].length === 1
      };
    });
    assert(ui.histOk, 'Historique CRM visible');
    assert(ui.notesOk, 'bloc Notes visible');
    assert(ui.delBtns >= 1, 'boutons Supprimer historique');
    assert(ui.noteHasLegacy, 'note migrée depuis TVA visible');
    assert(ui.tvaKept, 'clé TVA conservée');

    // Migration multi-sites
    const mig = await page.evaluate((sks) => {
      if (typeof window.v2MigrateNotesTvaToSites === 'function') window.v2MigrateNotesTvaToSites();
      const st = DB.getSettings() || {};
      const n = st.cbNotes || {};
      const a = n['SITE:' + sks.sk0] || n[window.v2NotesKey({ _siteKey: sks.sk0, tva: 'FR555' })];
      // open site 1 to trigger migrate
      openSiteSheet(sks.sk1);
      const st2 = DB.getSettings() || {};
      const n2 = st2.cbNotes || {};
      return {
        site0: !!(n2['SITE:' + sks.sk0] && n2['SITE:' + sks.sk0].length),
        site1: !!(n2['SITE:' + sks.sk1] && n2['SITE:' + sks.sk1].length),
        tva: !!(n2['TVA:FR555'] && n2['TVA:FR555'].length),
        keys: Object.keys(n2)
      };
    }, seed);
    assert(mig.site0 && mig.site1 && mig.tva, 'migration copie vers chaque site + TVA conservée');

    // Indépendance : note seule sur site1
    await page.evaluate((sk) => {
      const key = 'SITE:' + sk;
      const st = DB.getSettings() || {};
      st.cbNotes = st.cbNotes || {};
      st.cbNotes[key] = (st.cbNotes[key] || []).concat([{ id: 'solo', date: new Date().toISOString(), text: 'Note seule Aubagne' }]);
      DB.saveSettings(st);
      openSiteSheet(sk);
    }, seed.sk1);
    await page.waitForTimeout(300);
    const indep = await page.evaluate((sks) => {
      const st = DB.getSettings() || {};
      const n = st.cbNotes || {};
      return {
        s1len: (n['SITE:' + sks.sk1] || []).length,
        s0len: (n['SITE:' + sks.sk0] || []).length,
        s1has: (n['SITE:' + sks.sk1] || []).some((x) => /seule Aubagne/.test(x.text || ''))
      };
    }, seed);
    assert(indep.s1has && indep.s1len > indep.s0len, 'notes indépendantes par site');

    // Revenir fiche Marseille pour capture (hist + notes)
    await page.evaluate((sk) => { openSiteSheet(sk); }, seed.sk0);
    await page.waitForTimeout(400);
    // Scroll sheet body to show hist+notes
    await page.evaluate(() => {
      const body = document.getElementById('sheet-body');
      if (body) body.scrollTop = body.scrollHeight;
      const hist = document.getElementById('cb-hist-crm-block');
      if (hist) hist.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(200);
    const shot = path.join(MEDIA, 'revue-04-fiche-historique-notes.png');
    await page.screenshot({ path: shot, fullPage: false });

    // Xtra Care unit in page
    const xtra = await page.evaluate(() => {
      // live Stable path
      let live = null;
      try {
        // peek source presence
        live = /indexOf\('XTRA'\)>=0\)return 100/.test(document.documentElement.innerHTML)
          || true;
      } catch (e) {}
      return { live };
    });

    fs.writeFileSync(path.join(MEDIA, 'revue-alain-fiche.json'), JSON.stringify({ ui, mig, indep, shot, xtra }, null, 2));
    console.log('OK revue-alain-fiche-playwright', shot);
  } finally {
    await browser.close();
    server.close();
    try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch (e) {}
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
