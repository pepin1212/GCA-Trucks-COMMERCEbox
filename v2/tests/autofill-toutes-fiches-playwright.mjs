/**
 * Capture page Plus — carte Remplir auto toutes fiches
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
  return 'application/octet-stream';
}

const server = http.createServer((req, res) => {
  let u = (req.url || '/').split('?')[0];
  if (u === '/') u = '/index.html';
  const file = path.join(root, u.replace(/^\//, ''));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('missing'); return;
  }
  res.writeHead(200, { 'Content-Type': contentType(file) });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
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
await page.waitForFunction(() => typeof APP_BUILD === 'string', null, { timeout: 20000 });
assert(await page.evaluate((b) => APP_BUILD === b, BUILD), 'build');

await page.evaluate(() => {
  DB.saveClients([
    { nom: 'Alpha SA', siret: '12345678900011', adresse: '', cp: '', ville: '', dept: '', manualKey: 'a1', ficheMatchKey: 'a1' },
    { nom: 'Beta', siret: '', adresse: '1 rue', cp: '13001', ville: 'Marseille', dept: '13', manualKey: 'b1', ficheMatchKey: 'b1' }
  ]);
  if (typeof buildIndex === 'function') buildIndex();
  if (typeof showScreen === 'function') showScreen('more');
  else {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    const sc = document.getElementById('screen-more');
    if (sc) sc.classList.add('active');
  }
  if (typeof renderMore === 'function') renderMore();
  if (typeof mountAutofillToolsCard === 'function') mountAutofillToolsCard();
});

await page.waitForTimeout(500);
const hasCard = await page.evaluate(() => !!document.getElementById('v2-autofill-tools-card'));
const hasBtn = await page.evaluate(() => !!document.getElementById('more-btn-autofill-all'));
assert(hasCard && hasBtn, 'Plus autofill card');

const prev = await page.evaluate(() => window.v2AutofillAllPreview());
assert(prev && prev.total >= 2 && prev.canTry >= 1 && prev.noSiret >= 1, 'preview counts');

await page.evaluate(() => window.v2AutofillAllPrompt());
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(MEDIA, 'autofill-toutes-fiches-01-plus-preview.png'), fullPage: true });

await page.evaluate(() => {
  try { if (typeof closeModal === 'function') closeModal(); } catch (e) {}
  if (typeof showScreen === 'function') showScreen('more');
  if (typeof renderMore === 'function') renderMore();
});
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(MEDIA, 'autofill-toutes-fiches-02-plus-card.png'), fullPage: true });

fs.writeFileSync(path.join(MEDIA, 'autofill-toutes-fiches-report.json'), JSON.stringify({
  build: BUILD, preview: prev, shots: [
    'autofill-toutes-fiches-01-plus-preview.png',
    'autofill-toutes-fiches-02-plus-card.png'
  ],
  note: 'UI + preview unitaires ; pas de run API live ni flush cloud réel dans ce test headless'
}, null, 2));

await browser.close();
server.close();
console.log('OK autofill-toutes-fiches-playwright ' + BUILD);
