/**
 * Playwright — dirty LS skip pull ; erreur boot mémorisée ; writable online.
 * Exécution : node v2/tests/boot-cloud-err-playwright.mjs
 */
import { chromium } from '/tmp/fusion-sw-fresh/node_modules/playwright/index.mjs';
import path from 'path';
import { fileURLToPath } from 'url';
import http from 'http';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const BUILD = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).build;

function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg);
}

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
  res.writeHead(200, { 'Content-Type': contentType(file) });
  fs.createReadStream(file).pipe(res);
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const base = `http://127.0.0.1:${port}/index.html?v=${encodeURIComponent(BUILD)}`;

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.route(/supabase\.co/i, (route) => route.abort());

await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => typeof APP_BUILD === 'string', null, { timeout: 20000 });

const buildOk = await page.evaluate((b) => APP_BUILD === b, BUILD);
assert(buildOk, 'APP_BUILD dans page');

const ls = await page.evaluate(() => {
  localStorage.setItem('daf_v2_cloud_local_dirty', '1');
  localStorage.setItem('daf_v2_cloud_last_error', JSON.stringify({
    at: new Date().toISOString(),
    message: 'Snapshot cloud incomplet',
    code: '',
    phase: 'boot-pull',
    online: true,
    rev: 1725
  }));
  return {
    dirty: localStorage.getItem('daf_v2_cloud_local_dirty'),
    hasGet: typeof window.v2CloudGetLastError === 'function',
    hasDirty: typeof window.v2CloudHasLocalDirty === 'function',
    last: typeof window.v2CloudGetLastError === 'function' ? window.v2CloudGetLastError() : null
  };
});
assert(ls.dirty === '1', 'dirty LS posé');
assert(ls.hasGet && ls.hasDirty, 'API exposée');
assert(ls.last && String(ls.last.message).indexOf('Snapshot') >= 0, 'getLastError lit LS');

const src = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert(src.indexOf('local dirty — envoi cloud') >= 0, 'source skip-pull dirty');
assert(src.indexOf("rememberCloudError(err, 'boot-pull')") >= 0, 'source boot-pull');
assert(/finishBoot\(\{readOnly:false\}\);\s*setSyncStatus\('error'/.test(src),
  'online fail → writable puis erreur');

await browser.close();
server.close();
console.log('OK boot-cloud-err-playwright ' + BUILD);
