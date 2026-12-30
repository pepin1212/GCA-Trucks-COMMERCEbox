/**
 * Playwright — après apply cloud, un IndexedDB périmé ne doit plus masquer
 * les nouvelles immatriculations. Données factices. Supabase coupé.
 * node v2/tests/sync-immat-playwright.mjs
 */
import { chromium } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import path from 'path';
import { fileURLToPath } from 'url';
import http from 'http';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const MEDIA = '/cursor/stores/bc-01a1ea35-547b-73c9-8891-8e775643b9d6/media';
fs.mkdirSync(MEDIA, { recursive: true });
const BUILD = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).build;

function assert(cond, msg) { if (!cond) throw new Error('FAIL: ' + msg); }
function contentType(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json';
  if (p.endsWith('.css')) return 'text/css';
  return 'application/octet-stream';
}

const server = http.createServer((req, res) => {
  let u = (req.url || '/').split('?')[0];
  if (u === '/') u = '/index.html';
  const file = path.join(root, u.replace(/^\//, ''));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('missing'); return;
  }
  res.writeHead(200, { 'Content-Type': contentType(file), 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await chromium.launch({
  headless: true,
  executablePath: '/usr/local/bin/google-chrome'
});

async function openApp(viewport) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.route(/supabase\.co|recherche-entreprises|api-adresse|nominatim/i, (route) => route.abort());
  await page.addInitScript(() => {
    Object.defineProperty(window, 'v2CloudBoot', {
      configurable: true,
      set() {
        Object.defineProperty(window, 'v2CloudBoot', {
          configurable: true, writable: true,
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
  await page.goto(`http://127.0.0.1:${port}/index.html?v=${encodeURIComponent(BUILD)}`, {
    waitUntil: 'domcontentloaded', timeout: 60000
  });
  await page.waitForFunction(() => typeof APP_BUILD === 'string' && typeof DB !== 'undefined', null, { timeout: 30000 });
  await page.waitForFunction(() => DB.isCoreReady && DB.isCoreReady(), null, { timeout: 30000 });
  assert(await page.evaluate((b) => APP_BUILD === b, BUILD), 'build');
  await page.evaluate(() => {
    const g = document.getElementById('v2-auth-gate');
    if (g) g.style.display = 'none';
    const splash = document.getElementById('v2-boot-splash');
    if (splash) splash.classList.add('v2-boot-done');
    document.documentElement.classList.remove('v2-booting');
    document.body.classList.remove('v2-booting');
  });
  return { context, page };
}

const iphone = await openApp({ width: 390, height: 844 });
const page = iphone.page;

const plates = await page.evaluate(async () => {
  const oldVeh = [
    { plaque: 'OLD0001', tva: 'FR1', siret: '11111111111111', client: 'Client Test', marque: 'DAF', type: 'TRACTEUR', date: '2024-01-01' }
  ];
  const cloudVeh = oldVeh.concat([
    { plaque: 'NEW0002', tva: 'FR1', siret: '11111111111111', client: 'Client Test', marque: 'DAF', type: 'TRACTEUR', date: '2026-12-01' }
  ]);
  DB.saveClients([{ nom: 'Client Test', siret: '11111111111111', tva: 'FR1', ville: 'Marseille', dept: '13' }]);
  await DB.saveVehicles(oldVeh);
  const applied = await applyBackupData({
    clients: DB.getClients(),
    vehicles: cloudVeh
  });
  // IDB volontairement remis à l'ancien parc, comme un write iPhone en échec
  await new Promise((resolve, reject) => {
    const req = indexedDB.open('daf_v2_commercebox_db', 1);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('store', 'readwrite');
      tx.objectStore('store').put(oldVeh, 'vehicles_base1');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
  await new Promise((resolve) => DB.initStorage(resolve));
  try { buildIndex(); } catch (e) {}
  try { renderMore(); } catch (e2) {}
  try { showScreen('more'); } catch (e3) {}
  const foot = document.getElementById('more-admin-footer');
  if (foot && foot.lastElementChild) foot.lastElementChild.scrollIntoView({ block: 'center' });
  return {
    applied: !!applied,
    mem: (DB.getVehicles() || []).map((v) => v.plaque),
    n: (DB.getVehicles() || []).length,
    footer: (document.getElementById('more-admin-footer') || {}).textContent || ''
  };
});

assert(plates.applied, 'apply cloud');
assert(plates.n === 2, 'parc cloud conservé après relecture IDB, n=' + plates.n);
assert(plates.mem.indexOf('NEW0002') >= 0, 'nouvelle plaque encore en mémoire');
assert(/2 véhicules/.test(plates.footer), 'Plus affiche 2 véhicules');

await page.screenshot({ path: path.join(MEDIA, 'sync-immat-01-iphone-plus.png'), fullPage: false });

const idbFail = await page.evaluate(async () => {
  const oldVeh = [{ plaque: 'OLD0001', tva: 'FR1', siret: '11111111111111', marque: 'DAF', type: 'TRACTEUR', date: '2024-01-01' }];
  const cloudVeh = oldVeh.concat([{ plaque: 'NEW0002', tva: 'FR1', siret: '11111111111111', marque: 'DAF', type: 'TRACTEUR', date: '2026-12-01' }]);
  await DB.saveVehicles(oldVeh);
  const origPut = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (val, key) {
    if (String(key || '').indexOf('vehicles_') === 0) {
      const req = origPut.call(this, val, key);
      try { this.transaction.abort(); } catch (e) {}
      return req;
    }
    return origPut.call(this, val, key);
  };
  const saveOk = await DB.saveVehicles(cloudVeh);
  IDBObjectStore.prototype.put = origPut;
  await new Promise((resolve) => DB.initStorage(resolve));
  return { saveOk: !!saveOk, mem: (DB.getVehicles() || []).map((v) => v.plaque) };
});
assert(idbFail.saveOk, 'repli localStorage après échec IDB');
assert(idbFail.mem.indexOf('NEW0002') >= 0, 'nouvelle plaque après échec IDB + relecture');

await page.evaluate(() => {
  try { renderMore(); showScreen('more'); } catch (e) {}
  const foot = document.getElementById('more-admin-footer');
  if (foot && foot.lastElementChild) foot.lastElementChild.scrollIntoView({ block: 'center' });
});
const foot2 = await page.evaluate(() => (document.getElementById('more-admin-footer') || {}).textContent || '');
assert(/2 véhicules/.test(foot2), 'après échec IDB, Plus garde 2 véhicules');
await page.screenshot({ path: path.join(MEDIA, 'sync-immat-02-iphone-apres-relecture.png'), fullPage: false });

await page.evaluate(() => { try { showScreen('marche'); renderMarche(); } catch (e) {} });
await page.screenshot({ path: path.join(MEDIA, 'sync-immat-04-iphone-marche.png'), fullPage: false });

await iphone.context.close();

const desktop = await openApp({ width: 1280, height: 800 });
await desktop.page.evaluate(async () => {
  const veh = [
    { plaque: 'OLD0001', tva: 'FR1', siret: '11111111111111', client: 'Client Test', marque: 'DAF', type: 'TRACTEUR', date: '2024-01-01' },
    { plaque: 'NEW0002', tva: 'FR1', siret: '11111111111111', client: 'Client Test', marque: 'DAF', type: 'TRACTEUR', date: '2026-12-01' }
  ];
  DB.saveClients([{ nom: 'Client Test', siret: '11111111111111', tva: 'FR1', ville: 'Marseille', dept: '13' }]);
  await DB.saveVehicles(veh);
  try { buildIndex(); renderMore(); showScreen('more'); } catch (e) {}
  const screen = document.getElementById('screen-more') || document.getElementById('more-content');
  if (screen) screen.scrollTop = screen.scrollHeight;
  const foot = document.getElementById('more-admin-footer');
  if (foot && foot.lastElementChild) foot.lastElementChild.scrollIntoView({ block: 'center' });
});
const desk = await desktop.page.evaluate(() => ({
  n: (DB.getVehicles() || []).length,
  footer: (document.getElementById('more-admin-footer') || {}).textContent || ''
}));
assert(desk.n === 2, 'desktop parc');
assert(/2 véhicules/.test(desk.footer), 'desktop Plus affiche 2 véhicules');
await desktop.page.screenshot({ path: path.join(MEDIA, 'sync-immat-03-pc-plus.png'), fullPage: false });
await desktop.context.close();

await browser.close();
server.close();
console.log('OK sync-immat-playwright ' + BUILD);
