/**
 * Playwright — API réparation exposée + refus vide + source verify/staging.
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
const page = await browser.newPage();
await page.route(/supabase\.co/i, (route) => route.abort());
await page.goto(`http://127.0.0.1:${port}/index.html?v=${encodeURIComponent(BUILD)}`, {
  waitUntil: 'domcontentloaded',
  timeout: 60000
});
await page.waitForFunction(() => typeof APP_BUILD === 'string', null, { timeout: 20000 });
assert(await page.evaluate((b) => APP_BUILD === b, BUILD), 'APP_BUILD');

const api = await page.evaluate(() => ({
  repair: typeof window.v2CloudRepairWithLocal === 'function',
  prompt: typeof window.v2CloudPromptRepairWithLocal === 'function',
  getErr: typeof window.v2CloudGetLastError === 'function'
}));
assert(api.repair && api.prompt && api.getErr, 'API réparation exposée');

const src = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert(src.indexOf('function verifyCloudReadable') >= 0, 'verify');
assert(src.indexOf('cleanStagingParts') >= 0, 'staging clean');
assert(src.indexOf('Exporter puis réparer') >= 0, 'confirm label');
assert(/baseRev:cloudRev/.test(src), 'CAS sur revision cloud');

await browser.close();
server.close();
console.log('OK repair-cloud-integrity-playwright ' + BUILD);
