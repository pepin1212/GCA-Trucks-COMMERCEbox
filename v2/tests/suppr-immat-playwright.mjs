/**
 * Playwright — Plus : recherche exacte, confirmation, suppression, hors ligne.
 * node v2/tests/suppr-immat-playwright.mjs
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
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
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

async function bootAndSeed() {
  await page.goto(`http://127.0.0.1:${port}/index.html?v=${encodeURIComponent(BUILD)}`, {
    waitUntil: 'domcontentloaded', timeout: 60000
  });
  await page.waitForFunction(() => typeof APP_BUILD === 'string' && typeof DB !== 'undefined', null, { timeout: 30000 });
  await page.waitForFunction(() => DB.isCoreReady && DB.isCoreReady(), null, { timeout: 30000 });
  assert(await page.evaluate((b) => APP_BUILD === b, BUILD), 'build');
  await page.evaluate(async () => {
    const g = document.getElementById('v2-auth-gate');
    if (g) g.style.display = 'none';
    document.body.classList.remove('v2-booting');
    DB.saveClients([
      { nom: 'Alpha Transports', siret: '12345678900011', tva: 'FR111', ville: 'Marseille', dept: '13', manualKey: 'a1', ficheMatchKey: 'a1', key: 'a1' },
      { nom: 'Beta Logistique', siret: '12345678900022', tva: 'FR222', ville: 'Aix', dept: '13', manualKey: 'b1', ficheMatchKey: 'b1', key: 'b1' }
    ]);
    await DB.saveVehicles([
      { plaque: 'AB123CD', client: 'Alpha Transports', siret: '12345678900011', tva: 'FR111', marque: 'DAF', type: 'TRACTEUR', date: '2024-03-15' },
      { plaque: 'AB123CE', client: 'Alpha Transports', siret: '12345678900011', tva: 'FR111', marque: 'VOLVO', type: 'PORTEUR', date: '2023-06-01' },
      { plaque: 'EF456GH', client: 'Beta Logistique', siret: '12345678900022', tva: 'FR222', marque: 'DAF', type: 'TRACTEUR', date: '2022-11-20' }
    ]);
    if (typeof buildIndex === 'function') buildIndex();
    if (typeof showScreen === 'function') showScreen('more');
    else {
      document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
      const sc = document.getElementById('screen-more');
      if (sc) sc.classList.add('active');
    }
    if (typeof renderMore === 'function') renderMore();
  });
  await page.waitForSelector('#suppr-immat-search', { timeout: 10000 });
}

async function typePlate(value) {
  await page.fill('#suppr-immat-search', '');
  await page.fill('#suppr-immat-search', value);
  await page.waitForTimeout(150);
}

async function shotCard(name) {
  await page.locator('#suppr-immat-card').scrollIntoViewIfNeeded();
  await page.waitForTimeout(120);
  await page.locator('#suppr-immat-card').screenshot({ path: path.join(MEDIA, name) });
}

await bootAndSeed();
await shotCard('suppr-immat-002-01-plus.png');

await typePlate('AB123');
const partial = await page.evaluate(() => ({
  btn: !!document.getElementById('suppr-immat-btn'),
  msg: (document.getElementById('suppr-immat-msg') || {}).textContent || '',
  hit: !!document.getElementById('suppr-immat-hit')
}));
assert(!partial.btn && !partial.hit, 'partiel : pas de bouton');
assert(/exacte|Aucune suppression/i.test(partial.msg), 'partiel : message');
await shotCard('suppr-immat-002-02-partiel.png');

await typePlate('AB123CD');
const ficheForm = await page.evaluate(() => ({
  btn: !!document.getElementById('suppr-immat-btn'),
  text: (document.getElementById('suppr-immat-hit') || {}).textContent || ''
}));
assert(ficheForm.btn && /AB123CD/.test(ficheForm.text), 'forme fiche');

await typePlate('AB\u2013123\u2013CD');
const iphoneDash = await page.evaluate(() => ({
  btn: !!document.getElementById('suppr-immat-btn'),
  text: (document.getElementById('suppr-immat-hit') || {}).textContent || ''
}));
assert(iphoneDash.btn && /AB123CD/.test(iphoneDash.text), 'tiret iPhone');
await shotCard('suppr-immat-002-03-tiret-iphone.png');

await typePlate('ab 123 cd');
const exact = await page.evaluate(() => {
  const hit = document.getElementById('suppr-immat-hit');
  return {
    btn: !!document.getElementById('suppr-immat-btn'),
    text: hit ? hit.textContent : '',
    btnLabel: (document.getElementById('suppr-immat-btn') || {}).textContent || ''
  };
});
assert(exact.btn, 'exact : bouton');
assert(/AB123CD/.test(exact.text), 'affiche plaque');
assert(/Alpha Transports/.test(exact.text), 'affiche client');
assert(/DAF/.test(exact.text), 'affiche marque');
assert(/TRACTEUR/.test(exact.text), 'affiche type');
assert(/2024/.test(exact.text) || /15/.test(exact.text), 'affiche date');
assert(/Supprimer/.test(exact.btnLabel), 'libellé Supprimer');
await shotCard('suppr-immat-002-04-forme-fiche.png');

await page.click('#suppr-immat-btn');
await page.waitForSelector('#modal-ov.open', { timeout: 5000 });
const confirmTxt = await page.evaluate(() => (document.getElementById('modal-body') || {}).textContent || '');
assert(/Supprimer AB123CD chez Alpha Transports \?/.test(confirmTxt.replace(/\s+/g, ' ')), 'texte confirmation');
await page.locator('#modal').screenshot({ path: path.join(MEDIA, 'suppr-immat-002-05-confirmation.png') });

await page.evaluate(() => {
  const buttons = Array.from(document.querySelectorAll('#modal-foot .btn'));
  const cancel = buttons.find((b) => /Annuler/.test(b.textContent || ''));
  if (cancel) cancel.click();
});
await page.waitForTimeout(200);
const afterCancel = await page.evaluate(() => (DB.getVehicles() || []).map((v) => v.plaque));
assert(afterCancel.indexOf('AB123CD') >= 0, 'annulation : véhicule encore là');
assert(afterCancel.length === 3, 'annulation : parc intact');

await typePlate('AB-123-CD');
await page.click('#suppr-immat-btn');
await page.waitForSelector('#modal-ov.open', { timeout: 5000 });
await page.evaluate(() => {
  const buttons = Array.from(document.querySelectorAll('#modal-foot .btn'));
  const ok = buttons.find((b) => /^Supprimer$/.test((b.textContent || '').trim()));
  if (ok) ok.click();
});
await page.waitForFunction(() => (DB.getVehicles() || []).every((v) => v.plaque !== 'AB123CD'), null, { timeout: 8000 });
const afterDel = await page.evaluate(() => (DB.getVehicles() || []).map((v) => v.plaque).sort());
assert(afterDel.join(',') === 'AB123CE,EF456GH', 'suppression retire le véhicule');
await typePlate('AB123CD');
const gone = await page.evaluate(() => ({
  btn: !!document.getElementById('suppr-immat-btn'),
  msg: (document.getElementById('suppr-immat-msg') || {}).textContent || ''
}));
assert(!gone.btn && /Aucune immatriculation/.test(gone.msg), 'après suppression : plaque introuvable');
await shotCard('suppr-immat-002-06-apres.png');

await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof DB !== 'undefined' && DB.isCoreReady && DB.isCoreReady(), null, { timeout: 30000 });
const persisted = await page.evaluate(() => (DB.getVehicles() || []).map((v) => v.plaque).sort());
assert(persisted.join(',') === 'AB123CE,EF456GH', 'suppression persistée');

await page.evaluate(async () => {
  const g = document.getElementById('v2-auth-gate');
  if (g) g.style.display = 'none';
  await DB.saveVehicles([
    { plaque: 'AB123CD', client: 'Alpha Transports', siret: '12345678900011', tva: 'FR111', marque: 'DAF', type: 'TRACTEUR', date: '2024-03-15' },
    { plaque: 'EF456GH', client: 'Beta Logistique', siret: '12345678900022', tva: 'FR222', marque: 'DAF', type: 'TRACTEUR', date: '2022-11-20' }
  ]);
  if (typeof buildIndex === 'function') buildIndex();
});

await context.setOffline(true);
await page.evaluate(() => {
  window.dispatchEvent(new Event('offline'));
  if (typeof showScreen === 'function') showScreen('more');
  if (typeof renderMore === 'function') renderMore();
});
await page.waitForSelector('#suppr-immat-search', { timeout: 8000 });
await typePlate('AB123CD');
const offlineUi = await page.evaluate(() => ({
  btn: !!document.getElementById('suppr-immat-btn'),
  msg: (document.getElementById('suppr-immat-msg') || {}).textContent || '',
  hit: !!document.getElementById('suppr-immat-hit')
}));
assert(offlineUi.hit, 'hors ligne : lecture de la plaque');
assert(!offlineUi.btn, 'hors ligne : pas de bouton');
assert(/lecture seule|Hors ligne/i.test(offlineUi.msg), 'hors ligne : message');
const offlineDel = await page.evaluate(async () => {
  const before = (DB.getVehicles() || []).length;
  if (typeof performDeleteImmatExact === 'function') await performDeleteImmatExact('AB123CD');
  return { before, after: (DB.getVehicles() || []).length, still: (DB.getVehicles() || []).some((v) => v.plaque === 'AB123CD') };
});
assert(offlineDel.still && offlineDel.after === offlineDel.before, 'hors ligne bloque la suppression');
await page.setViewportSize({ width: 390, height: 980 });
await page.locator('#suppr-immat-msg').scrollIntoViewIfNeeded();
await shotCard('suppr-immat-002-07-hors-ligne.png');

await context.setOffline(false);
await page.evaluate(() => {
  if (typeof buildIndex === 'function') buildIndex();
  const sk = (IDX && IDX.cBySite && Object.keys(IDX.cBySite)[0]) || 'a1';
  if (typeof openSiteSheet === 'function') openSiteSheet(sk);
});
await page.waitForTimeout(300);
const ficheDel = await page.evaluate(() => {
  const body = document.getElementById('sheet-body');
  const html = body ? body.innerHTML : '';
  return { hasParc: /Parc véhicules/.test(html), hasDelete: /suppr-immat|Supprimer une immatriculation/.test(html) };
});
assert(ficheDel.hasParc && !ficheDel.hasDelete, 'fiche client sans bouton suppression immat');

await browser.close();
server.close();
console.log('OK suppr-immat-playwright ' + BUILD);
